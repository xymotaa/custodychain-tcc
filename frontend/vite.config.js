import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026)
export default defineConfig({
  plugins: [svelte()],
  server: {
    host: true,
    port: 5173,
    // Em modo api, /api vai para a API local (127.0.0.1). Wallet e gateway não são expostos ao navegador.
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.API_PORT ?? 3020}`, changeOrigin: false } },
  },
});
