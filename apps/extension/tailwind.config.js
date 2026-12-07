/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        // Design tokens. Surfaces step up in lightness; accents are used sparingly.
        ink: {
          950: '#05070f',
          900: '#0a0e1c',
          850: '#0e1324',
          800: '#121a30',
          700: '#1a2440',
          600: '#253153',
        },
        line: { DEFAULT: 'rgba(148,163,209,0.10)', strong: 'rgba(148,163,209,0.18)' },
        fg: { DEFAULT: '#eef2fb', muted: '#a3b0cc', subtle: '#6b7a9c' },
        accent: { DEFAULT: '#22d3ee', strong: '#06b6d4', blue: '#60a5fa', violet: '#a78bfa', soft: 'rgba(34,211,238,0.10)' },
        ok: '#34d399',
        warn: '#fbbf24',
        danger: '#fb7185',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI Variable Text', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: { lg: '0.625rem', xl: '0.875rem', '2xl': '1.125rem' },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #22d3ee 0%, #60a5fa 55%, #a78bfa 100%)',
        'card-sheen': 'linear-gradient(180deg, rgba(255,255,255,0.035) 0%, rgba(255,255,255,0.01) 100%)',
      },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.04) inset, 0 12px 32px -16px rgba(0,0,0,0.75)',
        pop: '0 24px 64px -16px rgba(0,0,0,0.8), 0 0 0 1px rgba(148,163,209,0.12)',
        glow: '0 8px 28px -8px rgba(34,211,238,0.55)',
        'glow-sm': '0 0 0 1px rgba(34,211,238,0.35), 0 4px 16px -6px rgba(34,211,238,0.45)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in 180ms ease-out', 'scale-in': 'scale-in 160ms ease-out' },
    },
  },
  plugins: [],
};
