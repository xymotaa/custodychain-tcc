// Autoria: Lucas Barros Mota (2026)
// Recepção de anexos (PUT /api/anexos/:sha256). O SERVIDOR recalcula o SHA-256 do corpo e recusa se divergir
// do informado na URL; o arquivo é gravado no armazém por conteúdo, de forma imutável. O vínculo com o
// vestígio (tabela anexo) nasce no cadastro do vestígio, que confere a existência do arquivo.
'use strict';

const { ErroAplicacao, requisicaoInvalida, acessoNegado } = require('../domain/erros');
const { pode } = require('../domain/permissoes');
const { sha256Hex, PADRAO_SHA256 } = require('../infra/armazemDeAnexos');

function criarCasosDeUsoDeAnexos({ armazem }) {
  async function guardarAnexo({ ator, sha256Informado, conteudo }) {
    // Anexos de cadastro/destinação (quem cadastra) e documentos de vínculo (administrador) usam o mesmo armazém por sha256.
    if (!pode(ator, 'cadastrar') && !pode(ator, 'gerirVinculos')) throw acessoNegado();
    if (!PADRAO_SHA256.test(sha256Informado ?? '')) throw requisicaoInvalida('O sha256 deve ter 64 caracteres hexadecimais minúsculos.');
    if (!Buffer.isBuffer(conteudo) || conteudo.length === 0) throw requisicaoInvalida('O arquivo enviado está vazio.');
    if (sha256Hex(conteudo) !== sha256Informado) {
      throw new ErroAplicacao(422, 'HASH_DIVERGENTE', 'O hash informado não corresponde ao conteúdo enviado.');
    }
    try {
      const { criado } = await armazem.gravar(sha256Informado, conteudo);
      return { sha256: sha256Informado, tamanho: conteudo.length, jaExistia: !criado };
    } catch (erro) {
      if (erro?.code === 'ANEXO_INCONSISTENTE') {
        throw new ErroAplicacao(409, 'ANEXO_INCONSISTENTE', 'Já existe um arquivo com este nome que não confere com o hash. Procure o administrador.');
      }
      throw erro;
    }
  }

  return { guardarAnexo };
}

module.exports = { criarCasosDeUsoDeAnexos };
