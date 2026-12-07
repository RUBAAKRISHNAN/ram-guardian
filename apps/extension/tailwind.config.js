/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        // Neutral surfaces, one accent. Status colours are reserved for state.
        ink: {
          950: '#0c0d10',
          900: '#121317',
          850: '#16181d',
          800: '#1c1f25',
          700: '#262a32',
          600: '#353a45',
        },
        line: { DEFAULT: 'rgba(255,255,255,0.07)', strong: 'rgba(255,255,255,0.12)' },
        fg: { DEFAULT: '#e8eaee', muted: '#a0a6b2', subtle: '#6e7481' },
        accent: { DEFAULT: '#4c8dff', strong: '#3a7bef', blue: '#8b9cf7', violet: '#8b9cf7', soft: 'rgba(76,141,255,0.12)' },
        ok: '#3ecf8e',
        warn: '#f5b74f',
        danger: '#f2696f',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI Variable Text', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: { lg: '0.5rem', xl: '0.625rem', '2xl': '0.75rem' },
      boxShadow: {
        card: 'none',
        pop: '0 16px 48px -12px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.08)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in 180ms ease-out', 'scale-in': 'scale-in 160ms ease-out' },
    },
  },
  plugins: [],
};
