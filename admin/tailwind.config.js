/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#3ECF8E',
        brand: '#1c1c1c',
        accent: '#C9A84C',
      },
    },
  },
  plugins: [],
}
