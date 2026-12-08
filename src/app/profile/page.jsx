import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import useSession from "../../utils/useSession";
import Logo from "../../utils/Logo";

const ACCENTS = [
  "#7c3aed", "#2563eb", "#0891b2", "#059669",
  "#ca8a04", "#ea580c", "#dc2626", "#db2777",
  "#4f46e5", "#111827",
];

const SOCIALS = [
  ["x", "X"],
  ["instagram", "Instagram"],
  ["youtube", "YouTube"],
  ["tiktok", "TikTok"],
  ["twitch", "Twitch"],
  ["website", "Website"],
];

function LabeledField({
  label,
  value,
  placeholder,
  onSave,
  onLiveChange,
  multiline = false,
  maxLength = 200,
  disabled = false,
  hint = "",
}) {
  const [draft, setDraft] = useState(value || "");

  useEffect(() => {
    setDraft(value || "");
  }, [value]);

  function handleChange(next) {
    setDraft(next);
    if (typeof onLiveChange === "function") onLiveChange(next);
  }

  function commit() {
    if (!disabled && (draft || "") !== (value || "")) onSave(draft);
  }

  const shared = {
    value: draft,
    maxLength,
    disabled,
    placeholder,
    onChange: (e) => handleChange(e.target.value),
    onBlur: commit,
    className:
      "w-full bg-white border border-[#E5E7EB] rounded-xl px-3.5 py-2.5 text-sm text-[#0B0A1A] outline-none transition-colors focus:border-[#0B0A1A] disabled:bg-[#F8F7FA] disabled:text-[#9CA3AF]",
  };

  return (
    <div>
      <label className="block text-xs font-medium text-[#52526B] mb-1.5">
        {label}
      </label>
      {multiline ? (
        <textarea rows={3} {...shared} />
      ) : (
        <input
          type="text"
          {...shared}
          onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
        />
      )}
      {hint && <p className="mt-1 text-[11px] text-[#9CA3AF]">{hint}</p>}
    </div>
  );
}

export default function ProfilePage() {
  const { user, loading } = useSession();
  const [profile, setProfile] = useState(null);
  const [draftPreview, setDraftPreview] = useState(null);
  const [categories, setCategories] = useState([]);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      window.location.href = "/login";
    }
  }, [loading, user]);

  useEffect(() => {
    const token = localStorage.getItem("tiplyfi_token");
    if (!token) return;
    fetch("/api/user/profile", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setProfile(d);
        setDraftPreview(d);
        setCategories(d.categories || []);
      })
      .catch(() => {});
  }, []);

  async function save(patch) {
    setProfile((p) => ({ ...p, ...patch }));
    setDraftPreview((p) => ({ ...p, ...patch }));
    try {
      const token = localStorage.getItem("tiplyfi_token");
      const res = await fetch("/api/user/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error();

      const fresh = await fetch("/api/user/profile", {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => (r.ok ? r.json() : null));
      if (fresh) {
        setProfile((p) => ({ ...p, ...fresh }));
        setDraftPreview((p) => ({ ...p, ...fresh }));
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch {
      toast.error("Could not save. Please try again.");
    }
  }

  function updateDraftSocial(key, value) {
    setDraftPreview((prev) => {
      const next = { ...(prev?.socialLinks || {}) };
      if (value && value.trim()) next[key] = value.trim();
      else delete next[key];
      return { ...prev, socialLinks: next };
    });
  }

  function saveSocial(key, value) {
    const next = { ...(profile?.socialLinks || {}) };
    if (value && value.trim()) next[key] = value.trim();
    else delete next[key];
    save({ socialLinks: next });
  }

  if (loading || (user && !profile)) {
    return (
      <div className="page-light flex items-center justify-center">
        <Loader2 size={24} className="text-[#0B0A1A] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const live = draftPreview || profile;
  const accent = live.accentColor || "#7c3aed";
  const initial = user.username ? user.username[0].toUpperCase() : "?";
  const shortLink =
    (typeof window !== "undefined" ? window.location.origin : "") +
    "/" +
    user.username;
  const socialLinks = profile.socialLinks || {};
  const liveSocialKeys = Object.entries(live.socialLinks || {})
    .filter(([, v]) => v && String(v).trim())
    .map(([k]) => k);

  return (
    <div className="page-light">
      <nav className="nav-light sticky top-0 z-50">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 h-16">
          <div className="flex items-center gap-5 min-w-0">
            <button
              onClick={() => (window.location.href = "/dashboard")}
              className="md:hidden text-[#52526B] hover:text-[#0B0A1A] transition-colors"
              aria-label="Back to dashboard"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              onClick={() => (window.location.href = "/")}
              className="hidden md:flex display-md text-[17px] text-[#0B0A1A] items-center gap-2.5 flex-shrink-0"
            >
              <Logo size={28} />
              Tiplyfi
            </button>
            <div className="hidden md:flex items-center gap-1">
              <button
                onClick={() => (window.location.href = "/dashboard")}
                className="px-3 py-1.5 text-sm font-medium text-[#52526B] hover:text-[#0B0A1A] rounded-full transition-colors"
              >
                Overview
              </button>
              <span className="px-3 py-1.5 text-sm font-semibold text-[#0B0A1A] bg-white border border-[rgba(11,10,26,0.08)] rounded-full shadow-xs">
                Your page
              </span>
              <button
                onClick={() => (window.location.href = "/settings")}
                className="px-3 py-1.5 text-sm font-medium text-[#52526B] hover:text-[#0B0A1A] rounded-full transition-colors"
              >
                Settings
              </button>
            </div>
            <span className="md:hidden display-md text-[17px] text-[#0B0A1A]">
              Your page
            </span>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            <div
              className={`flex items-center gap-1.5 text-xs font-semibold text-[#059669] transition-opacity duration-300 ${
                saved ? "opacity-100" : "opacity-0"
              }`}
            >
              <Check size={14} /> Saved
            </div>
            <button
              onClick={() =>
                window.open(shortLink, "_blank", "noopener,noreferrer")
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#0B0A1A] bg-white border border-[rgba(11,10,26,0.12)] hover:border-[#0B0A1A] rounded-full transition-colors"
            >
              Open live page <ExternalLink size={12} />
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="mb-7">
          <h1 className="display-lg text-[26px] sm:text-[30px] text-[#0B0A1A]">
            Your tipping page
          </h1>
          <p className="text-sm text-[#52526B] mt-1">
            Customize how supporters see your page — changes save automatically.
          </p>
        </div>

        {/* 2-Column Live Creator Studio */}
        <div className="grid lg:grid-cols-[1fr_380px] gap-8 items-start">
          {/* Left Column: Editor Cards */}
          <div className="flex flex-col gap-5 min-w-0">
            <div className="card p-6">
              <h2 className="text-base font-semibold text-[#0B0A1A] mb-4">
                Profile info
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <LabeledField
                  label="Display name"
                  value={profile.displayName || user.fullName || ""}
                  placeholder="Your name"
                  onLiveChange={(v) =>
                    setDraftPreview((p) => ({ ...p, displayName: v }))
                  }
                  onSave={(v) => save({ displayName: v })}
                  maxLength={50}
                />
                <LabeledField
                  label="Username"
                  value={`@${user.username}`}
                  disabled
                  hint="Set at signup, can't be changed."
                />
              </div>

              <div className="mt-4">
                <label className="block text-xs font-medium text-[#52526B] mb-1.5">
                  Category
                </label>
                <select
                  value={live.category || ""}
                  onChange={(e) => save({ category: e.target.value })}
                  className="w-full bg-white border border-[#E5E7EB] rounded-xl px-3.5 py-2.5 text-sm text-[#0B0A1A] outline-none focus:border-[#0B0A1A] transition-colors"
                >
                  <option value="">Add a category</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4">
                <LabeledField
                  label="Bio"
                  value={profile.bio}
                  placeholder="Tell supporters what you create"
                  onLiveChange={(v) =>
                    setDraftPreview((p) => ({ ...p, bio: v }))
                  }
                  onSave={(v) => save({ bio: v })}
                  multiline
                  maxLength={280}
                />
              </div>

              <div className="mt-5 pt-5 border-t border-[#F3F4F6]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <p className="text-xs font-medium text-[#52526B]">
                    Accent colour
                  </p>
                  <p className="text-[11px] text-[#9CA3AF]">
                    Custom avatars coming soon — pick your accent colour below
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {ACCENTS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => save({ accentColor: c })}
                      aria-label={c}
                      className={`w-8 h-8 rounded-full transition-transform ${
                        accent.toLowerCase() === c
                          ? "ring-2 ring-offset-2 ring-[#0B0A1A] scale-110"
                          : "hover:scale-105"
                      }`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="card p-6">
              <h2 className="text-base font-semibold text-[#0B0A1A] mb-1">
                Social links
              </h2>
              <p className="text-xs text-[#52526B] mb-4">
                Shown as clean pills on your tipping page.
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                {SOCIALS.map(([key, label]) => (
                  <LabeledField
                    key={key}
                    label={label}
                    value={socialLinks[key] || ""}
                    placeholder="https://..."
                    onLiveChange={(v) => updateDraftSocial(key, v)}
                    onSave={(v) => saveSocial(key, v)}
                  />
                ))}
              </div>
            </div>

            <div className="card p-6">
              <h2 className="text-base font-semibold text-[#0B0A1A] mb-1">
                Thank-you note
              </h2>
              <p className="text-xs text-[#52526B] mb-4">
                Shown to supporters right after their tip settles.
              </p>
              <LabeledField
                label="Message"
                value={profile.thankYouMessage}
                placeholder="Thank you so much for the support!"
                onSave={(v) => save({ thankYouMessage: v })}
                maxLength={200}
              />
            </div>

            <div className="card p-6">
              <h2 className="text-base font-semibold text-[#0B0A1A] mb-3">
                Your link
              </h2>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <code className="flex-1 min-w-0 font-mono-t text-sm text-[#0B0A1A] bg-[#F8F7FA] border border-[#E5E7EB] rounded-xl px-3.5 py-2.5 truncate">
                  {shortLink}
                </code>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(shortLink);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="btn-primary btn-black px-4 py-2.5 text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 flex-shrink-0"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column (Sticky on Desktop): Live Dark-with-White Preview */}
          <div className="lg:sticky lg:top-24">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="eyebrow text-[#52526B]">Live preview</span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-t text-[#059669]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#059669] settle-pulse" />
                Real-time
              </span>
            </div>

            <div
              className="rounded-[24px] overflow-hidden border border-[rgba(11,10,26,0.12)] bg-[#0B0A1A]"
              style={{ boxShadow: "0 28px 64px -32px rgba(11,10,26,0.45)" }}
            >
              {/* Dark creator top half */}
              <div
                className="p-6 text-center"
                style={{
                  background: `linear-gradient(155deg, ${accent}45 0%, rgba(17,15,36,0.96) 62%, #0D0C1D 100%)`,
                }}
              >
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center display-md text-white text-2xl mx-auto mb-3 border border-white/20"
                  style={{
                    background: `radial-gradient(circle at 30% 28%, ${accent}CC, ${accent}55 64%, rgba(17,15,36,0.9) 100%)`,
                    boxShadow: `0 14px 36px -14px ${accent}99`,
                  }}
                >
                  {initial}
                </div>
                <p className="display-md text-white text-[18px] truncate">
                  {live.displayName || user.fullName || user.username}
                </p>
                <p className="font-mono-t text-[11px] text-white/60 mt-0.5">
                  @{user.username}
                </p>

                {live.category && (
                  <span className="inline-block mt-2.5 text-[10px] font-medium text-white/90 bg-white/10 border border-white/15 px-2.5 py-0.5 rounded-full">
                    {live.category}
                  </span>
                )}

                {live.bio && (
                  <p className="text-xs text-white/75 leading-relaxed mt-3 line-clamp-3">
                    {live.bio}
                  </p>
                )}

                {liveSocialKeys.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-1.5 mt-3.5">
                    {liveSocialKeys.map((key) => (
                      <span
                        key={key}
                        className="text-[10px] font-medium text-white/80 bg-white/[0.08] border border-white/10 px-2.5 py-0.5 rounded-full capitalize"
                      >
                        {key}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Crisp pure white bottom composer preview */}
              <div className="bg-white p-5">
                <div className="grid grid-cols-4 gap-1.5 mb-3">
                  {["1", "5", "10", "25"].map((a, i) => (
                    <div
                      key={a}
                      className={`py-2 rounded-lg text-center font-mono-t text-xs font-semibold border ${
                        i === 1
                          ? "bg-[#0B0A1A] text-white border-[#0B0A1A]"
                          : "bg-[#F8F7FA] text-[#0B0A1A] border-[#E5E7EB]"
                      }`}
                    >
                      ${a}
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-[#F8F7FA] border border-[#EAE8F0] px-3 py-2 text-[11px] flex justify-between text-[#52526B] mb-3">
                  <span>Tip to @{user.username}</span>
                  <span className="font-mono-t font-semibold text-[#0B0A1A]">
                    $4.70 USDC
                  </span>
                </div>
                <div className="w-full py-2.5 rounded-full bg-[#0B0A1A] text-white text-center text-xs font-bold">
                  Send $5 USDC
                </div>
                <div className="flex items-center justify-center gap-1.5 mt-3">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669] settle-pulse" />
                  <span className="font-mono-t text-[10px] text-[#059669]">
                    Settles in under a second
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                window.open(shortLink, "_blank", "noopener,noreferrer")
              }
              className="btn-primary btn-black w-full mt-4 py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              Open live page <ExternalLink size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
