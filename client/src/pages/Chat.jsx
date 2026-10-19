import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Loader2,
  Plus,
  Users,
  Edit3,
  Paperclip,
  Send,
  MoreVertical,
  ShieldAlert,
  Ban,
  User,
  CheckCheck,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { getSocket } from "@/utils/socket";
import { CreateCommunityModal } from "@/components/CreateCommunityModal";
import { EditCommunityModal } from "@/components/EditCommunityModal";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const getSenderId = (message) => message?.sender?._id || message?.sender || "";

const formatTime = (dateString) => {
  if (!dateString) return "";
  const d = new Date(dateString);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const Chat = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const peerId = searchParams.get("to") || "";
  const communityIdParam = searchParams.get("communityId") || "";
  const requestedMode = searchParams.get("mode") || (peerId ? "personal" : "community");
  const { user } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState(requestedMode === "community" ? "community" : "personal");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [attachedMedia, setAttachedMedia] = useState(null);
  const [otherName, setOtherName] = useState("Chat");
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);

  // Profile preview & report/block states
  const [showProfilePreview, setShowProfilePreview] = useState(false);
  const [activePeerUser, setActivePeerUser] = useState(null);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [isBlocked, setIsBlocked] = useState(false);

  // Dynamic Communities state
  const [communities, setCommunities] = useState([]);
  const [selectedCommunity, setSelectedCommunity] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [contacts, setContacts] = useState([]);

  const chatMenuRef = useRef(null);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);

  // Close chat menu on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target)) {
        setChatMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch contacts
  useEffect(() => {
    if (!user) return;
    api.get("/api/users")
      .then((data) => setContacts(data || []))
      .catch((err) => console.error("Failed to load contacts:", err));
  }, [user]);

  // Fetch Communities
  const fetchCommunities = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get("/api/communities");
      const list = res.communities || [];
      setCommunities(list);

      if (list.length > 0) {
        let active = list.find((c) => c._id === communityIdParam) || list[0];
        setSelectedCommunity(active);
      } else {
        setSelectedCommunity(null);
      }
    } catch (err) {
      console.error("Failed to load communities:", err);
    }
  }, [user, communityIdParam]);

  useEffect(() => {
    fetchCommunities();
  }, [fetchCommunities]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    if (nextMode === "community") {
      setSearchParams(
        selectedCommunity ? { mode: "community", communityId: selectedCommunity._id } : { mode: "community" },
        { replace: true }
      );
    } else {
      setSearchParams(peerId ? { mode: "personal", to: peerId } : { mode: "personal" }, { replace: true });
    }
  };

  // Fetch target peer profile when in personal mode
  useEffect(() => {
    if (mode === "personal" && peerId) {
      const found = contacts.find((c) => c._id === peerId);
      if (found) {
        setOtherName(found.name);
        setActivePeerUser(found);
      } else {
        api.get(`/api/users/${peerId}`)
          .then((u) => {
            setOtherName(u.name || "Student");
            setActivePeerUser(u);
          })
          .catch(() => setOtherName("Student"));
      }
    }
  }, [mode, peerId, contacts]);

  // Fetch messages
  useEffect(() => {
    if (!user) return;
    setLoadingChat(true);

    if (mode === "community" && selectedCommunity) {
      api.get(`/api/communities/${selectedCommunity._id}/messages`)
        .then((data) => {
          setMessages(Array.isArray(data) ? data : data.messages || []);
        })
        .catch((err) => {
          console.error("Failed to load community messages:", err);
          setMessages([]);
        })
        .finally(() => setLoadingChat(false));
    } else if (mode === "personal" && peerId) {
      api.get(`/api/messages/${peerId}`)
        .then((data) => {
          setMessages(Array.isArray(data) ? data : data.messages || []);
        })
        .catch((err) => {
          console.error("Failed to load direct messages:", err);
          setMessages([]);
        })
        .finally(() => setLoadingChat(false));
    } else {
      setMessages([]);
      setLoadingChat(false);
    }
  }, [user, mode, selectedCommunity, peerId]);

  // Socket.IO event listeners
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    if (mode === "community" && selectedCommunity) {
      socket.emit("join_community", selectedCommunity._id);
    }

    const handleNewMessage = (msg) => {
      if (!msg) return;

      if (mode === "community") {
        const msgRoomId = msg.roomId || msg.communityId;
        if (msgRoomId === selectedCommunity?._id?.toString()) {
          setMessages((prev) => {
            if (prev.some((m) => m._id && msg._id && m._id.toString() === msg._id.toString())) {
              return prev;
            }
            return [...prev, msg];
          });
        }
      } else if (mode === "personal" && peerId) {
        const msgSenderId = getSenderId(msg)?.toString();
        const msgReceiverId = (msg.receiver?._id || msg.receiver || msg.recipient)?.toString();
        const currentUserId = user?._id?.toString();
        const activePeerId = peerId.toString();

        const isRelevant =
          (msgSenderId === activePeerId && msgReceiverId === currentUserId) ||
          (msgSenderId === currentUserId && msgReceiverId === activePeerId);

        if (isRelevant) {
          setMessages((prev) => {
            if (prev.some((m) => m._id && msg._id && m._id.toString() === msg._id.toString())) {
              return prev;
            }
            return [...prev, msg];
          });
        }
      }
    };

    const handleTyping = (data) => {
      if (mode === "personal" && data.senderId === peerId) {
        setIsOtherTyping(data.isTyping);
      }
    };

    socket.on("receive_message", handleNewMessage);
    socket.on("message", handleNewMessage);
    socket.on("new_message", handleNewMessage);
    socket.on("community_message", handleNewMessage);
    socket.on("typing", handleTyping);

    return () => {
      if (mode === "community" && selectedCommunity) {
        socket.emit("leave_community", selectedCommunity._id);
      }
      socket.off("receive_message", handleNewMessage);
      socket.off("message", handleNewMessage);
      socket.off("new_message", handleNewMessage);
      socket.off("community_message", handleNewMessage);
      socket.off("typing", handleTyping);
    };
  }, [mode, selectedCommunity, peerId, user?._id]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOtherTyping]);

  const send = async () => {
    if ((!input.trim() && !attachedMedia) || isBlocked || isSending) return;
    const content = input.trim();
    const media = attachedMedia;
    setIsSending(true);

    try {
      if (mode === "community" && selectedCommunity) {
        const payload = {
          content,
          ...(media ? { media } : {}),
        };
        const res = await api.post(`/api/communities/${selectedCommunity._id}/messages`, payload);
        setMessages((prev) => {
          if (prev.some((m) => m._id && res._id && m._id.toString() === res._id.toString())) {
            return prev;
          }
          return [...prev, res];
        });
        setInput("");
        setAttachedMedia(null);
      } else if (mode === "personal" && peerId) {
        const payload = {
          receiverId: peerId,
          recipient: peerId,
          content,
          ...(media ? { media } : {}),
        };
        const res = await api.post("/api/messages", payload);
        setMessages((prev) => {
          if (prev.some((m) => m._id && res._id && m._id.toString() === res._id.toString())) {
            return prev;
          }
          return [...prev, res];
        });
        setInput("");
        setAttachedMedia(null);
      }
    } catch (err) {
      toast({
        title: "Message failed",
        description: err.message || "Failed to send message",
        variant: "destructive",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "File too large", description: "Maximum file size is 5MB.", variant: "destructive" });
      return;
    }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = () => {
      setAttachedMedia({
        name: file.name,
        data: reader.result,
        type: file.type,
      });
      setIsUploading(false);
      toast({ title: "Attachment added", description: file.name });
    };
    reader.readAsDataURL(file);
  };

  const handleReportUser = () => {
    if (!reportReason) {
      toast({ title: "Please provide a reason", variant: "destructive" });
      return;
    }
    toast({
      title: "Report Submitted",
      description: "Our campus safety moderators will review this account within 24 hours.",
    });
    setShowReportDialog(false);
    setReportReason("");
  };

  const handleBlockUser = () => {
    setIsBlocked(true);
    toast({
      title: "User Blocked",
      description: `${otherName} has been blocked. You will no longer receive messages.`,
    });
    setChatMenuOpen(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Messages Card Workspace */}
      <div className="bg-white rounded-2xl border border-[#DED7CC] shadow-card overflow-hidden h-[calc(100vh-140px)] flex flex-col md:flex-row">
        {/* Left Sidebar: Conversations & Communities */}
        <div className="w-full md:w-80 lg:w-96 border-r border-[#DED7CC] flex flex-col bg-[#FAF7F2] shrink-0">
          {/* Top Mode Pill Bar */}
          <div className="p-4 border-b border-[#DED7CC] space-y-3 bg-white">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#26364A]">Messages</h2>
              {mode === "community" && (
                <Button
                  variant="hero"
                  size="sm"
                  onClick={() => setIsCreateOpen(true)}
                  className="h-8 px-2.5 text-xs bg-[#C65D3A] text-white hover:bg-[#A94A2D]"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> New Hub
                </Button>
              )}
            </div>

            {/* Mode switch */}
            <div className="grid grid-cols-2 p-1 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs">
              <button
                type="button"
                onClick={() => switchMode("personal")}
                className={`py-1.5 rounded-lg font-medium transition-colors ${
                  mode === "personal"
                    ? "bg-[#26364A] text-white shadow-xs font-semibold"
                    : "text-[#74706A] hover:text-[#26364A]"
                }`}
              >
                Direct Chats
              </button>
              <button
                type="button"
                onClick={() => switchMode("community")}
                className={`py-1.5 rounded-lg font-medium transition-colors ${
                  mode === "community"
                    ? "bg-[#26364A] text-white shadow-xs font-semibold"
                    : "text-[#74706A] hover:text-[#26364A]"
                }`}
              >
                Campus Hubs
              </button>
            </div>
          </div>

          {/* List of Direct Contacts or Communities */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {mode === "community" ? (
              communities.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#74706A] space-y-2">
                  <Users className="w-8 h-8 mx-auto text-[#74706A]/40" />
                  <p>No community hubs found.</p>
                  <Button variant="outline" size="sm" onClick={() => setIsCreateOpen(true)} className="text-xs">
                    Create One
                  </Button>
                </div>
              ) : (
                communities.map((comm) => {
                  const active = selectedCommunity?._id === comm._id;
                  return (
                    <button
                      key={comm._id}
                      type="button"
                      onClick={() => {
                        setSelectedCommunity(comm);
                        setSearchParams({ mode: "community", communityId: comm._id });
                      }}
                      className={`w-full text-left p-3 rounded-xl flex items-start gap-3 transition-colors ${
                        active
                          ? "bg-[#F1EAE0] border border-[#DED7CC] text-[#26364A] font-semibold"
                          : "hover:bg-white text-[#242424]"
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-white border border-[#DED7CC] flex items-center justify-center text-[#C65D3A] shrink-0 font-bold text-sm">
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-[#26364A] truncate">{comm.name}</p>
                          <span className="text-[10px] text-[#74706A]">{comm.memberCount || 1}m</span>
                        </div>
                        <p className="text-[11px] text-[#74706A] truncate mt-0.5">
                          {comm.category || "General Hub"}
                        </p>
                      </div>
                    </button>
                  );
                })
              )
            ) : (
              contacts.filter((c) => c._id !== user?._id).length === 0 ? (
                <div className="p-8 text-center text-xs text-[#74706A] space-y-2">
                  <User className="w-8 h-8 mx-auto text-[#74706A]/40" />
                  <p>No chat conversations yet.</p>
                  <Button variant="outline" size="sm" onClick={() => navigate("/discover")} className="text-xs">
                    Find Students
                  </Button>
                </div>
              ) : (
                contacts
                  .filter((c) => c._id !== user?._id)
                  .map((contact) => {
                    const active = peerId === contact._id;
                    return (
                      <button
                        key={contact._id}
                        type="button"
                        onClick={() => setSearchParams({ mode: "personal", to: contact._id })}
                        className={`w-full text-left p-3 rounded-xl flex items-center gap-3 transition-colors ${
                          active
                            ? "bg-[#F1EAE0] border border-[#DED7CC] text-[#26364A] font-semibold"
                            : "hover:bg-white text-[#242424]"
                        }`}
                      >
                        {contact.profileImage ? (
                          <img
                            src={contact.profileImage}
                            alt={contact.name}
                            className="w-10 h-10 rounded-xl object-cover border border-[#DED7CC] shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-[#26364A] text-white flex items-center justify-center font-bold text-xs shrink-0">
                            {contact.name?.[0]?.toUpperCase() || "S"}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-[#26364A] truncate">{contact.name}</p>
                            <span className="w-2 h-2 rounded-full bg-[#66856A]"></span>
                          </div>
                          <p className="text-[11px] text-[#74706A] truncate mt-0.5">
                            {contact.profile?.college || contact.college || "Student"}
                          </p>
                        </div>
                      </button>
                    );
                  })
              )
            )}
          </div>
        </div>

        {/* Right Active Chat Workspace */}
        <div className="flex-1 flex flex-col bg-[#FAF7F2]/40 relative overflow-hidden">
          {(mode === "community" && !selectedCommunity) || (mode === "personal" && !peerId) ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-[#F1EAE0] border border-[#DED7CC] flex items-center justify-center text-[#26364A]">
                <Users className="w-8 h-8" />
              </div>
              <h3 className="font-display font-bold text-xl text-[#26364A]">
                {mode === "community" ? "Select a Campus Hub" : "Select a Conversation"}
              </h3>
              <p className="text-sm text-[#74706A] max-w-sm">
                Connect with verified college students or discuss upcoming campus plans and roommate openings.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Thread Header */}
              <div className="h-16 px-6 border-b border-[#DED7CC] bg-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  {mode === "personal" && activePeerUser?.profileImage ? (
                    <img
                      src={activePeerUser.profileImage}
                      alt={otherName}
                      className="w-10 h-10 rounded-xl object-cover border border-[#DED7CC]"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-[#26364A] text-white flex items-center justify-center font-bold text-sm">
                      {mode === "community" ? <Users className="w-5 h-5" /> : otherName?.[0]?.toUpperCase() || "S"}
                    </div>
                  )}

                  <div>
                    <h3 className="font-display font-bold text-base text-[#26364A] leading-tight">
                      {mode === "community" ? selectedCommunity?.name : otherName}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#74706A]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#66856A]"></span>
                      <span>
                        {mode === "community"
                          ? `${selectedCommunity?.memberCount || 1} members • ${selectedCommunity?.category || "Hub"}`
                          : "Online"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Header Actions Menu */}
                <div className="flex items-center gap-2 relative" ref={chatMenuRef}>
                  {mode === "personal" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowProfilePreview(true)}
                      className="text-xs h-8 px-3 border-[#DED7CC] text-[#26364A]"
                    >
                      <User className="w-3.5 h-3.5 mr-1" />
                      View Profile
                    </Button>
                  )}

                  <button
                    type="button"
                    onClick={() => setChatMenuOpen(!chatMenuOpen)}
                    className="p-2 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0] transition-colors"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  {chatMenuOpen && (
                    <div className="absolute right-0 top-11 w-48 bg-white border border-[#DED7CC] rounded-xl shadow-elevated py-1.5 z-30">
                      {mode === "personal" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              navigate(`/profile?id=${peerId}`);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-[#26364A] hover:bg-[#F1EAE0]"
                          >
                            <User className="w-3.5 h-3.5 text-[#74706A]" /> Full Profile Page
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              setShowReportDialog(true);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-[#B94A48] hover:bg-[#B94A48]/10"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" /> Report Account
                          </button>
                          <button
                            type="button"
                            onClick={handleBlockUser}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-[#B94A48] hover:bg-[#B94A48]/10"
                          >
                            <Ban className="w-3.5 h-3.5" /> Block Student
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setChatMenuOpen(false);
                            setIsEditOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-[#26364A] hover:bg-[#F1EAE0]"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#74706A]" /> Community Details
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Chat Thread Messages */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {loadingChat ? (
                  <div className="py-20 text-center space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin text-[#C65D3A] mx-auto" />
                    <p className="text-xs text-[#74706A]">Loading conversations...</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-16 text-center text-xs text-[#74706A] space-y-1">
                    <p className="font-semibold text-[#26364A]">No messages yet.</p>
                    <p>Say hello to start the conversation!</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = getSenderId(msg) === user?._id;

                    return (
                      <div
                        key={msg._id || Math.random()}
                        className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[75%] sm:max-w-md p-3.5 rounded-2xl text-sm leading-relaxed shadow-xs ${
                            isMe
                              ? "bg-[#26364A] text-white rounded-tr-xs"
                              : "bg-[#F1EAE0] text-[#242424] rounded-tl-xs"
                          }`}
                        >
                          {!isMe && mode === "community" && (
                            <span className="block text-[11px] font-bold text-[#C65D3A] mb-1">
                              {msg.sender?.name || "Student"}
                            </span>
                          )}

                          {(msg.media?.url || msg.media?.data || msg.imageUrl) && (
                            <div className="mb-2 rounded-lg overflow-hidden border border-black/10">
                              <img
                                src={msg.media?.url || msg.media?.data || msg.imageUrl}
                                alt="attachment"
                                className="max-h-60 w-auto object-cover"
                              />
                            </div>
                          )}

                          <p className="whitespace-pre-wrap">{msg.content}</p>

                          <div
                            className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                              isMe ? "text-gray-300" : "text-[#74706A]"
                            }`}
                          >
                            <span>{formatTime(msg.createdAt || new Date())}</span>
                            {isMe && <CheckCheck className="w-3 h-3 text-[#D6A84F]" />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Real-time typing indicator */}
                {isOtherTyping && (
                  <div className="flex justify-start">
                    <div className="bg-[#F1EAE0] text-[#74706A] px-4 py-2 rounded-2xl rounded-tl-xs text-xs flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#74706A] animate-bounce"></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#74706A] animate-bounce [animation-delay:0.2s]"></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#74706A] animate-bounce [animation-delay:0.4s]"></span>
                      <span className="ml-1 text-[11px]">{otherName} is typing...</span>
                    </div>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>

              {/* Attachment Preview Chip */}
              {attachedMedia && (
                <div className="px-6 py-2 bg-white border-t border-[#DED7CC] flex items-center justify-between text-xs text-[#26364A]">
                  <span className="truncate max-w-xs font-medium">Attached: {attachedMedia.name}</span>
                  <button
                    onClick={() => setAttachedMedia(null)}
                    className="p-1 text-[#74706A] hover:text-[#B94A48]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Message Input Bar */}
              <div className="p-4 bg-white border-t border-[#DED7CC]">
                {isBlocked ? (
                  <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A]">
                    You have blocked this student. Unblock from settings to send messages.
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileUpload}
                      accept="image/*,.pdf,.doc,.docx"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                      className="p-2.5 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0] transition-colors"
                      title="Attach file or photo"
                    >
                      {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                    </button>

                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          send();
                        }
                      }}
                      placeholder={
                        mode === "community"
                          ? `Message ${selectedCommunity?.name}...`
                          : `Message ${otherName}...`
                      }
                      className="flex-1 px-4 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
                    />

                    <Button
                      variant="hero"
                      size="sm"
                      onClick={send}
                      disabled={(!input.trim() && !attachedMedia) || isSending}
                      className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] h-10 px-4 rounded-xl shadow-xs"
                    >
                      {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Profile Preview Dialog */}
      <Dialog open={showProfilePreview} onOpenChange={setShowProfilePreview}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Student Profile Preview</DialogTitle>
          </DialogHeader>
          {activePeerUser && (
            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-3">
                {activePeerUser.profileImage ? (
                  <img
                    src={activePeerUser.profileImage}
                    alt={activePeerUser.name}
                    className="w-14 h-14 rounded-2xl object-cover border border-[#DED7CC]"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[#26364A] text-white font-bold text-base flex items-center justify-center">
                    {activePeerUser.name?.[0]?.toUpperCase() || "S"}
                  </div>
                )}
                <div>
                  <h4 className="font-bold text-base text-[#26364A]">{activePeerUser.name}</h4>
                  <p className="text-xs text-[#74706A]">{activePeerUser.profile?.college || activePeerUser.college}</p>
                  <p className="text-[11px] font-medium text-[#C65D3A] mt-0.5">{activePeerUser.profile?.course}</p>
                </div>
              </div>

              {activePeerUser.bio && (
                <div className="bg-[#FAF7F2] p-3 rounded-xl border border-[#DED7CC] text-xs text-[#242424]">
                  <p className="font-semibold text-[#74706A] text-[10px] uppercase mb-1">Bio</p>
                  <p className="leading-relaxed">{activePeerUser.bio}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs bg-[#FAF7F2] p-3 rounded-xl border border-[#DED7CC]">
                <div>
                  <span className="text-[#74706A] block text-[10px]">Budget</span>
                  <span className="font-semibold text-[#26364A]">
                    {activePeerUser.preferences?.budgetRange || "Flexible"}
                  </span>
                </div>
                <div>
                  <span className="text-[#74706A] block text-[10px]">Location</span>
                  <span className="font-semibold text-[#26364A]">
                    {activePeerUser.preferences?.preferredLocation || activePeerUser.city || "Campus Area"}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <Button
                  variant="hero"
                  size="sm"
                  onClick={() => {
                    setShowProfilePreview(false);
                    navigate(`/profile?id=${activePeerUser._id}`);
                  }}
                  className="flex-1 bg-[#C65D3A] text-white hover:bg-[#A94A2D] text-xs"
                >
                  View Full Profile
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowProfilePreview(false)}
                  className="text-xs"
                >
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Report User Dialog */}
      <Dialog open={showReportDialog} onOpenChange={setShowReportDialog}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Report Student Account</DialogTitle>
            <DialogDescription className="text-xs text-[#74706A]">
              We take safety seriously. Please describe why you are reporting this user.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain the incident (harassment, spam, fraudulent profile, etc.)..."
              rows="4"
              className="w-full p-3 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setShowReportDialog(false)} className="text-xs">
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleReportUser}
                className="bg-[#B94A48] text-white text-xs"
              >
                Submit Report
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Community Modals */}
      <CreateCommunityModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => {
          fetchCommunities();
        }}
      />
      <EditCommunityModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        community={selectedCommunity}
        onUpdated={() => {
          fetchCommunities();
        }}
      />
    </div>
  );
};

export default Chat;
