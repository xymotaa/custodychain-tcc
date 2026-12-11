// Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026)
// O CSS (com as fontes empacotadas) é carregado pelo <link> do index.html, antes deste script.
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app') });
// O app já desenhou a moldura de verdade: tira a provisória do index.html.
document.getElementById('casca')?.remove();
