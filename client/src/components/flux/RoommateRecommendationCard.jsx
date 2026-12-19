import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldCheck, Bookmark, BookmarkCheck, UserPlus, Check, ExternalLink } from "lucide-react";
import { api } from "@/services/api";
import { useToast } from "@/hooks/useToast";

export const RoommateRecommendationCard = ({ card, onCloseAssistant }) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [saved, setSaved] = useState(false);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!card?.uid) return null;

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(`/api/users/save/${card.uid}`);
      setSaved((prev) => !prev);
      toast({ title: saved ? "Removed from saved" : "Profile saved" });
    } catch (err) {
      toast({ title: "Could not save profile", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    if (busy || connected) return;
    setBusy(true);
    try {
      await api.post("/api/ai/confirm-action", {
        actionType: "send_connection_request",
        targetId: card.uid,
      });
      setConnected(true);
      toast({ title: "Connection request sent", description: `Request sent to ${card.name}.` });
    } catch (err) {
      toast({ title: "Could not send request", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] space-y-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {card.profileImage ? (
            <img
              src={card.profileImage}
              alt={card.name}
              className="w-9 h-9 rounded-xl object-cover border border-[#DED7CC] shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-[#26364A] text-white flex items-center justify-center font-bold text-xs shrink-0">
              {card.name?.[0]?.toUpperCase() || "S"}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="font-semibold text-[#26364A] truncate">{card.name}</span>
              {card.verified && (
                <ShieldCheck className="w-3.5 h-3.5 text-[#66856A] shrink-0" title="Verified Student" />
              )}
            </div>
            <p className="text-[11px] text-[#74706A] truncate">
              {[card.college, card.course, card.year ? `Yr ${card.year}` : ""].filter(Boolean).join(" • ") || "ClgJone Student"}
            </p>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-[#C65D3A]/10 text-[#C65D3A] font-bold text-[11px] shrink-0">
          {card.compatibilityScore}% Match
        </span>
      </div>

      {Array.isArray(card.matchingTraits) && card.matchingTraits.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {card.matchingTraits.slice(0, 3).map((trait, i) => (
            <span
              key={i}
              className="px-2 py-0.5 rounded-md bg-white border border-[#DED7CC] text-[10px] text-[#242424]"
            >
              {trait}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 pt-1">
        <button
          type="button"
          onClick={() => {
            onCloseAssistant?.();
            navigate(`/profile/${card.uid}`);
          }}
          className="flex-1 py-1.5 px-2 rounded-lg bg-white border border-[#DED7CC] hover:border-[#26364A] text-[#26364A] font-medium flex items-center justify-center gap-1 transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          <span>View</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={busy}
          className="py-1.5 px-2.5 rounded-lg bg-white border border-[#DED7CC] hover:border-[#C65D3A] text-[#26364A] font-medium flex items-center gap-1 transition-colors"
        >
          {saved ? <BookmarkCheck className="w-3 h-3 text-[#C65D3A]" /> : <Bookmark className="w-3 h-3" />}
          <span>{saved ? "Saved" : "Save"}</span>
        </button>
        <button
          type="button"
          onClick={handleConnect}
          disabled={busy || connected}
          className="flex-1 py-1.5 px-2 rounded-lg bg-[#26364A] hover:bg-[#1e2c3d] disabled:opacity-60 text-white font-medium flex items-center justify-center gap-1 transition-colors"
        >
          {connected ? <Check className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />}
          <span>{connected ? "Sent" : "Connect"}</span>
        </button>
      </div>
    </div>
  );
};

export default RoommateRecommendationCard;
