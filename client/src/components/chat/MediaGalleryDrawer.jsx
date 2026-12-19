import { useState, useMemo } from "react";
import { X, Image as ImageIcon, FileText, Link2, Search, Download } from "lucide-react";

const URL_REGEX = /https?:\/\/[^\s]+/gi;

export const MediaGalleryDrawer = ({ isOpen, onClose, messages = [], onOpenMedia, onJumpToMessage }) => {
  const [tab, setTab] = useState("media"); // media | docs | links | search
  const [query, setQuery] = useState("");

  const { mediaItems, docItems, linkItems } = useMemo(() => {
    const media = [];
    const docs = [];
    const links = [];

    for (const m of messages) {
      if (m.isDeleted) continue;
      const url = m.media?.url || m.fileUrl || m.imageUrl;
      if (url) {
        const isPdf = m.type === "pdf" || m.media?.kind === "pdf" || /\.pdf($|\?)/i.test(url);
        const isFile = m.type === "file" || m.media?.kind === "file";
        if (isPdf || isFile) {
          docs.push({ id: m._id, url, name: m.media?.name || m.fileName || "Document", createdAt: m.createdAt });
        } else {
          media.push({ id: m._id, url, name: m.media?.name || "Media", type: m.type, createdAt: m.createdAt });
        }
      }
      if (m.content) {
        const found = m.content.match(URL_REGEX) || [];
        found.forEach((u) => links.push({ id: m._id, url: u, text: m.content, createdAt: m.createdAt }));
      }
    }
    return { mediaItems: media.reverse(), docItems: docs.reverse(), linkItems: links.reverse() };
  }, [messages]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => !m.isDeleted && (m.content || "").toLowerCase().includes(q)).slice(-30).reverse();
  }, [messages, query]);

  if (!isOpen) return null;

  return (
    <div className="w-72 sm:w-80 border-l border-[#DED7CC] bg-white flex flex-col h-full shrink-0">
      <div className="px-4 py-3 border-b border-[#DED7CC] flex items-center justify-between">
        <h4 className="font-display font-bold text-sm text-[#26364A]">Shared & Search</h4>
        <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-[#FAF7F2] text-[#74706A]">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex border-b border-[#DED7CC] text-[11px] font-semibold">
        {[
          { id: "media", label: "Media", icon: ImageIcon },
          { id: "docs", label: "Docs", icon: FileText },
          { id: "links", label: "Links", icon: Link2 },
          { id: "search", label: "Search", icon: Search },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                tab === t.id ? "border-[#C65D3A] text-[#C65D3A]" : "border-transparent text-[#74706A]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {tab === "media" && (
          mediaItems.length === 0 ? (
            <p className="text-[#74706A] text-center py-6">No shared media yet.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {mediaItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMedia?.(item.url, item.name)}
                  className="aspect-square rounded-lg overflow-hidden border border-[#DED7CC] bg-[#FAF7F2]"
                >
                  <img src={item.url} alt={item.name} className="w-full h-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )
        )}

        {tab === "docs" && (
          docItems.length === 0 ? (
            <p className="text-[#74706A] text-center py-6">No shared documents yet.</p>
          ) : (
            <div className="space-y-2">
              {docItems.map((doc) => (
                <a
                  key={doc.id}
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] hover:border-[#C65D3A]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#C65D3A] shrink-0" />
                    <span className="truncate font-medium text-[#26364A]">{doc.name}</span>
                  </div>
                  <Download className="w-3.5 h-3.5 text-[#74706A] shrink-0" />
                </a>
              ))}
            </div>
          )
        )}

        {tab === "links" && (
          linkItems.length === 0 ? (
            <p className="text-[#74706A] text-center py-6">No shared links yet.</p>
          ) : (
            <div className="space-y-2">
              {linkItems.map((item, i) => (
                <a
                  key={`${item.id}-${i}`}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-2.5 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] text-[#C65D3A] truncate hover:underline"
                >
                  {item.url}
                </a>
              ))}
            </div>
          )
        )}

        {tab === "search" && (
          <div className="space-y-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search messages..."
              className="w-full px-3 py-1.5 rounded-xl border border-[#DED7CC] bg-[#FAF7F2] focus:outline-none focus:border-[#C65D3A]"
            />
            {searchResults.map((m) => (
              <button
                key={m._id}
                type="button"
                onClick={() => onJumpToMessage?.(m._id)}
                className="w-full text-left p-2 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] hover:border-[#26364A]"
              >
                <span className="text-[10px] font-semibold text-[#C65D3A] block">
                  {m.sender?.name || "Student"}
                </span>
                <span className="line-clamp-2 text-[#242424]">{m.content}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default MediaGalleryDrawer;
