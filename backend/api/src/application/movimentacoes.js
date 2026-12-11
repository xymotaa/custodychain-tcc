// Autoria: Lucas Barros Mota (2026)
// Movimentações (T-05): as remessas (transferir, receber, recusar) de todos os vestígios que o usuário enxerga, da mais recente à mais antiga,
// numa consulta própria e paginada (a tela não monta mais uma linha do tempo por vestígio). A fonte é a outbox (registro_ledger), com o que o
// ledger já confirmou marcado em `confirmado`; os nomes das pessoas vêm de uma segunda consulta com os ids do comando gravado na TX1.
'use strict';

const { descreverEvento } = require('../domain/linhaDoTempo');
const { MOVIMENTACOES, ENTIDADES_DE_AUDITORIA } = require('../domain/consultas');
const { lerPaginacao, lerTexto } = require('./parametrosDeConsulta');
const { registrarConsultaExterna, escopoDeLeitura } = require('./precondicoes');

const SITUACAO_PUBLICADA = 'PUBLICADO';

/** Origem e destino da remessa: quem despachou e quem recebe (ou deveria receber, na recusa). */
function origemEDestinoDe(evento, operacao) {
  const { origemId, destinoId } = evento.detalhes;
  return evento.tipo === 'transferir'
    ? { origemId, destinoId }
    : { origemId, destinoId: operacao.solicitanteId };
}

function criarCasosDeMovimentacoes({ unidade, agora = () => new Date() }) {
  async function listar({ ator, consulta = {}, origem = {} }) {
    const { pagina, limite, deslocamento } = lerPaginacao(consulta);
    const rotulo = lerTexto(consulta.rotulo, 'rotulo');
    await registrarConsultaExterna(unidade, ator, { entidade: ENTIDADES_DE_AUDITORIA.movimentacoes, permitida: true, origem });

    const filtro = { nomesDeEvento: MOVIMENTACOES.eventos, rotulo, escopo: escopoDeLeitura(ator, agora) };
    const [operacoes, total] = await Promise.all([
      unidade.ledger.listarMovimentacoes({ ...filtro, limite, deslocamento }),
      unidade.ledger.contarMovimentacoes(filtro),
    ]);

    const eventos = operacoes.map((operacao) => ({ operacao, evento: descreverEvento(operacao.evento, operacao.comandoJson) }));
    const idsDeUsuario = new Set();
    const partes = eventos.map(({ operacao, evento }) => {
      const envolvidos = { ...origemEDestinoDe(evento, operacao), autorId: operacao.solicitanteId };
      Object.values(envolvidos).filter(Boolean).forEach((id) => idsDeUsuario.add(String(id)));
      return envolvidos;
    });
    const nomes = await unidade.intervenientes.nomesPorIds([...idsDeUsuario]);
    const nomeDe = (id) => (id ? nomes[String(id)] ?? null : null);

    const movimentacoes = eventos.map(({ operacao, evento }, indice) => ({
      id: operacao.id,
      vestigioId: operacao.vestigioId,
      rotuloRE: operacao.rotuloRE,
      tipoVestigio: operacao.tipoVestigio,
      tipo: evento.tipo,
      em: (operacao.ancoradoEm ?? operacao.criadoEm).toISOString(),
      de: evento.de,
      para: evento.para,
      origemNome: nomeDe(partes[indice].origemId),
      destinoNome: nomeDe(partes[indice].destinoId),
      autorNome: nomeDe(partes[indice].autorId) ?? 'Desconhecido',
      confirmado: operacao.estado === SITUACAO_PUBLICADA,
      ...(evento.tipo === 'receber' ? { lacreConferido: evento.detalhes.lacreConferido } : {}),
    }));
    return { movimentacoes, total, pagina, limite };
  }

  return { listar };
}

module.exports = { criarCasosDeMovimentacoes };
