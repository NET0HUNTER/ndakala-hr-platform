/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./frontend/src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#4271b8',
          hover: '#335994',
          light: '#eef4fb',
          dark: '#1e3a6a',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        maiandra: ['"Maiandra GD"', 'sans-serif'],
      },
      fontSize: {
        'ui-title': ['1.375rem', { lineHeight: '1.3', fontWeight: '600' }],
        'ui-card': ['1rem', { lineHeight: '1.35', fontWeight: '600' }],
        'ui-sub': ['0.9375rem', { lineHeight: '1.4', fontWeight: '600' }],
        'ui-body': ['0.875rem', { lineHeight: '1.45', fontWeight: '400' }],
        'ui-data': ['0.8125rem', { lineHeight: '1.45', fontWeight: '400' }],
        'ui-th': ['0.75rem', { lineHeight: '1.3', fontWeight: '600', letterSpacing: '0.02em' }],
        'ui-label': ['0.8125rem', { lineHeight: '1.4', fontWeight: '500' }],
        'ui-meta': ['0.75rem', { lineHeight: '1.3', fontWeight: '400' }],
      },
    },
  },
  plugins: [],
}
