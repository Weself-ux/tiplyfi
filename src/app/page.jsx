import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import Logo from "../utils/Logo";
import PendingBridgeBanner from "../utils/PendingBridgeBanner";
import SectionBg from "../utils/SectionBg";
import { track } from "../utils/track";

/// Pulls the button a few pixels toward the cursor. CSS does the movement;
/// this only writes the offset.
function useMagnet(strength = 0.28) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    function move(e) {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", (e.clientX - (r.left + r.width / 2)) * strength);
      el.style.setProperty("--my", (e.clientY - (r.top + r.height / 2)) * strength);
    }
    function reset() {
      el.style.setProperty("--mx", 0);
      el.style.setProperty("--my", 0);
    }
    el.addEventListener("mousemove", move);
    el.addEventListener("mouseleave", reset);
    return () => {
      el.removeEventListener("mousemove", move);
      el.removeEventListener("mouseleave", reset);
    };
  }, [strength]);
  return ref;
}

/// Reveals children once they scroll into view. One observer, no library.
function useReveal() {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setSeen(true),
      { threshold: 0.01 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}

function Section({ children, className = "", tone = "none", tonePosition = "center" }) {
  const [ref, seen] = useReveal();
  return (
    <div className="relative">
      {tone !== "none" && <SectionBg tone={tone} position={tonePosition} />}
      <section
        ref={ref}
        className={`relative max-w-[1140px] mx-auto px-6 ${className}`}
        style={{
          opacity: seen ? 1 : 0,
          transform: seen ? "translateY(0)" : "translateY(28px)",
          transition: "opacity 0.9s var(--ease-out-expo), transform 0.9s var(--ease-out-expo)",
        }}
      >
        {children}
      </section>
    </div>
  );
}

export function meta() {
  const title = "Tiplyfi — get paid in USDC, in under a second";
  const description =
    "One link for direct USDC tips. No card processor, no payout delay, no supporter account needed. 6% of what you receive.";
  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: "https://tiplyfi.vercel.app/" },
    { property: "og:type", content: "website" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: "https://tiplyfi.vercel.app/" },
    { property: "og:site_name", content: "Tiplyfi" },
    { property: "og:image", content: "https://tiplyfi.vercel.app/og-image.png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: "https://tiplyfi.vercel.app/og-image.png" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

export default function LandingPage() {
  const [handle, setHandle] = useState("");
  const magnetRef = useMagnet();

  useEffect(() => {
    track("landing_view");
  }, []);

  const shown = handle || "yourname";

  function claim() {
    const clean = handle.toLowerCase().replace(/[^a-z0-9_]/g, "");
    track("claim_submitted", { hasHandle: Boolean(clean) });
    window.location.href = clean ? `/signup?u=${clean}` : "/signup";
  }

  return (
    <div className="min-h-screen overflow-x-hidden">
      <PendingBridgeBanner variant="light" />
      {/* ── Zone 1: Nav + Hero (Ash) ────────────────────────────── */}
      <div className="light-zone" style={{ background: "var(--zone-ash)" }}>
        <nav
          className="max-w-[1140px] mx-auto px-4 sm:px-6 h-20 lg:h-24 flex items-center justify-between gap-3 fade"
          style={{ "--d": "0.1s" }}
        >
          <div className="flex items-center gap-4 min-w-0 flex-shrink-0">
            <Logo size={32} showWord className="text-white" />
            <span className="hidden sm:flex items-center gap-1.5 glass rounded-full px-3 py-1">
              <span
                className="w-1.5 h-1.5 rounded-full settle-pulse"
                style={{ background: "var(--settle)" }}
              />
              <span className="font-mono-t text-[10px] lg:text-[11px] text-settle">
                Live on Arc Testnet
              </span>
            </span>
          </div>
          <div className="flex items-center gap-3 sm:gap-7 lg:gap-8 flex-shrink-0">
            <button
              onClick={() => (window.location.href = "/howitworks")}
              className="hidden sm:inline-block text-sm lg:text-[15px] text-[var(--muted)] hover:text-white transition-colors whitespace-nowrap"
            >
              How it works
            </button>
            <button
              onClick={() => (window.location.href = "/login")}
              className="text-sm lg:text-[15px] text-[var(--muted)] hover:text-white transition-colors whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              onClick={() => (window.location.href = "/signup")}
              className="btn-primary btn-black text-xs sm:text-sm lg:text-[15px] font-semibold px-3.5 sm:px-5 lg:px-6 py-2 sm:py-2.5 lg:py-3 rounded-full whitespace-nowrap"
            >
              Get your link
            </button>
          </div>
        </nav>

        {/* ── Hero ──────────────────────────────────────────────── */}
        <div className="max-w-[1140px] mx-auto px-4 sm:px-6 pt-12 sm:pt-16 lg:pt-20 pb-20 sm:pb-28 lg:pb-32 grid lg:grid-cols-[58fr_42fr] gap-12 sm:gap-14 items-center">
          <div className="min-w-0">
            <p className="eyebrow text-[var(--violet-lo)] rise" style={{ "--d": "0.15s" }}>
              USDC on Arc
              <span className="mx-2 text-[var(--muted)]">·</span>
              <span className="text-settle">settles in under a second</span>
            </p>

            <h1 className="display-xl text-white text-[clamp(2.1rem,6.2vw,5rem)] sm:text-[clamp(2.9rem,6.2vw,5rem)] lg:text-[clamp(3.6rem,5.6vw,5.6rem)] mt-6">
              <span className="block overflow-hidden">
                <span className="reveal-line" style={{ "--d": "0.25s" }}>
                  Every tip lands
                </span>
              </span>
              <span className="block overflow-hidden">
                <span className="reveal-line" style={{ "--d": "0.38s" }}>
                  in your wallet.
                </span>
              </span>
              <span className="block overflow-hidden">
                <span
                  className="reveal-line bg-gradient-to-r from-[var(--violet-lo)] to-[var(--azure)] bg-clip-text text-transparent"
                  style={{ "--d": "0.51s" }}
                >
                  Not ours.
                </span>
              </span>
            </h1>

            <p
              className="text-[var(--muted)] text-[17px] lg:text-[19px] leading-relaxed mt-7 max-w-[440px] lg:max-w-[500px] rise"
              style={{ "--d": "0.7s" }}
            >
              Share one link. Supporters send USDC straight to you — no account,
              no card processor, no waiting for a payout.
            </p>

            {/* The signature: claim your link */}
            <div className="mt-9 rise" style={{ "--d": "0.85s" }}>
              <div className="glass glass-lit rounded-2xl p-1.5 flex items-center gap-1.5 sm:gap-2 max-w-[520px] lg:max-w-[560px] w-full focus-within:border-[rgba(109,40,217,0.45)] transition-colors">
                <span className="font-mono-t text-[13px] sm:text-[15px] lg:text-[16px] text-[var(--muted)] pl-2.5 sm:pl-4 select-none whitespace-nowrap">
                  tiplyfi.app/
                </span>
                <input
                  value={handle}
                  onFocus={() => track("claim_started")}
                  onChange={(e) =>
                    setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))
                  }
                  onKeyDown={(e) => e.key === "Enter" && claim()}
                  placeholder="yourname"
                  maxLength={30}
                  aria-label="Choose your Tiplyfi username"
                  className="flex-1 bg-transparent font-mono-t text-[13px] sm:text-[15px] lg:text-[16px] text-white placeholder:text-[rgba(139,138,165,0.5)] py-2.5 sm:py-3 lg:py-3.5 min-w-0"
                />
                <button
                  onClick={claim}
                  className="btn-primary btn-black text-xs sm:text-sm lg:text-[15px] font-semibold px-3 sm:px-5 lg:px-6 py-2.5 sm:py-3 lg:py-3.5 rounded-xl flex items-center gap-1 sm:gap-1.5 flex-shrink-0 whitespace-nowrap"
                >
                  Claim <ArrowRight size={15} />
                </button>
              </div>
              <p className="text-xs lg:text-[13px] text-[rgba(139,138,165,0.75)] mt-3 pl-1">
                Free. Sign in with Google and your wallet is created for you.
              </p>
              <p className="text-xs lg:text-[13px] text-[rgba(139,138,165,0.55)] mt-2 pl-1">
                Running on Arc Testnet — tips use test USDC with no real value.
              </p>
            </div>
          </div>

          {/* Live preview of the page being claimed */}
          <div className="rise lg:mt-10" style={{ "--d": "0.55s" }}>
            <div
              className="glass glass-lit rounded-[26px] overflow-hidden max-w-[380px] lg:max-w-[420px] mx-auto"
              style={{
                transform: "rotate(1.6deg)",
                boxShadow: "0 32px 70px -34px rgba(11,10,26,0.32)",
              }}
            >
              <div className="on-dark px-7 py-8 text-center">
                <div className="w-14 h-14 rounded-full bg-white/15 border border-white/25 flex items-center justify-center display-md text-white text-xl mx-auto mb-3 backdrop-blur-sm">
                  {shown[0].toUpperCase()}
                </div>
                <p className="display-md text-white text-[17px]">@{shown}</p>
                <p className="text-white/65 text-xs mt-1">Support my work</p>
              </div>

              <div className="p-6">
                <div className="grid grid-cols-4 gap-2 mb-4">
                  {["1", "5", "10", "25"].map((a, i) => (
                    <div
                      key={a}
                      className={`py-2.5 rounded-xl text-center font-mono-t text-sm border transition-colors ${
                        i === 1
                          ? "border-[var(--violet-lo)] bg-[rgba(109,40,217,0.12)] text-white font-semibold"
                          : "border-[var(--line)] text-[var(--muted)]"
                      }`}
                    >
                      ${a}
                    </div>
                  ))}
                </div>

                <div className="space-y-2 text-[13px] mb-5">
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Tip to @{shown}</span>
                    <span className="font-mono-t text-white">$4.70</span>
                  </div>
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Tiplyfi fee</span>
                    <span className="font-mono-t text-white">$0.30</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[var(--line)] text-white font-semibold">
                    <span>They pay</span>
                    <span className="font-mono-t">$5.00</span>
                  </div>
                </div>

                <div className="btn-primary btn-black rounded-xl py-3 text-center text-sm font-bold">
                  Send $5 USDC
                </div>

                <div className="flex items-center justify-center gap-2 mt-4">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--settle)] settle-pulse" />
                  <span className="font-mono-t text-[11px] text-settle">
                    arrives in 0.4s
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Zone 2: The claim nobody else can make (Purple) ─────── */}
      <div className="light-zone" style={{ background: "var(--zone-purple)" }}>
        <Section className="py-24">
          <p className="eyebrow text-[var(--muted)] mb-5">Built so we can't</p>
          <h2 className="display-lg text-white text-[clamp(1.9rem,3.6vw,2.9rem)] max-w-[620px]">
            Other platforms promise they won't touch your money.
            <span className="text-settle"> We can't.</span>
          </h2>

          <div className="grid md:grid-cols-3 gap-5 mt-12">
            {[
              {
                n: "01",
                t: "No withdrawal function",
                d: "Tips route straight to your wallet on-chain (or stay preserved for you in escrow if a transfer fails). There is no admin withdrawal function — not for us, not under pressure.",
              },
              {
                n: "02",
                t: "The rules can't change",
                d: "It isn't upgradeable. Whatever the contract does today is what it will still do in five years, regardless of who runs Tiplyfi.",
              },
              {
                n: "03",
                t: "The fee is capped in code",
                d: "6% of what you receive today, with a hard 10% ceiling compiled into bytecode. Any optional supporter tip to Tiplyfi is separate. We can lower our fee; we can never raise it past 10%.",
              },
            ].map((c) => (
              <div
                key={c.t}
                className="glass glass-lit rounded-2xl p-6 hover:border-[rgba(109,40,217,0.35)] transition-colors duration-500"
              >
                <Check size={16} className="text-settle mb-4" />
                <h3 className="display-md text-white text-[16px] lg:text-[18px] mb-2">{c.t}</h3>
                <p className="text-sm lg:text-[15px] text-[var(--muted)] leading-relaxed">{c.d}</p>
              </div>
            ))}
          </div>

          <div className="glass rounded-2xl px-6 py-4 mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-xs text-[var(--muted)]">Read it yourself</span>
            <code className="font-mono-t text-xs text-[var(--violet-lo)] break-all">
              0x707BBFCE1Ca35e72Bd40B1B6671b0807896a2f98
            </code>
          </div>
        </Section>
      </div>

      {/* ── Zone 3: The maths (Ash) ─────────────────────────────── */}
      <div className="light-zone" style={{ background: "var(--zone-ash)" }}>
        <Section className="py-24">
          <div className="grid lg:grid-cols-[42fr_58fr] gap-12 lg:gap-14 items-center">
            <div>
              <p className="eyebrow text-[var(--muted)] mb-5">One fee, no stack</p>
              <h2 className="display-lg text-white text-[clamp(1.9rem,3.6vw,2.9rem)]">
                Small tips are
                <br />
                where fees hurt.
              </h2>
              <p className="text-[var(--muted)] text-[15px] lg:text-[16px] leading-relaxed mt-6 max-w-[380px] lg:max-w-[440px]">
                Card platforms take a percentage, then a payment processor takes
                another percentage plus a flat charge. That flat charge doesn't
                care that the tip was small — which is why a tip can
                lose most of its value on the way to you.
              </p>
              <p className="text-[var(--muted)] text-[15px] lg:text-[16px] leading-relaxed mt-4 max-w-[380px] lg:max-w-[440px]">
                Tiplyfi charges one flat percentage — no processor cut and no fixed 30-cent surcharge.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="glass rounded-2xl p-6">
                <p className="eyebrow text-[var(--muted)] mb-5">
                  A typical card platform
                </p>
                {[
                  ["Platform fee", "−$0.25"],
                  ["Processor fee", "−$0.15"],
                  ["Fixed charge", "−$0.30"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-2 text-sm">
                    <span className="text-[var(--muted)]">{k}</span>
                    <span className="font-mono-t text-[var(--muted)]">{v}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-3 mt-2 border-t border-[var(--line)]">
                  <span className="text-sm text-white">You keep</span>
                  <span className="font-mono-t text-[17px] text-white">$4.30</span>
                </div>
              </div>

              <div className="glass glass-lit rounded-2xl p-6 border-[rgba(5,150,105,0.30)]">
                <p className="eyebrow text-settle mb-5">Tiplyfi</p>
                <div className="flex justify-between py-2 text-sm">
                  <span className="text-[var(--muted)]">Tiplyfi fee</span>
                  <span className="font-mono-t text-[var(--muted)]">−$0.30</span>
                </div>
                <div className="flex justify-between py-2 text-sm">
                  <span className="text-[var(--muted)]">Processor fee</span>
                  <span className="font-mono-t text-[var(--muted)]">none</span>
                </div>
                <div className="flex justify-between py-2 text-sm">
                  <span className="text-[var(--muted)]">Fixed charge</span>
                  <span className="font-mono-t text-[var(--muted)]">none</span>
                </div>
                <div className="flex justify-between pt-3 mt-2 border-t border-[var(--line)]">
                  <span className="text-sm text-white">You keep</span>
                  <span className="font-mono-t text-[17px] text-settle">$4.70</span>
                </div>
              </div>
            </div>
          </div>
          <p className="text-xs text-[rgba(139,138,165,0.7)] mt-6 max-w-[660px]">
            Based on a $5 tip when the creator absorbs the 6% fee (or supporters
            can cover it on top in settings), versus 2.9% + $0.30 card processing.
            On small tips under ~$10, flat surcharges hit hardest; above ~$10,
            flat-fee card rails can cost less.
          </p>
        </Section>
      </div>

      {/* ── Zone 4: Steps (Light Blue) ──────────────────────────── */}
      <div className="light-zone" style={{ background: "var(--zone-blue)" }}>
        <Section className="py-24">
          <p className="eyebrow text-[var(--muted)] mb-5">Three steps</p>
          <div className="grid md:grid-cols-3 gap-5">
            {[
              {
                n: "01",
                t: "Claim your link",
                d: "Sign in with Google. A USDC wallet is created for you — nothing to install, no seed phrase to write down.",
              },
              {
                n: "02",
                t: "Share it anywhere",
                d: "X, YouTube, TikTok, Discord, your stream overlay, your bio. Supporters open it, pick an amount, and send — no account, no signup, no app.",
              },
              {
                n: "03",
                t: "Get paid instantly",
                d: "Tips land in your wallet in under a second. Withdraw whenever you want — it was never held anywhere else.",
              },
            ].map((s) => (
              <div key={s.n} className="glass rounded-2xl p-7">
                <span className="font-mono-t text-xs text-[var(--violet-lo)]">
                  {s.n}
                </span>
                <h3 className="display-md text-white text-[18px] lg:text-[20px] mt-4 mb-2">
                  {s.t}
                </h3>
                <p className="text-sm lg:text-[15px] text-[var(--muted)] leading-relaxed">{s.d}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>

      {/* ── Zone 5: Questions (Ash) ─────────────────────────────── */}
      <div className="light-zone" style={{ background: "var(--zone-ash)" }}>
        <Section className="py-24">
          <p className="eyebrow text-[var(--muted)] mb-5">Questions</p>
          <div className="grid lg:grid-cols-[38fr_62fr] gap-10 lg:gap-14">
            <h2 className="display-lg text-white text-[clamp(1.9rem,3.6vw,2.6rem)]">
              The ones people
              <br />
              actually ask.
            </h2>

            <div className="min-w-0 divide-y divide-[var(--line)] border-y border-[var(--line)]">
              {[
                {
                  q: "Do my supporters need a crypto wallet?",
                  a: "Today, yes — tipping runs wallet-to-wallet in USDC. Card and bank support are on the roadmap (no launch date yet), and supporters never create a Tiplyfi account either way.",
                },
                {
                  q: "Do I need to know anything about crypto?",
                  a: "No. Sign in with Google and a wallet is created for you. There's no seed phrase, no extension to install, and no network to configure.",
                },
                {
                  q: "What is USDC?",
                  a: "A dollar-backed stablecoin. A $5 tip is worth $5 — it doesn't move up or down. On Arc it's also what pays for the transaction, so there's no second token to hold.",
                },
                {
                  q: "Where does Tiplyfi work?",
                  a: "Almost everywhere traditional payout providers lock out — including most of Africa, South Asia and Southeast Asia (excluded where USDC is barred by local law or sanctions, including Mainland China). Creators sign in with Google; supporters just connect a supported wallet.",
                },
                {
                  q: "Can Tiplyfi freeze or take my money?",
                  a: "No. Tiplyfi's contract has no function that would let us freeze or take your money, and it can't be upgraded to add one. If we remove your page for breaking our rules, what's in your wallet stays yours (protocol-level USDC sanctions or blocklists enforced by Circle still apply on Arc).",
                },
                {
                  q: "Is this real money right now?",
                  a: "Not yet. Tiplyfi runs on Arc Testnet, where USDC is a test token with no monetary value. Mainnet comes after the contract is audited.",
                },
              ].map((f) => (
                <details key={f.q} className="group py-5">
                  <summary className="flex items-start justify-between gap-6 cursor-pointer list-none text-white text-[15px] lg:text-[16px] font-medium marker:hidden">
                    {f.q}
                    <span className="text-[var(--violet-lo)] text-xl leading-none flex-shrink-0 transition-transform duration-300 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="text-sm lg:text-[15px] text-[var(--muted)] leading-relaxed mt-3 pr-10">
                    {f.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </Section>
      </div>

      {/* ── Zone 6: Close (Dark — unchanged by founder ruling) ──── */}
      <div className="relative bg-ink overflow-hidden">
        <Section className="py-28 text-center" tone="mix" tonePosition="full">
          <h2 className="display-xl text-white text-[clamp(2.2rem,5vw,3.8rem)] max-w-[760px] mx-auto">
            Your link is waiting.
          </h2>
          <p className="text-[var(--muted)] mt-5 max-w-[420px] mx-auto">
            Set up in two minutes. Free to start, free to keep.
          </p>
          <p className="font-mono-t text-[11px] text-[rgba(139,138,165,0.6)] mt-3">
            Wallets powered by Circle
          </p>
          <div ref={magnetRef} className="magnetic inline-block mt-9">
            <button
              onClick={() => (window.location.href = "/signup")}
              className="btn-primary text-[15px] font-bold px-9 py-4 rounded-full inline-flex items-center gap-2"
            >
              Get your link <ArrowRight size={17} />
            </button>
          </div>
        </Section>
      </div>

      {/* ── Zone 7: Footer (Ash; redundant CTA removed) ─────────── */}
      <div className="light-zone" style={{ background: "var(--zone-ash)" }}>
        <footer className="border-t border-[var(--line)]">
          <div className="max-w-[1140px] mx-auto px-6 py-10 flex flex-wrap justify-between gap-y-8">
            <div>
              <Logo size={28} showWord className="text-white" />
              <div className="flex items-center gap-2 mt-3">
                <span
                  className="w-1.5 h-1.5 rounded-full settle-pulse"
                  style={{ background: "var(--settle)" }}
                />
                <span className="font-mono-t text-[11px] text-settle">
                  Live on Arc Testnet
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="flex flex-wrap items-center justify-end gap-7">
                <button
                  onClick={() => (window.location.href = "/howitworks")}
                  className="text-sm text-[var(--muted)] hover:text-white transition-colors"
                >
                  How it works
                </button>
                <button
                  onClick={() => window.open("mailto:support@tiplyfi.app", "_self")}
                  className="text-sm text-[var(--muted)] hover:text-white transition-colors"
                >
                  Contact us
                </button>
              </div>
              <p className="font-mono-t text-[11px] text-[rgba(139,138,165,0.6)] mt-3">
                Built on Arc &amp; Circle
              </p>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
