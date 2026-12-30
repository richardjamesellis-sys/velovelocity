/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        // Panel floats beside the map: wide screens, and phones held sideways
        side: { raw: "(min-width: 768px), (max-height: 500px) and (orientation: landscape)" },
        // Phones held sideways, where height is scarcest
        short: { raw: "(max-height: 500px) and (orientation: landscape)" },
        // Enough room for the full-size panel. Everything else gets the compact one.
        roomy: { raw: "(min-width: 768px) and (min-height: 680px)" },
      },
      colors: {
        label: "var(--label)",
        "label-2": "var(--label-2)",
        "label-3": "var(--label-3)",
        separator: "var(--separator)",
        fill: "var(--fill)",
        "fill-3": "var(--fill-3)",
        tint: "var(--tint)",
        "tint-fill": "var(--tint-fill)",
        red: "var(--red)",
        "red-fill": "var(--red-fill)",
        section: "var(--section)",
        segment: "var(--segment)",
        scrim: "var(--scrim)",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
}
