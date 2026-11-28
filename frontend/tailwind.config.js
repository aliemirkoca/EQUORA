/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'Nunito'", "system-ui", "sans-serif"],
      },
      colors: {
        eq: {
          bg: "#FBF6EC",
          dark: "#1F4D36",
          green: "#2F7D4F",
          mint: "#8FD3A8",
          "mint-soft": "#D9EFE1",
          orange: "#F08A3C",
          "peach-soft": "#FDE3CC",
          "peach-text": "#8A3F05",
          "risk-high": "#C2410C",
          "risk-mid": "#B7791F",
          surface: "#FFFFFF",
          border: "#EADFC8",
          muted: "#4A5A50",
          "muted-2": "#3F5247",
          "on-dark-muted": "#CFE3D6",
        },
      },
      borderRadius: {
        hero: "24px",
        card: "20px",
        btn: "12px",
      },
      maxWidth: {
        equora: "1296px",
      },
    },
  },
  plugins: [],
};
