import React from "react";
import { Users, MapPin, Clock } from "lucide-react";

export const EventCard = ({
  event,
  currentUserId,
  onRsvpToggle,
  compact = false,
}) => {
  const isAttending = event.attendees?.includes(currentUserId);
  const isOrganizer =
    event.organizer?._id === currentUserId || event.organizer === currentUserId;

  const eventDateObj = new Date(event.date);
  const month = eventDateObj.toLocaleString("en-US", { month: "short" });
  const day = eventDateObj.getDate() || 1;
  const time = eventDateObj.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      className={`bg-white rounded-2xl border border-[#DED7CC] shadow-xs hover:border-[#26364A]/25 hover:shadow-sm transition-all duration-200 flex flex-col justify-between ${
        compact ? "p-4" : "p-5"
      }`}
    >
      <div>
        <div className="flex items-start gap-3.5 mb-3">
          {/* Calendar Badge */}
          <div className="w-12 h-12 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] flex flex-col items-center justify-center shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#C65D3A] leading-tight">
              {month}
            </span>
            <span className="text-base font-bold text-[#26364A] leading-none mt-0.5">
              {day}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h4
                className="font-display font-semibold text-sm sm:text-base text-[#26364A] truncate"
                title={event.title}
              >
                {event.title}
              </h4>
              {isOrganizer && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#26364A]/10 text-[#26364A] shrink-0">
                  Host
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-[#74706A] mt-1 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#74706A]" />
                {time}
              </span>
              {event.location && (
                <span
                  className="inline-flex items-center gap-1 truncate max-w-[160px]"
                  title={event.location}
                >
                  <MapPin className="w-3.5 h-3.5 text-[#74706A]" />
                  {event.location}
                </span>
              )}
            </div>
          </div>
        </div>

        {!compact && event.description && (
          <p className="text-xs text-[#74706A] line-clamp-2 mb-3 leading-relaxed">
            {event.description}
          </p>
        )}
      </div>

      {/* Footer Info & RSVP */}
      <div className="pt-3 border-t border-[#DED7CC]/60 flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-[#74706A] font-medium">
          <Users className="w-3.5 h-3.5 text-[#74706A]" />
          <span>{event.attendees?.length || 0} attending</span>
        </span>

        {onRsvpToggle && (
          <button
            type="button"
            onClick={() => onRsvpToggle(event._id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 inline-flex items-center gap-1 ${
              isAttending
                ? "bg-[#66856A]/10 text-[#66856A] border border-[#66856A]/30 hover:bg-[#66856A]/20"
                : "bg-white hover:bg-[#F1EAE0] text-[#26364A] border border-[#DED7CC] shadow-2xs"
            }`}
          >
            {isAttending ? "✓ Attending" : "RSVP"}
          </button>
        )}
      </div>
    </div>
  );
};

export default EventCard;
