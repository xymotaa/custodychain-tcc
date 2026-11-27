// Autoria: Lucas Barros Mota (2026)
// PDF mínimo e válido (uma página, texto em Helvetica) para os arquivos SINTÉTICOS da demonstração: laudos, decisões,
// recibos, documentos de vínculo e anexos de cadastro. A API só confere os primeiros bytes (`%PDF-`), mas o xref é
// calculado de verdade para o arquivo abrir em qualquer leitor.
'use strict';

const escaparTexto = (texto) => texto.replace(/[\\()]/g, '\\$&');

/** Helvetica só aceita Latin-1: o que sair disso vira "?" para o arquivo nunca ficar inválido. */
const paraLatin1 = (texto) => [...texto].map((c) => (c.codePointAt(0) <= 0xff ? c : '?')).join('');

function conteudoDaPagina(linhas) {
  const operacoes = linhas.map((linha, indice) => `${indice === 0 ? '' : 'T* '}(${escaparTexto(paraLatin1(linha))}) Tj`);
  return `BT /F1 11 Tf 14 TL 56 780 Td ${operacoes.join(' ')} ET`;
}

/** @param {string[]} linhas texto do documento (a primeira vira o título lógico) @returns {Buffer} */
function gerarPdfMinimo(linhas) {
  const fluxo = conteudoDaPagina(linhas);
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(fluxo, 'latin1')} >>\nstream\n${fluxo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let corpo = '%PDF-1.4\n';
  const posicoes = [];
  objetos.forEach((objeto, indice) => {
    posicoes.push(Buffer.byteLength(corpo, 'latin1'));
    corpo += `${indice + 1} 0 obj\n${objeto}\nendobj\n`;
  });
  const inicioDoXref = Buffer.byteLength(corpo, 'latin1');
  const entradas = posicoes.map((posicao) => `${String(posicao).padStart(10, '0')} 00000 n \n`).join('');
  corpo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${entradas}`;
  corpo += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioDoXref}\n%%EOF\n`;
  return Buffer.from(corpo, 'latin1');
}

module.exports = { gerarPdfMinimo };
