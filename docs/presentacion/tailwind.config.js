/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#FFF7E8",
        paper: "#FFFBF1",
        ink: "#1A1A1A",
        brand: "#FF6B00",
        brandSoft: "#FFF1E6",
        green: "#16A34A",
        yellow: "#EAB308",
        purple: "#5A1D6F",
      },
      fontFamily: {
        sans: ['"DM Sans"', "system-ui", "sans-serif"],
        display: ['"Fraunces"', "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
