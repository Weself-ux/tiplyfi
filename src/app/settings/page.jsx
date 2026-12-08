import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import useSession from "../../utils/useSession";
import AutoSaveCard from "../dashboard/AutoSaveCard";
import TipSplitCard from "./TipSplitCard";
import LiveStreamToggle from "./LiveStreamToggle";

const UPCOMING_SETTINGS = [
  "Change password",
  "Change email",
  "Delete account",
  "Withdraw to bank account",
  "Accept card and bank tips",
  "Accept tips in any token",
  "Email me about new tips",
  "Minimum amount for notifications",
  "Webhook URL",
  "PIN and recovery",
  "Linked accounts",
  "Auto-withdraw above a threshold",
  "Embedded tip widget",
  "Recurring tips",
  "Creator API",
];

const CURRENCIES = [
  { code: "USD", label: "US Dollar" },
  { code: "EUR", label: "Euro" },
  { code: "GBP", label: "British Pound" },
  { code: "NGN", label: "Nigerian Naira" },
  { code: "KES", label: "Kenyan Shilling" },
  { code: "GHS", label: "Ghanaian Cedi" },
  { code: "ZAR", label: "South African Rand" },
  { code: "INR", label: "Indian Rupee" },
  { code: "BRL", label: "Brazilian Real" },
  { code: "PHP", label: "Philippine Peso" },
  { code: "IDR", label: "Indonesian Rupiah" },
  { code: "CAD", label: "Canadian Dollar" },
];

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "es", label: "Español" },
  { code: "pt", label: "Português" },
  { code: "sw", label: "Kiswahili" },
  { code: "ar", label: "العربية" },
  { code: "hi", label: "हिन्दी" },
  { code: "id", label: "Bahasa Indonesia" },
];

function Section({ title, badge, children }) {
  return (
    <div className="card p-6 mb-4">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-[#111827]">{title}</h2>
        {badge && (
          <span className="text-[10px] font-semibold text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] px-2 py-0.5 rounded uppercase tracking-wider flex-shrink-0">
            {badge}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

// Self-contained grid cells -- each renders its own border, so a group of
// them can sit two-across in a grid instead of stacking one full-width row
// per item.
function InfoCell({ label, value }) {
  return (
    <div className="bg-[#F9FAFB] border border-[#F3F4F6] rounded-lg px-3.5 py-3">
      <p className="text-xs text-[#9CA3AF] mb-0.5">{label}</p>
      <p className="text-sm text-[#111827] font-medium truncate">{value}</p>
    </div>
  );
}

function SoonRow({ label }) {
  return (
    <div className="flex items-center justify-between bg-[#F9FAFB] border border-[#F3F4F6] rounded-lg px-3.5 py-3">
      <span className="text-sm text-[#9CA3AF]">{label}</span>
      <span className="text-[10px] font-semibold text-[#6B7280] bg-white px-2 py-1 rounded uppercase tracking-wider flex-shrink-0 ml-2">
        Soon
      </span>
    </div>
  );
}

function LiveRow({ label }) {
  return (
    <div className="flex items-center justify-between bg-[rgba(45,212,167,0.06)] border border-[rgba(45,212,167,0.25)] rounded-lg px-3.5 py-3">
      <span className="text-sm text-[#111827]">{label}</span>
      <span className="text-[10px] font-semibold text-[#059669] bg-[rgba(45,212,167,0.15)] px-2 py-1 rounded uppercase tracking-wider flex-shrink-0 ml-2">
        Live
      </span>
    </div>
  );
}

function LinkRow({ label, href, cta }) {
  return (
    <div className="flex items-center justify-between bg-[#F9FAFB] border border-[#F3F4F6] rounded-lg px-3.5 py-3">
      <span className="text-sm text-[#6B7280]">{label}</span>
      <button
        onClick={() => (window.location.href = href)}
        className="text-sm text-[#7c3aed] font-medium hover:text-[#6d28d9] flex-shrink-0 ml-2"
      >
        {cta}
      </button>
    </div>
  );
}

function FeeToggle() {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const { data } = useQuery({
    queryKey: ["feeMode"],
    queryFn: async () => {
      const token = localStorage.getItem("tiplyfi_token");
      if (!token) return null;
      const res = await fetch("/api/user/fee-mode", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
  });

  const fanPays = data?.feeMode === "fan_pays";

  async function toggle() {
    if (saving) return;
    setSaving(true);
    try {
      const token = localStorage.getItem("tiplyfi_token");
      const res = await fetch("/api/user/fee-mode", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          feeMode: fanPays ? "creator_absorbs" : "fan_pays",
        }),
      });
      if (!res.ok) throw new Error();
      queryClient.invalidateQueries({ queryKey: ["feeMode"] });
    } catch {
      toast.error("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-start justify-between gap-6">
      <div className="flex-1">
        <p className="text-sm font-medium text-[#111827] mb-0.5">
          {fanPays ? "Supporter covers the fee" : "Recommended"}
        </p>
        <p className="text-sm text-[#6B7280]">
          {fanPays
            ? "Your supporters pay the fee on top of their tip, so you receive the full amount."
            : "The fee comes out of each tip."}
        </p>
      </div>
      <button
        onClick={toggle}
        disabled={saving}
        role="switch"
        aria-checked={fanPays}
        className={`relative flex-shrink-0 w-12 h-7 rounded-full transition-colors disabled:opacity-50 ${
          fanPays ? "bg-[#7c3aed]" : "bg-[#E5E7EB]"
        }`}
      >
        <span
          className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-all ${
            fanPays ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

function PreferenceSelect({ label, note, options, value, onChange, saving }) {
  return (
    <div className="mb-5 last:mb-0">
      <label className="block text-sm font-medium text-[#111827] mb-1">
        {label}
      </label>
      <p className="text-xs text-[#6B7280] mb-2">{note}</p>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={saving}
        className="w-full px-3 py-2.5 text-sm text-[#111827] bg-white border border-[#E5E7EB] rounded-xl outline-none focus:ring-2 focus:ring-[#7c3aed] disabled:opacity-50"
      >
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function SettingsPage() {
  const { user, loading } = useSession();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [upcomingOpen, setUpcomingOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      window.location.href = "/login";
    }
  }, [loading, user]);

  const { data: prefs } = useQuery({
    queryKey: ["preferences"],
    queryFn: async () => {
      const token = localStorage.getItem("tiplyfi_token");
      if (!token) return null;
      const res = await fetch("/api/user/preferences", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      return res.json();
    },
  });

  async function savePreference(patch) {
    setSaving(true);
    setSaved(false);
    try {
      const token = localStorage.getItem("tiplyfi_token");
      const res = await fetch("/api/user/preferences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error();
      queryClient.invalidateQueries({ queryKey: ["preferences"] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      toast.error("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="page-light flex items-center justify-center">
        <Loader2 size={24} className="text-[#7c3aed] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      })
    : "—";

  return (
    <div className="page-light">
      <nav className="nav-light sticky top-0 z-50">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 flex items-center gap-3 h-14">
          <button
            onClick={() => (window.location.href = "/dashboard")}
            className="text-[#6B7280] hover:text-[#111827] transition-colors"
          >
            <ArrowLeft size={18} />
          </button>
          <span className="display-md text-[17px] text-[#111827]">Settings</span>
          {saved && (
            <span className="ml-auto flex items-center gap-1 text-xs text-green-600 font-medium">
              <Check size={13} /> Saved
            </span>
          )}
        </div>
      </nav>

      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8">
        <Section title="Account">
          <div className="grid sm:grid-cols-3 gap-3">
            <InfoCell label="Email" value={user.email} />
            <InfoCell label="Username" value={`@${user.username}`} />
            <InfoCell label="Member since" value={memberSince} />
          </div>
        </Section>

        <Section title="Fee">
          <FeeToggle />
          <div className="grid sm:grid-cols-2 gap-3 mt-5 pt-5 border-t border-[#F3F4F6]">
            <LiveRow label="Accept tips from any chain" />
          </div>
        </Section>

        <Section title="Preferences">
          <div className="grid sm:grid-cols-2 gap-x-6">
            <PreferenceSelect
              label="Currency"
              note="Choose how amounts are shown to you. Tips are always sent and held in USDC."
              options={CURRENCIES}
              value={prefs?.currency || "USD"}
              onChange={(v) => savePreference({ currency: v })}
              saving={saving}
            />
            <PreferenceSelect
              label="Language"
              note="Translations are rolling out soon. Your choice is saved now."
              options={LANGUAGES}
              value={prefs?.language || "en"}
              onChange={(v) => savePreference({ language: v })}
              saving={saving}
            />
          </div>
        </Section>

        <Section title="Security">
          <div className="grid sm:grid-cols-2 gap-3">
            <LinkRow label="Wallet key" href="/dashboard" cta="Manage in Wallet" />
          </div>
        </Section>

        <Section title="Automation">
          <p className="text-sm font-medium text-[#111827] mb-3">
            Auto-save a share of every tip
          </p>
          <AutoSaveCard />
        </Section>

        <Section title="Tip split" badge="Config only">
          <TipSplitCard />
        </Section>

        <Section title="Integrations">
          <div className="grid sm:grid-cols-2 gap-3">
            <LiveStreamToggle />
          </div>
        </Section>

        <div className="card p-6 mb-4">
          <button
            type="button"
            onClick={() => setUpcomingOpen((open) => !open)}
            aria-expanded={upcomingOpen}
            className="w-full flex items-center justify-between gap-3 text-left"
          >
            <div>
              <h2 className="text-base font-semibold text-[#111827]">
                Coming next
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                {UPCOMING_SETTINGS.length} upcoming account, payout, and
                notification features on the roadmap
              </p>
            </div>
            <ChevronDown
              size={18}
              className={`text-[#6B7280] flex-shrink-0 transition-transform duration-200 ${
                upcomingOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {upcomingOpen && (
            <div className="grid sm:grid-cols-2 gap-3 mt-5 pt-5 border-t border-[#F3F4F6]">
              {UPCOMING_SETTINGS.map((label) => (
                <SoonRow key={label} label={label} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
