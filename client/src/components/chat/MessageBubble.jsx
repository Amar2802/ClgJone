import React, { useState, useRef } from "react";
import {
  Check,
  CheckCheck,
  Clock,
  RotateCcw,
  FileText,
  Flag,
  Ban,
  Pencil,
  Trash2,
  Reply,
  SmilePlus,
  Copy,
  Pin,
  Star,
  Forward,
  Download,
} from "lucide-react";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

const isPdfAttachment = (msg) =>
  msg.type === "pdf" ||
  msg.media?.kind === "pdf" ||
  msg.media?.mimeType === "application/pdf" ||
  /\.pdf($|\?)/i.test(msg.media?.url || msg.fileUrl || "");

const isVideoAttachment = (msg) =>
  msg.type === "video" ||
  msg.media?.kind === "video" ||
  msg.media?.mimeType?.startsWith("video/");

const isAudioAttachment = (msg) =>
  msg.type === "audio" ||
  msg.media?.kind === "audio" ||
  msg.media?.mimeType?.startsWith("audio/");

const isImageAttachment = (msg) =>
  msg.type === "image" ||
  msg.media?.kind === "image" ||
  msg.media?.mimeType?.startsWith("image/") ||
  Boolean(msg.imageUrl && !isPdfAttachment(msg) && !isVideoAttachment(msg) && !isAudioAttachment(msg));

const formatTime = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const VoiceAudioPlayer = ({ src }) => {
  const audioRef = useRef(null);
  const [speed, setSpeed] = useState(1);

  const cycleSpeed = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  return (
    <div className="mb-2 flex items-center gap-2 bg-white/80 rounded-xl px-2 py-1 border border-black/10">
      <audio ref={audioRef} src={src} controls className="h-8 max-w-[200px]" />
      <button
        type="button"
        onClick={cycleSpeed}
        className="px-1.5 py-0.5 rounded bg-[#26364A] text-white text-[10px] font-bold shrink-0"
        title="Playback speed"
      >
        {speed}x
      </button>
    </div>
  );
};

export const MessageBubble = React.memo(
  ({
    msg,
    isMe,
    mode,
    currentUserId,
    isStarred,
    selected,
    selectMode,
    onToggleSelect,
    onReply,
    onJumpToMessage,
    onReact,
    onCopy,
    onTogglePin,
    onToggleStar,
    onForward,
    onOpenMedia,
    onRetry,
    onReport,
    onEdit,
    onDelete,
    onBlock,
  }) => {
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const isPending = msg.status === "pending";
    const isFailed = msg.status === "failed";
    const mediaUrl = msg.media?.url || msg.media?.data || msg.fileUrl || msg.imageUrl;
    const reactions = msg.reactions && typeof msg.reactions === "object" ? Object.entries(msg.reactions) : [];

    return (
      <div
        id={`msg-${msg._id}`}
        onClick={selectMode ? () => onToggleSelect?.(msg._id) : undefined}
        className={`flex ${isMe ? "justify-end" : "justify-start"} group relative ${
          selected ? "bg-[#C65D3A]/10 rounded-xl px-1" : ""
        }`}
      >
        <div
          className={`max-w-[78%] sm:max-w-md p-3.5 rounded-2xl text-sm leading-relaxed shadow-xs transition-opacity ${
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
              {msg.sender?.name || msg.senderName || "Student"}
            </span>
          )}

          {/* Quoted Reply Preview */}
          {msg.replyTo && !msg.isDeleted && (
            <button
              type="button"
              onClick={() => onJumpToMessage?.(msg.replyTo.messageId)}
              className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-lg border-l-2 text-xs block ${
                isMe
                  ? "bg-white/10 border-[#D6A84F] text-white/90"
                  : "bg-white/70 border-[#C65D3A] text-[#242424]"
              }`}
            >
              <span className="font-semibold block text-[10px] opacity-85">
                {msg.replyTo.senderName || "Student"}
              </span>
              <span className="truncate block opacity-80">
                {msg.replyTo.content || "Attachment"}
              </span>
            </button>
          )}

          {/* Media Rendering */}
          {!msg.isDeleted && mediaUrl && isPdfAttachment(msg) && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-black/10 bg-white/80 px-3 py-2 text-[#242424]">
              <a
                href={mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 min-w-0 flex-1 hover:underline"
              >
                <FileText className="w-5 h-5 text-[#C65D3A] shrink-0" />
                <span className="truncate font-medium text-xs">{msg.media?.name || msg.fileName || "Document.pdf"}</span>
              </a>
              <a href={mediaUrl} download={msg.media?.name || "document.pdf"} title="Download">
                <Download className="w-4 h-4 text-[#26364A]" />
              </a>
            </div>
          )}

          {!msg.isDeleted && mediaUrl && isVideoAttachment(msg) && (
            <div className="mb-2 rounded-lg overflow-hidden border border-black/10">
              <video src={mediaUrl} controls className="max-h-60 w-auto rounded-lg" preload="metadata" />
            </div>
          )}

          {!msg.isDeleted && mediaUrl && isAudioAttachment(msg) && <VoiceAudioPlayer src={mediaUrl} />}

          {!msg.isDeleted && mediaUrl && isImageAttachment(msg) && (
            <button
              type="button"
              onClick={() => onOpenMedia?.(mediaUrl, msg.media?.name || "Image")}
              className="mb-2 rounded-lg overflow-hidden border border-black/10 block"
            >
              <img
                src={mediaUrl}
                alt="attachment"
                className="max-h-60 w-auto object-cover"
                loading="lazy"
              />
            </button>
          )}

          {!msg.isDeleted &&
            mediaUrl &&
            !isPdfAttachment(msg) &&
            !isVideoAttachment(msg) &&
            !isAudioAttachment(msg) &&
            !isImageAttachment(msg) && (
              <a
                href={mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-2 flex items-center gap-2 rounded-lg border border-black/10 bg-white/80 px-3 py-2 text-[#242424] text-xs"
              >
                <Download className="w-4 h-4 text-[#C65D3A]" />
                <span className="truncate font-medium">{msg.media?.name || msg.fileName || "Download file"}</span>
              </a>
            )}

          {msg.isDeleted ? (
            <p className="italic opacity-70 text-xs">This message was deleted</p>
          ) : (
            msg.content && <p className="whitespace-pre-wrap break-words">{msg.content}</p>
          )}

          {/* Reactions Bar */}
          {reactions.length > 0 && !msg.isDeleted && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {reactions.map(([emoji, users]) => {
                const mine = Array.isArray(users) && users.includes(currentUserId);
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onReact?.(msg, emoji)}
                    className={`px-1.5 py-0.5 rounded-full text-[11px] flex items-center gap-1 border ${
                      mine
                        ? "bg-[#C65D3A]/20 border-[#C65D3A] text-[#26364A]"
                        : "bg-white/90 border-[#DED7CC] text-[#242424]"
                    }`}
                  >
                    <span>{emoji}</span>
                    <span className="text-[10px] font-semibold">{users.length}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Footer: Actions + Timestamp + Receipts */}
          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
              isFailed ? "text-red-700 font-medium" : isMe ? "text-gray-300" : "text-[#74706A]"
            }`}
          >
            {!msg.isDeleted && !isPending && !isFailed && (
              <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1.5 mr-1 transition-opacity">
                {onReply && (
                  <button type="button" onClick={() => onReply(msg)} title="Reply">
                    <Reply className="w-3 h-3" />
                  </button>
                )}
                {onReact && (
                  <button type="button" onClick={() => setShowEmojiPicker((v) => !v)} title="React">
                    <SmilePlus className="w-3 h-3" />
                  </button>
                )}
                {onCopy && msg.content && (
                  <button type="button" onClick={() => onCopy(msg)} title="Copy">
                    <Copy className="w-3 h-3" />
                  </button>
                )}
                {onToggleStar && (
                  <button type="button" onClick={() => onToggleStar(msg._id)} title="Star">
                    <Star className={`w-3 h-3 ${isStarred ? "fill-[#D6A84F] text-[#D6A84F]" : ""}`} />
                  </button>
                )}
                {onTogglePin && (
                  <button type="button" onClick={() => onTogglePin(msg)} title="Pin">
                    <Pin className={`w-3 h-3 ${msg.isPinned ? "text-[#D6A84F]" : ""}`} />
                  </button>
                )}
                {onForward && (
                  <button type="button" onClick={() => onForward(msg)} title="Forward">
                    <Forward className="w-3 h-3" />
                  </button>
                )}
                {onEdit && (
                  <button type="button" onClick={() => onEdit(msg)} title="Edit">
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
                {onDelete && (
                  <button type="button" onClick={() => onDelete(msg)} title="Delete">
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
                {onReport && (
                  <button type="button" onClick={() => onReport(msg)} className="text-[#B94A48]" title="Report">
                    <Flag className="w-3 h-3" />
                  </button>
                )}
                {onBlock && (
                  <button type="button" onClick={() => onBlock(msg)} className="text-[#B94A48]" title="Block">
                    <Ban className="w-3 h-3" />
                  </button>
                )}
              </span>
            )}

            {msg.isPinned && <Pin className="w-2.5 h-2.5 text-[#D6A84F]" />}
            {isStarred && <Star className="w-2.5 h-2.5 fill-[#D6A84F] text-[#D6A84F]" />}
            {msg.isEdited && !msg.isDeleted && <span className="italic">edited</span>}
            <span>{formatTime(msg.createdAt || new Date())}</span>

            {isMe && (
              <>
                {isPending ? (
                  <Clock className="w-3 h-3 animate-spin" title="Sending" />
                ) : isFailed ? (
                  <button
                    type="button"
                    onClick={() => onRetry?.(msg)}
                    className="flex items-center gap-1 text-red-700 bg-red-100 hover:bg-red-200 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Retry</span>
                  </button>
                ) : msg.isRead ? (
                  <CheckCheck className="w-3.5 h-3.5 text-[#D6A84F]" title="Read" />
                ) : msg.isDelivered ? (
                  <CheckCheck className="w-3.5 h-3.5 text-gray-300" title="Delivered" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-gray-300" title="Sent" />
                )}
              </>
            )}
          </div>

          {/* Emoji Picker Popover */}
          {showEmojiPicker && (
            <div className="mt-2 p-1 rounded-xl bg-white border border-[#DED7CC] shadow-md flex items-center gap-1 w-fit">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setShowEmojiPicker(false);
                    onReact?.(msg, emoji);
                  }}
                  className="p-1 hover:bg-[#FAF7F2] rounded-lg text-sm"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);

export default MessageBubble;
