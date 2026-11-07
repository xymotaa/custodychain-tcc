// Autoria: Lucas Barros Mota (2026)
// Consultas compostas sobre lib/data (funciona igual em mock e api).
import { listarVestigios, listarProcessos, listarUsuarios, listarDestinatarios, linhaDoTempo } from './index.js';

// Só o administrador lista usuários na API real (RN07); os demais perfis resolvem o nome pelo próprio vestígio.
const SEM_PERMISSAO = 403;
export const listarUsuariosSePermitido = (listar = listarUsuarios) => listar().catch((erro) => {
  if (erro.status === SEM_PERMISSAO) return [];
  throw erro;
});

/** Nome do usuário pelo cadastro de usuários; sem ele (não-admin), pelo responsável do próprio vestígio. */
export const criarResolvedorDeNome = (usuarios, vestigios) => (id) => usuarios.find((u) => u.id === id)?.nome
  ?? vestigios.find((v) => v.responsavelId === id)?.responsavelNome ?? 'Desconhecido';

export async function carregarVestigiosComContexto() {
  const [vestigios, processos, usuarios] = await Promise.all([listarVestigios(), listarProcessos(), listarUsuariosSePermitido()]);
  const nomeDe = criarResolvedorDeNome(usuarios, vestigios);
  const pseudonimoDe = (id) => processos.find((p) => p.id === id)?.pseudonimo ?? 'Processo desconhecido';
  return { vestigios, processos, usuarios, nomeDe, pseudonimoDe };
}

const EVENTOS_DE_MOVIMENTACAO = new Set(['transferir', 'receber', 'recusar']);

/**
 * Eventos de movimentação de todos os vestígios, do mais recente ao mais antigo, e os destinatários possíveis.
 * Quem não lista usuários (todos menos o admin, na API real) resolve os nomes pelos destinatários e pelos vestígios.
 */
export async function carregarMovimentacoes() {
  const [contexto, destinatarios] = await Promise.all([carregarVestigiosComContexto(), listarDestinatarios()]);
  const nomeDe = criarResolvedorDeNome([...contexto.usuarios, ...destinatarios], contexto.vestigios);
  const linhas = await Promise.all(contexto.vestigios.map((v) => linhaDoTempo(v.id)));
  const movimentacoes = linhas
    .flat()
    .filter((e) => EVENTOS_DE_MOVIMENTACAO.has(e.tipo))
    .map((e) => ({ ...e, id: `${e.vestigioId}-${e.seq}`, vestigio: contexto.vestigios.find((v) => v.id === e.vestigioId) }))
    .sort((a, b) => b.em.localeCompare(a.em));
  return { ...contexto, nomeDe, destinatarios, movimentacoes };
}
