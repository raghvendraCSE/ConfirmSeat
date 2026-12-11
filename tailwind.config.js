/** Tailwind v3 build config (11 Dec 2026) — replaces the Play CDN
 *  (https://cdn.tailwindcss.com) so the CSS is compiled at build time
 *  instead of in the user's browser on every first load. Theme values are
 *  copied verbatim from the old inline tailwind.config in index.html. */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          navy: "#0F172A",
          slate: "#1E293B",
          teal: "#008CFF",
          tealLight: "#5CB3FF",
          tealDark: "#0066CC",
          accent: "#F59E0B",
          surface: "#FFFFFF",
        },
        /* MMT blue scale: every teal-* class in the app now renders blue. */
        teal: {
          50: "#EAF4FF",
          100: "#D6EBFF",
          200: "#BFE0FF",
          300: "#5CB3FF",
          400: "#1E9BFF",
          500: "#008CFF",
          600: "#0072E6",
          700: "#0066CC",
          800: "#005CB8",
          900: "#004A94",
        },
      },
    },
  },
  plugins: [],
};
