import React from "react";
import { HelpCircle, Mail, ShieldCheck, BookOpen, X } from "lucide-react";

export const HelpModal = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white border border-[#DED7CC] rounded-2xl max-w-lg w-full p-6 shadow-elevated relative overflow-hidden animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-[#DED7CC]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#26364A]/10 text-[#26364A] flex items-center justify-center">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-[#26364A]">
                Help & Student Support
              </h3>
              <p className="text-xs text-[#74706A]">
                Resources and assistance for ClgJone members
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#74706A] hover:text-[#26364A] hover:bg-[#FAF7F2] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 py-4 text-xs sm:text-sm">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CC]/70">
            <ShieldCheck className="w-4 h-4 text-[#C65D3A] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-[#26364A]">Student ID Verification</h4>
              <p className="text-xs text-[#74706A] mt-0.5 leading-relaxed">
                Verify with your official college email or student ID card to earn the green Verified badge and unlock direct messaging with peers.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CC]/70">
            <BookOpen className="w-4 h-4 text-[#26364A] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-[#26364A]">Roommate Compatibility</h4>
              <p className="text-xs text-[#74706A] mt-0.5 leading-relaxed">
                Match percentages are computed from your study hours, sleep habits, cleanliness, and budget preferences in Profile Setup.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CC]/70">
            <Mail className="w-4 h-4 text-[#66856A] shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-[#26364A]">Contact Community Support</h4>
              <p className="text-xs text-[#74706A] mt-0.5 leading-relaxed">
                Need help reporting an account or have questions? Email us directly at{" "}
                <span className="font-medium text-[#26364A]">support@clgjone.com</span>.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#DED7CC] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#26364A] hover:bg-[#1B2735] text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};

export default HelpModal;
