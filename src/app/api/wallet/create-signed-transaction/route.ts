import {
  getSetComputeUnitLimitInstruction,
  getSetComputeUnitPriceInstruction,
} from '@solana-program/compute-budget';
import { getTransferSolInstruction } from '@solana-program/system';
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenInstruction,
  getTransferInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token';
import {
  getTransferCheckedInstruction as getTransferCheckedInstruction2022,
  TOKEN_2022_PROGRAM_ADDRESS,
} from '@solana-program/token-2022';
import {
  type Address,
  address,
  appendTransactionMessageInstructions,
  createKeyPairFromBytes,
  createNoopSigner,
  createSignerFromKeyPair,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  type Instruction,
  type KeyPairSigner,
  partiallySignTransactionMessageWithSigners,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type TransactionSigner,
} from '@solana/kit';
import bs58 from 'bs58';
import { headers } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';

import logger from '@/lib/logger';
import {
  walletWithdrawDailyRateLimiter,
  walletWithdrawRateLimiter,
} from '@/lib/ratelimit';
import { checkAndApplyRateLimitApp } from '@/lib/rateLimiterService';
import { prisma } from '@/prisma';
import { getTokenByMintAddress } from '@/server/tokenList';
import { safeStringify } from '@/utils/safeStringify';

import { getUserSession } from '@/features/auth/utils/getUserSession';
import { fetchTokenUSDValue } from '@/features/wallet/utils/fetchTokenUSDValue';
import { getRpc, type SolanaRpc } from '@/features/wallet/utils/getConnection';
import { withdrawFormSchema } from '@/features/wallet/utils/withdrawFormSchema';

const SOL_DECIMALS = 9;
const MAX_U64 = (1n << 64n) - 1n;
const tokenProgramCache: Record<string, string> = {};

type WithdrawalRequestErrorCode =
  | 'ACCOUNT_SETUP_FEE_UNAVAILABLE'
  | 'AMOUNT_BELOW_ACCOUNT_SETUP_FEE'
  | 'AMOUNT_TOO_SMALL'
  | 'INSUFFICIENT_BALANCE'
  | 'INVALID_WITHDRAWAL_DETAILS'
  | 'UNSUPPORTED_TOKEN';

class WithdrawalRequestError extends Error {
  constructor(
    readonly code: WithdrawalRequestErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'WithdrawalRequestError';
  }
}

function parseAmountToBaseUnits(
  amount: string,
  decimals: number,
): bigint | null {
  if (!Number.isInteger(decimals) || decimals < 0) {
    return null;
  }

  const trimmed = amount.trim();
  const match = /^\+?(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const [, mantissa, expStr] = match;
  if (!mantissa) {
    return null;
  }
  const [intPart = '', fracPart = ''] = mantissa.split('.');
  const significantDigits = (intPart + fracPart).replace(/^0+/, '');
  if (!significantDigits) {
    return 0n;
  }

  const exponent = expStr ? Number.parseInt(expStr, 10) : 0;
  const shift = decimals - fracPart.length + exponent;
  if (!Number.isSafeInteger(shift)) {
    return null;
  }

  if (shift >= 0) {
    if (significantDigits.length + shift > 20) {
      return null;
    }
    const value = BigInt(significantDigits + '0'.repeat(shift));
    return value > MAX_U64 ? null : value;
  }

  const keep = significantDigits.length + shift;
  if (keep <= 0) {
    return 0n;
  }
  if (keep > 20) {
    return null;
  }
  const value = BigInt(significantDigits.slice(0, keep));
  return value > MAX_U64 ? null : value;
}

async function applyWithdrawalRateLimit(
  limiter: typeof walletWithdrawRateLimiter,
  userId: string,
  routeName: string,
): Promise<NextResponse | null> {
  const rateLimitResponse = await checkAndApplyRateLimitApp({
    limiter,
    identifier: userId,
    routeName,
    failClosedOnTimeout: true,
  });
  if (!rateLimitResponse) {
    return null;
  }

  const responseHeaders = new Headers(rateLimitResponse.headers);
  responseHeaders.delete('content-length');
  responseHeaders.delete('content-type');

  if (rateLimitResponse.status === 429) {
    return NextResponse.json(
      {
        code: 'WITHDRAWAL_RATE_LIMITED',
        error:
          'Too many withdrawal requests. Please wait a moment and try again.',
      },
      { status: 429, headers: responseHeaders },
    );
  }

  return NextResponse.json(
    {
      code: 'WITHDRAWAL_SERVICE_ERROR',
      error: 'Unable to prepare the withdrawal right now.',
    },
    { status: rateLimitResponse.status, headers: responseHeaders },
  );
}

async function isToken2022Token(
  rpc: SolanaRpc,
  mintAddress: string,
): Promise<boolean> {
  if (mintAddress === 'So11111111111111111111111111111111111111112') {
    return false;
  }
  if (tokenProgramCache[mintAddress]) {
    return tokenProgramCache[mintAddress] === TOKEN_2022_PROGRAM_ADDRESS;
  }
  try {
    const mintInfo = await rpc
      .getAccountInfo(address(mintAddress), { encoding: 'base64' })
      .send();
    if (!mintInfo.value) {
      logger.error(`Mint account not found: ${mintAddress}`);
      return false;
    }
    tokenProgramCache[mintAddress] = mintInfo.value.owner;
    return mintInfo.value.owner === TOKEN_2022_PROGRAM_ADDRESS;
  } catch (error) {
    logger.error(`Error checking token program: ${safeStringify(error)}`);
    return false;
  }
}

async function calculateAtaCreationCost(
  tokenAddress: string,
  decimals: number,
): Promise<number> {
  const tokenUSDValue = await fetchTokenUSDValue(tokenAddress);
  const solUSDValue = await fetchTokenUSDValue(
    'So11111111111111111111111111111111111111112',
  );
  const ataCreationCostInUSD = solUSDValue * 0.0021;
  const tokenAmountToCharge = ataCreationCostInUSD / tokenUSDValue;
  return Math.ceil(tokenAmountToCharge * 10 ** decimals);
}

function createAppropriateTransferInstruction(
  source: Address,
  destination: Address,
  authority: TransactionSigner,
  amount: bigint,
  mint: Address,
  decimals: number,
  isToken2022: boolean,
): Instruction {
  if (isToken2022) {
    return getTransferCheckedInstruction2022({
      source,
      mint,
      destination,
      authority,
      amount,
      decimals,
    });
  } else {
    return getTransferInstruction({
      source,
      destination,
      authority,
      amount,
    });
  }
}

async function createFeePayerATA(
  rpc: SolanaRpc,
  tokenMint: Address,
  feePayerSigner: KeyPairSigner,
  programId: Address,
): Promise<boolean> {
  try {
    const [feePayerATA] = await findAssociatedTokenPda({
      mint: tokenMint,
      owner: feePayerSigner.address,
      tokenProgram: programId,
    });

    const { value: latestBlockhash } = await rpc
      .getLatestBlockhash({ commitment: 'finalized' })
      .send();

    const createATAInstruction = getCreateAssociatedTokenInstruction({
      payer: feePayerSigner,
      ata: feePayerATA,
      owner: feePayerSigner.address,
      mint: tokenMint,
      tokenProgram: programId,
    });

    const computeBudgetInstructions = [
      getSetComputeUnitLimitInstruction({ units: 200000 }),
      getSetComputeUnitPriceInstruction({ microLamports: 100000n }),
    ];

    const transactionMessage = pipe(
      createTransactionMessage({ version: 0 }),
      (tx) => setTransactionMessageFeePayerSigner(feePayerSigner, tx),
      (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
      (tx) =>
        appendTransactionMessageInstructions(
          [...computeBudgetInstructions, createATAInstruction],
          tx,
        ),
    );

    const signedTransaction =
      await signTransactionMessageWithSigners(transactionMessage);

    const encodedTransaction =
      getBase64EncodedWireTransaction(signedTransaction);
    const signature = await rpc
      .sendTransaction(encodedTransaction, {
        skipPreflight: false,
        encoding: 'base64',
      })
      .send();

    // Poll for confirmation (getSignatureStatuses doesn't wait)
    const maxAttempts = 30;
    for (let i = 0; i < maxAttempts; i++) {
      const { value } = await rpc.getSignatureStatuses([signature]).send();
      const status = value[0];
      if (status?.err) {
        logger.error(`${safeStringify(status.err)}`);
        return false;
      }
      if (
        status?.confirmationStatus === 'confirmed' ||
        status?.confirmationStatus === 'finalized'
      ) {
        logger.info(`Created fee payer ATA: ${feePayerATA}`);
        return true;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    logger.error('Transaction confirmation timeout');
    return false;
  } catch (error) {
    logger.error(`Error creating fee payer ATA: ${safeStringify(error)}`);
    return false;
  }
}

export async function POST(request: NextRequest) {
  let requestUserId: string | undefined;

  try {
    const headersList = await headers();
    const sessionResponse = await getUserSession(headersList);

    if (sessionResponse.status !== 200 || !sessionResponse.data) {
      logger.warn(`Authentication failed: ${sessionResponse.error}`);

      if (sessionResponse.status === 401) {
        return NextResponse.json(
          {
            code: 'AUTHENTICATION_REQUIRED',
            error: 'Your session has expired. Please sign in and try again.',
          },
          { status: 401 },
        );
      }

      if (sessionResponse.status === 403) {
        return NextResponse.json(
          {
            code: 'WITHDRAWAL_NOT_ALLOWED',
            error:
              'Withdrawals are not available for this account. Please contact support@superteam.fun.',
          },
          { status: 403 },
        );
      }

      return NextResponse.json(
        {
          code: 'WITHDRAWAL_SERVICE_ERROR',
          error: 'Unable to prepare the withdrawal right now.',
        },
        { status: 500 },
      );
    }

    const { userId } = sessionResponse.data;
    requestUserId = userId;

    const minuteRateLimitResponse = await applyWithdrawalRateLimit(
      walletWithdrawRateLimiter,
      userId,
      'walletWithdrawMinute',
    );
    if (minuteRateLimitResponse) {
      return minuteRateLimitResponse;
    }

    const dailyRateLimitResponse = await applyWithdrawalRateLimit(
      walletWithdrawDailyRateLimiter,
      userId,
      'walletWithdrawDaily',
    );
    if (dailyRateLimitResponse) {
      return dailyRateLimitResponse;
    }

    const body = await request.json();

    logger.info(`Starting withdrawal process for user ${userId}`);
    const validatedBody = withdrawFormSchema.parse(body);
    const { recipientAddress, amount, tokenAddress } = validatedBody;
    logger.info(
      `req body: ${safeStringify({ recipientAddress, amount, tokenAddress })}`,
    );

    const rpc = getRpc();

    if (!process.env.FEEPAYER_PRIVATE_KEY) {
      logger.error('Fee payer private key not configured');
      throw new Error('Fee payer private key not configured');
    }

    const feePayerKeyPair = await createKeyPairFromBytes(
      bs58.decode(process.env.FEEPAYER_PRIVATE_KEY),
    );
    const feePayerSigner = await createSignerFromKeyPair(feePayerKeyPair);
    const recipient = address(recipientAddress);

    if (tokenAddress === 'So11111111111111111111111111111111111111112') {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { walletAddress: true },
      });
      if (!user.walletAddress) throw new Error('User wallet address not found');

      const senderAddress = address(user.walletAddress);
      const senderSigner = createNoopSigner(senderAddress);
      const lamportsAmount = parseAmountToBaseUnits(amount, SOL_DECIMALS);
      if (lamportsAmount === null) {
        throw new WithdrawalRequestError(
          'INVALID_WITHDRAWAL_DETAILS',
          'Invalid withdrawal amount.',
        );
      }
      if (lamportsAmount <= 0n) {
        throw new WithdrawalRequestError(
          'AMOUNT_TOO_SMALL',
          'The withdrawal amount is too small. Increase the amount and try again.',
        );
      }

      const { value: lamportBalance } = await rpc
        .getBalance(senderAddress)
        .send();
      if (lamportBalance < lamportsAmount) {
        throw new WithdrawalRequestError(
          'INSUFFICIENT_BALANCE',
          'Insufficient SOL balance for this withdrawal.',
        );
      }

      const { value: latestBlockhash } = await rpc
        .getLatestBlockhash({ commitment: 'finalized' })
        .send();

      const transactionMessage = pipe(
        createTransactionMessage({ version: 0 }),
        (tx) => setTransactionMessageFeePayerSigner(feePayerSigner, tx),
        (tx) =>
          setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
        (tx) =>
          appendTransactionMessageInstructions(
            [
              getTransferSolInstruction({
                source: senderSigner,
                destination: recipient,
                amount: lamportsAmount,
              }),
            ],
            tx,
          ),
      );

      const partiallySignedTransaction =
        await partiallySignTransactionMessageWithSigners(transactionMessage);

      return NextResponse.json({
        serializedTransaction: getBase64EncodedWireTransaction(
          partiallySignedTransaction,
        ),
        receiverATAExists: true,
        ataCreationCost: 0,
      });
    }

    const tokenMint = address(tokenAddress);
    const isToken2022 = await isToken2022Token(rpc, tokenAddress);
    const programId = isToken2022
      ? TOKEN_2022_PROGRAM_ADDRESS
      : TOKEN_PROGRAM_ADDRESS;

    const token = await getTokenByMintAddress(tokenAddress);
    if (!token) {
      throw new WithdrawalRequestError(
        'UNSUPPORTED_TOKEN',
        'This token is not supported for withdrawal. Please choose another token.',
      );
    }

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { walletAddress: true },
    });
    if (!user.walletAddress) throw new Error('User wallet address not found');

    const senderAddress = address(user.walletAddress);
    const senderSigner = createNoopSigner(senderAddress);
    const decimals = token.decimals;
    const withdrawAmount = parseAmountToBaseUnits(amount, decimals);
    if (withdrawAmount === null) {
      throw new WithdrawalRequestError(
        'INVALID_WITHDRAWAL_DETAILS',
        'Invalid withdrawal amount.',
      );
    }
    if (withdrawAmount <= 0n) {
      throw new WithdrawalRequestError(
        'AMOUNT_TOO_SMALL',
        'The withdrawal amount is too small for this token. Increase the amount and try again.',
      );
    }

    const [senderATA] = await findAssociatedTokenPda({
      mint: tokenMint,
      owner: senderAddress,
      tokenProgram: programId,
    });
    const [receiverATA] = await findAssociatedTokenPda({
      mint: tokenMint,
      owner: recipient,
      tokenProgram: programId,
    });
    const [feePayerATA] = await findAssociatedTokenPda({
      mint: tokenMint,
      owner: feePayerSigner.address,
      tokenProgram: programId,
    });

    const senderATAInfo = await rpc
      .getAccountInfo(senderATA, { encoding: 'base64' })
      .send();
    if (!senderATAInfo.value) {
      throw new WithdrawalRequestError(
        'INSUFFICIENT_BALANCE',
        'Insufficient token balance for this withdrawal.',
      );
    }

    const senderTokenBalance = await rpc
      .getTokenAccountBalance(senderATA)
      .send();
    if (BigInt(senderTokenBalance.value.amount) < withdrawAmount) {
      throw new WithdrawalRequestError(
        'INSUFFICIENT_BALANCE',
        'Insufficient token balance for this withdrawal.',
      );
    }

    const receiverATAInfo = await rpc
      .getAccountInfo(receiverATA, { encoding: 'base64' })
      .send();
    const receiverATAWasMissing = !receiverATAInfo.value;
    const isFeePayerRecipient = recipient === feePayerSigner.address;

    let ataCreationCost = 0;
    let ataCreationCostUnits = 0n;
    if (receiverATAWasMissing) {
      try {
        ataCreationCost = await calculateAtaCreationCost(
          tokenAddress,
          decimals,
        );
      } catch (error) {
        logger.error(
          `Failed to calculate ATA creation cost for ${tokenAddress}: ${safeStringify(error)}`,
        );
        throw new WithdrawalRequestError(
          'ACCOUNT_SETUP_FEE_UNAVAILABLE',
          'Unable to calculate the recipient token account setup fee right now. Please try again later.',
        );
      }
      logger.info(
        `ATA creation cost: ${ataCreationCost} tokens (${token.tokenSymbol})`,
      );

      if (
        !Number.isFinite(ataCreationCost) ||
        !Number.isSafeInteger(ataCreationCost) ||
        ataCreationCost <= 0
      ) {
        throw new WithdrawalRequestError(
          'ACCOUNT_SETUP_FEE_UNAVAILABLE',
          'Unable to calculate the recipient token account setup fee right now. Please try again later.',
        );
      }

      ataCreationCostUnits = BigInt(ataCreationCost);
      if (withdrawAmount <= ataCreationCostUnits) {
        throw new WithdrawalRequestError(
          'AMOUNT_BELOW_ACCOUNT_SETUP_FEE',
          'The withdrawal amount must be greater than the recipient token account setup fee.',
        );
      }

      const feePayerATAInfo = await rpc
        .getAccountInfo(feePayerATA, { encoding: 'base64' })
        .send();

      if (!feePayerATAInfo.value) {
        const success = await createFeePayerATA(
          rpc,
          tokenMint,
          feePayerSigner,
          programId,
        );
        if (!success) {
          logger.error('Failed to create fee payer ATA');
          throw new Error('Failed to create fee payer ATA');
        }
        logger.info('Fee payer ATA created successfully');
      }
    }

    const { value: latestBlockhash } = await rpc
      .getLatestBlockhash({ commitment: 'finalized' })
      .send();

    const allInstructions: Instruction[] = [
      getSetComputeUnitLimitInstruction({ units: 200000 }),
      getSetComputeUnitPriceInstruction({ microLamports: 500000n }),
    ];

    if (receiverATAWasMissing && !isFeePayerRecipient) {
      allInstructions.push(
        getCreateAssociatedTokenInstruction({
          payer: feePayerSigner,
          ata: receiverATA,
          owner: recipient,
          mint: tokenMint,
          tokenProgram: programId,
        }),
      );
      allInstructions.push(
        createAppropriateTransferInstruction(
          senderATA,
          feePayerATA,
          senderSigner,
          ataCreationCostUnits,
          tokenMint,
          decimals,
          isToken2022,
        ),
      );
      allInstructions.push(
        createAppropriateTransferInstruction(
          senderATA,
          receiverATA,
          senderSigner,
          withdrawAmount - ataCreationCostUnits,
          tokenMint,
          decimals,
          isToken2022,
        ),
      );
    } else {
      allInstructions.push(
        createAppropriateTransferInstruction(
          senderATA,
          receiverATA,
          senderSigner,
          withdrawAmount,
          tokenMint,
          decimals,
          isToken2022,
        ),
      );
    }

    const transactionMessage = pipe(
      createTransactionMessage({ version: 0 }),
      (tx) => setTransactionMessageFeePayerSigner(feePayerSigner, tx),
      (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
      (tx) => appendTransactionMessageInstructions(allInstructions, tx),
    );

    const partiallySignedTransaction =
      await partiallySignTransactionMessageWithSigners(transactionMessage);

    const serializedTransaction = getBase64EncodedWireTransaction(
      partiallySignedTransaction,
    );

    return NextResponse.json({
      serializedTransaction,
      receiverATAExists: !receiverATAWasMissing,
      ataCreationCost: receiverATAWasMissing ? ataCreationCost : 0,
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      const message = error.issues[0]?.message ?? 'Invalid withdrawal details.';
      logger.warn(
        `Withdrawal validation failed for user ${requestUserId ?? 'unknown'}: ${safeStringify(error.issues)}`,
      );
      return NextResponse.json(
        { code: 'INVALID_WITHDRAWAL_DETAILS', error: message },
        { status: 400 },
      );
    }

    if (error instanceof WithdrawalRequestError) {
      logger.warn(
        `Withdrawal request rejected for user ${requestUserId ?? 'unknown'}: ${error.code}`,
      );
      return NextResponse.json(
        { code: error.code, error: error.message },
        { status: 400 },
      );
    }

    logger.error(
      `Failed to create transfer transaction for user ${requestUserId ?? 'unknown'}: ${safeStringify(error)}`,
    );
    return NextResponse.json(
      {
        code: 'WITHDRAWAL_SERVICE_ERROR',
        error: 'Unable to prepare the withdrawal right now.',
      },
      { status: 500 },
    );
  }
}
