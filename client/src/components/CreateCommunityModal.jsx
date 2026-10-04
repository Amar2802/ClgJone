import { useState } from "react";
import { X, Users, Loader2 } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { api } from "../services/api";

const communityCategories = [
  "Coding & Tech",
  "Sports & Fitness",
  "Music & Performing Arts",
  "Gaming & Esports",
  "Photography & Design",
  "Entrepreneurship & Startups",
  "College Clubs",
  "Events & Meetups",
  "Campus Housing & Flatmates",
  "General Discussion",
];

export const CreateCommunityModal = ({ isOpen, onClose, onCreated }) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Coding & Tech");
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast({ title: "Please enter a community name", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const res = await api.post("/api/communities", {
        name: name.trim(),
        description: description.trim(),
        category,
        icon: "groups",
      });

      toast({ title: "Community created successfully!" });
      if (onCreated) onCreated(res.community || res);
      setName("");
      setDescription("");
      onClose();
    } catch (error) {
      toast({
        title: "Error creating community",
        description: error.message || "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white w-full max-w-lg rounded-2xl p-6 sm:p-7 shadow-elevated border border-[#DED7CC] relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-1.5 rounded-lg hover:bg-[#F1EAE0] text-[#74706A] hover:text-[#26364A] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] flex items-center justify-center text-[#C65D3A]">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-[#26364A] flex items-center gap-1.5">
              Create Campus Community
            </h2>
            <p className="text-xs text-[#74706A]">
              Build a custom hub for your college, branch, or activity group
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name" className="text-xs font-semibold text-[#26364A]">
              Community Name *
            </Label>
            <Input
              id="name"
              placeholder="e.g. DU Coders Guild / Campus Futsal Club"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 h-11 rounded-xl bg-[#FAF7F2] border-[#DED7CC] text-xs text-[#242424]"
              required
            />
          </div>

          <div>
            <Label htmlFor="category" className="text-xs font-semibold text-[#26364A]">
              Category
            </Label>
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full h-11 px-3 rounded-xl border border-[#DED7CC] bg-[#FAF7F2] text-[#242424] text-xs focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            >
              {communityCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="desc" className="text-xs font-semibold text-[#26364A]">
              Description
            </Label>
            <Textarea
              id="desc"
              placeholder="What is this community about? Share activities, meeting schedules, or member criteria..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="mt-1 rounded-xl bg-[#FAF7F2] border-[#DED7CC] text-xs text-[#242424]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="rounded-xl text-xs h-10 border-[#DED7CC]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-[#C65D3A] hover:bg-[#A94A2D] text-white text-xs h-10 px-5 shadow-xs font-medium"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> Creating...
                </>
              ) : (
                "Create Hub"
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
