import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: Object.fromEntries(["950", "900", "850", "800", "700", "600"].map((k) => [k, `rgb(var(--ink-${k}) / <alpha-value>)`])),
        fg: { DEFAULT: "rgb(var(--fg) / <alpha-value>)", dim: "rgb(var(--fg-dim) / <alpha-value>)", mute: "rgb(var(--fg-mute) / <alpha-value>)" },
        ember: "rgb(var(--ember) / <alpha-value>)",
        amber2: "rgb(var(--amber) / <alpha-value>)",
        iris: "rgb(var(--iris) / <alpha-value>)",
        ok: "rgb(var(--ok) / <alpha-value>)", warn: "rgb(var(--warn) / <alpha-value>)", bad: "rgb(var(--bad) / <alpha-value>)",
      },
      fontFamily: { sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"], mono: ["var(--font-mono)", "ui-monospace", "monospace"] },
      borderRadius: { xl2: "1.25rem" },
      keyframes: {
        rise: { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
        pulseRing: { "0%,100%": { opacity: ".5" }, "50%": { opacity: "1" } },
        sheen: { from: { backgroundPosition: "200% 0" }, to: { backgroundPosition: "-200% 0" } },
        toastIn: { from: { opacity: "0", transform: "translateY(12px) scale(.98)" }, to: { opacity: "1", transform: "none" } },
      },
      animation: { rise: "rise .45s cubic-bezier(.2,.8,.2,1) both", pulseRing: "pulseRing 1.6s ease-in-out infinite", sheen: "sheen 2.4s linear infinite", toastIn: "toastIn .25s ease-out both" },
    },
  },
  plugins: [],
} satisfies Config;
