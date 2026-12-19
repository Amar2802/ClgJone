import React, { useState } from "react";
import { Copy, Check } from "lucide-react";

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)]+)/g;

const linkClass = "text-[#C65D3A] underline underline-offset-2 hover:text-[#A94A2D] break-all";

const CodeBlock = ({ lang, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-2 rounded-xl overflow-hidden border border-[#DED7CC] bg-[#1E293B] text-[#F8FAFC] text-[11px]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#0F172A] border-b border-white/10 text-[10px] text-slate-300">
        <span className="uppercase tracking-wider font-semibold">{lang || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-white transition-colors"
          aria-label="Copy code"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const renderInline = (text, keyPrefix, insideLink = false) =>
  String(text)
    .split(INLINE)
    .filter((part) => part !== "")
    .map((part, i) => {
      const key = `${keyPrefix}-${i}`;
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
        return <strong key={key}>{renderInline(part.slice(2, -2), key, insideLink)}</strong>;
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
        return (
          <code key={key} className="px-1 py-0.5 rounded bg-[#F1EAE0] text-[#26364A] text-[11px] font-mono">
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
  let codeBlock = null;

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
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      if (!codeBlock) {
        flushList();
        codeBlock = { lang: trimmed.slice(3).trim(), lines: [] };
      } else {
        blocks.push(<CodeBlock key={`cb${idx}`} lang={codeBlock.lang} code={codeBlock.lines.join("\n")} />);
        codeBlock = null;
      }
      return;
    }

    if (codeBlock) {
      codeBlock.lines.push(raw);
      return;
    }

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
  if (codeBlock) {
    blocks.push(<CodeBlock key="cb-end" lang={codeBlock.lang} code={codeBlock.lines.join("\n")} />);
  }

  return <div className="space-y-1.5 break-words">{blocks}</div>;
};

export default MiniMarkdown;
