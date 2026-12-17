import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#8B4A4E",
          dark: "#7C3A3E",
        },
        rive: {
          text: "#3A2623",
          "text-soft": "#6F5852",
          bg: "#FBF3EE",
          surface: "#F7EBE4",
          "surface-2": "#F3E2D9",
          "hero-bg": "#F3E2D9",
          border: "#EBD9CF",
          success: "#2E7D5B",
          ink: "#2B1D1B",
          gold: "#B08D62",
          "gold-soft": "#D9C3A5",
        },
      },
      // Quieter, sharper corners everywhere: luxury reads as tailored, not bubbly.
      borderRadius: {
        lg: "0.25rem",
        xl: "0.375rem",
        "2xl": "0.5rem",
      },
      fontFamily: {
        body: ["var(--font-tajawal)", "sans-serif"],
        display: ["var(--font-amiri)", "var(--font-tajawal)", "serif"],
        cinzel: ["var(--font-cinzel)", "serif"],
      },
    },
  },
};

export default config;
