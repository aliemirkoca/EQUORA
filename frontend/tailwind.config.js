/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: ["'Fraunces'", "Georgia", "serif"],
        sans: ["'Plus Jakarta Sans'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
      colors: {
        eq: {
          "forest-950": "#0F271B",
          "forest-900": "#133122",
          "forest-800": "#1B4332",
          "forest-600": "#2D6A4F",
          "mint-400": "#74C69D",
          "mint-100": "#E4F2EA",
          canvas: "#F8F6F1",
          surface: "#FFFFFF",
          hairline: "#E4DFD3",
          ink: "#12261C",
          muted: "#52645B",
          amber: "#D96B27",
          "amber-soft": "#FBF0E6",
          danger: "#B93815",
          "danger-soft": "#FDF0EC",
        },
      },
      maxWidth: {
        equora: "1360px",
      },
    },
  },
  plugins: [],
};
