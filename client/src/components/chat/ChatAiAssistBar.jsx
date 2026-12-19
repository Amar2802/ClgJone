import { useState } from "react";
import { Sparkles, X, Loader2, Check } from "lucide-react";
import { api } from "@/services/api";
import { useToast } from "@/hooks/useToast";

export const ChatAiAssistBar = ({
  isOpen,
  onClose,
  draftText,
  onApplyDraft,
  recentMessages = [],
  mode,
  peerId,
  communityId,
}) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [suggestions, setSuggestions] = useState([]);

  if (!isOpen) return null;

  const runAssist = async (action, extra = {}) => {
    setBusy(true);
    setResult("");
    setSuggestions([]);
    try {
      const res = await api.post("/api/ai/chat-assist", {
        action,
        text: draftText,
        messages: recentMessages.slice(-15).map((m) => ({
          senderName: m.sender?.name || m.senderName || "Student",
          content: m.content || "",
        })),
        ...(mode === "personal" && peerId ? { peerId } : {}),
        ...(mode === "community" && communityId ? { communityId } : {}),
        ...extra,
      });
      if (Array.isArray(res?.suggestions) && res.suggestions.length > 0) {
        setSuggestions(res.suggestions);
      } else if (res?.result) {
        setResult(res.result);
      }
    } catch (err) {
      toast({ title: "AI Assist unavailable", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-4 py-2.5 bg-[#FAF7F2] border-t border-[#DED7CC] space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[#26364A] font-semibold">
          <Sparkles className="w-3.5 h-3.5 text-[#C65D3A]" />
          <span>Flux AI Chat Assist</span>
          <span className="text-[10px] font-normal text-[#74706A]">
            (Only selected text is processed on click; nothing is sent automatically)
          </span>
        </div>
        <button type="button" onClick={onClose} className="p-1 text-[#74706A] hover:text-[#26364A]">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => runAssist("smart_replies")}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] font-medium"
        >
          Smart Replies
        </button>
        <button
          type="button"
          disabled={busy || !draftText?.trim()}
          onClick={() => runAssist("grammar_fix")}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] disabled:opacity-40 font-medium"
        >
          Fix Grammar
        </button>
        <button
          type="button"
          disabled={busy || !draftText?.trim()}
          onClick={() => runAssist("rewrite_tone", { tone: "polite" })}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] disabled:opacity-40 font-medium"
        >
          Polite Tone
        </button>
        <button
          type="button"
          disabled={busy || !draftText?.trim()}
          onClick={() => runAssist("rewrite_tone", { tone: "short and concise" })}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] disabled:opacity-40 font-medium"
        >
          Make Short
        </button>
        <button
          type="button"
          disabled={busy || !draftText?.trim()}
          onClick={() => runAssist("translate", { targetLanguage: "Hinglish" })}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] disabled:opacity-40 font-medium"
        >
          To Hinglish
        </button>
        <button
          type="button"
          disabled={busy || recentMessages.length === 0}
          onClick={() => runAssist("summarize_unread")}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] disabled:opacity-40 font-medium"
        >
          Summarize Chat
        </button>
        <button
          type="button"
          disabled={busy || recentMessages.length === 0}
          onClick={() => runAssist("extract_tasks")}
          className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] disabled:opacity-40 font-medium"
        >
          Extract Dates/Tasks
        </button>
        {mode === "personal" && peerId && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAssist("roommate_starters")}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] font-medium"
            >
              Icebreakers
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAssist("explain_compatibility")}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] font-medium"
            >
              Compatibility
            </button>
          </>
        )}
      </div>

      {busy && (
        <div className="flex items-center gap-1.5 text-[#74706A]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C65D3A]" />
          <span>Processing with Flux AI...</span>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onApplyDraft(s)}
              className="px-2.5 py-1 rounded-full bg-white border border-[#C65D3A]/40 hover:bg-[#C65D3A] hover:text-white text-[#26364A] transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {result && (
        <div className="p-2.5 rounded-xl bg-white border border-[#DED7CC] space-y-1.5">
          <p className="whitespace-pre-wrap text-[#242424]">{result}</p>
          <button
            type="button"
            onClick={() => onApplyDraft(result)}
            className="px-2.5 py-1 rounded-lg bg-[#26364A] text-white text-[11px] font-medium inline-flex items-center gap-1"
          >
            <Check className="w-3 h-3" />
            <span>Use in message box</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ChatAiAssistBar;
