/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  safelist: [
    'bg-amber-50/50', 'border-amber-200', 'bg-amber-100/70', 'text-amber-900', 'text-amber-800', 'bg-amber-50',
    'bg-blue-50/50', 'border-blue-200', 'bg-blue-100/70', 'text-blue-900', 'text-blue-800', 'bg-blue-50',
    'bg-indigo-50/50', 'border-indigo-200', 'bg-indigo-100/70', 'text-indigo-900', 'text-indigo-800', 'bg-indigo-50',
    'bg-emerald-50/50', 'border-emerald-200', 'bg-emerald-100/70', 'text-emerald-900', 'text-emerald-800', 'bg-emerald-50'
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          black: '#000000',
          dark: '#1c1917',
          ochre: '#c68a1d',
          'ochre-dark': '#96640e',
          'ochre-light': '#fef3c7',
          yellow: '#f3c023',
          'yellow-medium': '#e6b520',
          'yellow-light': '#fef9c3',
          surface: '#1e1e1e',
        }
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'scale-up': {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        'scale-up': 'scale-up 0.2s ease-out',
      },
    },
  },
  plugins: [],
}
