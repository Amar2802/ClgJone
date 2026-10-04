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
  return (
    <div className="mt-5 pt-4 border-t border-[#DED7CC]/60 flex items-center gap-2">
      {conn?.status === "accepted" ? (
        <Button
          variant="outline"
          size="sm"
          disabled
          className="flex-1 text-xs h-9 bg-[#66856A]/10 text-[#66856A] border-[#66856A]/20"
        >
          <UserCheck className="w-3.5 h-3.5" />
          {connectedLabel}
        </Button>
      ) : conn?.status === "pending_sent" ? (
        <Button
          variant="outline"
          size="sm"
          disabled={isLoadingAction}
          onClick={() => onRemove && onRemove(conn.id)}
          className="flex-1 text-xs h-9 text-[#C65D3A] border-[#C65D3A]/30 hover:bg-[#C65D3A]/10"
        >
          {isLoadingAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
          Requested (Cancel)
        </Button>
      ) : conn?.status === "pending_received" ? (
        <div className="flex-1 flex gap-1.5">
          <Button
            variant="default"
            size="sm"
            disabled={isLoadingAction}
            onClick={() => onUpdate && onUpdate(conn.id, "accepted")}
            className="flex-1 text-xs h-9 bg-[#66856A] hover:bg-[#526B55] text-white"
          >
            <Check className="w-3 h-3" /> Accept
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isLoadingAction}
            onClick={() => onUpdate && onUpdate(conn.id, "rejected")}
            className="text-xs h-9 px-2 text-[#B94A48]"
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      ) : (
        <Button
          variant="hero"
          size="sm"
          disabled={isLoadingAction}
          onClick={() => onSend && onSend(studentId)}
          className="flex-1 text-xs h-9 bg-[#C65D3A] hover:bg-[#A94A2D] text-white"
        >
          {isLoadingAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
          Connect
        </Button>
      )}

      {onChat && (
        <Button
          variant="outline"
          size="sm"
          onClick={onChat}
          className="h-9 px-3 border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"
          title="Direct Message"
        >
          <MessageCircle className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
};

export default ConnectionActions;
