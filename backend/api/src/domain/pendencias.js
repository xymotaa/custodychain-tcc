// Autoria: Lucas Barros Mota (2026)
// Pendências do Painel (T-02), declarativas: cada uma é um conjunto de filtros da listagem de vestígios (contract: consultas.json,
// seção `painel.pendencias`), contado no servidor. Espelha `pendenciasDoUsuario` de frontend/src/lib/policy.js e do T-02 (um teste compara as
// duas, e esta tabela com o contrato). "eu" é resolvido pela sessão. As chaves são os códigos de perfil do banco; `EXTERNO_MP` acrescenta o que
// só o Ministério Público (EXTERNO com cargo MINISTERIO_PUBLICO, que cadastra a FAV e encaminha à Central) tem.
'use strict';

const { podeComCargo } = require('./permissoes');

const ESTADO = Object.freeze({
  COLETADO: 'Coletado', EM_TRANSPORTE: 'EmTransporte', RECEBIDO: 'Recebido', EM_PERICIA: 'EmPericia', PERICIADO: 'Periciado',
  ARMAZENADO: 'Armazenado', CUSTODIA_COMPROMETIDA: 'CustodiaComprometida',
});

const pendencia = (codigo, rotulo, caminho, filtros) => Object.freeze({ codigo, rotulo, caminho, filtros: Object.freeze(filtros) });

const COLETADOS_PARA_TRANSFERIR = pendencia('COLETADOS_PARA_TRANSFERIR', 'Coletados para transferir', '/movimentacoes', { custodiante: 'eu', estado: ESTADO.COLETADO });
const EM_TRANSITO_PARA_MIM = pendencia('EM_TRANSITO_PARA_MIM', 'Em trânsito para você', '/recebimento', { transitoPara: 'eu', estado: ESTADO.EM_TRANSPORTE });
const CUSTODIA_COMPROMETIDA = pendencia('CUSTODIA_COMPROMETIDA', 'Custódia comprometida', '/verificador', { estado: ESTADO.CUSTODIA_COMPROMETIDA });

const PENDENCIAS_POR_PERFIL = Object.freeze({
  COLETOR: [COLETADOS_PARA_TRANSFERIR],
  CUSTODIA: [
    EM_TRANSITO_PARA_MIM,
    pendencia('PRONTOS_PARA_ARMAZENAR', 'Prontos para armazenar', '/verificador', { custodiante: 'eu', estado: `${ESTADO.RECEBIDO},${ESTADO.PERICIADO}` }),
    pendencia('DESTINACOES_PARA_EXECUTAR', 'Destinações autorizadas para executar', '/destinacao', { custodiante: 'eu', estado: ESTADO.ARMAZENADO, destinacao: 'DETERMINADA' }),
    COLETADOS_PARA_TRANSFERIR,
  ],
  PERITO: [
    EM_TRANSITO_PARA_MIM,
    // R-06: o vestígio com a custódia comprometida também aguarda a perícia (CustodiaComprometida -> EmPericia).
    pendencia('AGUARDANDO_PERICIA', 'Aguardando perícia', '/pericia', {
      custodiante: 'eu', estado: `${ESTADO.RECEBIDO},${ESTADO.EM_PERICIA},${ESTADO.CUSTODIA_COMPROMETIDA}`,
    }),
    pendencia('PERICIADOS_PARA_DEVOLVER', 'Periciados para devolver', '/pericia', { custodiante: 'eu', estado: ESTADO.PERICIADO }),
  ],
  ADMIN: [CUSTODIA_COMPROMETIDA],
  EXTERNO: [CUSTODIA_COMPROMETIDA],
  EXTERNO_MP: [COLETADOS_PARA_TRANSFERIR],
});

/** As chaves de PENDENCIAS_POR_PERFIL que valem para o usuário (o Ministério Público soma `EXTERNO_MP` ao que o perfil externo já tem). */
function chavesDePendenciaDe(usuario) {
  const chaves = [usuario.perfilCodigo];
  if (usuario.perfilCodigo === 'EXTERNO' && podeComCargo(usuario, 'movimentar')) chaves.push('EXTERNO_MP');
  return chaves;
}

/** As pendências (declaração, sem contagem) que o Painel mostra ao usuário. */
const pendenciasDoUsuario = (usuario) => chavesDePendenciaDe(usuario).flatMap((chave) => PENDENCIAS_POR_PERFIL[chave] ?? []);

module.exports = { PENDENCIAS_POR_PERFIL, pendenciasDoUsuario };
