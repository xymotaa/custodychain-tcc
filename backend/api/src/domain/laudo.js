// Autoria: Lucas Barros Mota (2026)
// Hashes do laudo (RN05/RN13). O laudo fica só no servidor; o ledger recebe estes dois hashes.
//   hashLaudo      = SHA-256 (hex) dos BYTES do PDF enviado (igual a anexo.hash_sha256). Laudos antigos, emitidos como
//                    texto (`conteudo` preenchido, sem arquivo), usam o SHA-256 do texto aparado, em UTF-8.
//   hashVestigios  = SHA-256 do JSON canônico de { hashesVestigio: [hashVestigio] }: amarra o laudo ao vestígio
//                    periciado. O chaincode recalcula o mesmo valor com o hashVestigio do ativo e recusa se divergir
//                    (um teste confere as duas implementações).
'use strict';

const crypto = require('node:crypto');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const hashDoLaudo = (conteudo) => crypto.createHash('sha256').update(conteudo.trim(), 'utf8').digest('hex');
const PREFIXO_DO_PDF = Buffer.from('%PDF-', 'latin1');

/** Só o PDF é aceito, e pelos primeiros bytes (magic bytes): content-type e extensão não são confiáveis. */
const comecaComoPdf = (inicio) => Buffer.isBuffer(inicio) && inicio.length >= PREFIXO_DO_PDF.length
  && inicio.subarray(0, PREFIXO_DO_PDF.length).equals(PREFIXO_DO_PDF);

/** O hash que o MySQL deve reproduzir: o do arquivo, quando o laudo é um PDF; o do texto, nos laudos antigos. */
const hashReproduzidoDoLaudo = (laudo) => (laudo.arquivo ? laudo.arquivo.sha256 : hashDoLaudo(laudo.conteudo ?? ''));

const hashDosVestigios = (hashVestigio) => hashCanonico({ hashesVestigio: [hashVestigio] });

/** Mesma regra do frontend (`lacresConferem`): sem diferenciar caixa nem espaços nas pontas. */
const lacresConferem = (esperado, informado) => esperado.trim().toUpperCase() === informado.trim().toUpperCase();

module.exports = { PREFIXO_DO_PDF, comecaComoPdf, hashReproduzidoDoLaudo, hashDoLaudo, hashDosVestigios, lacresConferem };
