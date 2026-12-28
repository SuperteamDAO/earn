import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import http, { type IncomingHttpHeaders } from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

const DEFAULT_MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_RESPONSE_BYTES = 1024 * 1024;
const ALLOWED_PORTS = new Set(['', '80', '443']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

const IPV4_BLOCKED_RANGES: Array<[number, number]> = [
  [0x00000000, 8],
  [0x0a000000, 8],
  [0x64400000, 10],
  [0x7f000000, 8],
  [0xa9fe0000, 16],
  [0xac100000, 12],
  [0xc0000000, 24],
  [0xc0000200, 24],
  [0xc0a80000, 16],
  [0xc6120000, 15],
  [0xc6336400, 24],
  [0xcb007100, 24],
  [0xe0000000, 4],
  [0xf0000000, 4],
];

const IPV6_BLOCKED_RANGES: Array<[bigint, number]> = [
  [0n, 128],
  [1n, 128],
  [0x0064ff9b0001n << 80n, 48],
  [0x0100n << 112n, 64],
  [0x20010db8n << 96n, 32],
  [0xfc00n << 112n, 7],
  [0xfe80n << 112n, 10],
  [0xff00n << 112n, 8],
];

type SafeFetchOptions = {
  headers?: HeadersInit;
  maxRedirects?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
};

const stripIpv6Brackets = (hostname: string) =>
  hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

const parseIpv4 = (address: string) => {
  const parts = address.split('.');
  if (parts.length !== 4) return null;

  return parts.reduce<number | null>((result, part) => {
    if (result === null || !/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) {
      return null;
    }

    return ((result << 8) + octet) >>> 0;
  }, 0);
};

const expandTrailingIpv4 = (parts: string[]) => {
  const lastPart = parts[parts.length - 1];
  if (!lastPart || !lastPart.includes('.')) {
    return parts;
  }

  const ipv4 = parseIpv4(lastPart);
  if (ipv4 === null) return null;

  return [
    ...parts.slice(0, -1),
    ((ipv4 >>> 16) & 0xffff).toString(16),
    (ipv4 & 0xffff).toString(16),
  ];
};

const parseIpv6 = (address: string) => {
  const compressedParts = address.split('::');
  if (compressedParts.length > 2) return null;

  const [head = '', tail = ''] = compressedParts;
  const rawHeadParts = head ? head.split(':') : [];
  const rawTailParts = tail ? tail.split(':') : [];

  const headParts = address.includes('::')
    ? rawHeadParts
    : expandTrailingIpv4(rawHeadParts);
  const tailParts = address.includes('::')
    ? expandTrailingIpv4(rawTailParts)
    : rawTailParts;

  if (!headParts || !tailParts) return null;

  const missingParts = 8 - headParts.length - tailParts.length;

  if (missingParts < 0 || (!address.includes('::') && missingParts !== 0)) {
    return null;
  }

  const parts = [
    ...headParts,
    ...Array<string>(missingParts).fill('0'),
    ...tailParts,
  ];

  return parts.reduce<bigint | null>((result, part) => {
    if (result === null || !/^[0-9a-f]{1,4}$/i.test(part)) {
      return null;
    }

    return (result << 16n) + BigInt(`0x${part}`);
  }, 0n);
};

const isIpv4InRange = (address: number, [range, prefix]: [number, number]) => {
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (address & mask) === (range & mask);
};

const isIpv6InRange = (address: bigint, [range, prefix]: [bigint, number]) => {
  const mask = ((1n << BigInt(prefix)) - 1n) << BigInt(128 - prefix);
  return (address & mask) === (range & mask);
};

const getEmbeddedIpv4 = (address: bigint) => {
  if (address >> 32n === 0xffffn) {
    return Number(address & 0xffffffffn);
  }
  if (address >> 32n === 0x0064ff9bn << 64n) {
    return Number(address & 0xffffffffn);
  }
  if (address >> 32n === 0n && address > 1n) {
    return Number(address & 0xffffffffn);
  }

  return null;
};

const isPrivateIp = (hostname: string) => {
  const address = stripIpv6Brackets(hostname);
  const ipVersion = isIP(address);

  if (ipVersion === 4) {
    const ipv4 = parseIpv4(address);
    if (ipv4 === null) return true;
    return IPV4_BLOCKED_RANGES.some((range) => isIpv4InRange(ipv4, range));
  }

  if (ipVersion === 6) {
    const ipv6 = parseIpv6(address);
    if (ipv6 === null) return true;

    const embeddedIpv4 = getEmbeddedIpv4(ipv6);
    if (
      embeddedIpv4 !== null &&
      IPV4_BLOCKED_RANGES.some((range) => isIpv4InRange(embeddedIpv4, range))
    ) {
      return true;
    }

    return IPV6_BLOCKED_RANGES.some((range) => isIpv6InRange(ipv6, range));
  }

  return false;
};

const isPrivateHost = (hostname: string) => {
  const normalizedHostname = hostname.toLowerCase();
  return (
    normalizedHostname === 'localhost' ||
    normalizedHostname.endsWith('.localhost') ||
    isPrivateIp(hostname)
  );
};

const resolveVerifiedAddresses = async (
  hostname: string,
): Promise<LookupAddress[] | null> => {
  if (isPrivateHost(hostname)) {
    return null;
  }

  const literalHost = stripIpv6Brackets(hostname);
  const ipVersion = isIP(literalHost);
  if (ipVersion === 4 || ipVersion === 6) {
    return [{ address: literalHost, family: ipVersion }];
  }

  const addresses = await lookup(hostname, { all: true });
  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => isPrivateIp(address))
  ) {
    return null;
  }

  return addresses;
};

const getValidatedAddresses = async (url: URL) => {
  if (!['https:', 'http:'].includes(url.protocol)) {
    return null;
  }

  if (url.username || url.password) {
    return null;
  }

  if (!ALLOWED_PORTS.has(url.port)) {
    return null;
  }

  return resolveVerifiedAddresses(url.hostname);
};

export const isSafeRemoteUrl = async (url: URL) => {
  return (await getValidatedAddresses(url)) !== null;
};

const toNodeHeaders = (headers?: HeadersInit): Record<string, string> => {
  if (!headers) return {};
  const result: Record<string, string> = {};
  new Headers(headers).forEach((value, key) => {
    result[key] = value;
  });
  return result;
};

const toWebHeaders = (rawHeaders: IncomingHttpHeaders) => {
  const headers = new Headers();
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }
  return headers;
};

const pinnedFetch = (
  url: URL,
  verifiedAddresses: LookupAddress[],
  options: {
    headers?: HeadersInit;
    signal: AbortSignal;
    maxResponseBytes: number;
  },
): Promise<Response> => {
  const client = url.protocol === 'https:' ? https : http;
  const hostname = stripIpv6Brackets(url.hostname);
  const customLookup: LookupFunction = (_hostname, lookupOptions, callback) => {
    if (lookupOptions.all) {
      callback(null, verifiedAddresses);
      return;
    }
    const first = verifiedAddresses[0]!;
    callback(null, first.address, first.family);
  };

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const finishError = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const finishResponse = (response: Response) => {
      if (settled) return;
      settled = true;
      resolve(response);
    };

    const requestOptions: https.RequestOptions = {
      protocol: url.protocol,
      hostname,
      port: url.port ? Number(url.port) : undefined,
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: toNodeHeaders(options.headers),
      lookup: customLookup,
      signal: options.signal,
      ...(url.protocol === 'https:' && !isIP(hostname)
        ? { servername: hostname }
        : {}),
    };

    const req = client.request(requestOptions, (res) => {
      const status = res.statusCode ?? 500;
      const statusText = res.statusMessage ?? '';
      const responseHeaders = toWebHeaders(res.headers);

      if (REDIRECT_STATUSES.has(status)) {
        res.destroy();
        finishResponse(
          new Response(null, { status, statusText, headers: responseHeaders }),
        );
        return;
      }

      const contentLength = Number(responseHeaders.get('content-length'));
      if (
        Number.isFinite(contentLength) &&
        contentLength > options.maxResponseBytes
      ) {
        res.destroy();
        req.destroy();
        finishError(new Error('Response is too large'));
        return;
      }

      if (NULL_BODY_STATUSES.has(status)) {
        res.resume();
        finishResponse(
          new Response(null, { status, statusText, headers: responseHeaders }),
        );
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      res.on('data', (chunk: Buffer) => {
        totalBytes += chunk.byteLength;
        if (totalBytes > options.maxResponseBytes) {
          res.destroy();
          req.destroy();
          finishError(new Error('Response is too large'));
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => {
        finishResponse(
          new Response(Buffer.concat(chunks, totalBytes), {
            status,
            statusText,
            headers: responseHeaders,
          }),
        );
      });

      res.on('error', finishError);
    });

    req.on('error', finishError);
    req.end();
  });
};

export const safeRemoteFetch = async (
  input: string | URL,
  options: SafeFetchOptions = {},
) => {
  const {
    headers,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES,
  } = options;

  let currentUrl = new URL(input);
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), timeoutMs);

  try {
    for (
      let redirectCount = 0;
      redirectCount <= maxRedirects;
      redirectCount++
    ) {
      const verifiedAddresses = await getValidatedAddresses(currentUrl);
      if (!verifiedAddresses) {
        throw new Error('URL is not allowed');
      }

      const response = await pinnedFetch(currentUrl, verifiedAddresses, {
        headers,
        signal: abortController.signal,
        maxResponseBytes,
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        return response;
      }

      const location = response.headers.get('location');
      if (!location) return response;

      currentUrl = new URL(location, currentUrl);
    }

    throw new Error('Too many redirects');
  } finally {
    clearTimeout(timeout);
  }
};
