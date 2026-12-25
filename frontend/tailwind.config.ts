import type { Config } from "tailwindcss";

/**
 * Semantic tokens are defined as RGB channels in globals.css so Tailwind can
 * apply opacity modifiers (e.g. `bg-surface/85`). The indigo brand scale and
 * the default slate palette stay available for gradual migration.
 */
const token = (variable: string) => `rgb(var(${variable}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        canvas: token("--canvas"),
        surface: {
          DEFAULT: token("--surface"),
          muted: token("--surface-muted"),
        },
        line: {
          DEFAULT: token("--border-subtle"),
          strong: token("--border-strong"),
        },
        ink: {
          DEFAULT: token("--fg-primary"),
          secondary: token("--fg-secondary"),
          muted: token("--fg-muted"),
        },
        brand: {
          50: "#eef2ff",
          100: "#e0e7ff",
          500: "#4f46e5",
          600: "#4338ca",
          700: "#3730a3",
          soft: token("--brand-soft"),
          "soft-border": token("--brand-soft-border"),
          fg: token("--brand-text"),
        },
        success: {
          DEFAULT: token("--success"),
          soft: token("--success-soft"),
          border: token("--success-border"),
          fg: token("--success-text"),
        },
        warning: {
          DEFAULT: token("--warning"),
          soft: token("--warning-soft"),
          border: token("--warning-border"),
          fg: token("--warning-text"),
        },
        danger: {
          DEFAULT: token("--danger"),
          soft: token("--danger-soft"),
          border: token("--danger-border"),
          fg: token("--danger-text"),
        },
        focus: token("--ring"),
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px 0 rgb(15 23 42 / 0.06)",
        overlay: "0 20px 45px -12px rgb(15 23 42 / 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
