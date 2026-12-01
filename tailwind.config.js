/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Syne"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace']
      },
      colors: {
        chassis: {
          950: '#07080a',
          900: '#0d0f14',
          800: '#161a22',
          700: '#232936',
          600: '#343c4d'
        }
      },
      boxShadow: {
        hardware: '0 10px 30px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
        button: '0 6px 18px rgba(0, 0, 0, 0.8), inset 0 1px 1px rgba(255, 255, 255, 0.18), inset 0 -2px 6px rgba(0, 0, 0, 0.65)'
      }
    }
  },
  plugins: []
};
