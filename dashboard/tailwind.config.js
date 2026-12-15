/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['10.5px', '14px'],
        xs: ['11.5px', '16px'],
        sm: ['12.5px', '18px'],
        base: ['13.5px', '20px'],
      },
      colors: {
        navy: { 950: '#071629', 900: '#0B1F3A', 800: '#1a3a5c', 700: '#2d5a87', 600: '#3d7ab5', 100: '#E7EDF5', 50: '#F3F6FA' },
        copper: { 700: '#9C5D22', 600: '#B06A27', 500: '#C77B30', 400: '#D4914D', 300: '#E0A96A', 200: '#ECC89D', 100: '#F8EADB', 50: '#FCF6EF' },
        ink: { 900: '#0F172A', 700: '#334155', 600: '#475569', 500: '#64748B', 400: '#94A3B8', 300: '#CBD5E1', 200: '#E2E8F0', 150: '#EBEFF4', 100: '#F1F5F9', 50: '#F8FAFC' },
      },
      boxShadow: {
        card: '0 1px 2px rgba(11,31,58,0.04), 0 1px 3px rgba(11,31,58,0.03)',
        pop: '0 10px 30px -8px rgba(11,31,58,0.18), 0 2px 6px rgba(11,31,58,0.06)',
        doc: '0 1px 3px rgba(11,31,58,0.06), 0 20px 50px -20px rgba(11,31,58,0.18)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(.97)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { 'fade-in': 'fade-in .25s ease-out', 'scale-in': 'scale-in .18s ease-out' },
    },
  },
  plugins: [],
}
