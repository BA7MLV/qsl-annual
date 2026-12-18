/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          'Inter',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Noto Sans SC"',
          'sans-serif',
        ],
        mono: ['"SF Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        apple: {
          bg: '#F5F5F7',
          card: '#FFFFFF',
          darkBg: '#000000',
          darkCard: '#1C1C1E',
          blue: '#007AFF',
          indigo: '#5856D6',
          green: '#34C759',
          orange: '#FF9500',
          teal: '#30B0C7',
          pink: '#FF375F',
          yellow: '#FFCC00',
        },
      },
      // 圆角只有这一组：外层 32，按 r = R − p 逐层收，
      // 全部落在 4px 网格上（见 src/index.css 的设计令牌）。
      borderRadius: {
        card: 'var(--r-card)',
        inset: 'var(--r-inset)',
        tile: 'var(--r-tile)',
        panel: 'var(--r-panel)',
        control: 'var(--r-control)',
        chip: 'var(--r-chip)',
        pill: 'var(--r-pill)',
      },
      boxShadow: {
        card: '0 8px 30px rgb(0 0 0 / 0.04)',
        lift: '0 18px 50px -20px rgb(15 23 42 / 0.28)',
      },
      transitionTimingFunction: {
        continuous: 'cubic-bezier(.32,.72,0,1)',
      },
    },
  },
  plugins: [],
};
