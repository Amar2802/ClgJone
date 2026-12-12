import { useState } from "react";
import { CheckCircle, Upload, ShieldCheck, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/useToast";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { uploadChatAttachment } from "@/utils/cloudinary";

export const StudentVerificationModal = ({ isOpen, onClose }) => {
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const [eduEmail, setEduEmail] = useState(user?.email || "");
  const [studentIdNum, setStudentIdNum] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [idFile, setIdFile] = useState(null);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!eduEmail.trim()) {
      toast({
        title: "Email Required",
        description: "Please enter your university email address.",
        variant: "destructive",
      });
      return;
    }

    setVerifying(true);
    try {
      let documentUrl = "";
      let documentName = "";
      if (idFile) {
        const uploaded = await uploadChatAttachment(idFile, {
          scope: "personal",
          key: `verification_${user?.uid || user?._id || "student"}`,
        });
        documentUrl = uploaded.url;
        documentName = uploaded.name || idFile.name;
      }

      const res = await api.put("/api/profile/verify", {
        verificationMethod: documentUrl ? "document" : "college-email",
        collegeEmail: eduEmail,
        collegeIdNumber: studentIdNum,
        ...(documentUrl ? { documentUrl, documentName } : {}),
      });
      updateUser(res.user);
      const isVerified = res.user?.verificationStatus === "verified";
      toast({
        title: isVerified ? "Student Account Verified!" : "Verification Submitted",
        description: isVerified
          ? "Congratulations! You now have the verified student badge."
          : res.message || "Your verification request has been submitted for review.",
      });
      onClose();
    } catch (err) {
      toast({
        title: "Verification Failed",
        description: err.message || "Could not verify credentials.",
        variant: "destructive",
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white border border-[#DED7CC] rounded-2xl max-w-lg w-full p-6 md:p-8 shadow-elevated relative overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#DED7CC]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#66856A]/10 border border-[#66856A]/20 flex items-center justify-center text-[#66856A]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-lg text-[#26364A]">Student ID Verification</h3>
              <p className="text-xs text-[#74706A]">Verify your enrollment to receive a trusted badge</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F1EAE0] text-[#74706A] hover:text-[#26364A] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div>
            <Label htmlFor="eduEmail" className="text-xs font-semibold text-[#26364A]">University / College Email</Label>
            <Input
              id="eduEmail"
              type="email"
              placeholder="student@university.edu"
              value={eduEmail}
              onChange={(e) => setEduEmail(e.target.value)}
              className="mt-1 h-11 rounded-xl bg-[#FAF7F2] border-[#DED7CC] text-xs text-[#242424]"
              required
            />
          </div>

          <div>
            <Label htmlFor="studentId" className="text-xs font-semibold text-[#26364A]">Student Roll / ID Number</Label>
            <Input
              id="studentId"
              type="text"
              placeholder="e.g. STU-2026-889"
              value={studentIdNum}
              onChange={(e) => setStudentIdNum(e.target.value)}
              className="mt-1 h-11 rounded-xl bg-[#FAF7F2] border-[#DED7CC] text-xs text-[#242424]"
            />
          </div>

          <div>
            <Label className="text-xs font-semibold text-[#26364A]">Student ID Card Photo (Optional)</Label>
            <label className="mt-1 border border-dashed border-[#DED7CC] hover:border-[#C65D3A] rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors bg-[#FAF7F2]">
              <Upload className="w-5 h-5 text-[#74706A] mb-1" />
              <span className="text-xs font-medium text-[#26364A]">
                {idFile ? idFile.name : "Click to upload campus ID card"}
              </span>
              <span className="text-[10px] text-[#74706A]">PNG, JPG up to 5MB</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setIdFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div className="bg-[#66856A]/10 border border-[#66856A]/20 rounded-xl p-3 flex items-start gap-2.5">
            <CheckCircle className="w-4 h-4 text-[#66856A] shrink-0 mt-0.5" />
            <p className="text-xs text-[#26364A] leading-relaxed">
              Verified students gain a green verification badge on their profile, top ranking in roommate matching, and verified trust across campus.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} className="rounded-xl text-xs h-10 border-[#DED7CC]">
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={verifying}
              className="rounded-xl bg-[#C65D3A] hover:bg-[#A94A2D] text-white text-xs h-10 px-5 shadow-xs"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> Verifying...
                </>
              ) : (
                "Verify Student Profile"
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
