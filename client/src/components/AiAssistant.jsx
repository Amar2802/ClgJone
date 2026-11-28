import { useState, useRef, useEffect } from "react";
import { Sparkles, X, Send, ChevronDown, ChevronUp, HelpCircle } from "lucide-react";
import { api } from "@/services/api";
import { MiniMarkdown } from "@/utils/miniMarkdown";

const SUGGESTED_QUESTIONS = [
  "Find hostels and PGs near me",
  "AKTU notes for KCS501 (DBMS)",
  "Give me a roadmap to become a full stack developer",
  "Any online hackathons I can join this month?",
  "Official docs for React",
];

// Questions that need the student's location (only then do we ask the browser for it)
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

const FLUX_KNOWLEDGE_BASE = {
  "How can I find a compatible roommate?":
    "To find compatible roommates, head over to the Roommates tab! You can filter peers by sleep schedule (Early Bird, Night Owl, Flexible), cleanliness habits, and budget range. Every candidate card displays a compatibility score calculated from your shared lifestyle preferences. Tap Connect to send an invitation or Message to chat directly.",
  "How do I connect with other students?":
    "Browse student profiles in the Discover or Roommates sections. When you find someone you'd like to team up with, click Connect. Once they accept your request, they will appear in your Connections tab on the Dashboard and you can exchange direct messages anytime!",
  "How can I discover campus clubs?":
    "Visit the Communities tab from your navigation bar! You'll find student-led hubs categorized into Coding & Tech, Sports & Fitness, Music & Performing Arts, Gaming, and Entrepreneurship. Click Join Hub to join discussions and organize campus activities.",
  "How do I find upcoming campus events?":
    "Navigate to the Events section on your Dashboard! You can view upcoming campus study groups, hackathons, and social meetups organized by students at your college. You can also click Create Event to host your own!",
  "How do I verify my student status?":
    "Go to your Profile and click Verify Student Account. Submit your college email (.edu / institutional) or student ID roll number. Once verified, you will earn a green verified shield badge on your profile, boosting trust and roommate matching priority.",
};

export const AiAssistant = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "welcome-1",
      sender: "flux",
      text: "Hi! I'm **Flux AI**, your campus companion. I can find **hostels & PGs near you**, **AKTU notes** by subject code, **roadmaps**, **official docs** and **live college events** - or help with studies and how ClgJone works. What do you need?",
    },
  ]);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef(null);
  const chatContainerRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll only when user is already near bottom or on new user send
  const scrollToBottom = (behavior = "smooth") => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom("auto");
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom("smooth");
    }
  }, [isOpen, messages, isTyping, showSuggestions]);

  const cannedReply = (query) => {
    const lower = query.toLowerCase();
    if (lower.includes("roommate") || lower.includes("flatmate")) return FLUX_KNOWLEDGE_BASE["How can I find a compatible roommate?"];
    if (lower.includes("connect") || lower.includes("friend")) return FLUX_KNOWLEDGE_BASE["How do I connect with other students?"];
    if (lower.includes("club") || lower.includes("communit")) return FLUX_KNOWLEDGE_BASE["How can I discover campus clubs?"];
    if (lower.includes("event") || lower.includes("hackathon")) return FLUX_KNOWLEDGE_BASE["How do I find upcoming campus events?"];
    if (lower.includes("verify") || lower.includes("badge")) return FLUX_KNOWLEDGE_BASE["How do I verify my student status?"];
    return null;
  };

  const handleSend = async (textToSend) => {
    const query = (textToSend || input).trim();
    if (!query || isTyping) return;

    const userMsg = { id: `user-${Date.now()}`, sender: "user", text: query };
    const history = [...messages, userMsg];
    setMessages(history);
    setInput("");
    setIsTyping(true);
    setShowSuggestions(false);

    let reply;
    try {
      // Location only when the question needs it (e.g. "hostels near me")
      const location = NEEDS_LOCATION.test(query) ? await getBrowserLocation() : null;
      const res = await api.post("/api/ai/chat", {
        messages: history
          .filter((m) => !m.id.startsWith("welcome"))
          .map((m) => ({ role: m.sender === "user" ? "user" : "model", text: m.text })),
        ...(location ? { location } : {}),
      });
      reply = res?.reply;
    } catch (err) {
      reply =
        cannedReply(query) ||
        (err.status === 429 || err.status === 503
          ? err.message
          : "Sorry, I couldn't reach Flux right now. Please try again in a moment.");
    }

    setMessages((prev) => [...prev, { id: `flux-${Date.now()}`, sender: "flux", text: reply || "Sorry, I didn't get that." }]);
    setIsTyping(false);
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
        className="fixed bottom-6 right-6 z-50 h-14 w-14 rounded-full bg-gradient-to-br from-[#C65D3A] via-[#B85332] to-[#26364A] text-white shadow-xl hover:shadow-2xl flex items-center justify-center hover:scale-105 active:scale-95 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#C65D3A] focus:ring-offset-2"
        aria-label={isOpen ? "Close Flux AI assistant" : "Open Flux AI assistant"}
        title="Flux AI — Campus Companion"
      >
        {isOpen ? (
          <X className="w-6 h-6 transition-transform duration-200" />
        ) : (
          <div className="relative">
            <Sparkles className="w-6 h-6 text-white" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-[#26364A]"></span>
          </div>
        )}
      </button>

      {/* Chat Window Container */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Flux AI Chat"
          className="fixed bottom-24 right-4 sm:right-6 z-50 w-[380px] max-w-[calc(100vw-32px)] h-[540px] max-h-[calc(100vh-140px)] bg-[#FAF7F2] border border-[#DED7CC] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-200"
          style={{ boxSizing: "border-box" }}
        >
          {/* Header */}
          <div className="px-5 py-3.5 bg-white border-b border-[#DED7CC] flex items-center justify-between shrink-0 shadow-2xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#C65D3A] to-[#26364A] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Sparkles className="w-4 h-4 text-[#FAF7F2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-display font-bold text-sm text-[#26364A] leading-tight truncate">
                    Flux AI
                  </h3>
                  <span className="px-1.5 py-0.2 rounded-md bg-[#C65D3A]/10 text-[#C65D3A] text-[9px] font-bold uppercase tracking-wider">
                    Beta
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-[#66856A] animate-pulse"></span>
                  <span className="text-[11px] font-medium text-[#74706A] truncate">
                    Your Campus Companion
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-xl hover:bg-[#F1EAE0] text-[#74706A] hover:text-[#26364A] transition-colors focus:outline-none focus:ring-1 focus:ring-[#C65D3A]"
              aria-label="Close Flux AI"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Conversation Area (Scrollable Messages + Suggestions) */}
          <div
            ref={chatContainerRef}
            className="flex-1 min-h-0 p-4 overflow-y-auto overflow-x-hidden space-y-3.5 text-xs text-[#242424]"
          >
            {/* Message History */}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2.5 items-end ${
                  msg.sender === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {msg.sender === "flux" && (
                  <div className="w-6 h-6 rounded-full bg-[#26364A] text-white flex items-center justify-center shrink-0 mb-1">
                    <Sparkles className="w-3 h-3 text-[#D6A84F]" />
                  </div>
                )}
                <div
                  className={`px-4 py-2.5 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                    msg.sender === "user"
                      ? "bg-[#C65D3A] text-white rounded-br-xs max-w-[82%] shadow-xs"
                      : "bg-white text-[#242424] border border-[#DED7CC] rounded-bl-xs max-w-[85%] shadow-xs"
                  }`}
                >
                  {msg.sender === "flux" ? <MiniMarkdown text={msg.text} /> : msg.text}
                </div>
              </div>
            ))}

            {/* Typing Indicator */}
            {isTyping && (
              <div className="flex gap-2.5 items-end justify-start">
                <div className="w-6 h-6 rounded-full bg-[#26364A] text-white flex items-center justify-center shrink-0 mb-1">
                  <Sparkles className="w-3 h-3 text-[#D6A84F]" />
                </div>
                <div className="bg-white text-[#74706A] border border-[#DED7CC] px-4 py-2.5 rounded-2xl rounded-bl-xs shadow-xs text-xs flex items-center gap-2">
                  <span className="flex gap-1 items-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C65D3A] animate-bounce" style={{ animationDelay: "0ms" }}></span>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C65D3A] animate-bounce" style={{ animationDelay: "150ms" }}></span>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C65D3A] animate-bounce" style={{ animationDelay: "300ms" }}></span>
                  </span>
                  <span className="text-[11px] font-medium text-[#74706A]">Flux AI is typing...</span>
                </div>
              </div>
            )}

            {/* Vertical Suggested Questions Section */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2 px-0.5">
                <span className="text-[11px] font-semibold text-[#74706A] flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#C65D3A]" />
                  Suggested Questions
                </span>
                <button
                  type="button"
                  onClick={() => setShowSuggestions(!showSuggestions)}
                  className="text-[11px] font-medium text-[#C65D3A] hover:text-[#A94A2D] flex items-center gap-0.5 focus:outline-none cursor-pointer"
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
                <div className="flex flex-col gap-2">
                  {SUGGESTED_QUESTIONS.map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={isTyping}
                      onClick={() => handleSend(question)}
                      className="w-full text-left p-3 rounded-xl bg-white hover:bg-[#F1EAE0] border border-[#DED7CC] hover:border-[#C65D3A]/40 text-[#26364A] hover:text-[#C65D3A] transition-all duration-150 shadow-2xs group focus:outline-none focus:ring-1 focus:ring-[#C65D3A] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium leading-snug break-words">
                          {question}
                        </span>
                        <span className="text-[#C65D3A] opacity-0 group-hover:opacity-100 transition-opacity text-xs font-bold shrink-0">
                          →
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div ref={messagesEndRef} />
          </div>

          {/* Input Box Area */}
          <div className="p-3 bg-white border-t border-[#DED7CC] shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                placeholder="Ask Flux AI anything..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isTyping}
                className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF7F2] text-xs text-[#242424] placeholder-[#74706A] border border-[#DED7CC] focus:outline-none focus:ring-2 focus:ring-[#C65D3A] focus:border-transparent transition-all disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!input.trim() || isTyping}
                className="w-10 h-10 rounded-xl bg-[#C65D3A] hover:bg-[#A94A2D] text-white flex items-center justify-center shrink-0 shadow-xs hover:scale-105 active:scale-95 transition-all duration-150 disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
                aria-label="Send message to Flux AI"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
            <p className="mt-1.5 text-[10px] text-[#74706A] text-center">
              Powered by Google Gemini (free tier) - don't share passwords or private details.
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default AiAssistant;
