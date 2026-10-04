import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";

export const ProfileCompletionCard = ({
  userCompletion = 0,
  userName = "Student",
  isProfileCompleted = false,
}) => {
  const navigate = useNavigate();
  const firstName = userName?.split(" ")[0] || "Student";
  const remaining = Math.max(0, 100 - userCompletion);

  return (
    <div className="bg-white rounded-2xl border border-[#DED7CC] p-5 sm:p-6 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        {/* Welcome Text */}
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[#26364A] tracking-tight">
            Welcome back, {firstName}.
          </h1>
          <p className="text-sm text-[#74706A] max-w-2xl leading-relaxed">
            Complete your study habits and living preferences to improve roommate compatibility and connect with peers.
          </p>
        </div>

        {/* Compact Profile Completion Meter */}
        <div className="w-full lg:w-80 shrink-0 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-[#26364A] flex items-center gap-1.5">
              Profile Setup
              {isProfileCompleted && (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#66856A]" />
              )}
            </span>
            <span className="font-bold text-[#C65D3A]">{userCompletion}% complete</span>
          </div>

          {/* Progress bar */}
          <div className="h-2 w-full bg-[#E5DFD5] rounded-full overflow-hidden my-2">
            <div
              className="h-full bg-[#C65D3A] rounded-full transition-all duration-700 ease-out"
              style={{ width: `${userCompletion}%` }}
              role="progressbar"
              aria-valuenow={userCompletion}
              aria-valuemin="0"
              aria-valuemax="100"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] pt-0.5">
            <span className="text-[#74706A]">
              {remaining > 0 ? `${remaining}% remaining` : "All set!"}
            </span>
            {!isProfileCompleted && (
              <button
                type="button"
                onClick={() => navigate("/profile-setup")}
                className="font-semibold text-[#C65D3A] hover:text-[#A94A2D] inline-flex items-center gap-1 transition-colors group cursor-pointer"
              >
                <span>Complete Profile</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileCompletionCard;
