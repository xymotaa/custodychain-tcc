// Autoria: Lucas Barros Mota (2026)
// O contrato do repositório de vínculos contra o banco em memória (o MySQL real roda o mesmo contrato em banco.integration.test.js).
'use strict';

const { test } = require('node:test');
const { criarBancoEmMemoria } = require('../suporte-teste/bancoEmMemoria');
const { definirContratoDeVinculos } = require('../suporte-teste/contratoDeVinculos');

definirContratoDeVinculos({ test, criarAmbiente: async () => ({ unidade: criarBancoEmMemoria().unidade }) });
