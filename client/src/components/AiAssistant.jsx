import { useState, useRef, useEffect } from "react";
import { Bot, X, Send, Sparkles } from "lucide-react";

const PRESET_QUESTIONS = [
  "How do I find compatible roommates?",
  "How do I verify my student status?",
  "What does the roommate match score mean?",
  "How can I host or join campus events?",
];

const FAQ_RESPONSES = {
  "How do I find compatible roommates?":
    "To find compatible roommates, head over to the Roommates tab on your dashboard! Filter candidates by sleep schedule, cleanliness, study habits, and budget. Check out their compatibility score (e.g. 95% match) based on your shared preferences.",
  "How do I verify my student status?":
    "Click 'Verify Student Account' in your Profile or Settings. Submit your university email (.edu) or student ID roll number. Once verified, you'll earn a blue verified badge on your profile!",
  "What does the roommate match score mean?":
    "The match score is calculated using our AI compatibility algorithm. It weighs your study habits, cleanliness, sleep schedule, lifestyle choices, and campus location to calculate a percentage score out of 100%.",
  "How can I host or join campus events?":
    "Navigate to the Events section on your Dashboard. Click 'Host Event' to create your own study group, sports meetup, or campus gathering, or click 'Join Event' on any upcoming event card!",
};

export const AiAssistant = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 1,
      sender: "bot",
      text: "Hi there! I'm your ClgJone AI Assistant. How can I help you find your stay, discover roommates, or connect with your college community today?",
    },
  ]);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = (textToSend) => {
    const query = textToSend || input;
    if (!query.trim()) return;

    const userMsg = { id: Date.now(), sender: "user", text: query };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput("");

    // Generate intelligent AI response
    setTimeout(() => {
      let botReply = FAQ_RESPONSES[query];
      if (!botReply) {
        const lower = query.toLowerCase();
        if (lower.includes("roommate") || lower.includes("match")) {
          botReply = FAQ_RESPONSES["How do I find compatible roommates?"];
        } else if (lower.includes("verify") || lower.includes("badge") || lower.includes("student")) {
          botReply = FAQ_RESPONSES["How do I verify my student status?"];
        } else if (lower.includes("event") || lower.includes("group")) {
          botReply = FAQ_RESPONSES["How can I host or join campus events?"];
        } else if (lower.includes("chat") || lower.includes("message")) {
          botReply = "You can chat 1-on-1 with potential roommates or join the Community Room chat from the Chats tab. Voice & video calling features have been removed to keep chats simple and secure.";
        } else {
          botReply = "Great question! You can explore the ClgJone platform by using the navigation tabs (Roommates, Events, Chats, and Profile). For specific inquiries, feel free to update your profile preferences or verify your student ID!";
        }
      }

      setMessages((prev) => [...prev, { id: Date.now() + 1, sender: "bot", text: botReply }]);
    }, 400);
  };

  return (
    <>
      {/* Floating Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full bg-gradient-to-r from-primary to-secondary text-primary-foreground shadow-2xl flex items-center justify-center hover:scale-105 transition-transform"
        aria-label="Toggle AI Assistant"
      >
        {isOpen ? <X className="w-6 h-6" /> : <Bot className="w-7 h-7 animate-bounce" />}
      </button>

      {/* Chat Window Popup */}
      {isOpen && (
        <div className="fixed bottom-24 right-6 z-40 w-96 max-w-[90vw] h-[480px] bg-surface-container-lowest border border-outline-variant/20 rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4">
          {/* Assistant Header */}
          <div className="px-5 py-4 bg-gradient-to-r from-primary/10 via-surface-container-high to-secondary/10 border-b border-outline-variant/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-sm">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-display font-bold text-sm text-on-surface flex items-center gap-1.5">
                  ClgJone AI Assistant <Sparkles className="w-3.5 h-3.5 text-primary" />
                </h4>
                <span className="text-[10px] text-green-500 font-medium flex items-center gap-1">
                  <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span> Online • Instant Answers
                </span>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-background/50 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-2 ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.sender === "bot" && (
                  <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-3.5 h-3.5" />
                  </div>
                )}
                <div
                  className={`max-w-[80%] px-3.5 py-2.5 rounded-2xl leading-relaxed ${
                    msg.sender === "user"
                      ? "bg-primary text-on-primary rounded-br-xs"
                      : "bg-surface-container-high text-on-surface rounded-bl-xs border border-outline-variant/10"
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Preset Prompts */}
          <div className="px-3 py-2 border-t border-outline-variant/10 bg-surface-container-low flex gap-1.5 overflow-x-auto scrollbar-none">
            {PRESET_QUESTIONS.map((q) => (
              <button
                key={q}
                onClick={() => handleSend(q)}
                className="px-2.5 py-1 rounded-full bg-surface-bright border border-outline-variant/20 text-[10px] font-medium text-on-surface-variant hover:border-primary hover:text-primary whitespace-nowrap transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <div className="p-3 bg-surface-container-lowest border-t border-outline-variant/10">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                placeholder="Ask about roommates, verification..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="flex-1 h-9 px-3 rounded-full bg-surface-container-low text-xs border border-outline-variant/20 focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center hover:scale-105 transition-transform shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
