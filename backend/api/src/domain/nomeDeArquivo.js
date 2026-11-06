// Autoria: Lucas Barros Mota (2026)
// Nome de arquivo sem caracteres especiais (documento v3.0, seção 13.4): ASCII, sem espaços nem separadores
// de caminho. O arquivo em disco é nomeado pelo SHA-256; este nome só é guardado para exibição.
'use strict';

const LIMITE_DO_NOME = 100;

function nomeSeguroDeArquivo(nomeOriginal) {
  const semAcentos = String(nomeOriginal ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const limpo = semAcentos
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+/, '')
    .replace(/_+/g, '_');
  const nome = limpo.slice(-LIMITE_DO_NOME);
  return nome.replace(/^[._-]+/, '') || 'anexo';
}

module.exports = { nomeSeguroDeArquivo, LIMITE_DO_NOME };
