// Autoria: Lucas Barros Mota (2026)
// Cenários do teste de carga de leitura (SPEC 09/12/2026, seção D): páginas 1, do meio e a última; cada filtro e combinações; cada ordenação;
// Painel por perfil; movimentações; Arquivo; usuários; procedimentos; detalhe e linha do tempo; perfil sujeito a vínculo (gera CONSULTA_EXTERNA).
// Cada cenário é só dados (perfil + caminho); o contrato dos parâmetros vem de backend/contracts/consultas.json (os mesmos nomes da API).
'use strict';

const { VESTIGIOS, ARQUIVO } = require('../../src/domain/consultas');

const LIMITE_PADRAO = 20;
const LIMITE_MAXIMO = 100;
const DIAS_DA_JANELA_DE_COLETA = 3;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

const caminho = (rota, parametros = {}) => {
  const texto = new URLSearchParams(Object.entries(parametros).map(([chave, valor]) => [chave, String(valor)])).toString();
  return texto ? `${rota}?${texto}` : rota;
};

/** Páginas do meio e da última, a partir do total da lista sem filtro. */
const paginasDe = (total, limite = LIMITE_PADRAO) => {
  const ultima = Math.max(1, Math.ceil(total / limite));
  return { primeira: 1, meio: Math.max(1, Math.ceil(ultima / 2)), ultima };
};

/**
 * @param {object} alvos valores reais da massa que os filtros procuram (ver `descobrirAlvos` em carga-leitura.js)
 * @param {{ vestigios: number, arquivo: number, movimentacoes: number, processos: number, usuarios: number, vestigiosDoExterno: number,
 *   arquivoDoExterno: number, movimentacoesDoExterno: number }} totais total de cada lista sem filtro
 */
function montarCenarios(alvos, totais) {
  const cenarios = [];
  const cenario = (grupo, titulo, perfil, rota, opcoes = {}) => cenarios.push({ grupo, titulo, perfil, caminho: rota, ...opcoes });
  const janelaDeColeta = {
    coletaDe: new Date(alvos.coletaEm.getTime() - DIAS_DA_JANELA_DE_COLETA * MS_POR_DIA).toISOString(),
    coletaAte: new Date(alvos.coletaEm.getTime() + DIAS_DA_JANELA_DE_COLETA * MS_POR_DIA).toISOString(),
  };

  // ------------------------------------------------------------------------------------------ vestígios (visão global)
  const paginasDosVestigios = paginasDe(totais.vestigios);
  const lista = (extra) => caminho('/api/vestigios', extra);
  cenario('vestigios', 'Página 1', 'admin', lista({ pagina: 1 }), { concorrente: true, explain: true });
  cenario('vestigios', `Página do meio (${paginasDosVestigios.meio})`, 'admin', lista({ pagina: paginasDosVestigios.meio }), { concorrente: true });
  cenario('vestigios', `Última página (${paginasDosVestigios.ultima})`, 'admin', lista({ pagina: paginasDosVestigios.ultima }), { explain: true });
  cenario('vestigios', `Página 1 com limite ${LIMITE_MAXIMO}`, 'admin', lista({ pagina: 1, limite: LIMITE_MAXIMO }));
  cenario('vestigios', 'Filtro: rótulo exato (RE completo)', 'admin', lista({ rotulo: alvos.rotuloExato }), { concorrente: true, explain: true });
  cenario('vestigios', 'Filtro: rótulo exato em minúsculas', 'admin', lista({ rotulo: alvos.rotuloExato.toLowerCase() }));
  cenario('vestigios', 'Filtro: rótulo por trecho', 'admin', lista({ rotulo: alvos.rotuloTrecho }), { explain: true });
  cenario('vestigios', 'Filtro: procedimento pelo número completo', 'admin', lista({ procedimento: alvos.procedimentoNumero }), { explain: true });
  cenario('vestigios', 'Filtro: procedimento por trecho que casa com todos ("2026")', 'admin', lista({ procedimento: '2026' }), { explain: true });
  cenario('vestigios', 'Filtro: procedimento pelo nome da operação', 'admin', lista({ procedimento: alvos.procedimentoNome }));
  cenario('vestigios', 'Filtro: processoId', 'admin', lista({ processoId: alvos.processoId }));
  cenario('vestigios', 'Filtro: estado Armazenado (40% da massa)', 'admin', lista({ estado: 'Armazenado' }), { concorrente: true, explain: true });
  cenario('vestigios', 'Filtro: estado Coletado', 'admin', lista({ estado: 'Coletado' }));
  cenario('vestigios', 'Filtro: três estados', 'admin', lista({ estado: 'Recebido,Periciado,EmPericia' }));
  cenario('vestigios', 'Filtro: categoria', 'admin', lista({ categoria: alvos.categoria }), { explain: true });
  cenario('vestigios', 'Filtro: hash do vestígio', 'admin', lista({ hash: alvos.hashDoVestigio }), { explain: true });
  cenario('vestigios', 'Filtro: hash de anexo', 'admin', lista({ hash: alvos.hashDeAnexo }));
  cenario('vestigios', 'Filtro: responsável (nome completo)', 'admin', lista({ responsavel: alvos.responsavelNome }), { explain: true });
  cenario('vestigios', 'Filtro: responsável por trecho comum ("Carga")', 'admin', lista({ responsavel: 'Carga' }));
  cenario('vestigios', 'Filtro: lacre exato', 'admin', lista({ lacre: alvos.lacre }), { explain: true });
  cenario('vestigios', `Filtro: coleta num intervalo de ${2 * DIAS_DA_JANELA_DE_COLETA} dias`, 'admin', lista(janelaDeColeta), { explain: true });
  cenario('vestigios', 'Filtro: destinação DETERMINADA', 'admin', lista({ destinacao: 'DETERMINADA' }), { explain: true });
  cenario('vestigios', 'Filtro: sem destinação ativa (NENHUMA)', 'admin', lista({ destinacao: 'NENHUMA' }));
  cenario('vestigios', 'Filtro: com marca de não conformidade', 'admin', lista({ comprometida: 1 }), { explain: true });
  cenario('vestigios', 'Filtro: custodiante = eu (Central)', 'central', lista({ custodiante: 'eu' }), { explain: true });
  cenario('vestigios', 'Filtro: em trânsito para mim (Central)', 'central', lista({ transitoPara: 'eu', estado: 'EmTransporte' }), { explain: true });
  cenario('vestigios', 'Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc', 'admin', lista({
    estado: 'Armazenado', procedimento: alvos.procedimentoNumero, categoria: alvos.categoria, ...janelaDeColeta, ordenarPor: 'coleta', direcao: 'desc',
  }), { concorrente: true, explain: true });
  cenario('vestigios', 'Combinação: três estados + responsável, por tipo, página 3', 'admin', lista({
    estado: 'Recebido,Periciado', responsavel: 'Carga CUSTODIA', ordenarPor: 'tipo', pagina: 3,
  }), { explain: true });
  cenario('vestigios', 'Combinação: Central, custodiante = eu + Armazenado + sem destinação', 'central', lista({
    custodiante: 'eu', estado: 'Armazenado', destinacao: 'NENHUMA',
  }));
  for (const campo of VESTIGIOS.ordenarPor) {
    for (const direcao of ['asc', 'desc']) {
      cenario('vestigios', `Ordenação: ${campo} ${direcao}`, 'admin', lista({ ordenarPor: campo, direcao }), { explain: campo !== 'cadastro' && direcao === 'asc' });
    }
  }

  // ------------------------------------------------------------------------------------------ Painel (um por perfil)
  for (const perfil of ['admin', 'central', 'coletor', 'perito', 'externo']) {
    cenario('painel', `Painel: ${perfil}`, perfil, '/api/painel', { concorrente: perfil === 'admin' || perfil === 'central' || perfil === 'externo', explain: perfil === 'admin' || perfil === 'central' });
  }

  // ------------------------------------------------------------------------------------------ movimentações
  const paginasDasMovimentacoes = paginasDe(totais.movimentacoes);
  const movimentacoes = (extra) => caminho('/api/movimentacoes', extra);
  cenario('movimentacoes', 'Página 1', 'admin', movimentacoes({ pagina: 1 }), { concorrente: true, explain: true });
  cenario('movimentacoes', `Página do meio (${paginasDasMovimentacoes.meio})`, 'admin', movimentacoes({ pagina: paginasDasMovimentacoes.meio }));
  cenario('movimentacoes', `Última página (${paginasDasMovimentacoes.ultima})`, 'admin', movimentacoes({ pagina: paginasDasMovimentacoes.ultima }), { explain: true });
  cenario('movimentacoes', 'Página 1 com limite 100', 'admin', movimentacoes({ pagina: 1, limite: LIMITE_MAXIMO }));
  cenario('movimentacoes', 'Filtro: rótulo exato', 'admin', movimentacoes({ rotulo: alvos.rotuloExato }), { explain: true });
  cenario('movimentacoes', 'Filtro: rótulo por trecho', 'admin', movimentacoes({ rotulo: alvos.rotuloTrecho }), { explain: true });

  // ------------------------------------------------------------------------------------------ Arquivo (só Armazenado)
  const paginasDoArquivo = paginasDe(totais.arquivo);
  const arquivo = (extra) => caminho('/api/arquivo', extra);
  cenario('arquivo', 'Página 1', 'central', arquivo({ pagina: 1 }), { concorrente: true, explain: true });
  cenario('arquivo', `Página do meio (${paginasDoArquivo.meio})`, 'central', arquivo({ pagina: paginasDoArquivo.meio }));
  cenario('arquivo', `Última página (${paginasDoArquivo.ultima})`, 'central', arquivo({ pagina: paginasDoArquivo.ultima }), { explain: true });
  cenario('arquivo', 'Filtro: rótulo exato', 'central', arquivo({ rotulo: alvos.rotuloExato }), { explain: true });
  cenario('arquivo', 'Filtro: rótulo por trecho', 'central', arquivo({ rotulo: alvos.rotuloTrecho }));
  cenario('arquivo', 'Filtro: procedimento pelo número completo', 'central', arquivo({ procedimento: alvos.procedimentoNumero }));
  cenario('arquivo', 'Filtro: hash do vestígio', 'central', arquivo({ hash: alvos.hashDoVestigio }), { concorrente: true });
  cenario('arquivo', 'Filtro: hash de anexo', 'central', arquivo({ hash: alvos.hashDeAnexo }));
  cenario('arquivo', 'Filtro: responsável (nome completo)', 'central', arquivo({ responsavel: alvos.responsavelNome }));
  cenario('arquivo', 'Filtro: categoria', 'central', arquivo({ categoria: alvos.categoria }));
  cenario('arquivo', 'Filtro: lacre exato', 'central', arquivo({ lacre: alvos.lacre }), { explain: true });
  cenario('arquivo', `Filtro: coleta num intervalo de ${2 * DIAS_DA_JANELA_DE_COLETA} dias`, 'central', arquivo(janelaDeColeta));
  cenario('arquivo', 'Combinação: procedimento + categoria + coleta, por coleta asc', 'central', arquivo({
    procedimento: alvos.procedimentoNumero, categoria: alvos.categoria, ...janelaDeColeta, ordenarPor: 'coleta', direcao: 'asc',
  }));
  for (const campo of ARQUIVO.ordenarPor) {
    cenario('arquivo', `Ordenação: ${campo} asc`, 'central', arquivo({ ordenarPor: campo, direcao: 'asc' }));
  }

  // ------------------------------------------------------------------------------------------ usuários e procedimentos
  const paginasDosUsuarios = paginasDe(totais.usuarios);
  const usuarios = (extra) => caminho('/api/usuarios', extra);
  cenario('usuarios', 'Página 1', 'admin', usuarios({ pagina: 1 }), { concorrente: true, explain: true });
  cenario('usuarios', `Página do meio (${paginasDosUsuarios.meio})`, 'admin', usuarios({ pagina: paginasDosUsuarios.meio }));
  cenario('usuarios', `Última página (${paginasDosUsuarios.ultima})`, 'admin', usuarios({ pagina: paginasDosUsuarios.ultima }));
  cenario('usuarios', 'Filtro: texto (nome ou login)', 'admin', usuarios({ texto: 'externo 00' }), { concorrente: true, explain: true });
  cenario('usuarios', 'Filtro: perfil', 'admin', usuarios({ perfil: 'externo' }));
  cenario('usuarios', 'Filtro: cargo', 'admin', usuarios({ cargo: 'ADVOGADO' }));
  cenario('usuarios', 'Filtro: instituição', 'admin', usuarios({ instituicao: 'DPE' }));
  cenario('usuarios', 'Filtro: situação', 'admin', usuarios({ situacao: 'GERADO' }));
  cenario('usuarios', 'Combinação: perfil + cargo + instituição + situação + texto', 'admin', usuarios({
    perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'DPE', situacao: 'ATIVO', texto: 'carga',
  }));

  const paginasDosProcessos = paginasDe(totais.processos);
  const processos = (extra) => caminho('/api/processos', extra);
  cenario('processos', 'Página 1', 'admin', processos({ pagina: 1 }), { explain: true });
  cenario('processos', `Página do meio (${paginasDosProcessos.meio})`, 'admin', processos({ pagina: paginasDosProcessos.meio }));
  cenario('processos', `Última página (${paginasDosProcessos.ultima})`, 'admin', processos({ pagina: paginasDosProcessos.ultima }));
  cenario('processos', 'Filtro: texto (número)', 'admin', processos({ texto: alvos.procedimentoNumero }), { explain: true });
  cenario('processos', 'Filtro: texto (nome da operação)', 'admin', processos({ texto: alvos.procedimentoNome }));
  cenario('processos', 'Filtro: tipo', 'admin', processos({ tipo: 'INQUERITO' }));

  // ------------------------------------------------------------------------------------------ detalhe e linha do tempo
  cenario('detalhe', 'Detalhe do vestígio', 'admin', `/api/vestigios/${alvos.vestigioId}`, { concorrente: true, explain: true });
  cenario('detalhe', 'Linha do tempo do vestígio', 'admin', `/api/vestigios/${alvos.vestigioId}/linha-do-tempo`, { concorrente: true, explain: true });
  cenario('detalhe', 'Detalhe do vestígio Descartado (descarte executado)', 'admin', `/api/vestigios/${alvos.vestigioDescartadoId}`);
  cenario('detalhe', 'Linha do tempo do vestígio Descartado (6 eventos)', 'admin', `/api/vestigios/${alvos.vestigioDescartadoId}/linha-do-tempo`);

  // ------------------------------------------------------------------------------------------ perfil sujeito a vínculo (grava CONSULTA_EXTERNA)
  const paginasDoExterno = paginasDe(totais.vestigiosDoExterno);
  const listaDoExterno = (extra) => caminho('/api/vestigios', extra);
  cenario('externo', 'Vestígios: página 1', 'externo', listaDoExterno({ pagina: 1 }), { concorrente: true, explain: true });
  cenario('externo', `Vestígios: página do meio (${paginasDoExterno.meio})`, 'externo', listaDoExterno({ pagina: paginasDoExterno.meio }));
  cenario('externo', `Vestígios: última página (${paginasDoExterno.ultima})`, 'externo', listaDoExterno({ pagina: paginasDoExterno.ultima }));
  cenario('externo', 'Vestígios: filtro de estado Armazenado', 'externo', listaDoExterno({ estado: 'Armazenado' }), { concorrente: true, explain: true });
  cenario('externo', 'Vestígios: rótulo por trecho', 'externo', listaDoExterno({ rotulo: alvos.rotuloTrechoDoExterno }));
  cenario('externo', 'Vestígios: procedimento por trecho que casa com todos ("2026")', 'externo', listaDoExterno({ procedimento: '2026' }));
  cenario('externo', 'Arquivo: página 1', 'externo', arquivo({ pagina: 1 }), { explain: true });
  cenario('externo', 'Movimentações: página 1', 'externo', movimentacoes({ pagina: 1 }), { concorrente: true, explain: true });
  cenario('externo', 'Procedimentos: página 1', 'externo', processos({ pagina: 1 }), { explain: true });
  cenario('externo', 'Meus vínculos', 'externo', '/api/meus-vinculos', { explain: true });
  cenario('externo', 'Detalhe de vestígio vinculado', 'externo', `/api/vestigios/${alvos.vestigioDoExternoId}`);
  cenario('externo', 'Linha do tempo de vestígio vinculado', 'externo', `/api/vestigios/${alvos.vestigioDoExternoId}/linha-do-tempo`);
  cenario('externo', 'Detalhe de vestígio SEM vínculo (404 igual ao inexistente)', 'externo', `/api/vestigios/${alvos.vestigioSemVinculoId}`, { statusEsperado: 404 });

  return cenarios;
}

module.exports = { montarCenarios, paginasDe, caminho, LIMITE_PADRAO };
