import { describe, it, expect } from "vitest";
import { buildEmbedSnippet, escapeHtml } from "./embedWidget";

describe("embedWidget HTML snippet generator", () => {
  it("builds a clean self-contained dark pill button linking to creator handle", () => {
    const html = buildEmbedSnippet({
      username: "Alex_Creates",
      label: "Tip me in USDC",
      theme: "dark",
      origin: "https://tiplyfi.vercel.app/",
    });

    expect(html).toContain('href="https://tiplyfi.vercel.app/alex_creates"');
    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
    expect(html).toContain("background:#0B0A1A");
    expect(html).toContain("color:#FFFFFF");
    expect(html).toContain(">Tip me in USDC</a>");
    expect(html).not.toContain("<script");
  });

  it("supports accent and light themes with safe hex validation", () => {
    const accentHtml = buildEmbedSnippet({
      username: "maya_art",
      label: "Support my work",
      theme: "accent",
      accentColor: "#059669",
    });
    expect(accentHtml).toContain("background:#059669");
    expect(accentHtml).toContain("border:1px solid #059669");

    const badAccentHtml = buildEmbedSnippet({
      username: "maya_art",
      theme: "accent",
      accentColor: "red;background:url(evil)",
    });
    expect(badAccentHtml).toContain("background:#7C3AED");

    const lightHtml = buildEmbedSnippet({
      username: "maya_art",
      theme: "light",
    });
    expect(lightHtml).toContain("background:#FFFFFF");
    expect(lightHtml).toContain("color:#0B0A1A");
  });

  it("escapes HTML injection attempts in custom button labels and strips unsafe username chars", () => {
    const html = buildEmbedSnippet({
      username: 'bob"><script>alert(1)</script>',
      label: '<img src=x onerror="alert(1)">',
    });

    expect(html).toContain('href="https://tiplyfi.vercel.app/bobscriptalert1script"');
    expect(html).not.toContain("<img");
    expect(html).toContain(escapeHtml('<img src=x onerror="alert(1)">'));
  });
});
