import type { Config } from 'tailwindcss';

// Prism — "data prism" aesthetic. Midnight base, chromatic accents (violet
// primary, cyan secondary, amber for warnings) that nod to a prism splitting
// white light. Glassmorphism for cards, geometric sans for UI, true mono for
// code/numbers. Distinct from every prior project (Quorum graphite teal,
// Crucible crimson serif, Conduit blueprint indigo, Lyra glass aurora,
// Ledgerly warm sage, etc).
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Deep midnight — almost black with a hint of navy
        ink: {
          950: '#05070d',
          900: '#0a0d18',
          800: '#11141f',
          700: '#181c2a',
          600: '#222738',
          500: '#2d334a',
          400: '#3d4561',
        },
        // Off-white card surface
        chalk: {
          50:  '#fafafa',
          100: '#f3f4f6',
          200: '#e5e7eb',
          300: '#d1d5db',
          400: '#9ca3af',
          500: '#6b7280',
        },
        // Primary accent: violet (the "prism" light)
        violet: {
          50:  '#f5f3ff',
          200: '#ddd6fe',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
          700: '#6d28d9',
        },
        // Secondary accent: cyan (data, query, code)
        cyan: {
          50:  '#ecfeff',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#06b6d4',
          600: '#0891b2',
        },
        // Status palette
        ok:    '#34d399',
        warn:  '#f59e0b',
        err:   '#f87171',
        // Subtle dividers on midnight
        rule:  '#1a1f2e',
      },
      fontFamily: {
        sans:    ['"Geist"', 'Inter', 'system-ui', 'sans-serif'],
        // True monospace for SQL/Python/numbers
        mono:    ['"JetBrains Mono"', '"Fira Code"', 'ui-monospace', 'monospace'],
        // Editorial moments (page titles)
        display: ['"Geist"', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'violet-glow': '0 0 0 1px rgba(139,92,246,0.35), 0 10px 30px -10px rgba(139,92,246,0.4)',
        'cyan-glow':   '0 0 0 1px rgba(34,211,238,0.35), 0 10px 30px -10px rgba(34,211,238,0.4)',
        'card':        '0 1px 0 rgba(255,255,255,0.03), 0 12px 30px -16px rgba(0,0,0,0.6)',
      },
      animation: {
        'fade-in':   'fadeIn 200ms ease-out',
        'pop-in':    'popIn 200ms cubic-bezier(.2,.7,.2,1)',
        'slide-up':  'slideUp 220ms cubic-bezier(.2,.7,.2,1)',
        'pulse-dot': 'pulseDot 1.6s ease-in-out infinite',
        'shimmer':   'shimmer 1.8s linear infinite',
        'gradient':  'gradient 8s ease-in-out infinite',
      },
      keyframes: {
        fadeIn:   { from: { opacity: '0' }, to: { opacity: '1' } },
        popIn:    { from: { opacity: '0', transform: 'scale(.96)' }, to: { opacity: '1', transform: 'scale(1)' } },
        slideUp:  { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pulseDot: { '0%,100%': { opacity: '1', transform: 'scale(1)' }, '50%': { opacity: '0.4', transform: 'scale(1.4)' } },
        shimmer:  { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
        gradient: { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
      },
      backgroundImage: {
        'prism-fan': 'linear-gradient(135deg, #f87171 0%, #f59e0b 20%, #34d399 40%, #22d3ee 60%, #8b5cf6 80%, #d946ef 100%)',
      },
    },
  },
  plugins: [],
};
export default config;
