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
        rise: { from: { opacity: '0', transform: 'translateY(16px)' }, to: { opacity: '1', transform: 'none' } },
        drift: { '0%, 100%': { transform: 'translate(0, 0) scale(1)' }, '50%': { transform: 'translate(-60px, -40px) scale(1.12)' } },
        'grid-pan': { from: { backgroundPosition: '0 0' }, to: { backgroundPosition: '48px 48px' } },
        ping: { '75%, 100%': { transform: 'scale(2.2)', opacity: '0' } },
        'ping-soft': { '0%': { transform: 'scale(1)', opacity: '0.9' }, '80%, 100%': { transform: 'scale(1.06)', opacity: '0' } },
        fade: { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: {
        'fade-in': 'fade-in .25s ease-out',
        'scale-in': 'scale-in .18s ease-out',
        rise: 'rise .8s cubic-bezier(.2,.7,.2,1) both',
        drift: 'drift 14s ease-in-out infinite',
        'grid-pan': 'grid-pan 6s linear infinite',
        ping: 'ping 1.6s cubic-bezier(0,0,.2,1) infinite',
        'ping-slow': 'ping-soft 1.8s cubic-bezier(0,0,.2,1) infinite',
        fade: 'fade .3s ease-out both',
      },
    },
  },
  plugins: [],
}
