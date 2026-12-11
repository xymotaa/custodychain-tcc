// Autoria: Lucas Barros Mota (2026)
// O contrato das consultas paginadas dos repositórios contra o banco em memória (o MySQL descartável da Fatia 3 roda o mesmo contrato).
'use strict';

const { test } = require('node:test');
const { criarBancoEmMemoria } = require('../suporte-teste/bancoEmMemoria');
const { definirContratoDeConsultas } = require('../suporte-teste/contratoDeConsultas');

definirContratoDeConsultas({ test, criarAmbiente: async () => ({ unidade: criarBancoEmMemoria().unidade }) });
