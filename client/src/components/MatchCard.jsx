import React from "react";
import { useNavigate } from "react-router-dom";
import { Bookmark, BookmarkCheck } from "lucide-react";

export const MatchCard = ({
  match,
  isSaved = false,
  onToggleSave,
  customAction,
}) => {
  const navigate = useNavigate();
  const profileId = match.user_id || match.id;

  return (
    <div className="bg-white rounded-2xl p-5 border border-[#DED7CC] shadow-xs hover:border-[#26364A]/25 hover:shadow-sm transition-all duration-200 flex flex-col justify-between relative group">
      {/* Top Bar: Compatibility Badge & Save Bookmark */}
      <div className="flex items-center justify-between gap-2 mb-3">
        {/* Subtle Compatibility indicator */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/60">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 inline-block" />
          <span>{match.match || 50}% Match</span>
        </div>

        {onToggleSave && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(profileId);
            }}
            className={`p-1.5 rounded-lg border transition-colors ${
              isSaved
                ? "bg-[#C65D3A] text-white border-[#C65D3A]"
                : "bg-white text-[#74706A] border-[#DED7CC] hover:text-[#26364A] hover:bg-[#FAF7F2]"
            }`}
            title={isSaved ? "Remove from bookmarks" : "Save roommate profile"}
            aria-label={isSaved ? "Remove from bookmarks" : "Save roommate profile"}
          >
            {isSaved ? (
              <BookmarkCheck className="w-3.5 h-3.5" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Main Avatar & Profile Info */}
      <div className="flex flex-col items-center text-center my-1">
        <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-full overflow-hidden mb-3 border-2 border-white shadow-xs bg-[#FAF7F2] ring-1 ring-[#DED7CC]">
          {match.profileImage ? (
            <img
              src={match.profileImage}
              alt={match.full_name}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-[#26364A] text-white flex items-center justify-center font-bold text-base">
              {match.initials || match.full_name?.[0]?.toUpperCase() || "U"}
            </div>
          )}
        </div>

        <h3 className="font-display font-semibold text-base text-[#26364A] truncate max-w-full">
          {match.full_name}
        </h3>

        {match.course && (
          <p className="text-xs font-medium text-[#C65D3A] truncate max-w-full mt-0.5">
            {match.course}
          </p>
        )}

        {(match.college || match.preferredLocation) && (
          <p className="text-xs text-[#74706A] truncate max-w-full mt-0.5">
            {[match.college, match.preferredLocation].filter(Boolean).join(" • ")}
          </p>
        )}

        {/* Traits Tags (clean, subtle) */}
        {match.traits && match.traits.length > 0 && (
          <div className="flex flex-wrap gap-1.5 justify-center mt-3 pt-3 border-t border-[#DED7CC]/60 w-full">
            {match.traits.slice(0, 3).map((trait) => (
              <span
                key={trait}
                className="px-2 py-0.5 bg-[#FAF7F2] border border-[#DED7CC]/60 rounded-md text-[11px] text-[#74706A]"
              >
                {trait}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="mt-4 pt-3 border-t border-[#DED7CC]/60">
        {customAction ? (
          customAction
        ) : (
          <button
            type="button"
            onClick={() => navigate(`/profile?id=${profileId}`)}
            className="w-full py-2 px-3 bg-[#FAF7F2] hover:bg-[#F1EAE0] text-[#26364A] hover:text-[#C65D3A] border border-[#DED7CC] rounded-xl text-xs font-semibold transition-colors flex items-center justify-center"
          >
            View Profile
          </button>
        )}
      </div>
    </div>
  );
};

export default MatchCard;
