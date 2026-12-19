/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: 'hsl(224 71% 4%)',
        foreground: 'hsl(213 31% 91%)',
        muted: 'hsl(223 47% 11%)',
        'muted-foreground': 'hsl(215 20% 65%)',
        accent: 'hsl(262 83% 58%)',
        'accent-foreground': 'hsl(0 0% 100%)',
        border: 'hsl(220 13% 18%)',
        ring: 'hsl(262 83% 58%)',
        destructive: 'hsl(0 84% 60%)',
        'destructive-foreground': 'hsl(0 0% 100%)',
        card: 'hsl(224 71% 4%)',
        'card-foreground': 'hsl(213 31% 91%)',
        popover: 'hsl(224 71% 4%)',
        'popover-foreground': 'hsl(213 31% 91%)',
      },
      borderRadius: {
        DEFAULT: '0.5rem',
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}