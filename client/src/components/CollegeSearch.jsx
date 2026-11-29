import React, { useEffect, useRef, useState } from "react";
import { GraduationCap, Landmark, Loader2 } from "lucide-react";
import { api } from "@/services/api";

// Official AISHE list (Ministry of Education) via our server.
export const searchColleges = async (q, state) => {
  const params = new URLSearchParams({ q, limit: "8", ...(state ? { state } : {}) });
  const res = await api.get(`/api/colleges?${params}`);
  return res?.results || [];
};

// True when a student's typed college matches a chosen official name
// ("Amity" ~ "Amity University, Uttar Pradesh", "GNIT" ~ "Greater Noida Institute of Technology").
export const collegeMatches = (studentCollege, chosen) => {
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const initials = (s) =>
    norm(String(s).split(",")[0])
      .split(" ")
      .filter((w) => w && !["of", "and", "the", "for", "in"].includes(w))
      .map((w) => w[0])
      .join("");
  const a = norm(studentCollege);
  const b = norm(chosen);
  if (!a || !b) return false;
  const bMain = norm(String(chosen).split(",")[0]);
  return a === b || a.includes(bMain) || bMain.includes(a) || a.replace(/ /g, "") === initials(chosen);
};

/** Text box with live suggestions; any typed college is still allowed. */
export const CollegeSearch = ({ value, onChange, onSelect, state, placeholder = "Search any Indian college", className = "", inputClassName = "", id }) => {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const picked = useRef("");
  const boxRef = useRef(null);

  useEffect(() => {
    const q = (value || "").trim();
    if (q.length < 2 || q === picked.current) {
      setOptions([]);
      return undefined;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const found = await searchColleges(q, state);
        if (!cancelled) {
          setOptions(found);
          setOpen(true);
        }
      } catch {
        if (!cancelled) setOptions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [value, state]);

  useEffect(() => {
    const close = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <input
        id={id}
        type="text"
        value={value}
        autoComplete="off"
        placeholder={placeholder}
        onFocus={() => options.length && setOpen(true)}
        onChange={(e) => onChange(e.target.value)}
        className={
          inputClassName ||
          "w-full px-3 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
        }
      />
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C65D3A] absolute right-3 top-1/2 -translate-y-1/2" />}
      {open && options.length > 0 && (
        <div className="absolute z-30 mt-1 w-full max-h-72 overflow-y-auto bg-white border border-[#DED7CC] rounded-xl shadow-elevated py-1">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                picked.current = o.name;
                onChange(o.name);
                onSelect?.(o);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-[#F1EAE0] flex items-start gap-2"
            >
              {o.type === "University" ? (
                <Landmark className="w-4 h-4 text-[#C65D3A] mt-0.5 shrink-0" />
              ) : (
                <GraduationCap className="w-4 h-4 text-[#C65D3A] mt-0.5 shrink-0" />
              )}
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-[#26364A]">{o.name}</span>
                <span className="block text-[11px] text-[#74706A]">
                  {o.district}, {o.state}
                </span>
              </span>
            </button>
          ))}
          <p className="px-3 pt-1 pb-1.5 text-[10px] text-[#74706A]">Official AISHE list (Ministry of Education)</p>
        </div>
      )}
    </div>
  );
};

export default CollegeSearch;
