// Autoria: Lucas Barros Mota (2026)
// O contrato do repositório de vestígios contra o banco em memória (o MySQL real roda o mesmo contrato em
// banco.integration.test.js).
'use strict';

const { test } = require('node:test');
const { criarBancoEmMemoria } = require('../suporte-teste/bancoEmMemoria');
const { definirContratoDeVestigios } = require('../suporte-teste/contratoDeVestigios');

definirContratoDeVestigios({ test, criarAmbiente: async () => ({ unidade: criarBancoEmMemoria().unidade }) });
