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
  CheckCheck,
  Clock,
  RotateCcw,
  Search,
  X,
  FileText,
  Globe,
  Flag,
  Lock,
  Pencil,
  Trash2,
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
import { CreateCommunityModal } from "@/components/CreateCommunityModal";
import { EditCommunityModal } from "@/components/EditCommunityModal";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const getSenderId = (message) => message?.sender?._id || message?.sender || "";

// Firestore community_rooms/{id} for a community chat - used for both
// listening and sending so they always match.
const getCommunityRoomKey = (community) =>
  community?.roomId ||
  community?.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
  community?._id ||
  "global";

// Public Chat = community_rooms/global, the same room as the mobile app's "Community" chat
const PUBLIC_ROOM_ID = "global";

const isPdfAttachment = (msg) =>
  msg.type === "pdf" ||
  msg.media?.kind === "pdf" ||
  msg.media?.mimeType === "application/pdf" ||
  /\.pdf($|\?)/i.test(msg.media?.url || msg.fileUrl || "");

const formatTime = (dateString) => {
  if (!dateString) return "";
  const d = new Date(dateString);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

// Memoized message bubble to eliminate unnecessary re-renders on keystroke or sibling updates
const MessageBubble = React.memo(({ msg, isMe, mode, onRetry, onReport, onEdit, onDelete, onBlock }) => {
  const isPending = msg.status === "pending";
  const isFailed = msg.status === "failed";

  return (
    <div className={`flex ${isMe ? "justify-end" : "justify-start"} group`}>
      <div
        className={`max-w-[75%] sm:max-w-md p-3.5 rounded-2xl text-sm leading-relaxed shadow-xs transition-opacity ${
          isPending ? "opacity-75" : "opacity-100"
        } ${
          isFailed
            ? "bg-red-50 border border-red-200 text-red-950 rounded-tr-xs"
            : isMe
            ? "bg-[#26364A] text-white rounded-tr-xs"
            : "bg-[#F1EAE0] text-[#242424] rounded-tl-xs"
        }`}
      >
        {!isMe && (mode === "community" || mode === "public") && (
          <span className="block text-[11px] font-bold text-[#C65D3A] mb-1">
            {msg.sender?.name || "Student"}
          </span>
        )}

        {(msg.media?.url || msg.media?.data || msg.imageUrl) && isPdfAttachment(msg) && (
          <a
            href={msg.media?.url || msg.fileUrl || msg.imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-2 flex items-center gap-2 rounded-lg border border-black/10 bg-white/60 px-3 py-2 text-[#242424] hover:bg-white"
          >
            <FileText className="w-5 h-5 text-[#C65D3A] shrink-0" />
            <span className="truncate font-medium">{msg.media?.name || msg.fileName || "Document.pdf"}</span>
          </a>
        )}

        {(msg.media?.url || msg.media?.data || msg.imageUrl) && !isPdfAttachment(msg) && (
          <div className="mb-2 rounded-lg overflow-hidden border border-black/10">
            <img
              src={msg.media?.url || msg.media?.data || msg.imageUrl}
              alt="attachment"
              className="max-h-60 w-auto object-cover"
              loading="lazy"
            />
          </div>
        )}

        {msg.isDeleted ? (
          <p className="italic opacity-70">This message was deleted</p>
        ) : (
          msg.content && <p className="whitespace-pre-wrap break-words">{msg.content}</p>
        )}

        {/* Message Status and Time Footer */}
        <div
          className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
            isFailed
              ? "text-red-700 font-medium"
              : isMe
              ? "text-gray-300"
              : "text-[#74706A]"
          }`}
        >
          {/* Message actions (show on hover): mine = Edit (2 min) / Delete, others = Report / Block */}
          {!msg.isDeleted && !isPending && !isFailed && (onEdit || onDelete || onReport || onBlock) && (
            <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-2 mr-1 transition-opacity">
              {onEdit && (
                <button type="button" onClick={() => onEdit(msg)} className="flex items-center gap-0.5 hover:underline" title="Edit (within 2 minutes of sending)">
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Edit</span>
                </button>
              )}
              {onDelete && (
                <button type="button" onClick={() => onDelete(msg)} className="flex items-center gap-0.5 hover:underline" title="Delete for everyone">
                  <Trash2 className="w-2.5 h-2.5" />
                  <span>Delete</span>
                </button>
              )}
              {onReport && (
                <button type="button" onClick={() => onReport(msg)} className="flex items-center gap-0.5 text-[#B94A48] hover:underline" title="Report this message">
                  <Flag className="w-2.5 h-2.5" />
                  <span>Report</span>
                </button>
              )}
              {onBlock && (
                <button type="button" onClick={() => onBlock(msg)} className="flex items-center gap-0.5 text-[#B94A48] hover:underline" title="Block this student">
                  <Ban className="w-2.5 h-2.5" />
                  <span>Block</span>
                </button>
              )}
            </span>
          )}
          {msg.isEdited && !msg.isDeleted && <span className="italic">edited</span>}
          <span>{formatTime(msg.createdAt || new Date())}</span>
          {isMe && (
            <>
              {isPending ? (
                <span className="flex items-center gap-1 text-[10px] text-gray-300 italic" title="Sending...">
                  <Clock className="w-3 h-3 animate-spin" />
                  <span>Sending</span>
                </span>
              ) : isFailed ? (
                <button
                  type="button"
                  onClick={() => onRetry(msg)}
                  className="flex items-center gap-1 text-red-700 bg-red-100 hover:bg-red-200 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors"
                  title="Click to retry sending"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Retry</span>
                </button>
              ) : (
                <CheckCheck className="w-3.5 h-3.5 text-[#D6A84F]" />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
});

// Memoized sidebar contact item
const ContactListItem = React.memo(({ contact, active, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(contact._id)}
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
        loading="lazy"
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
));

// Memoized sidebar community item
const CommunityListItem = React.memo(({ comm, active, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(comm)}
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
        <span className="text-[10px] text-[#74706A] flex items-center gap-1">
          {!comm.isMember && !comm.isCreator && <Lock className="w-3 h-3" title="Members only" />}
          {comm.memberCount || 1}m
        </span>
      </div>
      <p className="text-[11px] text-[#74706A] truncate mt-0.5">
        {comm.category || "General Hub"}
      </p>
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

  const [mode, setMode] = useState(
    requestedMode === "community" || requestedMode === "public" ? requestedMode : "personal"
  );
  // Public Chat: message being reported, and time of my last message (2s cooldown)
  const [reportTarget, setReportTarget] = useState(null);
  const lastPublicSendRef = useRef(0);
  const [joinBusy, setJoinBusy] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [attachedMedia, setAttachedMedia] = useState(null);
  const [otherName, setOtherName] = useState("Chat");
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);

  // Profile preview & report/block states
  const [showProfilePreview, setShowProfilePreview] = useState(false);
  const [activePeerUser, setActivePeerUser] = useState(null);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportReason, setReportReason] = useState("");
  // Block (same as mobile): users/{me}.blockedUsers - Firestore rules stop blocked people messaging me
  const [blockedUsers, setBlockedUsers] = useState(() => new Set());
  const [blockedByPeer, setBlockedByPeer] = useState(false);
  const isBlocked = mode === "personal" && Boolean(peerId) && blockedUsers.has(peerId);
  const activeChatIdRef = useRef(null);
  // Edit / delete my own message
  const [editTarget, setEditTarget] = useState(null);
  const [editText, setEditText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Privacy: direct chat only after the connection request is accepted (same as mobile)
  const [peerConnection, setPeerConnection] = useState({ status: "loading", connectionId: null });
  const [connectBusy, setConnectBusy] = useState(false);

  // Shared queries
  const queryClient = useQueryClient();
  const { data: contacts = [] } = useUsersQuery();
  const { data: communities = [] } = useCommunitiesQuery();
  const { data: connectionData } = useConnectionsQuery();
  const [selectedCommunity, setSelectedCommunity] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);

  // Refs for performance and caching
  const conversationCacheRef = useRef({});
  const activeAbortControllerRef = useRef(null);
  const isAtBottomRef = useRef(true);
  const typingTimeoutRef = useRef(null);
  const chatMenuRef = useRef(null);
  const bottomRef = useRef(null);
  const messagesContainerRef = useRef(null);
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

  // Sync selected community whenever communities list or URL param changes
  useEffect(() => {
    if (communities.length > 0) {
      const active = communities.find((c) => c._id === communityIdParam) || communities[0];
      setSelectedCommunity(active);
    } else {
      setSelectedCommunity(null);
    }
  }, [communities, communityIdParam]);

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

  // Fetch target peer profile when in personal mode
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

  // Check whether I'm connected with the person I'm trying to chat with
  useEffect(() => {
    const myUid = user?.uid || user?._id;
    if (mode !== "personal" || !peerId || !myUid) return;
    let cancelled = false;
    setPeerConnection({ status: "loading", connectionId: null });
    getConnectionStatusForUI(myUid, peerId)
      .then((res) => !cancelled && setPeerConnection(res))
      .catch(() => !cancelled && setPeerConnection({ status: "none", connectionId: null }));
    return () => {
      cancelled = true;
    };
  }, [mode, peerId, user]);

  const canChatWithPeer = mode !== "personal" || peerConnection.status === "accepted";

  useEffect(() => subscribeToBlockedUsers(user?.uid || user?._id, setBlockedUsers), [user]);
  useEffect(() => {
    setBlockedByPeer(false);
    if (mode !== "personal" || !peerId) return undefined;
    return subscribeToBlockedBy(user?.uid || user?._id, peerId, setBlockedByPeer);
  }, [mode, peerId, user]);

  // Communities are members-only: join request first, creator approves
  const isCommunityMember = Boolean(selectedCommunity?.isMember || selectedCommunity?.isCreator);
  const communityLocked = mode === "community" && Boolean(selectedCommunity) && !isCommunityMember;

  const handleCommunityJoinRequest = async () => {
    if (!selectedCommunity || joinBusy) return;
    setJoinBusy(true);
    try {
      const action = selectedCommunity.hasRequested ? "leave" : "join";
      const res = await api.post(`/api/communities/${selectedCommunity._id}/${action}`);
      if (res?.community) setSelectedCommunity(res.community);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities });
      toast({
        title: res?.message || "Updated",
        description:
          action === "join"
            ? `The creator of ${selectedCommunity.name} will review your request.`
            : "Your join request was cancelled.",
      });
    } catch (err) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    } finally {
      setJoinBusy(false);
    }
  };

  const handleConnectFromChat = async () => {
    const myUid = user?.uid || user?._id;
    if (!peerId || !myUid || connectBusy) return;
    setConnectBusy(true);
    try {
      if (peerConnection.status === "pending_received") {
        await acceptConnectionRequest(peerConnection.connectionId, myUid);
        setPeerConnection({ ...peerConnection, status: "accepted" });
        toast({ title: "Connected!", description: "You can chat now." });
      } else {
        const res = await sendConnectionRequest(myUid, peerId);
        setPeerConnection({
          status: res.status === "accepted" ? "accepted" : "pending_sent",
          connectionId: res.id,
        });
        toast({
          title: res.status === "accepted" ? "Connected!" : "Request sent",
          description: res.status === "accepted" ? "You can chat now." : "You can chat once they accept.",
        });
      }
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
    } catch (err) {
      toast({ title: "Could not connect", description: err.message, variant: "destructive" });
    } finally {
      setConnectBusy(false);
    }
  };

  // Load and cache messages with instant cached view & background reconciliation
  useEffect(() => {
    if (!user) return;

    // Direct chats: Firestore only (chats/{id}/messages - the mobile app's
    // location). The Express server keeps a separate copy elsewhere, which is
    // why messages used to disappear after a reload.
    if (mode === "personal") {
      const currentUid = user?.uid || user?._id;
      setHasMoreOlder(false);
      if (!peerId || !currentUid || peerConnection.status !== "accepted") {
        setMessages([]);
        setLoadingChat(peerConnection.status === "loading" && Boolean(peerId));
        return;
      }
      setLoadingChat(true);
      setMessages([]);
      let unsub = null;
      let cancelled = false;
      getOrCreatePersonalChat(currentUid, peerId)
        .then((chat) => {
          if (cancelled) return;
          activeChatIdRef.current = chat.id;
          // Opening the chat clears my unread badge (on web and mobile)
          markPersonalChatRead(chat.id, currentUid);
          unsub = subscribeToChatMessages(
            chat.id,
            (liveMessages) => {
              if (cancelled) return;
              if (liveMessages[liveMessages.length - 1]?.senderId === peerId) {
                markPersonalChatRead(chat.id, currentUid);
              }
              const savedTempIds = new Set(liveMessages.map((m) => m.clientTempId).filter(Boolean));
              setMessages((prev) => {
                // keep only my unsent / failed bubbles that aren't saved yet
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
        .catch((e) => {
          console.warn("[Firestore Chat] Could not open chat:", e);
          if (!cancelled) setLoadingChat(false);
        });
      return () => {
        cancelled = true;
        if (typeof unsub === "function") unsub();
      };
    }

    // Public Chat: Firestore only (community_rooms/global) - same room and
    // fields as the mobile app, so messages show on both.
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

    // Members-only community I haven't joined: show nothing until approved
    if (mode === "community" && selectedCommunity && !selectedCommunity.isMember && !selectedCommunity.isCreator) {
      setHasMoreOlder(false);
      setMessages([]);
      setLoadingChat(false);
      return;
    }

    const convKey =
      mode === "community"
        ? selectedCommunity
          ? `community:${selectedCommunity._id}`
          : ""
        : peerId
        ? `personal:${peerId}`
        : "";

    if (!convKey) {
      setMessages([]);
      setLoadingChat(false);
      return;
    }

    // Display cached conversation messages immediately with 0ms visual delay
    const cached = conversationCacheRef.current[convKey];
    if (cached && Array.isArray(cached.messages) && cached.messages.length > 0) {
      setMessages(cached.messages);
      setHasMoreOlder(cached.hasMore !== false);
      setLoadingChat(false);
    } else {
      setLoadingChat(true);
      setMessages([]);
    }

    // Cancel any previous in-flight conversation fetch request
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    activeAbortControllerRef.current = abortController;

    const endpoint =
      mode === "community"
        ? `/api/communities/${selectedCommunity._id}/messages?limit=50`
        : `/api/messages/${peerId}?limit=50`;

    api
      .get(endpoint, { signal: abortController.signal })
      .then((data) => {
        if (abortController.signal.aborted) return;
        const fetchedMessages = Array.isArray(data) ? data : data.messages || [];

        setMessages((prev) => {
          // Retain any pending or failed messages created optimistically during fetch
          const pending = prev.filter((m) => m.status === "pending" || m.status === "failed");
          const existingIds = new Set(fetchedMessages.map((m) => m._id?.toString()));
          const retainedPending = pending.filter(
            (p) => !existingIds.has(p._id?.toString()) && !existingIds.has(p.clientTempId)
          );
          return [...fetchedMessages, ...retainedPending];
        });

        const hasMore = fetchedMessages.length >= 50;
        setHasMoreOlder(hasMore);

        // Store confirmed conversation snapshot in cache
        conversationCacheRef.current[convKey] = {
          messages: fetchedMessages,
          hasMore,
          fetchedAt: Date.now(),
        };
      })
      .catch((err) => {
        if (err.name === "AbortError" || abortController.signal.aborted) return;
        console.error("Failed to load conversation messages:", err);
        if (!cached) {
          setMessages([]);
        }
      })
      .finally(() => {
        if (!abortController.signal.aborted) {
          setLoadingChat(false);
        }
      });

    // Real-time bidirectional Firestore synchronization
    let unsubFirestore = null;
    const currentUid = user?.uid || user?._id;

    if (mode === "personal" && peerId && currentUid) {
      getOrCreatePersonalChat(currentUid, peerId)
        .then((chat) => {
          if (abortController.signal.aborted) return;
          // Opening the chat clears my unread badge (on web and mobile)
          markPersonalChatRead(chat.id, currentUid);
          unsubFirestore = subscribeToChatMessages(chat.id, (liveMessages) => {
            if (abortController.signal.aborted || !liveMessages?.length) return;
            // A new message from the other person arrived while this chat is open
            if (liveMessages[liveMessages.length - 1]?.senderId === peerId) {
              markPersonalChatRead(chat.id, currentUid);
            }
            setMessages((prev) => {
              const pending = prev.filter((m) => m.status === "pending" || m.status === "failed");
              const messageMap = new Map();
              prev.forEach((m) => {
                if (m._id) messageMap.set(m._id.toString(), m);
              });
              liveMessages.forEach((lm) => {
                messageMap.set(lm._id.toString(), lm);
              });
              pending.forEach((p) => {
                if (!messageMap.has(p._id?.toString()) && !messageMap.has(p.clientTempId)) {
                  messageMap.set(p._id?.toString() || p.clientTempId, p);
                }
              });
              return Array.from(messageMap.values()).sort(
                (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
              );
            });
            setLoadingChat(false);
          });
        })
        .catch((e) => {
          console.warn("[Firestore Chat] Error initializing personal listener:", e);
        });
    } else if (mode === "community" && selectedCommunity) {
      const roomKey = getCommunityRoomKey(selectedCommunity);

      unsubFirestore = subscribeToCommunityMessages(roomKey, (liveMessages) => {
        if (abortController.signal.aborted || !liveMessages?.length) return;
        setMessages((prev) => {
          const pending = prev.filter((m) => m.status === "pending" || m.status === "failed");
          const messageMap = new Map();
          prev.forEach((m) => {
            if (m._id) messageMap.set(m._id.toString(), m);
          });
          // Website messages are saved twice (server + Firestore) - show one copy
          const knownTempIds = new Set(
            prev.filter((m) => m.status !== "pending" && m.status !== "failed").map((m) => m.clientTempId).filter(Boolean)
          );
          liveMessages.forEach((lm) => {
            if (lm.clientTempId && knownTempIds.has(lm.clientTempId)) return;
            messageMap.set(lm._id.toString(), lm);
          });
          pending.forEach((p) => {
            if (!messageMap.has(p._id?.toString()) && !messageMap.has(p.clientTempId)) {
              messageMap.set(p._id?.toString() || p.clientTempId, p);
            }
          });
          return Array.from(messageMap.values()).sort(
            (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
          );
        });
        setLoadingChat(false);
      });
    }

    return () => {
      abortController.abort();
      if (typeof unsubFirestore === "function") {
        unsubFirestore();
      }
    };
  }, [user, mode, selectedCommunity, peerId, peerConnection.status]);

  // Handle older messages pagination with scroll preservation
  const loadOlderMessages = async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    const oldest = messages[0];
    if (!oldest?.createdAt) return;

    setLoadingOlder(true);
    const container = messagesContainerRef.current;
    const previousScrollHeight = container?.scrollHeight || 0;

    try {
      let older = [];
      if (mode === "community" && selectedCommunity) {
        older = await api.get(
          `/api/communities/${selectedCommunity._id}/messages?limit=50&before=${encodeURIComponent(
            oldest.createdAt
          )}`
        );
      } else if (mode === "personal" && peerId) {
        older = await api.get(
          `/api/messages/${peerId}?limit=50&before=${encodeURIComponent(oldest.createdAt)}`
        );
      }

      const olderList = Array.isArray(older) ? older : older.messages || [];
      if (olderList.length < 50) {
        setHasMoreOlder(false);
      }

      if (olderList.length > 0) {
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m._id?.toString()));
          const filtered = olderList.filter((m) => !existingIds.has(m._id?.toString()));
          return [...filtered, ...prev];
        });

        // Preserve scroll position without jumping
        requestAnimationFrame(() => {
          if (container) {
            container.scrollTop = container.scrollHeight - previousScrollHeight;
          }
        });
      }
    } catch (err) {
      console.error("Failed to load older messages:", err);
    } finally {
      setLoadingOlder(false);
    }
  };

  // Socket.IO real-time event listeners with deduplication and presence cleanup
  useEffect(() => {
    let socket = getSocket();
    if (!socket && user?._id) {
      socket = initiateSocketConnection(user._id);
    }
    if (!socket) return;

    if (mode === "community" && selectedCommunity && isCommunityMember) {
      socket.emit("join_community", selectedCommunity._id);
    }

    const handleIncomingMessage = (msg) => {
      if (!msg) return;

      if (mode === "community") {
        const msgRoomId = msg.roomId || msg.communityId;
        if (msgRoomId !== selectedCommunity?._id?.toString()) return;
      } else if (mode === "personal" && peerId) {
        const msgSenderId = getSenderId(msg)?.toString();
        const msgReceiverId = (msg.receiver?._id || msg.receiver || msg.recipient)?.toString();
        const currentUserId = user?._id?.toString();
        const activePeerId = peerId.toString();

        const isRelevant =
          (msgSenderId === activePeerId && msgReceiverId === currentUserId) ||
          (msgSenderId === currentUserId && msgReceiverId === activePeerId);
        if (!isRelevant) return;
      } else {
        return;
      }

      setMessages((prev) => {
        // Reconcile optimistic message by clientTempId or _id
        const existingIndex = prev.findIndex(
          (m) =>
            (m.clientTempId && msg.clientTempId && m.clientTempId === msg.clientTempId) ||
            (m._id && msg._id && m._id.toString() === msg._id.toString())
        );

        let updatedList;
        if (existingIndex !== -1) {
          updatedList = [...prev];
          updatedList[existingIndex] = { ...msg, status: "sent" };
        } else {
          updatedList = [...prev, { ...msg, status: "sent" }];
        }

        // Keep active conversation cache synchronized
        const convKey =
          mode === "community" ? `community:${selectedCommunity?._id}` : `personal:${peerId}`;
        if (conversationCacheRef.current[convKey]) {
          conversationCacheRef.current[convKey].messages = updatedList;
        }

        return updatedList;
      });

      // Auto-scroll to bottom only if user is already near bottom or it's their own message
      const isFromMe = getSenderId(msg)?.toString() === user?._id?.toString();
      if (isFromMe || isAtBottomRef.current) {
        requestAnimationFrame(() => {
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        });
      }
    };

    const handleTypingEvent = (data = {}) => {
      if (mode === "personal" && data.senderId === peerId) {
        setIsOtherTyping(Boolean(data.isTyping));
      }
    };

    const handleStopTypingEvent = (data = {}) => {
      if (mode === "personal" && data.senderId === peerId) {
        setIsOtherTyping(false);
      }
    };

    socket.on("receive_message", handleIncomingMessage);
    socket.on("community_message", handleIncomingMessage);
    socket.on("typing", handleTypingEvent);
    socket.on("stop_typing", handleStopTypingEvent);

    return () => {
      if (mode === "community" && selectedCommunity) {
        socket.emit("leave_community", selectedCommunity._id);
      }
      socket.off("receive_message", handleIncomingMessage);
      socket.off("community_message", handleIncomingMessage);
      socket.off("typing", handleTypingEvent);
      socket.off("stop_typing", handleStopTypingEvent);
    };
  }, [mode, selectedCommunity, isCommunityMember, peerId, user?._id]);

  // Track scroll position to prevent disruptive autoscrolls when browsing history
  const handleScroll = (e) => {
    const el = e.target;
    isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;

    // Optional auto-trigger of older messages when reaching top
    if (el.scrollTop === 0 && hasMoreOlder && !loadingOlder) {
      loadOlderMessages();
    }
  };

  // Save one direct message in Firestore (mobile-compatible), only when connected
  const sendDirectMessage = useCallback(
    async ({ content, media, clientTempId }) => {
      if (peerConnection.status !== "accepted") {
        throw new Error("You can message this student after they accept your connection request.");
      }
      const myUid = user?.uid || user?._id;
      const chat = await getOrCreatePersonalChat(myUid, peerId);
      await sendPersonalChatMessage({
        chatId: chat.id,
        senderId: myUid,
        senderName: user?.name,
        senderAvatarUrl: user?.avatarUrl || user?.profileImage,
        receiverId: peerId,
        content,
        media,
        clientTempId,
      });
    },
    [peerConnection.status, user, peerId]
  );

  // Save one Public Chat message in Firestore (community_rooms/global, like mobile)
  const sendPublicMessage = useCallback(
    async ({ content, media, clientTempId }) => {
      await sendCommunityChatMessage({
        roomId: PUBLIC_ROOM_ID,
        senderId: user?.uid || user?._id,
        senderName: user?.name,
        senderAvatarUrl: user?.avatarUrl || user?.profileImage,
        content,
        media,
        clientTempId,
      });
    },
    [user]
  );

  // Instant optimistic message sending with client temporary ID and background persistence
  const send = async () => {
    if ((!input.trim() && !attachedMedia) || isBlocked) return;
    if (communityLocked) return;
    const content = input.trim();
    const media = attachedMedia;

    // Public Chat moderation: block abusive words + 2 second gap between messages.
    // The text stays in the box so it can be edited.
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

    // Immediately clear composer to allow fast consecutive message composition
    setInput("");
    setAttachedMedia(null);

    // Cancel typing broadcast immediately
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    const socket = getSocket();
    if (socket && mode === "personal" && peerId) {
      socket.emit("stop_typing", { senderId: user?._id, receiverId: peerId });
    }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const optimisticMsg = {
      _id: tempId,
      clientTempId: tempId,
      chatType: mode === "personal" ? "personal" : "community",
      roomId: mode === "community" ? selectedCommunity?._id : mode === "public" ? PUBLIC_ROOM_ID : undefined,
      sender: {
        _id: user?._id,
        name: user?.name || "Me",
        profileImage: user?.profileImage,
      },
      receiver: mode === "personal" ? peerId : undefined,
      content,
      media,
      imageUrl: media?.data || media?.url,
      status: "pending",
      createdAt: new Date().toISOString(),
    };

    // Render immediately in chat thread
    setMessages((prev) => [...prev, optimisticMsg]);

    const convKey =
      mode === "community"
        ? `community:${selectedCommunity?._id}`
        : mode === "public"
        ? `public:${PUBLIC_ROOM_ID}`
        : `personal:${peerId}`;
    if (conversationCacheRef.current[convKey]) {
      conversationCacheRef.current[convKey].messages = [
        ...conversationCacheRef.current[convKey].messages,
        optimisticMsg,
      ];
    }

    // Always scroll to bottom for sender's own message
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    });

    try {
      let res;
      // The browser write below is what actually saves the message in Firestore
      // (shared with the mobile app). The api.post call is kept for the server's
      // socket/notification side.
      if (mode === "public") {
        await sendPublicMessage({ content, media, clientTempId: tempId });
      } else if (mode === "community" && selectedCommunity) {
        sendCommunityChatMessage({
          roomId: getCommunityRoomKey(selectedCommunity),
          senderId: user?.uid || user?._id,
          senderName: user?.name,
          senderAvatarUrl: user?.avatarUrl || user?.profileImage,
          content,
          media,
          clientTempId: tempId,
        }).catch((err) => console.warn("[Firestore Chat] Direct community write fallback:", err));

        res = await api.post(`/api/communities/${selectedCommunity._id}/messages`, {
          content,
          ...(media ? { media } : {}),
          clientTempId: tempId,
        });
      } else if (mode === "personal" && peerId) {
        // Saved ONLY in Firestore chats/{id}/messages - exactly where the mobile
        // app reads and writes. The live listener then shows the saved message.
        await sendDirectMessage({ content, media, clientTempId: tempId });
      }

      // Reconcile pending message (community: server copy; direct: listener replaces it)
      setMessages((prev) =>
        prev.map((m) => {
          if (m.clientTempId === tempId || m._id === tempId) {
            return res ? { ...res, clientTempId: tempId, status: "sent" } : { ...m, status: "sent" };
          }
          return m;
        })
      );

      if (conversationCacheRef.current[convKey]) {
        conversationCacheRef.current[convKey].messages = conversationCacheRef.current[
          convKey
        ].messages.map((m) =>
          m.clientTempId === tempId || m._id === tempId
            ? res
              ? { ...res, clientTempId: tempId, status: "sent" }
              : { ...m, status: "sent" }
            : m
        );
      }
    } catch (err) {
      console.error("Message send failed:", err);
      // Mark failed status and offer inline retry without discarding text
      setMessages((prev) =>
        prev.map((m) => {
          if (m.clientTempId === tempId || m._id === tempId) {
            return { ...m, status: "failed", error: err.message || "Failed to send" };
          }
          return m;
        })
      );
      toast({
        title: "Message not sent",
        description: err.message || "Network issue. Click Retry to deliver.",
        variant: "destructive",
      });
    }
  };

  // Retry sending a previously failed message using the same idempotency temp ID
  const retryMessage = useCallback(
    async (failedMsg) => {
      if (!failedMsg || isBlocked) return;
      const tempId = failedMsg.clientTempId || failedMsg._id;

      setMessages((prev) =>
        prev.map((m) =>
          m.clientTempId === tempId || m._id === tempId
            ? { ...m, status: "pending", error: null }
            : m
        )
      );

      try {
        let res;
        if (mode === "public") {
          await sendPublicMessage({ content: failedMsg.content, media: failedMsg.media, clientTempId: tempId });
        } else if (mode === "community" && selectedCommunity) {
          res = await api.post(`/api/communities/${selectedCommunity._id}/messages`, {
            content: failedMsg.content,
            ...(failedMsg.media ? { media: failedMsg.media } : {}),
            clientTempId: tempId,
          });
        } else if (mode === "personal" && peerId) {
          await sendDirectMessage({ content: failedMsg.content, media: failedMsg.media, clientTempId: tempId });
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
              ? { ...m, status: "failed", error: err.message || "Retry failed" }
              : m
          )
        );
        toast({
          title: "Retry failed",
          description: err.message || "Could not deliver message.",
          variant: "destructive",
        });
      }
    },
    [isBlocked, mode, peerId, selectedCommunity, toast, sendDirectMessage, sendPublicMessage]
  );

  // Broadcast typing indicator with debouncing
  const handleInputChange = (e) => {
    const val = e.target.value;
    setInput(val);

    const socket = getSocket();
    if (socket && mode === "personal" && peerId) {
      socket.emit("typing", { senderId: user?._id, receiverId: peerId });
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit("stop_typing", { senderId: user?._id, receiverId: peerId });
      }, 2000);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = ""; // allow picking the same file again
    if (!file) return;

    if (!getAttachmentKind(file)) {
      toast({ title: "Unsupported file", description: "Only images and PDF files can be shared.", variant: "destructive" });
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast({ title: "File too large", description: "Maximum file size is 5MB.", variant: "destructive" });
      return;
    }

    // Upload to Cloudinary (same as mobile) and keep only the link.
    setIsUploading(true);
    try {
      const myId = user?.uid || user?._id;
      const media =
        mode === "public"
          ? await uploadChatAttachment(file, { scope: "community", key: PUBLIC_ROOM_ID })
          : mode === "community"
          ? await uploadChatAttachment(file, { scope: "community", key: getCommunityRoomKey(selectedCommunity) })
          : await uploadChatAttachment(file, { scope: "personal", key: [myId, peerId].sort().join("_") });
      setAttachedMedia(media);
      toast({ title: "Attachment ready", description: file.name });
    } catch (err) {
      toast({ title: "Upload failed", description: err.message || "Please try again.", variant: "destructive" });
    } finally {
      setIsUploading(false);
    }
  };

  const openMessageReport = useCallback((msg) => {
    setReportTarget(msg);
    setReportReason("");
    setShowReportDialog(true);
  }, []);

  const handleReportUser = async () => {
    if (!reportReason) {
      toast({ title: "Please provide a reason", variant: "destructive" });
      return;
    }
    // Message report - saved in Firestore for review (same place as mobile)
    if (reportTarget) {
      try {
        await reportCommunityMessage({
          type: mode === "personal" ? "personal_message" : "community_message",
          roomId:
            mode === "personal"
              ? activeChatIdRef.current || ""
              : mode === "public"
              ? PUBLIC_ROOM_ID
              : getCommunityRoomKey(selectedCommunity),
          message: reportTarget,
          reporterId: user?.uid || user?._id,
          reason: reportReason,
        });
        toast({ title: "Report Submitted", description: "Thanks - this message will be reviewed." });
        setShowReportDialog(false);
        setReportReason("");
        setReportTarget(null);
      } catch (err) {
        toast({ title: "Could not send report", description: err.message, variant: "destructive" });
      }
      return;
    }
    toast({
      title: "Report Submitted",
      description: "Campus safety moderators will review this account within 24 hours.",
    });
    setShowReportDialog(false);
    setReportReason("");
  };

  // Block / unblock (saved in Firestore, works on mobile too)
  const toggleBlock = async (targetUid, targetName) => {
    const myUid = user?.uid || user?._id;
    if (!myUid || !targetUid) return;
    const already = blockedUsers.has(targetUid);
    if (!already && !window.confirm(`Block ${targetName || "this student"}? They won't be able to message you, and their messages will be hidden from you.`)) {
      return;
    }
    try {
      if (already) await unblockUser(myUid, targetUid);
      else await blockUser(myUid, targetUid);
      toast({
        title: already ? "User Unblocked" : "User Blocked",
        description: `${targetName || "This student"} has been ${already ? "unblocked" : "blocked"}.`,
      });
    } catch (err) {
      toast({ title: "Could not update block", description: err.message, variant: "destructive" });
    }
  };

  const handleBlockUser = () => {
    setChatMenuOpen(false);
    toggleBlock(peerId, otherName);
  };

  const blockFromMessage = useCallback(
    (msg) => toggleBlock(getSenderId(msg), msg.sender?.name || msg.senderName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [blockedUsers, user]
  );

  // Where a Firestore message lives: personal chat or community room
  const messageLocation = () =>
    mode === "personal"
      ? { chatId: activeChatIdRef.current }
      : { roomId: mode === "public" ? PUBLIC_ROOM_ID : getCommunityRoomKey(selectedCommunity) };

  const startEdit = useCallback((msg) => {
    setEditTarget(msg);
    setEditText(msg.content || "");
  }, []);

  const saveEdit = async () => {
    const msg = editTarget;
    const content = editText.trim();
    if (!msg || !content || content === msg.content) {
      setEditTarget(null);
      return;
    }
    if (!canEditMessage(msg, true)) {
      toast({ title: "Too late to edit", description: "Messages can only be edited for 2 minutes after sending.", variant: "destructive" });
      setEditTarget(null);
      return;
    }
    if (mode === "public") {
      const check = checkPublicMessage(content);
      if (!check.ok) {
        toast({ title: "Edit not saved", description: check.reason, variant: "destructive" });
        return;
      }
    }
    try {
      await editFirestoreMessage({ ...messageLocation(), messageId: msg._id, content });
      setEditTarget(null);
    } catch (err) {
      toast({ title: "Could not edit message", description: err.message, variant: "destructive" });
    }
  };

  const confirmDelete = async () => {
    const msg = deleteTarget;
    setDeleteTarget(null);
    if (!msg) return;
    try {
      await deleteMessageForEveryone({ ...messageLocation(), messageId: msg._id });
    } catch (err) {
      toast({ title: "Could not delete message", description: err.message, variant: "destructive" });
    }
  };

  // Filtered contacts and communities for responsive sidebar
  // Direct Chats list = only people I'm connected with (same as the mobile chat list)
  const connectedContacts = useMemo(() => {
    const myUid = user?.uid || user?._id;
    return (connectionData?.accepted || [])
      .map((c) => ((c.requester?._id || c.requester?.uid) === myUid ? c.recipient : c.requester))
      .filter((u) => u && (u._id || u.uid))
      .map((u) => ({ ...u, _id: u._id || u.uid }));
  }, [connectionData, user]);

  const filteredContacts = useMemo(() => {
    const directContacts = connectedContacts.filter((c) => c._id !== user?._id);
    if (!searchQuery.trim()) return directContacts;
    const q = searchQuery.toLowerCase();
    return directContacts.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        c.profile?.college?.toLowerCase().includes(q) ||
        c.college?.toLowerCase().includes(q)
    );
  }, [connectedContacts, user?._id, searchQuery]);

  const filteredCommunities = useMemo(() => {
    if (!searchQuery.trim()) return communities;
    const q = searchQuery.toLowerCase();
    return communities.filter(
      (c) => c.name?.toLowerCase().includes(q) || c.category?.toLowerCase().includes(q)
    );
  }, [communities, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Messages Card Workspace */}
      <div className="bg-white rounded-2xl border border-[#DED7CC] shadow-card overflow-hidden h-[calc(100vh-140px)] flex flex-col md:flex-row">
        {/* Left Sidebar: Conversations & Campus Hubs */}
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
                    mode === tab.id
                      ? "bg-[#26364A] text-white shadow-xs font-semibold"
                      : "text-[#74706A] hover:text-[#26364A]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Quick Search */}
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

          {/* List of Direct Contacts or Communities */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {mode === "public" ? (
              <div className="space-y-2">
                <div className="w-full text-left p-3 rounded-xl flex items-start gap-3 bg-[#F1EAE0] border border-[#DED7CC]">
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#DED7CC] flex items-center justify-center text-[#C65D3A] shrink-0">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#26364A]">Public Chat</p>
                    <p className="text-[11px] text-[#74706A] mt-0.5">Everyone on ClgJone - web and app</p>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-[#DED7CC] text-[11px] text-[#74706A] space-y-1.5">
                  <p className="font-semibold text-[#26364A] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#C65D3A]" /> Chat rules
                  </p>
                  <p>Be respectful. Messages with abusive words are blocked.</p>
                  <p>One message every 2 seconds.</p>
                  <p>See something wrong? Hover a message and click Report.</p>
                </div>
              </div>
            ) : mode === "community" ? (
              filteredCommunities.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#74706A] space-y-2">
                  <Users className="w-8 h-8 mx-auto text-[#74706A]/40" />
                  <p>No community hubs found.</p>
                  <Button variant="outline" size="sm" onClick={() => setIsCreateOpen(true)} className="text-xs">
                    Create One
                  </Button>
                </div>
              ) : (
                filteredCommunities.map((comm) => (
                  <CommunityListItem
                    key={comm._id}
                    comm={comm}
                    active={selectedCommunity?._id === comm._id}
                    onSelect={(activeComm) => {
                      setSelectedCommunity(activeComm);
                      setSearchParams({ mode: "community", communityId: activeComm._id });
                    }}
                  />
                ))
              )
            ) : filteredContacts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#74706A] space-y-2">
                <User className="w-8 h-8 mx-auto text-[#74706A]/40" />
                <p>No chats yet. Connect with students first - once they accept, they appear here.</p>
                <Button variant="outline" size="sm" onClick={() => navigate("/discover")} className="text-xs">
                  Find Students
                </Button>
              </div>
            ) : (
              filteredContacts.map((contact) => (
                <ContactListItem
                  key={contact._id}
                  contact={contact}
                  active={peerId === contact._id}
                  onSelect={(cId) => setSearchParams({ mode: "personal", to: cId })}
                />
              ))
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
                {mode === "community" ? "Select a Club" : "Select a Conversation"}
              </h3>
              <p className="text-sm text-[#74706A] max-w-sm">
                Connect with verified college students or discuss campus plans and roommate openings.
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
                      {mode === "public" ? (
                        <Globe className="w-5 h-5" />
                      ) : mode === "community" ? (
                        <Users className="w-5 h-5" />
                      ) : (
                        otherName?.[0]?.toUpperCase() || "S"
                      )}
                    </div>
                  )}

                  <div>
                    <h3 className="font-display font-bold text-base text-[#26364A] leading-tight">
                      {mode === "public" ? "Public Chat" : mode === "community" ? selectedCommunity?.name : otherName}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-[#74706A]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#66856A]"></span>
                      <span>
                        {mode === "public"
                          ? "Everyone on ClgJone • Moderated"
                          : mode === "community"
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
                    className={`p-2 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0] transition-colors ${
                      mode === "public" ? "hidden" : ""
                    }`}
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
                            <Ban className="w-3.5 h-3.5" /> {isBlocked ? "Unblock Student" : "Block Student"}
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

              {/* Chat Thread Messages Container */}
              <div
                ref={messagesContainerRef}
                onScroll={handleScroll}
                className="flex-1 overflow-y-auto p-6 space-y-4"
              >
                {/* Cursor Pagination Button */}
                {hasMoreOlder && (
                  <div className="text-center py-2">
                    <button
                      type="button"
                      onClick={loadOlderMessages}
                      disabled={loadingOlder}
                      className="text-xs text-[#C65D3A] hover:text-[#A94A2D] font-medium px-3 py-1 bg-white rounded-full border border-[#DED7CC] shadow-xs transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {loadingOlder ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" /> Loading earlier messages...
                        </>
                      ) : (
                        "↑ Load earlier messages"
                      )}
                    </button>
                  </div>
                )}

                {loadingChat && messages.length === 0 ? (
                  <div className="py-20 text-center space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin text-[#C65D3A] mx-auto" />
                    <p className="text-xs text-[#74706A]">Loading conversations...</p>
                  </div>
                ) : communityLocked ? (
                  <div className="py-16 text-center text-xs text-[#74706A] space-y-2">
                    <Lock className="w-8 h-8 mx-auto text-[#74706A]/40" />
                    <p className="font-semibold text-[#26364A]">This club is for members only.</p>
                    <p>Send a join request - you can read and chat once the creator approves it.</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-16 text-center text-xs text-[#74706A] space-y-1">
                    <p className="font-semibold text-[#26364A]">No messages yet.</p>
                    <p>Say hello to start the conversation!</p>
                  </div>
                ) : (
                  messages
                  .filter((msg) => mode === "personal" || !blockedUsers.has(getSenderId(msg)))
                  .map((msg) => {
                    const isMe = getSenderId(msg) === user?._id;
                    const messageKey = msg._id || msg.clientTempId || Math.random().toString();
                    // Edit/delete work on Firestore messages (Personal + Public, same as mobile)
                    const firestoreBacked = mode === "personal" || mode === "public";

                    return (
                      <MessageBubble
                        key={messageKey}
                        msg={msg}
                        isMe={isMe}
                        mode={mode}
                        otherName={otherName}
                        onRetry={retryMessage}
                        onReport={!isMe ? openMessageReport : undefined}
                        onBlock={!isMe && !blockedUsers.has(getSenderId(msg)) ? blockFromMessage : undefined}
                        onEdit={firestoreBacked && canEditMessage(msg, isMe) ? startEdit : undefined}
                        onDelete={firestoreBacked && isMe ? setDeleteTarget : undefined}
                      />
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

              {/* Message Input Composer */}
              <div className="p-4 bg-white border-t border-[#DED7CC]">
                {isBlocked ? (
                  <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A] space-y-2">
                    <p>You blocked {otherName}. They can't message you.</p>
                    <Button size="sm" variant="outline" onClick={() => toggleBlock(peerId, otherName)} className="text-xs">
                      Unblock
                    </Button>
                  </div>
                ) : mode === "personal" && blockedByPeer ? (
                  <div className="p-3 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A]">
                    You can't reply to this conversation.
                  </div>
                ) : communityLocked ? (
                  <div className="p-4 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A] space-y-3">
                    <p className="font-semibold text-[#26364A]">
                      {selectedCommunity?.hasRequested
                        ? `Join request sent - waiting for the creator of ${selectedCommunity?.name} to approve.`
                        : `Request to join ${selectedCommunity?.name} to read and send messages.`}
                    </p>
                    <div className="flex justify-center gap-2">
                      <Button
                        size="sm"
                        variant={selectedCommunity?.hasRequested ? "outline" : "default"}
                        onClick={handleCommunityJoinRequest}
                        disabled={joinBusy}
                        className="text-xs"
                      >
                        {joinBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : selectedCommunity?.hasRequested ? (
                          "Cancel request"
                        ) : (
                          "Request to join"
                        )}
                      </Button>
                    </div>
                  </div>
                ) : mode === "personal" && peerId && !canChatWithPeer ? (
                  // Privacy rule: no direct chat until the connection request is accepted
                  <div className="p-4 bg-[#FAF7F2] rounded-xl text-center text-xs text-[#74706A] space-y-3">
                    {peerConnection.status === "loading" ? (
                      <p>Checking your connection…</p>
                    ) : (
                      <>
                        <p className="font-semibold text-[#26364A]">
                          {peerConnection.status === "pending_sent"
                            ? `Request sent - you can chat once ${otherName} accepts.`
                            : peerConnection.status === "pending_received"
                            ? `${otherName} wants to connect with you. Accept to start chatting.`
                            : `Connect with ${otherName} to start chatting. You can still view their profile.`}
                        </p>
                        <div className="flex justify-center gap-2">
                          {peerConnection.status !== "pending_sent" && (
                            <Button size="sm" onClick={handleConnectFromChat} disabled={connectBusy} className="text-xs">
                              {connectBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : peerConnection.status === "pending_received" ? (
                                "Accept request"
                              ) : (
                                "Send connect request"
                              )}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/profile?id=${peerId}`)}
                            className="text-xs"
                          >
                            View profile
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileUpload}
                      accept="image/*,.pdf"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                      className="p-2.5 rounded-xl text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0] transition-colors mb-0.5"
                      title="Attach file or photo"
                    >
                      {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                    </button>

                    <textarea
                      value={input}
                      onChange={handleInputChange}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          send();
                        }
                      }}
                      placeholder={
                        mode === "public"
                          ? "Message everyone... (Shift+Enter for newline)"
                          : mode === "community"
                          ? `Message ${selectedCommunity?.name}... (Shift+Enter for newline)`
                          : `Message ${otherName}... (Shift+Enter for newline)`
                      }
                      rows={1}
                      className="flex-1 px-4 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A] resize-none max-h-24 leading-normal"
                    />

                    <Button
                      variant="hero"
                      size="sm"
                      onClick={send}
                      disabled={(!input.trim() && !attachedMedia) || isBlocked}
                      className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] h-10 px-4 rounded-xl shadow-xs shrink-0 mb-0.5"
                      title="Send message (Enter)"
                    >
                      <Send className="w-4 h-4" />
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
      {/* Edit my message (within 2 minutes) */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Edit Message</DialogTitle>
            <DialogDescription className="text-xs text-[#74706A]">
              Messages can be edited for 2 minutes after sending.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              rows="3"
              autoFocus
              className="w-full p-3 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setEditTarget(null)} className="text-xs">
                Cancel
              </Button>
              <Button
                variant="hero"
                size="sm"
                onClick={saveEdit}
                disabled={!editText.trim()}
                className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] text-xs"
              >
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete my message for everyone */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">Delete for everyone?</DialogTitle>
            <DialogDescription className="text-xs text-[#74706A]">
              This message will be deleted for everyone in this chat, on the website and the app.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)} className="text-xs">
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={confirmDelete} className="bg-[#B94A48] text-white text-xs">
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showReportDialog}
        onOpenChange={(open) => {
          setShowReportDialog(open);
          if (!open) setReportTarget(null);
        }}
      >
        <DialogContent className="max-w-md bg-white border border-[#DED7CC] rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="font-display font-bold text-lg text-[#26364A]">
              {reportTarget ? "Report Message" : "Report Student Account"}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#74706A]">
              {reportTarget
                ? `Message from ${reportTarget.sender?.name || "a student"}: "${(reportTarget.content || "attachment").slice(0, 120)}"`
                : "We take safety seriously. Please describe why you are reporting this user."}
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
              <Button variant="outline" size="sm" onClick={() => { setShowReportDialog(false); setReportTarget(null); }} className="text-xs">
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
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities });
        }}
      />
      <EditCommunityModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        community={selectedCommunity}
        onUpdated={() => {
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities });
        }}
      />
    </div>
  );
};

export default Chat;
