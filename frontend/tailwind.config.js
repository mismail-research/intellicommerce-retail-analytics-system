/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // theme-aware (values in index.css): text-white / border-white/10 etc. flip in light mode
        white: 'rgb(var(--fg) / <alpha-value>)',
        onaccent: '#ffffff',  // text on coloured buttons, white in both themes
        slate: { 100: 'rgb(var(--s-100) / <alpha-value>)', 200: 'rgb(var(--s-200) / <alpha-value>)', 300: 'rgb(var(--s-300) / <alpha-value>)', 400: 'rgb(var(--s-400) / <alpha-value>)', 500: 'rgb(var(--s-500) / <alpha-value>)', 600: 'rgb(var(--s-600) / <alpha-value>)', 700: 'rgb(var(--s-700) / <alpha-value>)', 800: 'rgb(var(--s-800) / <alpha-value>)', 900: 'rgb(var(--s-900) / <alpha-value>)' },
        teal: { 200: 'rgb(var(--teal-200) / <alpha-value>)', 300: 'rgb(var(--teal-300) / <alpha-value>)', 400: 'rgb(var(--teal-400) / <alpha-value>)' },
        amber: { 300: 'rgb(var(--amber-300) / <alpha-value>)', 400: 'rgb(var(--amber-400) / <alpha-value>)' },
        red: { 200: 'rgb(var(--red-200) / <alpha-value>)', 300: 'rgb(var(--red-300) / <alpha-value>)' },
        rose: { 200: 'rgb(var(--rose-200) / <alpha-value>)', 300: 'rgb(var(--rose-300) / <alpha-value>)' },
        sky: { 300: 'rgb(var(--sky-300) / <alpha-value>)' },
        emerald: { 300: 'rgb(var(--emerald-300) / <alpha-value>)' },
        ink: {
          950: '#070b14',
          900: '#0b1220',
          850: '#101827',
          800: '#152033',
          700: '#1c2a40',
          600: '#243247',
        },
        mint: {
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
        },
        sand: {
          400: '#fbbf24',
          500: '#f59e0b',
        },
      },
      fontFamily: {
        display: ['Sora', 'system-ui', 'sans-serif'],
        sans: ['DM Sans', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 0 0 1px rgba(45, 212, 191, 0.06), 0 12px 32px -16px rgba(0,0,0,0.55)',
        glow: '0 0 40px -12px rgba(20, 184, 166, 0.35)',
      },
      backgroundImage: {
        'app-radial':
          'radial-gradient(1200px 600px at 10% -10%, rgba(20,184,166,0.12), transparent 55%), radial-gradient(900px 500px at 100% 0%, rgba(245,158,11,0.06), transparent 45%)',
      },
    },
  },
  plugins: [],
};
