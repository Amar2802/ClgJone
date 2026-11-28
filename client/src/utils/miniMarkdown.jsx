import React from "react";

// Tiny, safe Markdown for Flux AI replies: **bold**, *italic*, `code`,
// [links](https://...), bare https:// links, # headings, - / 1. lists.
// Builds React elements (no raw HTML), and only allows http(s) links.

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)]+)/g;

const linkClass = "text-[#C65D3A] underline underline-offset-2 hover:text-[#A94A2D] break-all";

// insideLink: text of a link is styled but never turned into another link
const renderInline = (text, keyPrefix, insideLink = false) =>
  String(text)
    .split(INLINE)
    .filter((part) => part !== "")
    .map((part, i) => {
      const key = `${keyPrefix}-${i}`;
      // Bold / italic can contain links (Gemini writes **[name](url)**), so render their inside too
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
        return <strong key={key}>{renderInline(part.slice(2, -2), key, insideLink)}</strong>;
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
        return (
          <code key={key} className="px-1 py-0.5 rounded bg-[#F1EAE0] text-[11px]">
            {part.slice(1, -1)}
          </code>
        );
      const md = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (md && !insideLink)
        return (
          <a key={key} href={md[2]} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {renderInline(md[1], key, true)}
          </a>
        );
      if (/^https?:\/\//.test(part) && !insideLink)
        return (
          <a key={key} href={part} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {part}
          </a>
        );
      if (part.startsWith("*") && part.endsWith("*") && !part.startsWith("**") && part.length > 2)
        return <em key={key}>{renderInline(part.slice(1, -1), key, insideLink)}</em>;
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });

export const MiniMarkdown = ({ text }) => {
  const lines = String(text || "").split(/\r?\n/);
  const blocks = [];
  let list = null;

  const flushList = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={`l${blocks.length}`} className={`${list.ordered ? "list-decimal" : "list-disc"} pl-4 space-y-0.5`}>
        {list.items.map((item, i) => (
          <li key={i}>{renderInline(item, `li${blocks.length}-${i}`)}</li>
        ))}
      </Tag>
    );
    list = null;
  };

  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet || numbered)[1]);
      return;
    }
    flushList();
    if (!line.trim()) return;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      blocks.push(
        <p key={`h${idx}`} className="font-bold text-[#26364A]">
          {renderInline(heading[1], `h${idx}`)}
        </p>
      );
      return;
    }
    blocks.push(<p key={`p${idx}`}>{renderInline(line, `p${idx}`)}</p>);
  });
  flushList();

  return <div className="space-y-1.5 break-words">{blocks}</div>;
};

export default MiniMarkdown;
