import { useState, useRef, useEffect, useCallback } from "react";
import {
  Sparkles,
  X,
  Send,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Plus,
  History,
  Pin,
  Trash2,
  Pencil,
  Check,
  Copy,
  RotateCcw,
  Square,
  Paperclip,
  FileText,
  ThumbsUp,
  ThumbsDown,
  ArrowDown,
  Search,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { auth } from "@/config/firebase";
import { MiniMarkdown } from "@/utils/miniMarkdown";
import { RoommateRecommendationCard } from "@/components/flux/RoommateRecommendationCard";
import { useToast } from "@/hooks/useToast";

const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const SUGGESTED_QUESTIONS = [
  "Find my most compatible roommates",
  "Explore upcoming college events",
  "Discover communities for my interests",
  "Help me prepare for placements",
  "Create my study timetable",
  "Summarize my academic notes",
];

const STYLE_OPTIONS = [
  { id: "detailed", label: "Detailed" },
  { id: "quick", label: "Quick" },
  { id: "exam", label: "Exam Prep" },
  { id: "hinglish", label: "Hinglish" },
  { id: "step_by_step", label: "Step-by-Step" },
];

const NEEDS_LOCATION = /\b(near me|nearby|around me|close to me|my location)\b/i;

const getBrowserLocation = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 10 * 60 * 1000 }
    );
  });

const getAuthBearer = async () => {
  if (auth?.currentUser) {
    try {
      const t = await auth.currentUser.getIdToken();
      if (t) return t;
    } catch {
      // fallback
    }
  }
  return localStorage.getItem("token") || "";
};

const buildWelcomeMessage = (user) => {
  const firstName = user?.name?.split(" ")[0] || "there";
  return {
    id: "welcome-1",
    sender: "flux",
    text: `Hi **${firstName}**! I'm **Flux AI**, your ClgJone campus companion. Ask me about compatible roommates, campus events, communities, AKTU notes, study plans, or upload a PDF to summarize and quiz yourself.`,
  };
};

export const AiAssistant = () => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [style, setStyle] = useState("detailed");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState(() => [buildWelcomeMessage(user)]);
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [convSearch, setConvSearch] = useState("");
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState("");
  const [documents, setDocuments] = useState([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [editingPromptId, setEditingPromptId] = useState(null);
  const [editingPromptText, setEditingPromptText] = useState("");
  const [confirmedActions, setConfirmedActions] = useState(() => new Set());

  const messagesEndRef = useRef(null);
  const chatContainerRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === "welcome-1" ? [buildWelcomeMessage(user)] : prev
    );
  }, [user]);

  const scrollToBottom = useCallback((behavior = "smooth") => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  }, []);

  const loadConversations = useCallback(async (q = "") => {
    if (!user) return;
    try {
      const res = await api.get(`/api/ai/conversations${q ? `?q=${encodeURIComponent(q)}` : ""}`);
      setConversations(res?.conversations || []);
    } catch {
      // non-fatal
    }
  }, [user]);

  const loadDocuments = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get("/api/ai/documents");
      setDocuments(res?.documents || []);
    } catch {
      // non-fatal
    }
  }, [user]);

  useEffect(() => {
    if (isOpen && user) {
      loadConversations();
      loadDocuments();
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, user, loadConversations, loadDocuments]);

  useEffect(() => {
    if (isOpen && !showScrollBottom) {
      scrollToBottom("smooth");
    }
  }, [isOpen, messages, isStreaming, showScrollBottom, scrollToBottom]);

  // Auto-resize textarea
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  const handleChatScroll = () => {
    const el = chatContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  };

  const startNewChat = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveConvId(null);
    setMessages([buildWelcomeMessage(user)]);
    setShowSuggestions(true);
    setShowDrawer(false);
  };

  const openConversation = async (conv) => {
    try {
      const res = await api.get(`/api/ai/conversations/${conv._id}/messages`);
      const loaded = (res?.messages || []).map((m) => ({
        id: m._id,
        serverId: m._id,
        sender: m.role === "user" ? "user" : "flux",
        text: m.text,
        roommateCards: m.roommateCards || [],
        pendingActions: m.pendingActions || [],
        sources: m.sources || [],
        followUps: m.followUps || [],
        feedback: m.feedback || null,
      }));
      setActiveConvId(conv._id);
      setMessages(loaded.length ? loaded : [buildWelcomeMessage(user)]);
      setShowSuggestions(loaded.length === 0);
      setShowDrawer(false);
    } catch (err) {
      toast({ title: "Could not load conversation", description: err.message, variant: "destructive" });
    }
  };

  const handleDeleteConversation = async (convId, e) => {
    e.stopPropagation();
    try {
      await api.delete(`/api/ai/conversations/${convId}`);
      setConversations((prev) => prev.filter((c) => c._id !== convId));
      if (activeConvId === convId) startNewChat();
    } catch (err) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    }
  };

  const handleTogglePin = async (conv, e) => {
    e.stopPropagation();
    try {
      const res = await api.patch(`/api/ai/conversations/${conv._id}`, { pinned: !conv.pinned });
      if (res?.conversation) {
        loadConversations(convSearch);
      }
    } catch {
      // ignore
    }
  };

  const handleRenameSubmit = async (convId) => {
    if (!renameText.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await api.patch(`/api/ai/conversations/${convId}`, { title: renameText.trim() });
      setRenamingId(null);
      loadConversations(convSearch);
    } catch {
      setRenamingId(null);
    }
  };

  const handlePdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      toast({ title: "PDF only", description: "Please select a PDF document.", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Maximum PDF size is 10MB.", variant: "destructive" });
      return;
    }

    setUploadingDoc(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read file"));
        reader.readAsDataURL(file);
      });
      const res = await api.post("/api/ai/documents", { fileName: file.name, base64 });
      if (res?.document) {
        setDocuments((prev) => [res.document, ...prev]);
        setShowDocs(true);
        toast({ title: "PDF indexed for Flux AI", description: `${file.name} is ready for Q&A.` });
      }
    } catch (err) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDocument = async (docId) => {
    try {
      await api.delete(`/api/ai/documents/${docId}`);
      setDocuments((prev) => prev.filter((d) => d._id !== docId));
      toast({ title: "Document removed" });
    } catch (err) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    }
  };

  const stopGeneration = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
  };

  const sendMessageList = async (historyToSend) => {
    if (isStreaming) return;
    setIsStreaming(true);
    setShowSuggestions(false);

    let convId = activeConvId;
    if (!convId && user) {
      try {
        const firstUserText = historyToSend.find((m) => m.sender === "user")?.text || "New Chat";
        const created = await api.post("/api/ai/conversations", { title: firstUserText.slice(0, 55) });
        convId = created?.conversation?._id || null;
        if (convId) {
          setActiveConvId(convId);
          loadConversations(convSearch);
        }
      } catch {
        // continue without persistence if creation fails
      }
    }

    const fluxMsgId = `flux-${Date.now()}`;
    setMessages((prev) => [...prev, { id: fluxMsgId, sender: "flux", text: "", streaming: true }]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const lastQuery = historyToSend[historyToSend.length - 1]?.text || "";
      const location = NEEDS_LOCATION.test(lastQuery) ? await getBrowserLocation() : null;
      const token = await getAuthBearer();

      const payload = {
        messages: historyToSend
          .filter((m) => !String(m.id).startsWith("welcome"))
          .map((m) => ({ role: m.sender === "user" ? "user" : "model", text: m.text })),
        style,
        language: style === "hinglish" ? "hinglish" : "en",
        conversationId: convId,
        useDocuments: documents.length > 0,
        ...(location ? { location } : {}),
      };

      const res = await fetch(`${BASE_URL}/api/ai/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `Error ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const eventLine = rawEvent.split("\n").find((l) => l.startsWith("event:"));
          const dataLine = rawEvent.split("\n").find((l) => l.startsWith("data:"));
          if (!dataLine) continue;
          const eventName = eventLine ? eventLine.slice(6).trim() : "message";
          let data = {};
          try {
            data = JSON.parse(dataLine.slice(5).trim());
          } catch {
            continue;
          }

          if (eventName === "chunk" && data.text) {
            streamedText += data.text;
            const snapshot = streamedText;
            setMessages((prev) =>
              prev.map((m) => (m.id === fluxMsgId ? { ...m, text: snapshot } : m))
            );
          } else if (eventName === "done") {
            const finalText = data.reply || streamedText;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === fluxMsgId
                  ? {
                      ...m,
                      serverId: data.messageId || null,
                      text: finalText,
                      streaming: false,
                      roommateCards: data.roommateCards || [],
                      pendingActions: data.pendingActions || [],
                      sources: data.sources || [],
                      followUps: data.followUps || [],
                    }
                  : m
              )
            );
            loadConversations(convSearch);
          } else if (eventName === "error") {
            throw new Error(data.message || "Flux AI failed");
          }
        }
      }
    } catch (err) {
      if (err.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === fluxMsgId ? { ...m, streaming: false, text: m.text || "_Generation stopped._" } : m
          )
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === fluxMsgId
              ? {
                  ...m,
                  streaming: false,
                  text: err.message || "Sorry, I couldn't reach Flux AI right now. Please try again.",
                }
              : m
          )
        );
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const handleSend = (textToSend) => {
    const query = (textToSend || input).trim();
    if (!query || isStreaming) return;
    const userMsg = { id: `user-${Date.now()}`, sender: "user", text: query };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    sendMessageList(nextHistory);
  };

  const handleRegenerate = (fluxMsgIndex) => {
    if (isStreaming) return;
    const slice = messages.slice(0, fluxMsgIndex);
    setMessages(slice);
    sendMessageList(slice);
  };

  const handleEditPromptSave = (msgIndex) => {
    const trimmed = editingPromptText.trim();
    if (!trimmed || isStreaming) return;
    const updated = messages.slice(0, msgIndex + 1).map((m, idx) =>
      idx === msgIndex ? { ...m, text: trimmed } : m
    );
    setEditingPromptId(null);
    setMessages(updated);
    sendMessageList(updated);
  };

  const handleFeedback = async (msg, rating) => {
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: rating } : m)));
    if (msg.serverId) {
      try {
        await api.post(`/api/ai/messages/${msg.serverId}/feedback`, { rating });
      } catch {
        // ignore
      }
    }
  };

  const handleConfirmAction = async (action) => {
    const key = `${action.actionType}:${action.targetId}`;
    try {
      const res = await api.post("/api/ai/confirm-action", {
        actionType: action.actionType,
        targetId: action.targetId,
      });
      setConfirmedActions((prev) => new Set([...prev, key]));
      toast({ title: res?.message || "Action completed" });
    } catch (err) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    }
  };

  const handleCopyMessage = async (msg) => {
    try {
      await navigator.clipboard.writeText(msg.text || "");
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-50 h-14 w-14 rounded-full bg-[#26364A] text-white shadow-xl hover:bg-[#1e2c3d] flex items-center justify-center hover:scale-105 active:scale-95 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#C65D3A] focus:ring-offset-2"
        aria-label={isOpen ? "Close Flux AI assistant" : "Open Flux AI assistant"}
        title="Flux AI — Campus Companion"
      >
        {isOpen ? (
          <X className="w-6 h-6" />
        ) : (
          <div className="relative">
            <Sparkles className="w-6 h-6 text-[#D6A84F]" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#66856A] rounded-full border-2 border-[#26364A]" />
          </div>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Flux AI Chat"
          className="fixed bottom-24 right-3 sm:right-6 z-50 w-[420px] max-w-[calc(100vw-24px)] h-[600px] max-h-[calc(100vh-120px)] bg-[#FAF7F2] border border-[#DED7CC] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-white border-b border-[#DED7CC] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setShowDrawer((v) => !v)}
                className="p-1.5 rounded-xl hover:bg-[#F1EAE0] text-[#26364A] transition-colors"
                title="Conversation history"
                aria-label="Toggle conversation history"
              >
                <History className="w-4 h-4" />
              </button>
              <div className="w-8 h-8 rounded-xl bg-[#26364A] text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#D6A84F]" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-[#26364A] leading-tight truncate">
                  Flux AI
                </h3>
                <span className="text-[10px] font-medium text-[#74706A] block truncate">
                  Campus & Study Companion
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={startNewChat}
                className="p-1.5 rounded-xl hover:bg-[#F1EAE0] text-[#26364A] transition-colors"
                title="New chat"
                aria-label="Start new chat"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-xl hover:bg-[#F1EAE0] text-[#74706A] hover:text-[#26364A] transition-colors"
                aria-label="Close Flux AI"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Style Selector & Document Pill Bar */}
          <div className="px-3 py-1.5 bg-[#FAF7F2] border-b border-[#DED7CC] flex items-center justify-between gap-2 overflow-x-auto shrink-0">
            <div className="flex items-center gap-1">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStyle(opt.id)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-medium whitespace-nowrap transition-colors ${
                    style === opt.id
                      ? "bg-[#26364A] text-white"
                      : "bg-white border border-[#DED7CC] text-[#74706A] hover:text-[#26364A]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {documents.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDocs((v) => !v)}
                className="px-2 py-0.5 rounded-lg bg-[#C65D3A]/10 text-[#C65D3A] text-[10px] font-semibold flex items-center gap-1 shrink-0"
              >
                <FileText className="w-3 h-3" />
                <span>{documents.length} PDF</span>
              </button>
            )}
          </div>

          {/* History Drawer */}
          {showDrawer && (
            <div className="bg-white border-b border-[#DED7CC] p-3 max-h-60 overflow-y-auto space-y-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#74706A] absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => {
                    setConvSearch(e.target.value);
                    loadConversations(e.target.value);
                  }}
                  placeholder="Search conversations..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF7F2] border border-[#DED7CC] rounded-xl focus:outline-none focus:border-[#C65D3A]"
                />
              </div>
              {conversations.length === 0 ? (
                <p className="text-[11px] text-[#74706A] text-center py-2">No saved conversations yet.</p>
              ) : (
                <div className="space-y-1">
                  {conversations.map((c) => (
                    <div
                      key={c._id}
                      onClick={() => openConversation(c)}
                      className={`p-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer text-xs ${
                        activeConvId === c._id ? "bg-[#F1EAE0]" : "hover:bg-[#FAF7F2]"
                      }`}
                    >
                      {renamingId === c._id ? (
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.key === "Enter" && handleRenameSubmit(c._id)}
                          onBlur={() => handleRenameSubmit(c._id)}
                          autoFocus
                          className="flex-1 px-2 py-0.5 text-xs border border-[#C65D3A] rounded bg-white"
                        />
                      ) : (
                        <span className="truncate font-medium text-[#26364A] flex-1">{c.title}</span>
                      )}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleTogglePin(c, e)}
                          className={`p-1 rounded hover:bg-white ${c.pinned ? "text-[#C65D3A]" : "text-[#74706A]"}`}
                          title="Pin conversation"
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingId(c._id);
                            setRenameText(c.title || "");
                          }}
                          className="p-1 rounded hover:bg-white text-[#74706A]"
                          title="Rename"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteConversation(c._id, e)}
                          className="p-1 rounded hover:bg-white text-[#B94A48]"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Uploaded Documents Panel */}
          {showDocs && documents.length > 0 && (
            <div className="bg-white border-b border-[#DED7CC] p-2.5 space-y-1.5 max-h-40 overflow-y-auto shrink-0">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#26364A]">
                <span>Indexed PDFs (Private to you)</span>
                <button type="button" onClick={() => setShowDocs(false)} className="text-[#74706A]">
                  Hide
                </button>
              </div>
              {documents.map((docItem) => (
                <div
                  key={docItem._id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CC] text-[11px]"
                >
                  <span className="truncate font-medium text-[#26364A] flex-1">
                    {docItem.fileName} ({docItem.pageCount}p)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSend(`Summarize "${docItem.fileName}" with key definitions and important questions`)}
                    className="text-[#C65D3A] hover:underline shrink-0"
                  >
                    Summarize
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteDocument(docItem._id)}
                    className="text-[#B94A48] p-0.5"
                    title="Delete PDF"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Messages Area */}
          <div
            ref={chatContainerRef}
            onScroll={handleChatScroll}
            className="relative flex-1 min-h-0 p-4 overflow-y-auto overflow-x-hidden space-y-3.5 text-xs text-[#242424]"
          >
            {messages.map((msg, idx) => (
              <div key={msg.id} className="space-y-1.5">
                <div className={`flex gap-2 items-end ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
                  {msg.sender === "flux" && (
                    <div className="w-6 h-6 rounded-full bg-[#26364A] text-white flex items-center justify-center shrink-0 mb-1">
                      <Sparkles className="w-3 h-3 text-[#D6A84F]" />
                    </div>
                  )}

                  <div
                    className={`px-3.5 py-2.5 rounded-2xl leading-relaxed ${
                      msg.sender === "user"
                        ? "bg-[#C65D3A] text-white rounded-br-xs max-w-[82%] shadow-xs"
                        : "bg-white text-[#242424] border border-[#DED7CC] rounded-bl-xs max-w-[88%] shadow-xs"
                    }`}
                  >
                    {msg.sender === "user" && editingPromptId === msg.id ? (
                      <div className="space-y-1.5">
                        <textarea
                          value={editingPromptText}
                          onChange={(e) => setEditingPromptText(e.target.value)}
                          className="w-full p-1.5 rounded bg-white text-[#242424] text-xs"
                          rows={2}
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingPromptId(null)}
                            className="px-2 py-0.5 rounded bg-white/20 text-[10px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditPromptSave(idx)}
                            className="px-2 py-0.5 rounded bg-[#26364A] text-white text-[10px]"
                          >
                            Resend
                          </button>
                        </div>
                      </div>
                    ) : msg.sender === "flux" ? (
                      msg.text ? (
                        <MiniMarkdown text={msg.text} />
                      ) : (
                        <span className="flex items-center gap-1.5 text-[#74706A]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C65D3A]" />
                          <span>Flux AI is thinking...</span>
                        </span>
                      )
                    ) : (
                      <span className="whitespace-pre-wrap">{msg.text}</span>
                    )}

                    {/* Roommate Cards */}
                    {Array.isArray(msg.roommateCards) && msg.roommateCards.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {msg.roommateCards.map((card) => (
                          <RoommateRecommendationCard
                            key={card.uid}
                            card={card}
                            onCloseAssistant={() => setIsOpen(false)}
                          />
                        ))}
                      </div>
                    )}

                    {/* Pending Action Confirmations */}
                    {Array.isArray(msg.pendingActions) && msg.pendingActions.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {msg.pendingActions.map((act) => {
                          const key = `${act.actionType}:${act.targetId}`;
                          const done = confirmedActions.has(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={done}
                              onClick={() => handleConfirmAction(act)}
                              className="w-full py-1.5 px-2.5 rounded-xl bg-[#26364A] hover:bg-[#1e2c3d] disabled:bg-[#66856A] text-white text-[11px] font-medium flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{done ? "Confirmed" : `Confirm: ${act.label}`}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Document Source References */}
                    {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t border-[#DED7CC] flex flex-wrap gap-1">
                        {msg.sources.map((s, i) => (
                          <span
                            key={i}
                            className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CC] text-[10px] text-[#74706A]"
                          >
                            {s.fileName} (p.{s.pageNumber})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Message Action Row */}
                {!msg.streaming && !String(msg.id).startsWith("welcome") && (
                  <div
                    className={`flex items-center gap-2 px-8 text-[10px] text-[#74706A] ${
                      msg.sender === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {msg.sender === "user" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPromptId(msg.id);
                          setEditingPromptText(msg.text);
                        }}
                        className="hover:text-[#26364A] flex items-center gap-0.5"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                        <span>Edit</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          className="hover:text-[#26364A] flex items-center gap-0.5"
                        >
                          {copiedId === msg.id ? <Check className="w-2.5 h-2.5 text-[#66856A]" /> : <Copy className="w-2.5 h-2.5" />}
                          <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerate(idx)}
                          className="hover:text-[#26364A] flex items-center gap-0.5"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>Regenerate</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(msg, "up")}
                          className={`hover:text-[#66856A] ${msg.feedback === "up" ? "text-[#66856A]" : ""}`}
                          aria-label="Helpful"
                        >
                          <ThumbsUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(msg, "down")}
                          className={`hover:text-[#B94A48] ${msg.feedback === "down" ? "text-[#B94A48]" : ""}`}
                          aria-label="Not helpful"
                        >
                          <ThumbsDown className="w-2.5 h-2.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* Context-aware Follow-ups on the last Flux message */}
                {msg.sender === "flux" &&
                  idx === messages.length - 1 &&
                  !msg.streaming &&
                  Array.isArray(msg.followUps) &&
                  msg.followUps.length > 0 && (
                    <div className="pl-8 flex flex-wrap gap-1.5 pt-1">
                      {msg.followUps.map((f, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleSend(f)}
                          className="px-2.5 py-1 rounded-full bg-white border border-[#DED7CC] hover:border-[#C65D3A] text-[11px] text-[#26364A] transition-colors"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {/* Vertical Suggested Questions */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2 px-0.5">
                <span className="text-[11px] font-semibold text-[#74706A] flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#C65D3A]" />
                  Suggested Questions
                </span>
                <button
                  type="button"
                  onClick={() => setShowSuggestions(!showSuggestions)}
                  className="text-[11px] font-medium text-[#C65D3A] hover:text-[#A94A2D] flex items-center gap-0.5"
                >
                  {showSuggestions ? (
                    <>
                      <span>Hide</span> <ChevronUp className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      <span>Show</span> <ChevronDown className="w-3 h-3" />
                    </>
                  )}
                </button>
              </div>

              {showSuggestions && (
                <div className="space-y-1.5">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(q)}
                      disabled={isStreaming}
                      className="w-full text-left px-3 py-2 rounded-xl bg-white border border-[#DED7CC] hover:border-[#C65D3A] hover:bg-[#FAF7F2] text-xs font-medium text-[#26364A] transition-colors flex items-center justify-between gap-2"
                    >
                      <span>{q}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div ref={messagesEndRef} />
          </div>

          {/* Scroll to bottom button */}
          {showScrollBottom && (
            <button
              type="button"
              onClick={() => {
                setShowScrollBottom(false);
                scrollToBottom("smooth");
              }}
              className="absolute bottom-20 right-5 p-2 rounded-full bg-white border border-[#DED7CC] shadow-md text-[#26364A] hover:bg-[#F1EAE0]"
              aria-label="Scroll to bottom"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
          )}

          {/* Input Bar */}
          <div className="p-3 bg-white border-t border-[#DED7CC] shrink-0">
            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={handlePdfUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingDoc}
                className="p-2 rounded-xl border border-[#DED7CC] hover:bg-[#FAF7F2] text-[#26364A] transition-colors shrink-0"
                title="Upload PDF notes for Q&A"
                aria-label="Upload PDF document"
              >
                {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin text-[#C65D3A]" /> : <Paperclip className="w-4 h-4" />}
              </button>

              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask Flux AI anything..."
                className="flex-1 resize-none px-3 py-2 text-xs bg-[#FAF7F2] border border-[#DED7CC] rounded-xl focus:outline-none focus:border-[#C65D3A] max-h-[120px]"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={stopGeneration}
                  className="p-2 rounded-xl bg-[#B94A48] hover:bg-[#9c3c3a] text-white transition-colors shrink-0"
                  title="Stop generation"
                  aria-label="Stop generation"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={!input.trim()}
                  className="p-2 rounded-xl bg-[#C65D3A] hover:bg-[#A94A2D] disabled:opacity-40 text-white transition-colors shrink-0"
                  title="Send message"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AiAssistant;
