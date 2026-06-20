/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary:   '#3ECF8E',
        primaryDk: '#2DB97D',
        accent:    '#C9A84C',
        surface:   '#FFFFFF',
        surface2:  '#F0FAF5',
        bg:        '#F5F6FA',
        border:    '#E4E6F0',
        muted:     '#A0ABBE',
        body:      '#1C1C1E',
        secondary: '#6B7592',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
