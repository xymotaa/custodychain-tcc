// Autoria: Lucas Barros Mota (2026)
// Ano distinto a cada chamada dentro do processo: os contratos dos repositórios compartilham o MESMO banco real e o RE
// (RE-<ano>-NNNN) é sequencial por ano, então dois testes com o mesmo ano se enxergariam. O ponto de partida varia para
// uma segunda execução sobre um banco que não foi recriado não colidir com a primeira.
'use strict';

let ultimo = 5000 + Math.floor(Math.random() * 2000);

module.exports = { anoUnico: () => (ultimo += 1) };
