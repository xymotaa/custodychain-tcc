// Autoria: Lucas Barros Mota (2026)
// Quem é "sujeito a vínculo": só enxerga os procedimentos para os quais o administrador lhe concedeu vínculo vigente
// (tabela vinculo_processo). São os usuários de perfil EXTERNO (magistrado, MP, defesa) e o COLETOR com cargo DELEGADO.
// Admin, Central, Perito e Agente coletor (COLETOR sem cargo) continuam com a visão global de hoje.
'use strict';

const { CARGOS } = require('./cargos');

const sujeitoAVinculo = (usuario) => usuario?.perfilCodigo === 'EXTERNO'
  || (usuario?.perfilCodigo === 'COLETOR' && usuario?.cargo === CARGOS.DELEGADO);

module.exports = { sujeitoAVinculo };
