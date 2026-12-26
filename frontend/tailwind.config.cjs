const olmsTokens = require('../design-tokens/tailwind.tokens.js');
const tailwindcssAnimate = require('tailwindcss-animate');

// Tailwind 3 cannot apply slash opacity to a variable containing a complete CSS color.
function colorsWithOpacity(colors) {
  return Object.fromEntries(Object.entries(colors).map(([key, color]) => {
    if (typeof color === 'object') return [key, colorsWithOpacity(color)];
    if (!color.startsWith('var(')) return [key, color];
    return [key, ({ opacityValue }) => opacityValue === undefined
      ? color
      : `color-mix(in srgb, ${color} calc(${opacityValue} * 100%), transparent)`];
  }));
}

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      ...olmsTokens.theme.extend,
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.25rem' }],
      },
      colors: colorsWithOpacity({
        ...olmsTokens.theme.extend.colors,
        border: 'var(--olms-surface-border)',
        input: 'var(--olms-input-border, var(--olms-color-slate-300))',
        ring: 'var(--olms-focus-ring, var(--olms-brand-600))',
        background: 'var(--olms-surface-canvas)',
        foreground: 'var(--olms-text-primary)',
        primary: {
          DEFAULT: 'var(--olms-brand-600)',
          foreground: '#ffffff',
        },
        secondary: {
          DEFAULT: 'var(--olms-surface-muted)',
          foreground: 'var(--olms-text-primary)',
        },
        destructive: {
          DEFAULT: 'var(--olms-color-rose-700)',
          foreground: '#ffffff',
        },
        muted: {
          DEFAULT: 'var(--olms-surface-muted)',
          foreground: 'var(--olms-text-secondary)',
        },
        accent: {
          DEFAULT: 'var(--olms-semantic-info-bg)',
          foreground: 'var(--olms-text-primary)',
        },
        popover: {
          DEFAULT: 'var(--olms-surface-popover, var(--olms-surface-card))',
          foreground: 'var(--olms-text-primary)',
        },
        card: {
          DEFAULT: 'var(--olms-surface-card)',
          foreground: 'var(--olms-text-primary)',
        },
      }),
    },
  },
  plugins: [tailwindcssAnimate],
};
