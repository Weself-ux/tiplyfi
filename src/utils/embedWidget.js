export const EMBED_THEMES = {
  dark: {
    id: "dark",
    label: "Dark",
    bg: "#0B0A1A",
    color: "#FFFFFF",
    border: "1px solid #0B0A1A",
  },
  accent: {
    id: "accent",
    label: "Accent",
    bg: "#7C3AED",
    color: "#FFFFFF",
    border: "1px solid #7C3AED",
  },
  light: {
    id: "light",
    label: "Light",
    bg: "#FFFFFF",
    color: "#0B0A1A",
    border: "1px solid #D1D5DB",
  },
};

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeEmbedAccent(color) {
  return /^#[0-9a-fA-F]{6}$/.test(String(color || "").trim())
    ? String(color).trim()
    : "#7C3AED";
}

export function buildEmbedSnippet({
  username,
  label = "Tip me in USDC",
  theme = "dark",
  accentColor = "#7C3AED",
  origin = "https://tiplyfi.vercel.app",
}) {
  const cleanHandle = String(username || "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
  const cleanOrigin = String(origin || "https://tiplyfi.vercel.app").replace(
    /\/+$/,
    "",
  );
  const href = `${cleanOrigin}/${cleanHandle}`;
  const cleanLabel = escapeHtml(
    String(label || "Tip me in USDC").trim().slice(0, 40) || "Tip me in USDC",
  );

  const safeAccent = sanitizeEmbedAccent(accentColor);
  const resolved =
    theme === "accent"
      ? { bg: safeAccent, color: "#FFFFFF", border: `1px solid ${safeAccent}` }
      : EMBED_THEMES[theme] || EMBED_THEMES.dark;

  const style = [
    "display:inline-flex",
    "align-items:center",
    "gap:8px",
    "padding:10px 20px",
    `background:${resolved.bg}`,
    `color:${resolved.color}`,
    `border:${resolved.border}`,
    "border-radius:9999px",
    "font-family:system-ui,-apple-system,sans-serif",
    "font-size:14px",
    "font-weight:600",
    "text-decoration:none",
    "line-height:1",
  ].join(";");

  return `<a href="${href}" target="_blank" rel="noopener noreferrer" style="${style}">${cleanLabel}</a>`;
}
