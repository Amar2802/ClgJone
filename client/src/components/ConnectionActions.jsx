import React from "react";
import { Button } from "@/components/ui/button";
import { UserCheck, Clock, Check, X, UserPlus, MessageCircle, Loader2 } from "lucide-react";

export const ConnectionActions = ({
  conn,
  studentId,
  isLoadingAction,
  onSend,
  onUpdate,
  onRemove,
  onChat,
  connectedLabel = "Connected",
}) => {
  const isBusy = Boolean(isLoadingAction);
  const activeConnId = conn?.id || conn?.connectionId;

  return (
    <div className="mt-5 pt-4 border-t border-[#DED7CC]/60 flex items-center gap-2">
      {conn?.status === "accepted" ? (
        <Button
          variant="outline"
          size="sm"
          disabled
          className="flex-1 min-w-0 text-xs h-9 bg-[#66856A]/10 text-[#66856A] border-[#66856A]/20"
        >
          <UserCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{connectedLabel}</span>
        </Button>
      ) : conn?.status === "pending_sent" ? (
        <Button
          variant="outline"
          size="sm"
          disabled={isBusy}
          onClick={() => onRemove && activeConnId && onRemove(activeConnId)}
          className="flex-1 min-w-0 text-xs h-9 text-[#C65D3A] border-[#C65D3A]/30 hover:bg-[#C65D3A]/10"
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Clock className="w-3.5 h-3.5 shrink-0" />}
          <span className="truncate">Requested (Cancel)</span>
        </Button>
      ) : conn?.status === "pending_received" ? (
        <div className="flex-1 min-w-0 flex gap-1.5">
          <Button
            variant="default"
            size="sm"
            disabled={isBusy}
            onClick={() => onUpdate && activeConnId && onUpdate(activeConnId, "accepted")}
            className="flex-1 min-w-0 text-xs h-9 bg-[#66856A] hover:bg-[#526B55] text-white"
          >
            {isBusy ? <Loader2 className="w-3 h-3 animate-spin shrink-0" /> : <Check className="w-3 h-3 shrink-0" />}
            <span className="truncate">Accept</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => onUpdate && activeConnId && onUpdate(activeConnId, "rejected")}
            className="text-xs h-9 px-2 text-[#B94A48] shrink-0"
            title="Decline"
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      ) : (
        <Button
          variant="hero"
          size="sm"
          disabled={isBusy}
          onClick={() => onSend && onSend(studentId)}
          className="flex-1 min-w-0 text-xs h-9 bg-[#C65D3A] hover:bg-[#A94A2D] text-white"
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <UserPlus className="w-3.5 h-3.5 shrink-0" />}
          <span className="truncate">Connect</span>
        </Button>
      )}

      {onChat && (
        <Button
          variant="outline"
          size="sm"
          onClick={onChat}
          className="h-9 px-3 border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0] shrink-0"
          title="Direct Message"
        >
          <MessageCircle className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
};

export default ConnectionActions;
