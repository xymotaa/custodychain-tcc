// Autoria: Lucas Barros Mota (2026)
// Estado de uma lista paginada no servidor: filtros APLICADOS (a busca roda ao confirmar, não a cada tecla), página, ordenação e carga.
// Uso:
//   const consulta = criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', filtros: { estado: 'Coletado' } });
//   <Input bind:value={digitado} onkeydown={(e) => e.key === 'Enter' && consulta.aplicarFiltros({ rotulo: digitado })} />
//   <DataTable linhas={consulta.itens} total={consulta.total} pagina={consulta.pagina} porPagina={consulta.limite}
//              aoMudarPagina={consulta.irParaPagina} ordenacao={consulta.ordenacao} aoOrdenar={consulta.ordenar} />
import { CONSULTAS } from '../domain/consultas.js';
import { parametrosDaConsulta, ultimaPagina } from './consulta.js';

/**
 * @param {object} opcoes
 * @param {(parametros: Record<string, unknown>) => Promise<Record<string, any>>} opcoes.buscar consulta de lib/data (devolve `{ [chave]: [...], total }`)
 * @param {string} opcoes.chave nome da lista na resposta (`vestigios`, `itens`, `processos`, `usuarios`, `movimentacoes`)
 * @param {Record<string, unknown>} [opcoes.filtros] filtros fixos ou iniciais da tela
 * @param {{ ordenarPor: string, direcao: 'asc' | 'desc' }} [opcoes.ordenacao]
 * @param {number} [opcoes.limite]
 */
export function criarConsultaPaginada({ buscar, chave, filtros: filtrosIniciais = {}, ordenacao: ordenacaoInicial, limite = CONSULTAS.paginacao.limitePadrao }) {
  let filtros = $state({ ...filtrosIniciais });
  let pagina = $state(CONSULTAS.paginacao.paginaMinima);
  let ordenacao = $state(ordenacaoInicial);
  let status = $state('carregando');
  let resposta = $state(null);
  let erro = $state('');
  let sequencia = 0; // só a última consulta atualiza a tela (respostas fora de ordem são descartadas)

  async function carregar() {
    const minha = ++sequencia;
    status = 'carregando';
    try {
      const recebida = await buscar(parametrosDaConsulta({ filtros: $state.snapshot(filtros), pagina, limite, ordenacao: $state.snapshot(ordenacao) }));
      if (minha !== sequencia) return;
      // O total encolheu (item saiu da lista): volta à última página que existe, em vez de mostrar uma página vazia.
      // (Só se a última página é anterior à atual: um servidor incoerente nunca prende a tela num laço de consultas.)
      if (recebida[chave].length === 0 && recebida.total > 0 && ultimaPagina(recebida.total, limite) < pagina) {
        pagina = ultimaPagina(recebida.total, limite);
        await carregar();
        return;
      }
      resposta = recebida;
      status = 'pronto';
    } catch (e) {
      if (minha !== sequencia) return;
      erro = e instanceof Error ? e.message : 'Falha inesperada.';
      status = 'erro';
    }
  }

  carregar();

  return {
    get filtros() { return filtros; },
    get pagina() { return pagina; },
    get limite() { return limite; },
    get ordenacao() { return ordenacao; },
    get status() { return status; },
    get erro() { return erro; },
    get itens() { return resposta?.[chave] ?? []; },
    get total() { return resposta?.total ?? 0; },
    /** Total para a contagem no título do Card: indefinido até a primeira resposta (o Card então não mostra a pílula). */
    get totalCarregado() { return resposta?.total; },
    /** Resposta completa da última consulta (por exemplo, `categorias` do Arquivo). */
    get resposta() { return resposta; },
    /** Busca ao confirmar: troca os filtros (os fixos da tela são mantidos) e volta à primeira página. */
    aplicarFiltros(novos = {}) {
      filtros = { ...filtrosIniciais, ...novos };
      pagina = CONSULTAS.paginacao.paginaMinima;
      return carregar();
    },
    irParaPagina(n) {
      pagina = n;
      return carregar();
    },
    ordenar(nova) {
      ordenacao = nova;
      pagina = CONSULTAS.paginacao.paginaMinima;
      return carregar();
    },
    recarregar: carregar,
  };
}
