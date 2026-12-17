/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        bg: 'var(--bg)', sf: 'var(--sf)', tx: 'var(--tx)', mu: 'var(--mu)', bd: 'var(--bd)', hd: 'var(--hd)',
        ac: 'var(--ac)', 'ac-tx': 'var(--ac-tx)',
        'g-bg': 'var(--g-bg)', 'g-tx': 'var(--g-tx)', 'y-bg': 'var(--y-bg)', 'y-tx': 'var(--y-tx)',
        'r-bg': 'var(--r-bg)', 'r-tx': 'var(--r-tx)', 'b-bg': 'var(--b-bg)', 'b-tx': 'var(--b-tx)',
      },
    },
  },
  plugins: [],
};
