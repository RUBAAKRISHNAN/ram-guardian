/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        // Design tokens. Surfaces step up in lightness; accents are used sparingly.
        ink: {
          950: '#060b18',
          900: '#0a1224',
          850: '#0d1730',
          800: '#111d3a',
          700: '#182850',
          600: '#22345f',
        },
        line: { DEFAULT: '#1c2a4d', strong: '#2a3c68' },
        fg: { DEFAULT: '#e6edf9', muted: '#93a3c4', subtle: '#61729a' },
        accent: { DEFAULT: '#22d3ee', strong: '#06b6d4', blue: '#3b82f6', soft: 'rgba(34,211,238,0.12)' },
        ok: '#34d399',
        warn: '#fbbf24',
        danger: '#f87171',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: { lg: '0.625rem', xl: '0.875rem' },
      boxShadow: {
        card: '0 1px 0 rgba(255,255,255,0.03) inset, 0 8px 24px -12px rgba(0,0,0,0.6)',
        pop: '0 16px 48px -12px rgba(0,0,0,0.7)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in 160ms ease-out' },
    },
  },
  plugins: [],
};
