// Autoria: Lucas Barros Mota (2026)
// O contrato dos repositórios do ciclo de custódia contra o banco em memória (o MySQL real roda o mesmo contrato
// em banco.integration.test.js).
'use strict';

const { test } = require('node:test');
const { criarBancoEmMemoria } = require('../suporte-teste/bancoEmMemoria');
const { definirContratoDeCustodia } = require('../suporte-teste/contratoDeCustodia');

definirContratoDeCustodia({ test, criarAmbiente: async () => ({ unidade: criarBancoEmMemoria().unidade }) });
