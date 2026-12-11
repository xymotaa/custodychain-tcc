// Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026)
// Toda cor vem de variáveis CSS definidas em src/app.css (:root e .dark).
// Os canais RGB separados permitem modificadores de opacidade (bg-primary/10).
const token = (nome) => `rgb(var(--${nome}) / <alpha-value>)`;

// Escala tipográfica do redesenho de 11/12/2026 (em px: a raiz do documento é 14px e não muda).
// `sm` e `xs` apontam para corpo e apoio, para que as telas antigas sigam a mesma escala sem reescrever cada classe.
const ESCALA = {
  pagina: ['20px', '26px'],
  secao: ['16px', '24px'],
  corpo: ['14px', '22px'],
  apoio: ['13px', '18px'],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,svelte}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: { DEFAULT: token('surface'), 2: token('surface-2') },
        border: { DEFAULT: token('border'), row: token('border-row'), strong: token('border-strong') },
        text: token('text'),
        muted: token('text-muted'),
        primary: { DEFAULT: token('primary'), strong: token('primary-strong'), soft: token('primary-soft'), fg: token('primary-fg') },
        link: token('link'),
        sidebar: { DEFAULT: token('sidebar'), fg: token('sidebar-fg'), ativo: token('sidebar-ativo'), 'ativo-fg': token('sidebar-ativo-fg') },
        success: { DEFAULT: token('success'), bg: token('success-bg') },
        warning: { DEFAULT: token('warning'), bg: token('warning-bg') },
        danger: { DEFAULT: token('danger'), bg: token('danger-bg'), fg: token('danger-fg') },
        info: token('info'),
        simulated: token('simulated'),
        violet: token('violet'),
        archive: token('archive'),
        rose: token('rose'),
        teal: token('teal'),
      },
      borderColor: { DEFAULT: token('border') },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '"Segoe UI"', 'Roboto', 'Arial', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: { ...ESCALA, sm: ESCALA.corpo, xs: ESCALA.apoio },
      // Sombra só em camadas (painel, listas suspensas, modal, aviso); cartões internos não têm sombra.
      boxShadow: {
        xs: '0 1px 2px rgb(var(--shadow) / 0.05)',
        sm: '0 1px 2px rgb(var(--shadow) / 0.06), 0 1px 3px rgb(var(--shadow) / 0.04)',
        md: '0 4px 12px -2px rgb(var(--shadow) / 0.08)',
        lg: '0 16px 40px -12px rgb(var(--shadow) / 0.18)',
      },
      borderRadius: { DEFAULT: '6px', sm: '4px', md: '8px', lg: '10px', xl: '14px', '2xl': '16px', full: '9999px' },
    },
  },
  plugins: [],
};
