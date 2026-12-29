import parse, { type HTMLReactParserOptions } from 'html-react-parser';
import { Marked } from 'marked';
import { memo, useEffect, useState } from 'react';

import { domPurify } from '@/lib/domPurify';

const markdownParser = new Marked({ gfm: true });
markdownParser.use({
  renderer: {
    checkbox({ checked }: { checked: boolean }) {
      return checked ? '☑' : '☐';
    },
  },
});

const MARKDOWN_ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'span',
];

const MARKDOWN_ALLOWED_ATTR = [
  'href',
  'target',
  'rel',
  'title',
  'start',
  'align',
];

const MARKDOWN_FORBID_TAGS = [
  'script',
  'iframe',
  'style',
  'meta',
  'link',
  'object',
  'embed',
  'base',
  'form',
  'img',
  'svg',
  'math',
];

const options: HTMLReactParserOptions = {
  replace: ({ name, children, attribs }: any) => {
    if (name === 'p' && (!children || children.length === 0)) {
      return <br />;
    }
    return { name, children, attribs };
  },
};

function unwrapQuotedHtml(rawHtml: string): string {
  if (!rawHtml.startsWith('"')) {
    return rawHtml;
  }
  try {
    const parsed = JSON.parse(rawHtml);
    return typeof parsed === 'string' ? parsed : rawHtml;
  } catch {
    return rawHtml;
  }
}

const NonMemoizedMarkdown = ({ children }: { children: string }) => {
  const [sanitizedHtml, setSanitizedHtml] = useState('');
  useEffect(() => {
    let cancelled = false;
    const awaitedParse = async () => {
      const parsedHtml = await markdownParser.parse(children || '');
      const unwrapped = unwrapQuotedHtml(parsedHtml ?? '');
      const cleanHtml = domPurify(unwrapped, {
        ALLOWED_TAGS: MARKDOWN_ALLOWED_TAGS,
        ALLOWED_ATTR: MARKDOWN_ALLOWED_ATTR,
        FORBID_TAGS: MARKDOWN_FORBID_TAGS,
      });
      if (!cancelled) {
        setSanitizedHtml(cleanHtml);
      }
    };
    void awaitedParse();
    return () => {
      cancelled = true;
    };
  }, [children]);

  return <>{parse(sanitizedHtml, options)}</>;
};

export const MarkdownRenderer = memo(
  NonMemoizedMarkdown,
  (prevProps, nextProps) => prevProps.children === nextProps.children,
);
