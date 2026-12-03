import React from "react";
import {
  parseRichTextBlocks,
  type RichTextInlineToken
} from "../../lib/marketplaceText";

interface SafeRichTextProps {
  content: string;
  className?: string;
}

function renderInlineTokens(tokens: RichTextInlineToken[], keyPrefix: string): React.ReactNode[] {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.type === "bold") {
      return (
        <strong key={key} className="font-semibold text-slate-950 dark:text-white">
          {tok.value}
        </strong>
      );
    }
    if (tok.type === "italic") {
      return (
        <em key={key} className="italic">
          {tok.value}
        </em>
      );
    }
    if (tok.type === "link") {
      return (
        <a
          key={key}
          href={tok.href}
          target="_blank"
          rel="ugc noopener noreferrer"
          className="text-violet-700 dark:text-violet-400 underline underline-offset-2 hover:text-violet-900 dark:hover:text-violet-300 break-words"
        >
          {tok.label}
        </a>
      );
    }
    return <React.Fragment key={key}>{tok.value}</React.Fragment>;
  });
}

/**
 * XSS-free rich text renderer for StoreWorks product descriptions.
 * Uses pure React element construction (zero dangerouslySetInnerHTML) while
 * supporting headings, bold, italic, bullet/numbered lists, paragraphs,
 * preserved line breaks, safe https:// hyperlinks, emojis, and full Unicode.
 */
export function SafeRichText({ content, className = "" }: SafeRichTextProps) {
  const blocks = parseRichTextBlocks(content);
  if (blocks.length === 0) return null;

  return (
    <div
      className={`space-y-3 text-sm sm:text-[15px] text-slate-700 dark:text-zinc-300 leading-relaxed break-words ${className}`}
    >
      {blocks.map((block, bIdx) => {
        if (block.type === "heading") {
          const headingCls =
            block.level === 1
              ? "text-lg sm:text-xl font-bold text-slate-950 dark:text-white pt-1"
              : block.level === 2
              ? "text-base sm:text-lg font-bold text-slate-950 dark:text-white pt-1"
              : "text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100 pt-0.5";
          const Tag = block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4";
          return (
            <Tag key={`b-${bIdx}`} className={headingCls}>
              {renderInlineTokens(block.tokens, `h-${bIdx}`)}
            </Tag>
          );
        }

        if (block.type === "ul") {
          return (
            <ul key={`b-${bIdx}`} className="list-disc pl-5 space-y-1.5">
              {block.items.map((itemTokens, iIdx) => (
                <li key={`ul-${bIdx}-${iIdx}`}>
                  {renderInlineTokens(itemTokens, `ul-${bIdx}-${iIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={`b-${bIdx}`} className="list-decimal pl-5 space-y-1.5">
              {block.items.map((itemTokens, iIdx) => (
                <li key={`ol-${bIdx}-${iIdx}`}>
                  {renderInlineTokens(itemTokens, `ol-${bIdx}-${iIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={`b-${bIdx}`}>
            {block.lines.map((lineTokens, lIdx) => (
              <React.Fragment key={`p-${bIdx}-${lIdx}`}>
                {lIdx > 0 && <br />}
                {renderInlineTokens(lineTokens, `p-${bIdx}-${lIdx}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
