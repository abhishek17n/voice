import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
        display: [
          "var(--font-display)",
          "ui-serif",
          "Georgia",
          "Cambria",
          "Times New Roman",
          "serif",
        ],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      colors: {
        parchment: {
          50: "#fffdf9",
          100: "#fbf7f0",
          200: "#f4ece0",
          300: "#e8dcc9",
          400: "#d4c4ab",
        },
        ink: {
          50: "#f8f6f2",
          100: "#efece5",
          200: "#ddd6c8",
          300: "#c4baa8",
          400: "#9a8f7c",
          500: "#6f6556",
          600: "#4e463b",
          700: "#373129",
          800: "#231f19",
          900: "#14110e",
          950: "#0a0907",
        },
        bloom: {
          50: "#f7f3ff",
          100: "#ede5ff",
          200: "#dccfff",
          300: "#c2abff",
          400: "#a17dff",
          500: "#8558f5",
          600: "#7340e0",
          700: "#6130c0",
          800: "#512a9c",
          900: "#43267e",
        },
        rec: {
          DEFAULT: "#d94a5b",
          soft: "#fff0f2",
          deep: "#b83245",
        },
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(133, 88, 245, 0.08), 0 12px 40px rgba(133, 88, 245, 0.12)",
        float:
          "0 1px 0 rgba(255,255,255,0.65) inset, 0 2px 4px rgba(20,17,14,0.03), 0 20px 48px rgba(20,17,14,0.08)",
        soft:
          "0 1px 0 rgba(255,255,255,0.7) inset, 0 1px 2px rgba(20,17,14,0.03), 0 10px 28px rgba(20,17,14,0.05)",
        glass:
          "0 1px 0 rgba(255,255,255,0.55) inset, 0 8px 32px rgba(20,17,14,0.06)",
      },
      letterSpacing: {
        display: "-0.035em",
      },
      transitionDuration: {
        250: "250ms",
        400: "400ms",
      },
      animation: {
        "fade-in": "fade-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) both",
        rise: "rise 0.6s cubic-bezier(0.22, 1, 0.36, 1) both",
        "pulse-ring": "pulse-ring 2s cubic-bezier(0.22, 1, 0.36, 1) infinite",
        bar: "bar 1.1s ease-in-out infinite",
        shimmer: "shimmer 3.5s ease-in-out infinite",
        float: "float 7s ease-in-out infinite",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        rise: {
          from: { opacity: "0", transform: "translateY(14px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-ring": {
          "0%": { transform: "scale(0.9)", opacity: "0.5" },
          "100%": { transform: "scale(1.55)", opacity: "0" },
        },
        bar: {
          "0%, 100%": { transform: "scaleY(0.32)" },
          "50%": { transform: "scaleY(1)" },
        },
        shimmer: {
          "0%, 100%": { opacity: "0.45" },
          "50%": { opacity: "0.9" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
