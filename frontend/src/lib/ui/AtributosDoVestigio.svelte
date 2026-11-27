<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Características específicas do tipo (série, IMEI, placa, calibre...) em tabela compacta de rótulo e valor.
     Não renderiza nada quando o vestígio não tem atributos nem linhas extras. O catálogo de rótulos é lib/domain/atributos.js.
     `inicio` e `extras`: linhas de largura total antes e depois das características (RE, tipo, descrição, lacre...). -->
<script>
  import { listarAtributos } from '../domain/atributos.js';
  import TabelaDePares from './TabelaDePares.svelte';

  let { tipo, atributos = null, titulo = '', extras = [], inicio = [], compacta = false } = $props();
  const pares = $derived(listarAtributos(tipo, atributos));
</script>

<TabelaDePares {pares} {inicio} {extras} {titulo} {compacta} rotuloTabela="Características do vestígio" />
