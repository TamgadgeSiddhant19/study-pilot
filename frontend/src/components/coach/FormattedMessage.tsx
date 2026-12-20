"use client";

import React from "react";

function renderInline(text: string): React.ReactNode[] {
  // Tokenize **bold**, `code`, and *italic* without leaving raw asterisks
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-violet-700 dark:text-violet-300 font-mono text-[11px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function FormattedMessage({ content }: { content: string }) {
  const blocks = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.startsWith("```") && block.endsWith("```")) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_+-]+\n/, "");
          return (
            <pre
              key={`pre-${bIdx}`}
              className="p-3 rounded-xl bg-slate-900 text-slate-100 dark:bg-[#0b0f1d] border border-slate-700/50 overflow-x-auto text-[11px] font-mono"
            >
              <code>{inner}</code>
            </pre>
          );
        }

        const lines = block.split("\n");
        return (
          <div key={`blk-${bIdx}`} className="space-y-1.5">
            {lines.map((rawLine, lIdx) => {
              const line = rawLine.trimEnd();
              if (!line.trim()) {
                return <div key={`sp-${lIdx}`} className="h-1" />;
              }

              const headingMatch = line.match(/^#{1,6}\s+(.*)$/);
              if (headingMatch) {
                return (
                  <h4 key={`h-${lIdx}`} className="font-semibold text-sm text-slate-900 dark:text-white pt-1.5">
                    {renderInline(headingMatch[1])}
                  </h4>
                );
              }

              const bulletMatch = line.match(/^\s*(?:•|-|\*)\s+(.*)$/);
              if (bulletMatch) {
                return (
                  <div key={`li-${lIdx}`} className="flex items-start gap-2 pl-1">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-violet-500 flex-shrink-0" />
                    <div className="flex-1 min-w-0">{renderInline(bulletMatch[1])}</div>
                  </div>
                );
              }

              const numMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={`ol-${lIdx}`} className="flex items-start gap-2 pl-1">
                    <span className="font-mono font-semibold text-violet-600 dark:text-violet-400 flex-shrink-0">
                      {numMatch[1]}
                    </span>
                    <div className="flex-1 min-w-0">{renderInline(numMatch[2])}</div>
                  </div>
                );
              }

              return <p key={`p-${lIdx}`}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
