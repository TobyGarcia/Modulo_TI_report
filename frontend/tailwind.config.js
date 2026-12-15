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
      fontFamily: {
        sans: ['"Montserrat"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
      colors: {
        // Paleta oficial — Manual de Marca ITZAMNÁ / ITZ Oil & Gas (Pág. 16)
        brand: {
          black: '#000000',
          obsidian: '#0A0A0A',
          dark: '#141414',
          surface: '#1C1C1C',
          gold: '#FEC926',
          'gold-hover': '#E5B217',
          'gold-deep': '#8A6500',
          'gold-soft': '#FFF9E6',
          'gold-border': '#FCE48D',
          white: '#FFFFFF',
          canvas: '#F6F6F4',
          // Alias de compatibilidad hacia los nuevos tonos oficiales
          yellow: '#FEC926',
          'yellow-medium': '#FEC926',
          'yellow-light': '#FFF9E6',
          ochre: '#8A6500',
          'ochre-dark': '#6B4E00',
          'ochre-light': '#FFF9E6',
        }
      },
      boxShadow: {
        'itz-sm': '0 1px 2px 0 rgba(0, 0, 0, 0.04)',
        'itz-card': '0 2px 10px -2px rgba(0, 0, 0, 0.05), 0 1px 3px 0 rgba(0, 0, 0, 0.03)',
        'itz-elevated': '0 16px 40px -12px rgba(0, 0, 0, 0.16)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'scale-up': {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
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
