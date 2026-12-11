import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ground: "rgb(var(--color-ground) / <alpha-value>)",
        surface: "rgb(var(--color-surface) / <alpha-value>)",
        panel: "rgb(var(--color-panel) / <alpha-value>)",
        raised: "rgb(var(--color-raised) / <alpha-value>)",
        line: "rgb(var(--color-line) / <alpha-value>)",
        ink: "rgb(var(--color-ink) / <alpha-value>)",
        muted: "rgb(var(--color-muted) / <alpha-value>)",
        "muted-soft": "rgb(var(--color-muted-soft) / <alpha-value>)",
        protein: "rgb(var(--macro-protein) / <alpha-value>)",
        carbs: "rgb(var(--macro-carbs) / <alpha-value>)",
        fat: "rgb(var(--macro-fat) / <alpha-value>)",
        calibration: "rgb(var(--alert-calibration) / <alpha-value>)",
        guardrail: "rgb(var(--alert-guardrail) / <alpha-value>)",
        accent: "rgb(var(--color-accent) / <alpha-value>)",
        "accent-ink": "rgb(var(--color-accent-ink) / <alpha-value>)",
        accent2: "rgb(var(--color-accent-2) / <alpha-value>)",
        "accent-text": "rgb(var(--color-accent-text) / <alpha-value>)",
        danger: "rgb(var(--alert-guardrail) / <alpha-value>)",
        rose: { DEFAULT: "rgb(var(--alert-guardrail) / <alpha-value>)" },
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "PingFang SC", "Microsoft YaHei", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
      },
      borderRadius: {
        lg: "10px",
        xl: "12px",
        "2xl": "16px",
        "3xl": "20px",
      },
      boxShadow: {
        bento: "0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -16px rgba(15, 23, 42, 0.12)",
      },
    },
  },
  plugins: [],
};

export default config;
