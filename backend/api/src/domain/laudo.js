// Autoria: Lucas Barros Mota (2026)
// Hashes do laudo (RN05/RN13). O texto do laudo fica só no MySQL; o ledger recebe estes dois hashes.
//   hashLaudo      = SHA-256 (hex) do texto aparado, em UTF-8.
//   hashVestigios  = SHA-256 do JSON canônico de { hashesVestigio: [hashVestigio] }: amarra o laudo ao vestígio
//                    periciado. O chaincode recalcula o mesmo valor com o hashVestigio do ativo e recusa se divergir
//                    (um teste confere as duas implementações).
'use strict';

const crypto = require('node:crypto');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const hashDoLaudo = (conteudo) => crypto.createHash('sha256').update(conteudo.trim(), 'utf8').digest('hex');
const hashDosVestigios = (hashVestigio) => hashCanonico({ hashesVestigio: [hashVestigio] });

/** Mesma regra do frontend (`lacresConferem`): sem diferenciar caixa nem espaços nas pontas. */
const lacresConferem = (esperado, informado) => esperado.trim().toUpperCase() === informado.trim().toUpperCase();

module.exports = { hashDoLaudo, hashDosVestigios, lacresConferem };
