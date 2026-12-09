import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0E0F11',
        surface: '#17191C',
        surface2: '#1F2226',
        line: '#2A2E33',
        chalk: '#F4F5F2',
        mute: '#9BA1A6',
        volt: '#D4FF3A',
        court: '#22C55E',
        amber: '#F59E0B',
        danger: '#EF4444',
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'system-ui', 'sans-serif'],
        body: ['Barlow', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config
