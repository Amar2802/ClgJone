import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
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
  Search,
  X,
  Globe,
  Lock,
  Mic,
  Sparkles,
  PanelRightOpen,
  Pin,
  Archive,
  BellOff,
  Bell,
  BarChart2,
  Megaphone,
  Forward,
  Check,
} from "lucide-react";
import { checkPublicMessage, PUBLIC_CHAT_COOLDOWN_MS } from "@/utils/moderation";
import {
  canEditMessage,
  subscribeToBlockedUsers,
  subscribeToBlockedBy,
  blockUser,
  unblockUser,
  editMessage as editFirestoreMessage,
  deleteMessageForEveryone,
} from "@/services/firestore/safety";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { getSocket, initiateSocketConnection } from "@/utils/socket";
import { useSocketPresence } from "@/hooks/useSocketPresence";
import { CreateCommunityModal } from "@/components/CreateCommunityModal";
import { EditCommunityModal } from "@/components/EditCommunityModal";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { VoiceRecorder } from "@/components/chat/VoiceRecorder";
import { MediaGalleryDrawer } from "@/components/chat/MediaGalleryDrawer";
import { ChatAiAssistBar } from "@/components/chat/ChatAiAssistBar";
import { useToast } from "@/hooks/useToast";
import { useUsersQuery, useCommunitiesQuery, useConnectionsQuery, QUERY_KEYS } from "@/hooks/useAppData";
import {
  getConnectionStatusForUI,
  sendConnectionRequest,
  acceptConnectionRequest,
} from "@/services/firestore/connections";
import { useQueryClient } from "@tanstack/react-query";
import {
  subscribeToChatMessages,
  subscribeToCommunityMessages,
  getOrCreatePersonalChat,
  sendPersonalChatMessage,
  sendCommunityChatMessage,
  markPersonalChatRead,
  reportCommunityMessage,
} from "@/services/firestore/chats";
import { uploadChatAttachment, getAttachmentKind, MAX_ATTACHMENT_BYTES } from "@/utils/cloudinary";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/config/firebase";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const getSenderId = (message) => message?.sender?._id || message?.senderId || message?.sender || "";
const PUBLIC_ROOM_ID = "global";

const getCommunityRoomKey = (community) =>
  community?.roomId ||
  community?.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
  community?._id ||
  "global";

const formatLastSeen = (iso) => {
  if (!iso) return "Offline";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Offline";
  return `Last seen ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
};

const ContactListItem = React.memo(({ contact, active, online, pref, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(contact._id)}
    className={`w-full text-left p-3 rounded-xl flex items-center gap-3 transition-colors ${
      active ? "bg-[#F1EAE0] border border-[#DED7CC] text-[#26364A] font-semibold" : "hover:bg-white text-[#242424]"
    }`}
  >
    <div className="relative shrink-0">
      {contact.profileImage ? (
        <img
          src={contact.profileImage}
          alt={contact.name}
          className="w-10 h-10 rounded-xl object-cover border border-[#DED7CC]"
          loading="lazy"
        />
      ) : (
        <div className="w-10 h-10 rounded-xl bg-[#26364A] text-white flex items-center justify-center font-bold text-xs">
          {contact.name?.[0]?.toUpperCase() || "S"}
        </div>
      )}
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#FAF7F2] ${
          online ? "bg-[#66856A]" : "bg-[#DED7CC]"
        }`}
      />
    </div>
    <div className="min-w-0 flex-1">
      <div className="flex items-center justify-between gap-1">
        <p className="text-xs font-semibold text-[#26364A] truncate">{contact.name}</p>
        <div className="flex items-center gap-1 shrink-0">
          {pref?.pinned && <Pin className="w-3 h-3 text-[#C65D3A]" />}
          {pref?.muted && <BellOff className="w-3 h-3 text-[#74706A]" />}
          {pref?.markedUnread && <span className="w-2 h-2 rounded-full bg-[#C65D3A]" />}
        </div>
      </div>
      <p className="text-[11px] text-[#74706A] truncate mt-0.5">
        {contact.profile?.college || contact.college || "Student"}
      </p>
    </div>
  </button>
));

const CommunityListItem = React.memo(({ comm, active, pref, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(comm)}
    className={`w-full text-left p-3 rounded-xl flex items-start gap-3 transition-colors ${
      active ? "bg-[#F1EAE0] border border-[#DED7CC] text-[#26364A] font-semibold" : "hover:bg-white text-[#242424]"
    }`}
  >
    <div className="w-10 h-10 rounded-xl bg-white border border-[#DED7CC] flex items-center justify-center text-[#C65D3A] shrink-0 font-bold text-sm">
      <Users className="w-5 h-5" />
    </div>
    <div className="min-w-0 flex-1">
      <div className="flex items-center justify-between gap-1">
        <p className="text-xs font-semibold text-[#26364A] truncate">{comm.name}</p>
        <span className="text-[10px] text-[#74706A] flex items-center gap-1 shrink-0">
          {pref?.pinned && <Pin className="w-3 h-3 text-[#C65D3A]" />}
          {!comm.isMember && !comm.isCreator && <Lock className="w-3 h-3" title="Members only" />}
          {comm.memberCount || 1}m
        </span>
      </div>
      <p className="text-[11px] text-[#74706A] truncate mt-0.5">{comm.category || "General Hub"}</p>
    </div>
  </button>
));

const Chat = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const peerId = searchParams.get("to") || "";
  const communityIdParam = searchParams.get("communityId") || "";
  const requestedMode = searchParams.get("mode") || (peerId ? "personal" : "community");
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const myUid = user?.uid || user?._id || "";

  const [mode, setMode] = useState(
    requestedMode === "community" || requestedMode === "public" ? requestedMode : "personal"
  );
  const [sidebarFilter, setSidebarFilter] = useState("all"); // all | unread | archived
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [attachedMedia, setAttachedMedia] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [otherName, setOtherName] = useState("Chat");
  const [typingUser, setTypingUser] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [showAiAssist, setShowAiAssist] = useState(false);
  const [showRightDrawer, setShowRightDrawer] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Conversation preferences (pin, archive, mute, markedUnread, clearedAt)
  const [convPrefs, setConvPrefs] = useState({});
  const [starredIds, setStarredIds] = useState(() => new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState(() => new Set());

  // Dialogs
  const [showProfilePreview, setShowProfilePreview] = useState(false);
  const [activePeerUser, setActivePeerUser] = useState(null);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState("");
  const [editTarget, setEditTarget] = useState(null);
  const [editText, setEditText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [forwardTarget, setForwardTarget] = useState(null);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const [showPollDialog, setShowPollDialog] = useState(false);
  const [polls, setPolls] = useState([]);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [announcementInput, setAnnouncementInput] = useState("");
  const [showAnnouncementDialog, setShowAnnouncementDialog] = useState(false);

  // Block & connection state
  const [blockedUsers, setBlockedUsers] = useState(() => new Set());
  const [blockedByPeer, setBlockedByPeer] = useState(false);
  const [peerConnection, setPeerConnection] = useState({ status: "loading", connectionId: null });
  const [connectBusy, setConnectBusy] = useState(false);
  const [joinBusy, setJoinBusy] = useState(false);

  // Shared queries
  const { data: contacts = [] } = useUsersQuery();
  const { data: communities = [] } = useCommunitiesQuery();
  const { data: connectionData } = useConnectionsQuery();
  const [selectedCommunity, setSelectedCommunity] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);

  const activeChatIdRef = useRef(null);
  const lastPublicSendRef = useRef(0);
  const uploadAbortRef = useRef(null);
  const isAtBottomRef = useRef(true);
  const typingTimeoutRef = useRef(null);
  const remoteTypingClearRef = useRef(null);
  const chatMenuRef = useRef(null);
  const bottomRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const fileInputRef = useRef(null);

  const isBlocked = mode === "personal" && Boolean(peerId) && blockedUsers.has(peerId);
  const isCommunityMember = Boolean(selectedCommunity?.isMember || selectedCommunity?.isCreator);
  const communityLocked = mode === "community" && Boolean(selectedCommunity) && !isCommunityMember;
  const canChatWithPeer = mode !== "personal" || peerConnection.status === "accepted";

  const activeConvKey =
    mode === "personal" && peerId
      ? `personal:${peerId}`
      : mode === "community" && selectedCommunity
      ? `community:${selectedCommunity._id}`
      : mode === "public"
      ? `public:${PUBLIC_ROOM_ID}`
      : "";

  const mutedSet = useMemo(
    () => new Set(Object.entries(convPrefs).filter(([, p]) => p?.muted).map(([k]) => k)),
    [convPrefs]
  );

  const { isUserOnline, getLastSeen } = useSocketPresence(user, {
    activePeerId: mode === "personal" ? peerId : "",
    activeRoomId: mode === "community" ? selectedCommunity?._id : "",
    mutedChats: mutedSet,
  });

  // Load conversation preferences
  useEffect(() => {
    if (!myUid) return;
    api
      .get("/api/messages/preferences")
      .then((res) => setConvPrefs(res?.preferences || {}))
      .catch(() => {});
  }, [myUid]);

  const updatePref = async (chatKey, patch) => {
    if (!chatKey) return;
    try {
      const res = await api.put(`/api/messages/preferences/${encodeURIComponent(chatKey)}`, patch);
      if (res?.preference) {
        setConvPrefs((prev) => ({ ...prev, [chatKey]: res.preference }));
      }
    } catch (err) {
      toast({ title: "Could not update preference", description: err.message, variant: "destructive" });
    }
  };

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

  // Sync selected community
  useEffect(() => {
    if (communities.length > 0) {
      const active = communities.find((c) => c._id === communityIdParam) || communities[0];
      setSelectedCommunity(active);
    } else {
      setSelectedCommunity(null);
    }
  }, [communities, communityIdParam]);

  // Clear typing & reply when switching chats
  useEffect(() => {
    setTypingUser("");
    setReplyTo(null);
    setSelectMode(false);
    setSelectedMsgIds(new Set());
  }, [mode, peerId, selectedCommunity?._id]);

  const switchMode = useCallback(
    (nextMode) => {
      setMode(nextMode);
      setSearchQuery("");
      if (nextMode === "community") {
        setSearchParams(
          selectedCommunity ? { mode: "community", communityId: selectedCommunity._id } : { mode: "community" },
          { replace: true }
        );
      } else if (nextMode === "public") {
        setSearchParams({ mode: "public" }, { replace: true });
      } else {
        setSearchParams(peerId ? { mode: "personal", to: peerId } : { mode: "personal" }, { replace: true });
      }
    },
    [selectedCommunity, peerId, setSearchParams]
  );

  // Fetch peer profile
  useEffect(() => {
    if (mode === "personal" && peerId) {
      const found = contacts.find((c) => c._id === peerId);
      if (found) {
        setOtherName(found.name);
        setActivePeerUser(found);
      } else {
        api
          .get(`/api/users/${peerId}`)
          .then((u) => {
            setOtherName(u.name || "Student");
            setActivePeerUser(u);
          })
          .catch(() => setOtherName("Student"));
      }
    }
  }, [mode, peerId, contacts]);

  // Check connection status
  useEffect(() => {
    if (mode !== "personal" || !peerId || !myUid) return;
    let cancelled = false;
    setPeerConnection({ status: "loading", connectionId: null });
    getConnectionStatusForUI(myUid, peerId)
      .then((res) => !cancelled && setPeerConnection(res))
      .catch(() => !cancelled && setPeerConnection({ status: "none", connectionId: null }));
    return () => {
      cancelled = true;
    };
  }, [mode, peerId, myUid]);

  useEffect(() => subscribeToBlockedUsers(myUid, setBlockedUsers), [myUid]);
  useEffect(() => {
    setBlockedByPeer(false);
    if (mode !== "personal" || !peerId || !myUid) return undefined;
    return subscribeToBlockedBy(myUid, peerId, setBlockedByPeer);
  }, [mode, peerId, myUid]);

  // Load community polls when community is active
  useEffect(() => {
    if (mode !== "community" || !selectedCommunity?._id || !isCommunityMember) {
      setPolls([]);
      return;
    }
    api
      .get(`/api/communities/${selectedCommunity._id}/polls`)
      .then((res) => setPolls(res?.polls || []))
      .catch(() => setPolls([]));
  }, [mode, selectedCommunity?._id, isCommunityMember]);

  // Load messages (single source of truth per mode)
  useEffect(() => {
    if (!user) return;

    if (mode === "personal") {
      setHasMoreOlder(false);
      if (!peerId || !myUid || peerConnection.status !== "accepted") {
        setMessages([]);
        setLoadingChat(peerConnection.status === "loading" && Boolean(peerId));
        return;
      }
      setLoadingChat(true);
      setMessages([]);
      let unsub = null;
      let cancelled = false;
      getOrCreatePersonalChat(myUid, peerId)
        .then((chat) => {
          if (cancelled) return;
          activeChatIdRef.current = chat.id;
          markPersonalChatRead(chat.id, myUid);
          unsub = subscribeToChatMessages(
            chat.id,
            (liveMessages) => {
              if (cancelled) return;
              const last = liveMessages[liveMessages.length - 1];
              if (last && last.senderId === peerId) {
                markPersonalChatRead(chat.id, myUid);
                const socket = getSocket();
                socket?.emit("message_delivered", { messageId: last._id, senderId: peerId, chatId: chat.id });
                socket?.emit("messages_read", { senderId: peerId, chatId: chat.id });
              }
              const savedTempIds = new Set(liveMessages.map((m) => m.clientTempId).filter(Boolean));
              setMessages((prev) => {
                const pending = prev.filter(
                  (m) => (m.status === "pending" || m.status === "failed") && !savedTempIds.has(m.clientTempId)
                );
                return [...liveMessages, ...pending];
              });
              setLoadingChat(false);
            },
            () => !cancelled && setLoadingChat(false)
          );
        })
        .catch(() => !cancelled && setLoadingChat(false));
      return () => {
        cancelled = true;
        if (typeof unsub === "function") unsub();
      };
    }

    if (mode === "public") {
      setHasMoreOlder(false);
      setLoadingChat(true);
      setMessages([]);
      let cancelled = false;
      const unsub = subscribeToCommunityMessages(
        PUBLIC_ROOM_ID,
        (liveMessages) => {
          if (cancelled) return;
          const savedTempIds = new Set(liveMessages.map((m) => m.clientTempId).filter(Boolean));
          setMessages((prev) => {
            const pending = prev.filter(
              (m) => (m.status === "pending" || m.status === "failed") && !savedTempIds.has(m.clientTempId)
            );
            return [...liveMessages, ...pending];
          });
          setLoadingChat(false);
        },
        () => !cancelled && setLoadingChat(false)
      );
      return () => {
        cancelled = true;
        if (typeof unsub === "function") unsub();
      };
    }

    if (mode === "community") {
      if (!selectedCommunity || !isCommunityMember) {
        setHasMoreOlder(false);
        setMessages([]);
        setLoadingChat(false);
        return;
      }
      setLoadingChat(true);
      const controller = new AbortController();
      api
        .get(`/api/communities/${selectedCommunity._id}/messages?limit=50`, { signal: controller.signal })
        .then((data) => {
          if (controller.signal.aborted) return;
          const list = Array.isArray(data) ? data : data.messages || [];
          setMessages(list);
          setHasMoreOlder(list.length >= 50);
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setLoadingChat(false);
        });
      return () => controller.abort();
    }
  }, [user, myUid, mode, peerId, peerConnection.status, selectedCommunity, isCommunityMember]);

  // Socket.io listeners for community messages, typing, reactions, edits, delivery/read receipts, polls
  useEffect(() => {
    const socket = getSocket() || (myUid ? initiateSocketConnection(myUid) : null);
    if (!socket) return;

    if (mode === "community" && selectedCommunity && isCommunityMember) {
      socket.emit("join_community", selectedCommunity._id);
    }

    const handleCommunityMessage = (msg) => {
      if (!msg || mode !== "community") return;
      const msgRoomId = msg.roomId || msg.communityId;
      if (msgRoomId !== selectedCommunity?._id?.toString()) return;

      setMessages((prev) => {
        const idx = prev.findIndex(
          (m) =>
            (m.clientTempId && msg.clientTempId && m.clientTempId === msg.clientTempId) ||
            (m._id && msg._id && m._id.toString() === msg._id.toString())
        );
        if (idx !== -1) {
          const copy = [...prev];
          copy[idx] = { ...msg, status: "sent" };
          return copy;
        }
        return [...prev, { ...msg, status: "sent" }];
      });
    };

    const handleTyping = (data = {}) => {
      const relevant =
        (mode === "personal" && data.senderId === peerId) ||
        (mode === "community" && data.roomId === selectedCommunity?._id && data.senderId !== myUid);
      if (!relevant) return;
      setTypingUser(data.senderName || (mode === "personal" ? otherName : "Someone"));
      if (remoteTypingClearRef.current) clearTimeout(remoteTypingClearRef.current);
      remoteTypingClearRef.current = setTimeout(() => setTypingUser(""), 3500);
    };

    const handleStopTyping = (data = {}) => {
      if (
        (mode === "personal" && data.senderId === peerId) ||
        (mode === "community" && data.roomId === selectedCommunity?._id)
      ) {
        setTypingUser("");
      }
    };

    const handleReaction = (data = {}) => {
      if (!data.messageId) return;
      setMessages((prev) => prev.map((m) => (m._id === data.messageId ? { ...m, reactions: data.reactions } : m)));
    };

    const handleMessageUpdated = (updated) => {
      if (!updated?._id) return;
      setMessages((prev) => prev.map((m) => (m._id === updated._id ? { ...m, ...updated } : m)));
    };

    const handleDelivered = (data = {}) => {
      if (mode === "personal" && data.receiverId === peerId) {
        setMessages((prev) =>
          prev.map((m) => (m._id === data.messageId || getSenderId(m) === myUid ? { ...m, isDelivered: true } : m))
        );
      }
    };

    const handleRead = (data = {}) => {
      if (mode === "personal" && data.readerId === peerId) {
        setMessages((prev) =>
          prev.map((m) => (getSenderId(m) === myUid ? { ...m, isDelivered: true, isRead: true } : m))
        );
      }
    };

    const handlePoll = (poll) => {
      if (!poll?._id || poll.communityId !== selectedCommunity?._id) return;
      setPolls((prev) => {
        const idx = prev.findIndex((p) => p._id === poll._id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = poll;
          return copy;
        }
        return [poll, ...prev];
      });
    };

    socket.on("community_message", handleCommunityMessage);
    socket.on("typing", handleTyping);
    socket.on("stop_typing", handleStopTyping);
    socket.on("message_reaction", handleReaction);
    socket.on("message_updated", handleMessageUpdated);
    socket.on("message_delivered", handleDelivered);
    socket.on("messages_read", handleRead);
    socket.on("community_poll", handlePoll);

    return () => {
      if (mode === "community" && selectedCommunity) {
        socket.emit("leave_community", selectedCommunity._id);
      }
      socket.off("community_message", handleCommunityMessage);
      socket.off("typing", handleTyping);
      socket.off("stop_typing", handleStopTyping);
      socket.off("message_reaction", handleReaction);
      socket.off("message_updated", handleMessageUpdated);
      socket.off("message_delivered", handleDelivered);
      socket.off("messages_read", handleRead);
      socket.off("community_poll", handlePoll);
    };
  }, [mode, selectedCommunity, isCommunityMember, peerId, myUid, otherName]);

  const loadOlderMessages = async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0 || mode !== "community" || !selectedCommunity) return;
    const oldest = messages[0];
    if (!oldest?.createdAt) return;
    setLoadingOlder(true);
    const container = messagesContainerRef.current;
    const prevHeight = container?.scrollHeight || 0;
    try {
      const older = await api.get(
        `/api/communities/${selectedCommunity._id}/messages?limit=50&before=${encodeURIComponent(oldest.createdAt)}`
      );
      const list = Array.isArray(older) ? older : older.messages || [];
      if (list.length < 50) setHasMoreOlder(false);
      if (list.length > 0) {
        setMessages((prev) => {
          const ids = new Set(prev.map((m) => m._id));
          return [...list.filter((m) => !ids.has(m._id)), ...prev];
        });
        requestAnimationFrame(() => {
          if (container) container.scrollTop = container.scrollHeight - prevHeight;
        });
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleScroll = (e) => {
    const el = e.target;
    isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (el.scrollTop === 0 && hasMoreOlder && !loadingOlder) {
      loadOlderMessages();
    }
  };

  const send = async () => {
    if ((!input.trim() && !attachedMedia) || isBlocked || communityLocked) return;
    const content = input.trim();
    const media = attachedMedia;
    const currentReply = replyTo
      ? {
          messageId: replyTo._id,
          senderName: replyTo.sender?.name || replyTo.senderName || "Student",
          content: (replyTo.content || "Attachment").slice(0, 120),
        }
      : null;

    if (mode === "public") {
      const check = checkPublicMessage(content);
      if (!check.ok) {
        toast({ title: "Message not sent", description: check.reason, variant: "destructive" });
        return;
      }
      const wait = PUBLIC_CHAT_COOLDOWN_MS - (Date.now() - lastPublicSendRef.current);
      if (wait > 0) {
        toast({ title: "Slow down", description: `Please wait ${Math.ceil(wait / 1000)}s before sending again.` });
        return;
      }
      lastPublicSendRef.current = Date.now();
    }

    setInput("");
    setAttachedMedia(null);
    setReplyTo(null);

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    const socket = getSocket();
    if (socket) {
      if (mode === "personal" && peerId) socket.emit("stop_typing", { receiverId: peerId });
      else if (mode === "community" && selectedCommunity) socket.emit("stop_typing", { roomId: selectedCommunity._id });
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const optimisticMsg = {
      _id: tempId,
      clientTempId: tempId,
      sender: { _id: myUid, name: user?.name || "Me", profileImage: user?.profileImage },
      senderId: myUid,
      receiver: mode === "personal" ? peerId : undefined,
      content,
      media,
      imageUrl: media?.url,
      type: media?.kind || "text",
      replyTo: currentReply,
      status: "pending",
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));

    try {
      let res;
      if (mode === "public") {
        await sendCommunityChatMessage({
          roomId: PUBLIC_ROOM_ID,
          senderId: myUid,
          senderName: user?.name,
          senderAvatarUrl: user?.avatarUrl || user?.profileImage,
          content,
          media,
          replyTo: currentReply,
          clientTempId: tempId,
        });
      } else if (mode === "community" && selectedCommunity) {
        res = await api.post(`/api/communities/${selectedCommunity._id}/messages`, {
          content,
          ...(media ? { media } : {}),
          ...(currentReply ? { replyTo: currentReply } : {}),
          clientTempId: tempId,
        });
      } else if (mode === "personal" && peerId) {
        if (peerConnection.status !== "accepted") {
          throw new Error("You can message this student after they accept your connection request.");
        }
        const chat = await getOrCreatePersonalChat(myUid, peerId);
        await sendPersonalChatMessage({
          chatId: chat.id,
          senderId: myUid,
          senderName: user?.name,
          senderAvatarUrl: user?.avatarUrl || user?.profileImage,
          receiverId: peerId,
          content,
          media,
          replyTo: currentReply,
          clientTempId: tempId,
        });
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.clientTempId === tempId || m._id === tempId
            ? res
              ? { ...res, clientTempId: tempId, status: "sent" }
              : { ...m, status: "sent" }
            : m
        )
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.clientTempId === tempId || m._id === tempId
            ? { ...m, status: "failed", error: err.message || "Failed to send" }
            : m
        )
      );
      toast({ title: "Message not sent", description: err.message || "Click Retry to resend.", variant: "destructive" });
    }
  };

  const retryMessage = useCallback(
    async (failedMsg) => {
      if (!failedMsg || isBlocked) return;
      const tempId = failedMsg.clientTempId || failedMsg._id;
      setMessages((prev) =>
        prev.map((m) => (m.clientTempId === tempId || m._id === tempId ? { ...m, status: "pending" } : m))
      );
      try {
        let res;
        if (mode === "public") {
          await sendCommunityChatMessage({
            roomId: PUBLIC_ROOM_ID,
            senderId: myUid,
            senderName: user?.name,
            senderAvatarUrl: user?.avatarUrl || user?.profileImage,
            content: failedMsg.content,
            media: failedMsg.media,
            clientTempId: tempId,
          });
        } else if (mode === "community" && selectedCommunity) {
          res = await api.post(`/api/communities/${selectedCommunity._id}/messages`, {
            content: failedMsg.content,
            ...(failedMsg.media ? { media: failedMsg.media } : {}),
            clientTempId: tempId,
          });
        } else if (mode === "personal" && peerId) {
          const chat = await getOrCreatePersonalChat(myUid, peerId);
          await sendPersonalChatMessage({
            chatId: chat.id,
            senderId: myUid,
            senderName: user?.name,
            senderAvatarUrl: user?.avatarUrl || user?.profileImage,
            receiverId: peerId,
            content: failedMsg.content,
            media: failedMsg.media,
            clientTempId: tempId,
          });
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.clientTempId === tempId || m._id === tempId
              ? res
                ? { ...res, clientTempId: tempId, status: "sent" }
                : { ...m, status: "sent" }
              : m
          )
        );
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) => (m.clientTempId === tempId || m._id === tempId ? { ...m, status: "failed" } : m))
        );
        toast({ title: "Retry failed", description: err.message, variant: "destructive" });
      }
    },
    [isBlocked, mode, peerId, selectedCommunity, myUid, user, toast]
  );

  const handleInputChange = (e) => {
    const val = e.target.value;
    setInput(val);

    const socket = getSocket();
    if (!socket) return;
    if (mode === "personal" && peerId) {
      socket.emit("typing", { receiverId: peerId, senderName: user?.name });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => socket.emit("stop_typing", { receiverId: peerId }), 2000);
    } else if (mode === "community" && selectedCommunity) {
      socket.emit("typing", { roomId: selectedCommunity._id, senderName: user?.name });
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(
        () => socket.emit("stop_typing", { roomId: selectedCommunity._id }),
        2000
      );
    }
  };

  const uploadSingleFile = async (file, extra = {}) => {
    if (!file) return;
    if (!getAttachmentKind(file)) {
      toast({
        title: "Unsupported file",
        description: "Share images, videos, audio, PDFs, or office documents.",
        variant: "destructive",
      });
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast({ title: "File too large", description: "Maximum file size is 15MB.", variant: "destructive" });
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setIsUploading(true);
    setUploadProgress(0);
    try {
      const scope = mode === "personal" ? "personal" : "community";
      const key =
        mode === "public"
          ? PUBLIC_ROOM_ID
          : mode === "community"
          ? getCommunityRoomKey(selectedCommunity)
          : [myUid, peerId].sort().join("_");
      const media = await uploadChatAttachment(file, {
        scope,
        key,
        onProgress: setUploadProgress,
        signal: controller.signal,
      });
      setAttachedMedia({ ...media, ...extra });
      toast({ title: "Attachment ready", description: file.name });
    } catch (err) {
      if (err.name !== "AbortError") {
        toast({ title: "Upload failed", description: err.message, variant: "destructive" });
      }
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    uploadSingleFile(file);
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          uploadSingleFile(file);
          break;
        }
      }
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) uploadSingleFile(file);
  };

  const handleSendVoice = async (file, duration) => {
    setShowVoiceRecorder(false);
    await uploadSingleFile(file, { kind: "audio", duration });
  };

  const messageLocation = () =>
    mode === "personal"
      ? { chatId: activeChatIdRef.current }
      : { roomId: mode === "public" ? PUBLIC_ROOM_ID : getCommunityRoomKey(selectedCommunity) };

  const handleReact = async (msg, emoji) => {
    if (mode === "community") {
      try {
        const res = await api.post(`/api/messages/${msg._id}/react`, { emoji });
        setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, reactions: res.reactions } : m)));
      } catch (err) {
        toast({ title: "Reaction failed", description: err.message, variant: "destructive" });
      }
      return;
    }
    const loc = messageLocation();
    const ref = loc.chatId
      ? doc(db, "chats", loc.chatId, "messages", msg._id)
      : doc(db, "community_rooms", loc.roomId, "messages", msg._id);
    const reactions = { ...(msg.reactions || {}) };
    const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
    const idx = list.indexOf(myUid);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(myUid);
    if (list.length === 0) delete reactions[emoji];
    else reactions[emoji] = list;
    await updateDoc(ref, { reactions }).catch(() => {});
  };

  const handleTogglePinMessage = async (msg) => {
    if (mode === "community") {
      try {
        const res = await api.patch(`/api/messages/${msg._id}/pin`);
        setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, isPinned: res.isPinned } : m)));
      } catch {
        // ignore
      }
    } else {
      const loc = messageLocation();
      const ref = loc.chatId
        ? doc(db, "chats", loc.chatId, "messages", msg._id)
        : doc(db, "community_rooms", loc.roomId, "messages", msg._id);
      await updateDoc(ref, { isPinned: !msg.isPinned }).catch(() => {});
    }
  };

  const handleJumpToMessage = (messageId) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-[#C65D3A]");
      setTimeout(() => el.classList.remove("ring-2", "ring-[#C65D3A]"), 1500);
    } else {
      toast({ title: "Original message is outside the loaded window" });
    }
  };

  const saveEdit = async () => {
    const msg = editTarget;
    const content = editText.trim();
    if (!msg || !content || content === msg.content) {
      setEditTarget(null);
      return;
    }
    try {
      if (mode === "community") {
        const updated = await api.patch(`/api/messages/${msg._id}`, { content });
        setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, ...updated } : m)));
      } else {
        await editFirestoreMessage({ ...messageLocation(), messageId: msg._id, content });
      }
      setEditTarget(null);
    } catch (err) {
      toast({ title: "Could not edit message", description: err.message, variant: "destructive" });
    }
  };

  const confirmDelete = async (deleteScope = "everyone") => {
    const msg = deleteTarget;
    setDeleteTarget(null);
    if (!msg) return;
    try {
      if (mode === "community") {
        await api.delete(`/api/messages/item/${msg._id}?mode=${deleteScope}`);
        if (deleteScope === "me") {
          setMessages((prev) => prev.filter((m) => m._id !== msg._id));
        }
      } else if (deleteScope === "everyone") {
        await deleteMessageForEveryone({ ...messageLocation(), messageId: msg._id });
      } else {
        setMessages((prev) => prev.filter((m) => m._id !== msg._id));
      }
    } catch (err) {
      toast({ title: "Could not delete message", description: err.message, variant: "destructive" });
    }
  };

  const handleForwardToPeer = async (targetPeerId) => {
    if (!forwardTarget || !targetPeerId) return;
    try {
      const chat = await getOrCreatePersonalChat(myUid, targetPeerId);
      await sendPersonalChatMessage({
        chatId: chat.id,
        senderId: myUid,
        senderName: user?.name,
        senderAvatarUrl: user?.avatarUrl || user?.profileImage,
        receiverId: targetPeerId,
        content: forwardTarget.content || "",
        media: forwardTarget.media,
      });
      toast({ title: "Message forwarded" });
      setForwardTarget(null);
    } catch (err) {
      toast({ title: "Forward failed", description: err.message, variant: "destructive" });
    }
  };

  const handleCreatePoll = async () => {
    if (!selectedCommunity?._id) return;
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || opts.length < 2) {
      toast({ title: "Enter a question and at least 2 options", variant: "destructive" });
      return;
    }
    try {
      await api.post(`/api/communities/${selectedCommunity._id}/polls`, {
        question: pollQuestion.trim(),
        options: opts,
      });
      setPollQuestion("");
      setPollOptions(["", ""]);
      setShowPollDialog(false);
    } catch (err) {
      toast({ title: "Could not create poll", description: err.message, variant: "destructive" });
    }
  };

  const handleVotePoll = async (pollId, optionId) => {
    if (!selectedCommunity?._id) return;
    try {
      await api.post(`/api/communities/${selectedCommunity._id}/polls/${pollId}/vote`, { optionId });
    } catch (err) {
      toast({ title: "Vote failed", description: err.message, variant: "destructive" });
    }
  };

  const handleSaveAnnouncement = async () => {
    if (!selectedCommunity?._id) return;
    try {
      const res = await api.put(`/api/communities/${selectedCommunity._id}/announcement`, {
        announcement: announcementInput,
      });
      setSelectedCommunity((prev) => (prev ? { ...prev, pinnedAnnouncement: res.pinnedAnnouncement } : prev));
      setShowAnnouncementDialog(false);
      toast({ title: res.pinnedAnnouncement ? "Announcement pinned" : "Announcement cleared" });
    } catch (err) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    }
  };

  const toggleBlock = async (targetUid, targetName) => {
    if (!myUid || !targetUid) return;
    const already = blockedUsers.has(targetUid);
    if (!already && !window.confirm(`Block ${targetName || "this student"}?`)) return;
    try {
      if (already) await unblockUser(myUid, targetUid);
      else await blockUser(myUid, targetUid);
      toast({ title: already ? "User Unblocked" : "User Blocked" });
    } catch (err) {
      toast({ title: "Could not update block", description: err.message, variant: "destructive" });
    }
  };

  const handleReportUser = async () => {
    if (!reportReason) return toast({ title: "Please provide a reason", variant: "destructive" });
    if (reportTarget) {
      try {
        await reportCommunityMessage({
          type: mode === "personal" ? "personal_message" : "community_message",
          roomId: mode === "personal" ? activeChatIdRef.current || "" : mode === "public" ? PUBLIC_ROOM_ID : getCommunityRoomKey(selectedCommunity),
          message: reportTarget,
          reporterId: myUid,
          reason: reportReason,
        });
        toast({ title: "Report Submitted" });
      } catch (err) {
        toast({ title: "Could not send report", description: err.message, variant: "destructive" });
      }
    } else {
      toast({ title: "Report Submitted" });
    }
    setShowReportDialog(false);
    setReportTarget(null);
    setReportReason("");
  };

  const handleConnectFromChat = async () => {
    if (!peerId || !myUid || connectBusy) return;
    setConnectBusy(true);
    try {
      if (peerConnection.status === "pending_received") {
        await acceptConnectionRequest(peerConnection.connectionId, myUid);
        setPeerConnection({ ...peerConnection, status: "accepted" });
      } else {
        const res = await sendConnectionRequest(myUid, peerId);
        setPeerConnection({ status: res.status === "accepted" ? "accepted" : "pending_sent", connectionId: res.id });
      }
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
    } catch (err) {
      toast({ title: "Could not connect", description: err.message, variant: "destructive" });
    } finally {
      setConnectBusy(false);
    }
  };

  const handleCommunityJoinRequest = async () => {
    if (!selectedCommunity || joinBusy) return;
    setJoinBusy(true);
    try {
      const action = selectedCommunity.hasRequested ? "leave" : "join";
      const res = await api.post(`/api/communities/${selectedCommunity._id}/${action}`);
      if (res?.community) setSelectedCommunity(res.community);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities });
    } catch (err) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    } finally {
      setJoinBusy(false);
    }
  };

  const connectedContacts = useMemo(() => {
    return (connectionData?.accepted || [])
      .map((c) => ((c.requester?._id || c.requester?.uid) === myUid ? c.recipient : c.requester))
      .filter((u) => u && (u._id || u.uid))
      .map((u) => ({ ...u, _id: u._id || u.uid }));
  }, [connectionData, myUid]);

  const filteredContacts = useMemo(() => {
    let list = connectedContacts.filter((c) => c._id !== myUid);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (c) =>
          c.name?.toLowerCase().includes(q) ||
          c.profile?.college?.toLowerCase().includes(q) ||
          c.college?.toLowerCase().includes(q)
      );
    }
    list = list.filter((c) => {
      const pref = convPrefs[`personal:${c._id}`];
      if (sidebarFilter === "archived") return Boolean(pref?.archived);
      if (sidebarFilter === "unread") return Boolean(pref?.markedUnread) && !pref?.archived;
      return !pref?.archived;
    });
    return list.sort((a, b) => {
      const pa = Boolean(convPrefs[`personal:${a._id}`]?.pinned);
      const pb = Boolean(convPrefs[`personal:${b._id}`]?.pinned);
      return pa === pb ? 0 : pa ? -1 : 1;
    });
  }, [connectedContacts, myUid, searchQuery, convPrefs, sidebarFilter]);

  const filteredCommunities = useMemo(() => {
    let list = communities;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((c) => c.name?.toLowerCase().includes(q) || c.category?.toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => {
      const pa = Boolean(convPrefs[`community:${a._id}`]?.pinned);
      const pb = Boolean(convPrefs[`community:${b._id}`]?.pinned);
      return pa === pb ? 0 : pa ? -1 : 1;
    });
  }, [communities, searchQuery, convPrefs]);

  const activePref = convPrefs[activeConvKey] || {};
  const visibleMessages = useMemo(() => {
    const clearedAt = activePref?.clearedAt ? new Date(activePref.clearedAt).getTime() : 0;
    return messages.filter((msg) => {
      if (Array.isArray(msg.deletedFor) && msg.deletedFor.includes(myUid)) return false;
      if (clearedAt && msg.createdAt && new Date(msg.createdAt).getTime() <= clearedAt) return false;
      if (mode !== "personal" && blockedUsers.has(getSenderId(msg))) return false;
      return true;
    });
  }, [messages, activePref?.clearedAt, myUid, mode, blockedUsers]);

  const pinnedMessages = useMemo(() => visibleMessages.filter((m) => m.isPinned && !m.isDeleted), [visibleMessages]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="bg-white rounded-2xl border border-[#DED7CC] shadow-card overflow-hidden h-[calc(100vh-140px)] flex flex-col md:flex-row">
        {/* Left Sidebar */}
        <div className="w-full md:w-80 lg:w-96 border-r border-[#DED7CC] flex flex-col bg-[#FAF7F2] shrink-0">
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

            <div className="grid grid-cols-3 p-1 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs">
              {[
                { id: "personal", label: "Personal" },
                { id: "public", label: "Public" },
                { id: "community", label: "Clubs" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  className={`py-1.5 rounded-lg font-medium transition-colors ${
                    mode === tab.id ? "bg-[#26364A] text-white shadow-xs font-semibold" : "text-[#74706A] hover:text-[#26364A]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {mode === "personal" && (
              <div className="flex gap-1.5 text-[11px]">
                {[
                  { id: "all", label: "All" },
                  { id: "unread", label: "Unread" },
                  { id: "archived", label: "Archived" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSidebarFilter(f.id)}
                    className={`px-2.5 py-1 rounded-full font-medium border ${
                      sidebarFilter === f.id
                        ? "bg-[#C65D3A] text-white border-[#C65D3A]"
                        : "bg-[#FAF7F2] text-[#74706A] border-[#DED7CC]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}

            <div className={`relative ${mode === "public" ? "hidden" : ""}`}>
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#74706A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={mode === "community" ? "Search clubs..." : "Search contacts..."}
                className="w-full pl-8 pr-3 py-1.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-lg text-xs placeholder-[#74706A] focus:outline-none focus:ring-1 focus:ring-[#C65D3A]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {mode === "public" ? (
              <div className="p-3 rounded-xl bg-[#F1EAE0] border border-[#DED7CC] flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#DED7CC] flex items-center justify-center text-[#C65D3A] shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#26364A]">Public Chat</p>
                  <p className="text-[11px] text-[#74706A] mt-0.5">Everyone on ClgJone - web and app</p>
                </div>
              </div>
            ) : mode === "community" ? (
              filteredCommunities.map((comm) => (
                <CommunityListItem
                  key={comm._id}
                  comm={comm}
                  active={selectedCommunity?._id === comm._id}
                  pref={convPrefs[`community:${comm._id}`]}
                  onSelect={(c) => {
                    setSelectedCommunity(c);
                    setSearchParams({ mode: "community", communityId: c._id });
                  }}
                />
              ))
            ) : filteredContacts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#74706A] space-y-2">
                <User className="w-8 h-8 mx-auto text-[#74706A]/40" />
                <p>No conversations match this filter.</p>
              </div>
            ) : (
              filteredContacts.map((contact) => (
                <ContactListItem
                  key={contact._id}
                  contact={contact}
                  active={peerId === contact._id}
                  online={isUserOnline(contact._id)}
                  pref={convPrefs[`personal:${contact._id}`]}
                  onSelect={(cId) => {
                    if (convPrefs[`personal:${cId}`]?.markedUnread) {
                      updatePref(`personal:${cId}`, { markedUnread: false });
                    }
                    setSearchParams({ mode: "personal", to: cId });
                  }}
                />
              ))
            )}
          </div>
        </div>

        {/* Right Chat Workspace */}
        <div
          className={`flex-1 flex flex-col bg-[#FAF7F2]/40 relative overflow-hidden ${
            isDraggingOver ? "ring-2 ring-inset ring-[#C65D3A] bg-[#C65D3A]/5" : ""
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
        >
          {(mode === "community" && !selectedCommunity) || (mode === "personal" && !peerId) ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-[#F1EAE0] border border-[#DED7CC] flex items-center justify-center text-[#26364A]">
                <Users className="w-8 h-8" />
              </div>
              <h3 className="font-display font-bold text-xl text-[#26364A]">
                {mode === "community" ? "Select a Club" : "Select a Conversation"}
              </h3>
              <p className="text-sm text-[#74706A] max-w-sm">
                Connect with verified college students or discuss campus plans and roommate openings.
              </p>
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="h-16 px-4 sm:px-6 border-b border-[#DED7CC] bg-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {mode === "personal" && activePeerUser?.profileImage ? (
                    <img
                      src={activePeerUser.profileImage}
                      alt={otherName}
                      className="w-10 h-10 rounded-xl object-cover border border-[#DED7CC]"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-[#26364A] text-white flex items-center justify-center font-bold text-sm">
                      {mode === "public" ? <Globe className="w-5 h-5" /> : mode === "community" ? <Users className="w-5 h-5" /> : otherName?.[0]?.toUpperCase() || "S"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-[#26364A] leading-tight truncate">
                      {mode === "public" ? "Public Chat" : mode === "community" ? selectedCommunity?.name : otherName}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#74706A]">
                      {mode === "personal" ? (
                        <>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isUserOnline(peerId) ? "bg-[#66856A]" : "bg-[#DED7CC]"
                            }`}
                          />
                          <span>
                            {isUserOnline(peerId) ? "Online" : formatLastSeen(getLastSeen(peerId) || activePeerUser?.lastSeen)}
                          </span>
                        </>
                      ) : mode === "community" ? (
                        <span>
                          {selectedCommunity?.memberCount || 1} members • {selectedCommunity?.category || "Hub"}
                        </span>
                      ) : (
                        <span>Everyone on ClgJone • Moderated</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 relative" ref={chatMenuRef}>
                  <button
                    type="button"
                    onClick={() => setShowAiAssist((v) => !v)}
                    className={`p-2 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors ${
                      showAiAssist ? "bg-[#C65D3A] text-white" : "text-[#26364A] hover:bg-[#F1EAE0]"
                    }`}
                    title="Flux AI Chat Assist"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span className="hidden sm:inline">AI Assist</span>
                  </button>

                  {mode === "community" && isCommunityMember && (
                    <button
                      type="button"
                      onClick={() => setShowPollDialog(true)}
                      className="p-2 rounded-xl text-[#26364A] hover:bg-[#F1EAE0]"
                      title="Community Polls"
                    >
                      <BarChart2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowRightDrawer((v) => !v)}
                    className={`p-2 rounded-xl ${showRightDrawer ? "bg-[#F1EAE0] text-[#C65D3A]" : "text-[#74706A] hover:bg-[#F1EAE0]"}`}
                    title="Shared Media & Search"
                  >
                    <PanelRightOpen className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setChatMenuOpen(!chatMenuOpen)}
                    className={`p-2 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0] ${
                      mode === "public" ? "hidden" : ""
                    }`}
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>

                  {chatMenuOpen && (
                    <div className="absolute right-0 top-11 w-52 bg-white border border-[#DED7CC] rounded-xl shadow-elevated py-1.5 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setChatMenuOpen(false);
                          updatePref(activeConvKey, { pinned: !activePref.pinned });
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                      >
                        <Pin className="w-3.5 h-3.5" /> {activePref.pinned ? "Unpin Chat" : "Pin Chat"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChatMenuOpen(false);
                          updatePref(activeConvKey, { muted: !activePref.muted });
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                      >
                        {activePref.muted ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                        {activePref.muted ? "Unmute Notifications" : "Mute Notifications"}
                      </button>
                      {mode === "personal" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              updatePref(activeConvKey, { archived: !activePref.archived });
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                          >
                            <Archive className="w-3.5 h-3.5" /> {activePref.archived ? "Unarchive" : "Archive Chat"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              updatePref(activeConvKey, { markedUnread: true });
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                          >
                            <Check className="w-3.5 h-3.5" /> Mark as Unread
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              updatePref(activeConvKey, { clearNow: true });
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                          >
                            <X className="w-3.5 h-3.5" /> Clear Chat for Me
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              setShowProfilePreview(true);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                          >
                            <User className="w-3.5 h-3.5" /> View Profile
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              setShowReportDialog(true);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#B94A48] hover:bg-[#B94A48]/10"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" /> Report Account
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              toggleBlock(peerId, otherName);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#B94A48] hover:bg-[#B94A48]/10"
                          >
                            <Ban className="w-3.5 h-3.5" /> {isBlocked ? "Unblock Student" : "Block Student"}
                          </button>
                        </>
                      )}
                      {mode === "community" && (
                        <>
                          {selectedCommunity?.isCreator && (
                            <button
                              type="button"
                              onClick={() => {
                                setChatMenuOpen(false);
                                setAnnouncementInput(selectedCommunity?.pinnedAnnouncement || "");
                                setShowAnnouncementDialog(true);
                              }}
                              className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                            >
                              <Megaphone className="w-3.5 h-3.5" /> Pin Announcement
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setChatMenuOpen(false);
                              setIsEditOpen(true);
                            }}
                            className="w-full flex items-center gap-2.5 px-4 py-2 text-[#26364A] hover:bg-[#F1EAE0]"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Community Details
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Pinned Announcement or Pinned Message Bar */}
              {mode === "community" && selectedCommunity?.pinnedAnnouncement && (
                <div className="px-4 py-2 bg-[#F1EAE0] border-b border-[#DED7CC] flex items-center gap-2 text-xs text-[#26364A]">
                  <Megaphone className="w-3.5 h-3.5 text-[#C65D3A] shrink-0" />
                  <span className="font-semibold">Announcement:</span>
                  <span className="truncate">{selectedCommunity.pinnedAnnouncement}</span>
                </div>
              )}

              {pinnedMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleJumpToMessage(pinnedMessages[pinnedMessages.length - 1]._id)}
                  className="px-4 py-1.5 bg-white border-b border-[#DED7CC] flex items-center gap-2 text-xs text-[#26364A] hover:bg-[#FAF7F2] text-left"
                >
                  <Pin className="w-3 h-3 text-[#C65D3A] shrink-0" />
                  <span className="truncate">Pinned: {pinnedMessages[pinnedMessages.length - 1].content || "Attachment"}</span>
                </button>
              )}

              {/* Main Body + Optional Right Drawer */}
              <div className="flex-1 flex min-h-0 overflow-hidden">
                <div className="flex-1 flex flex-col min-w-0">
                  <div ref={messagesContainerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3.5">
                    {hasMoreOlder && (
                      <div className="text-center py-2">
                        <button
                          type="button"
                          onClick={loadOlderMessages}
                          disabled={loadingOlder}
                          className="text-xs text-[#C65D3A] font-medium px-3 py-1 bg-white rounded-full border border-[#DED7CC]"
                        >
                          {loadingOlder ? "Loading..." : "↑ Load earlier messages"}
                        </button>
                      </div>
                    )}

                    {loadingChat && visibleMessages.length === 0 ? (
                      <div className="py-20 text-center space-y-2">
                        <Loader2 className="w-6 h-6 animate-spin text-[#C65D3A] mx-auto" />
                        <p className="text-xs text-[#74706A]">Loading messages...</p>
                      </div>
                    ) : communityLocked ? (
                      <div className="py-16 text-center text-xs text-[#74706A] space-y-2">
                        <Lock className="w-8 h-8 mx-auto text-[#74706A]/40" />
                        <p className="font-semibold text-[#26364A]">This club is for members only.</p>
                      </div>
                    ) : visibleMessages.length === 0 ? (
                      <div className="py-16 text-center text-xs text-[#74706A]">
                        <p className="font-semibold text-[#26364A]">No messages yet.</p>
                        <p>Say hello to start the conversation!</p>
                      </div>
                    ) : (
                      visibleMessages.map((msg) => {
                        const isMe = getSenderId(msg) === myUid;
                        const firestoreBacked = mode === "personal" || mode === "public";
                        const canEditNow =
                          mode === "community" ? isMe && !msg.isDeleted : firestoreBacked && canEditMessage(msg, isMe);
                        return (
                          <MessageBubble
                            key={msg._id || msg.clientTempId}
                            msg={msg}
                            isMe={isMe}
                            mode={mode}
                            currentUserId={myUid}
                            isStarred={starredIds.has(msg._id)}
                            selected={selectedMsgIds.has(msg._id)}
                            selectMode={selectMode}
                            onToggleSelect={(id) =>
                              setSelectedMsgIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              })
                            }
                            onReply={setReplyTo}
                            onJumpToMessage={handleJumpToMessage}
                            onReact={handleReact}
                            onCopy={(m) => {
                              navigator.clipboard?.writeText(m.content || "");
                              toast({ title: "Copied message" });
                            }}
                            onTogglePin={handleTogglePinMessage}
                            onToggleStar={(id) =>
                              setStarredIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              })
                            }
                            onForward={setForwardTarget}
                            onOpenMedia={(url, name) => setLightboxMedia({ url, name })}
                            onRetry={retryMessage}
                            onReport={!isMe ? (m) => { setReportTarget(m); setShowReportDialog(true); } : undefined}
                            onBlock={!isMe && !blockedUsers.has(getSenderId(msg)) ? (m) => toggleBlock(getSenderId(m), m.sender?.name) : undefined}
                            onEdit={canEditNow ? (m) => { setEditTarget(m); setEditText(m.content || ""); } : undefined}
                            onDelete={isMe || mode === "community" ? setDeleteTarget : undefined}
                          />
                        );
                      })
                    )}

                    {typingUser && (
                      <div className="flex justify-start">
                        <div className="bg-[#F1EAE0] text-[#74706A] px-4 py-2 rounded-2xl text-xs flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#74706A] animate-bounce" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#74706A] animate-bounce [animation-delay:0.2s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#74706A] animate-bounce [animation-delay:0.4s]" />
                          <span className="ml-1 text-[11px]">{typingUser} is typing...</span>
                        </div>
                      </div>
                    )}
                    <div ref={bottomRef} />
                  </div>

                  {/* AI Assist Bar */}
                  <ChatAiAssistBar
                    isOpen={showAiAssist}
                    onClose={() => setShowAiAssist(false)}
                    draftText={input}
                    onApplyDraft={(text) => setInput(text)}
                    recentMessages={visibleMessages}
                    mode={mode}
                    peerId={peerId}
                    communityId={selectedCommunity?._id}
                  />

                  {/* Reply Preview */}
                  {replyTo && (
                    <div className="px-4 py-2 bg-[#FAF7F2] border-t border-[#DED7CC] flex items-center justify-between text-xs">
                      <div className="border-l-2 border-[#C65D3A] pl-2 min-w-0">
                        <span className="font-semibold text-[#26364A] block text-[11px]">
                          Replying to {replyTo.sender?.name || "Student"}
                        </span>
                        <span className="text-[#74706A] truncate block">{replyTo.content || "Attachment"}</span>
                      </div>
                      <button type="button" onClick={() => setReplyTo(null)} className="p-1 text-[#74706A]">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Upload Progress / Attachment Preview */}
                  {isUploading && (
                    <div className="px-4 py-2 bg-white border-t border-[#DED7CC] flex items-center justify-between text-xs">
                      <span className="text-[#26364A] font-medium">Uploading... {uploadProgress}%</span>
                      <button
                        type="button"
                        onClick={() => uploadAbortRef.current?.abort()}
                        className="text-[#B94A48] font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {attachedMedia && !isUploading && (
                    <div className="px-4 py-2 bg-white border-t border-[#DED7CC] flex items-center justify-between text-xs">
                      <span className="truncate max-w-xs font-medium text-[#26364A]">
                        Attached: {attachedMedia.name}
                      </span>
                      <button type="button" onClick={() => setAttachedMedia(null)} className="p-1 text-[#74706A]">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Composer */}
                  <div className="p-3 sm:p-4 bg-white border-t border-[#DED7CC]">
                    {isBlocked ? (
                      <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A] space-y-2">
                        <p>You blocked {otherName}.</p>
                        <Button size="sm" variant="outline" onClick={() => toggleBlock(peerId, otherName)} className="text-xs">
                          Unblock
                        </Button>
                      </div>
                    ) : mode === "personal" && blockedByPeer ? (
                      <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A]">
                        You can't reply to this conversation.
                      </div>
                    ) : communityLocked ? (
                      <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A] space-y-2">
                        <p className="font-semibold text-[#26364A]">
                          {selectedCommunity?.hasRequested
                            ? `Join request sent for ${selectedCommunity?.name}.`
                            : `Request to join ${selectedCommunity?.name} to chat.`}
                        </p>
                        <Button size="sm" onClick={handleCommunityJoinRequest} disabled={joinBusy} className="text-xs">
                          {selectedCommunity?.hasRequested ? "Cancel request" : "Request to join"}
                        </Button>
                      </div>
                    ) : mode === "personal" && peerId && !canChatWithPeer ? (
                      <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A] space-y-2">
                        <p className="font-semibold text-[#26364A]">
                          {peerConnection.status === "pending_sent"
                            ? `Request sent - you can chat once ${otherName} accepts.`
                            : `Connect with ${otherName} to start chatting.`}
                        </p>
                        {peerConnection.status !== "pending_sent" && (
                          <Button size="sm" onClick={handleConnectFromChat} disabled={connectBusy} className="text-xs">
                            {peerConnection.status === "pending_received" ? "Accept request" : "Send connect request"}
                          </Button>
                        )}
                      </div>
                    ) : showVoiceRecorder ? (
                      <VoiceRecorder
                        onSendVoice={handleSendVoice}
                        onCancel={() => setShowVoiceRecorder(false)}
                        disabled={isUploading}
                      />
                    ) : (
                      <div className="flex items-end gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          className="hidden"
                          onChange={handleFileUpload}
                          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.txt"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isUploading}
                          className="p-2.5 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0]"
                          title="Attach file, image, video, or PDF"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowVoiceRecorder(true)}
                          className="p-2.5 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0]"
                          title="Record voice message"
                        >
                          <Mic className="w-4 h-4" />
                        </button>
                        <textarea
                          value={input}
                          onChange={handleInputChange}
                          onPaste={handlePaste}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              send();
                            }
                          }}
                          placeholder="Type a message, paste an image, or drop a file..."
                          rows={1}
                          className="flex-1 px-4 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A] resize-none max-h-24"
                        />
                        <Button
                          variant="hero"
                          size="sm"
                          onClick={send}
                          disabled={(!input.trim() && !attachedMedia) || isBlocked}
                          className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] h-10 px-4 rounded-xl"
                        >
                          <Send className="w-4 h-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Media/Docs/Links/Search Drawer */}
                <MediaGalleryDrawer
                  isOpen={showRightDrawer}
                  onClose={() => setShowRightDrawer(false)}
                  messages={visibleMessages}
                  onOpenMedia={(url, name) => setLightboxMedia({ url, name })}
                  onJumpToMessage={handleJumpToMessage}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Full-Screen Media Lightbox */}
      <Dialog open={Boolean(lightboxMedia)} onOpenChange={(open) => !open && setLightboxMedia(null)}>
        <DialogContent className="max-w-3xl bg-[#111827] border-none p-4 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-white text-sm truncate">{lightboxMedia?.name || "Media"}</DialogTitle>
          </DialogHeader>
          {lightboxMedia && (
            <img src={lightboxMedia.url} alt={lightboxMedia.name} className="max-h-[75vh] w-auto mx-auto rounded-lg object-contain" />
          )}
        </DialogContent>
      </Dialog>

      {/* Forward Message Dialog */}
      <Dialog open={Boolean(forwardTarget)} onOpenChange={(open) => !open && setForwardTarget(null)}>
        <DialogContent className="max-w-sm bg-white border border-[#DED7CC] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-base text-[#26364A] flex items-center gap-2">
              <Forward className="w-4 h-4 text-[#C65D3A]" /> Forward Message
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-60 overflow-y-auto space-y-1.5 pt-2">
            {connectedContacts.map((c) => (
              <button
                key={c._id}
                type="button"
                onClick={() => handleForwardToPeer(c._id)}
                className="w-full text-left p-2.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F1EAE0] text-xs font-medium text-[#26364A]"
              >
                {c.name}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Community Polls Dialog */}
      <Dialog open={showPollDialog} onOpenChange={setShowPollDialog}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-base text-[#26364A]">Community Polls</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pt-2 text-xs">
            <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] space-y-2">
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a poll question..."
                className="w-full px-3 py-1.5 rounded-lg border border-[#DED7CC] bg-white"
              />
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={opt}
                  onChange={(e) => setPollOptions((prev) => prev.map((o, i) => (i === idx ? e.target.value : o)))}
                  placeholder={`Option ${idx + 1}`}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#DED7CC] bg-white"
                />
              ))}
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() => pollOptions.length < 5 && setPollOptions((prev) => [...prev, ""])}
                  className="text-[#C65D3A] font-medium"
                >
                  + Add Option
                </button>
                <Button size="sm" onClick={handleCreatePoll} className="bg-[#26364A] text-white text-xs">
                  Create Poll
                </Button>
              </div>
            </div>

            {polls.map((poll) => {
              const totalVotes = (poll.options || []).reduce((acc, o) => acc + (o.votes?.length || 0), 0);
              return (
                <div key={poll._id} className="p-3 rounded-xl border border-[#DED7CC] space-y-2">
                  <p className="font-semibold text-[#26364A]">{poll.question}</p>
                  {(poll.options || []).map((opt) => {
                    const count = opt.votes?.length || 0;
                    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                    const voted = opt.votes?.includes(myUid);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleVotePoll(poll._id, opt.id)}
                        className={`w-full text-left px-3 py-1.5 rounded-lg border flex items-center justify-between ${
                          voted ? "border-[#C65D3A] bg-[#C65D3A]/10" : "border-[#DED7CC] bg-[#FAF7F2]"
                        }`}
                      >
                        <span>{opt.text}</span>
                        <span className="font-semibold text-[#74706A]">{pct}% ({count})</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Pin Announcement Dialog */}
      <Dialog open={showAnnouncementDialog} onOpenChange={setShowAnnouncementDialog}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-base text-[#26364A]">Pin Community Announcement</DialogTitle>
          </DialogHeader>
          <textarea
            value={announcementInput}
            onChange={(e) => setAnnouncementInput(e.target.value)}
            rows={3}
            placeholder="Write an announcement (leave empty to clear)..."
            className="w-full p-3 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowAnnouncementDialog(false)}>Cancel</Button>
            <Button size="sm" onClick={handleSaveAnnouncement} className="bg-[#C65D3A] text-white">Save</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Profile Preview Dialog */}
      <Dialog open={showProfilePreview} onOpenChange={setShowProfilePreview}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Student Profile Preview</DialogTitle>
          </DialogHeader>
          {activePeerUser && (
            <div className="space-y-4 pt-2 text-xs">
              <p className="font-bold text-base text-[#26364A]">{activePeerUser.name}</p>
              <p className="text-[#74706A]">{activePeerUser.profile?.college || activePeerUser.college}</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => { setShowProfilePreview(false); navigate(`/profile?id=${activePeerUser._id}`); }} className="bg-[#C65D3A] text-white">
                  View Full Profile
                </Button>
                <Button variant="outline" size="sm" onClick={() => setShowProfilePreview(false)}>Close</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Message Dialog */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Edit Message</DialogTitle>
          </DialogHeader>
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            rows={3}
            className="w-full p-3 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button size="sm" onClick={saveEdit} className="bg-[#C65D3A] text-white">Save</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Message Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Delete message?</DialogTitle>
            <DialogDescription className="text-xs text-[#74706A]">
              Choose whether to remove this message only for you or for everyone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-3">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="outline" size="sm" onClick={() => confirmDelete("me")}>Delete for me</Button>
            {getSenderId(deleteTarget) === myUid && (
              <Button variant="destructive" size="sm" onClick={() => confirmDelete("everyone")} className="bg-[#B94A48] text-white">
                Delete for everyone
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Report Dialog */}
      <Dialog open={showReportDialog} onOpenChange={(open) => { setShowReportDialog(open); if (!open) setReportTarget(null); }}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">
              {reportTarget ? "Report Message" : "Report Student Account"}
            </DialogTitle>
          </DialogHeader>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="Explain the issue..."
            rows={4}
            className="w-full p-3 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowReportDialog(false)}>Cancel</Button>
            <Button variant="destructive" size="sm" onClick={handleReportUser} className="bg-[#B94A48] text-white">Submit</Button>
          </div>
        </DialogContent>
      </Dialog>

      <CreateCommunityModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities })}
      />
      <EditCommunityModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        community={selectedCommunity}
        onUpdated={() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities })}
      />
    </div>
  );
};

export default Chat;
