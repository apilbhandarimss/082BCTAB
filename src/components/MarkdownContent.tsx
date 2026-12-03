import React, { useState } from "react";

export interface ExtractedImage {
  alt: string;
  url: string;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractMarkdownImages(markdown: string): ExtractedImage[] {
  if (!markdown) return [];
  const results: ExtractedImage[] = [];
  const regex = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const alt = match[1]?.trim() || "";
    const url = match[2]?.trim() || "";
    if (isSafeHttpUrl(url) && !results.some((item) => item.url === url)) {
      results.push({ alt, url });
    }
  }
  return results;
}

export function stripMarkdownSyntax(markdown: string): string {
  if (!markdown) return "";
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^---+\s*$/gm, " ")
    .replace(/^\|.*\|$/gm, " ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\s+/g, " ")
    .trim();
}

const SafeImage: React.FC<{ url: string; alt: string }> = ({ url, alt }) => {
  const [failed, setFailed] = useState(false);
  if (failed || !isSafeHttpUrl(url)) return null;

  return (
    <figure className="my-4 border border-[var(--border-hairline)] rounded-md overflow-hidden bg-[var(--bg-canvas)]">
      <img
        src={url}
        alt={alt || "Project preview"}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full max-h-[380px] object-cover"
      />
      {alt && (
        <figcaption className="px-3 py-2 text-xs text-[var(--text-muted)] border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {alt}
        </figcaption>
      )}
    </figure>
  );
};

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={keyCounter++} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={keyCounter++}
          className="font-mono text-[0.85em] px-1.5 py-0.5 bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-sm break-words"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={keyCounter++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-[var(--accent)] underline-offset-2 text-[var(--text-primary)] hover:text-[var(--accent-ink)] transition-colors break-words"
            onClick={(e) => e.stopPropagation()}
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface MarkdownContentProps {
  content: string;
  hideImages?: boolean;
  className?: string;
}

export default function MarkdownContent({
  content,
  hideImages = false,
  className = "",
}: MarkdownContentProps) {
  if (!content) return null;

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let keyIdx = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={keyIdx++} className="my-5 border-[var(--border-hairline)]" />);
      i++;
      continue;
    }

    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
    if (imgMatch) {
      if (!hideImages && isSafeHttpUrl(imgMatch[2])) {
        blocks.push(<SafeImage key={keyIdx++} alt={imgMatch[1]} url={imgMatch[2]} />);
      }
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h3 key={keyIdx++} className="font-serif text-xl font-semibold text-[var(--text-primary)] mt-5 mb-2">
            {renderInline(text)}
          </h3>
        );
      } else if (level === 2) {
        blocks.push(
          <h4 key={keyIdx++} className="font-serif text-lg font-semibold text-[var(--text-primary)] mt-4 mb-1.5">
            {renderInline(text)}
          </h4>
        );
      } else {
        blocks.push(
          <h5 key={keyIdx++} className="text-sm font-semibold text-[var(--text-primary)] mt-3 mb-1">
            {renderInline(text)}
          </h5>
        );
      }
      i++;
      continue;
    }

    if (trimmed.startsWith("|") && trimmed.endsWith("|") && i + 1 < lines.length) {
      const nextTrimmed = lines[i + 1].trim();
      if (/^\|[\s:|-]+\|$/.test(nextTrimmed)) {
        const parseCells = (row: string) =>
          row
            .slice(1, -1)
            .split("|")
            .map((cell) => cell.trim());

        const headers = parseCells(trimmed);
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length) {
          const rowLine = lines[i].trim();
          if (rowLine.startsWith("|") && rowLine.endsWith("|")) {
            rows.push(parseCells(rowLine));
            i++;
          } else {
            break;
          }
        }

        blocks.push(
          <div key={keyIdx++} className="my-4 overflow-x-auto border border-[var(--border-hairline)] rounded-md">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-primary)] border-b border-[var(--border-hairline)]">
                <tr>
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="px-3 py-2 font-semibold">
                      {renderInline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)]">
                {rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-[var(--text-secondary)]">
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={keyIdx++} className="my-3 space-y-1.5 pl-5 list-disc marker:text-[var(--accent)]">
          {items.map((item, idx) => (
            <li key={idx} className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^---+$/.test(cur) ||
        /^#{1,3}\s+/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.test(cur) ||
        (cur.startsWith("|") && cur.endsWith("|"))
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }

    if (paraLines.length > 0) {
      blocks.push(
        <p key={keyIdx++} className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed my-2.5">
          {renderInline(paraLines.join(" "))}
        </p>
      );
    }
  }

  return <div className={`break-words ${className}`}>{blocks}</div>;
}
