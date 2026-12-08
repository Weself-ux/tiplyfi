import { useState } from "react";
import { Check, Code2, Copy } from "lucide-react";
import { toast } from "sonner";
import {
  EMBED_THEMES,
  buildEmbedSnippet,
  sanitizeEmbedAccent,
} from "../../utils/embedWidget";

export default function EmbedWidgetCard({ username, accentColor = "#7C3AED" }) {
  const [theme, setTheme] = useState("dark");
  const [label, setLabel] = useState("Tip me in USDC");
  const [copied, setCopied] = useState(false);

  const safeAccent = sanitizeEmbedAccent(accentColor);
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://tiplyfi.vercel.app";

  const snippet = buildEmbedSnippet({
    username,
    label,
    theme,
    accentColor: safeAccent,
    origin,
  });

  const previewStyle =
    theme === "accent"
      ? {
          background: safeAccent,
          color: "#FFFFFF",
          border: `1px solid ${safeAccent}`,
        }
      : theme === "light"
        ? {
            background: "#FFFFFF",
            color: "#0B0A1A",
            border: "1px solid #D1D5DB",
          }
        : {
            background: "#0B0A1A",
            color: "#FFFFFF",
            border: "1px solid #0B0A1A",
          };

  function copySnippet() {
    navigator.clipboard
      .writeText(snippet)
      .then(() => {
        setCopied(true);
        toast.success("HTML embed copied — paste it into any site or blog.");
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        toast.error("Could not copy snippet. Please copy it manually.");
      });
  }

  return (
    <div>
      <p className="text-sm text-[#52526B] mb-5">
        Drop a clean tipping button into Notion, Substack, Ghost, WordPress,
        Carrd, or your personal site — zero scripts required.
      </p>

      <div className="grid sm:grid-cols-2 gap-4 mb-5">
        <div>
          <label className="block text-xs font-medium text-[#52526B] mb-1.5">
            Button style
          </label>
          <div className="grid grid-cols-3 gap-2">
            {Object.values(EMBED_THEMES).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`py-2 text-xs font-semibold rounded-xl border transition-colors ${
                  theme === t.id
                    ? "bg-[#0B0A1A] text-white border-[#0B0A1A]"
                    : "bg-white text-[#52526B] border-[#E5E7EB] hover:border-[#0B0A1A]/40 hover:text-[#0B0A1A]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="embed-button-label"
            className="block text-xs font-medium text-[#52526B] mb-1.5"
          >
            Button label
          </label>
          <input
            id="embed-button-label"
            type="text"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Tip me in USDC"
            className="w-full px-3.5 py-2 text-sm text-[#0B0A1A] bg-white border border-[#E5E7EB] rounded-xl focus:border-[#0B0A1A] transition-colors"
          />
        </div>
      </div>

      {/* Live Preview Stage */}
      <div className="rounded-xl bg-[#F4F3F6] border border-[#EAE8F0] px-5 py-6 flex flex-col items-center justify-center mb-4">
        <span className="text-[10px] font-mono-t uppercase tracking-[0.14em] text-[#6B7280] mb-3">
          Live button preview
        </span>
        <a
          href={`/${username}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold no-underline transition-transform hover:-translate-y-0.5"
          style={previewStyle}
        >
          {label.trim() || "Tip me in USDC"}
        </a>
      </div>

      {/* HTML Code Snippet + 1-Click Copy */}
      <div className="rounded-xl bg-[#FAFAFC] border border-[#E5E7EB] p-3 mb-4">
        <div className="flex items-center gap-1.5 text-[11px] font-mono-t text-[#6B7280] mb-1.5">
          <Code2 size={12} /> HTML snippet
        </div>
        <pre className="text-[11px] font-mono-t text-[#0B0A1A] overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
          {snippet}
        </pre>
      </div>

      <button
        type="button"
        onClick={copySnippet}
        className="btn-primary btn-black px-5 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2"
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? "Copied HTML embed" : "Copy HTML embed"}
      </button>
    </div>
  );
}
