// Autoria: Lucas Barros Mota (2026)
// Recepção de anexos (PUT /api/anexos/:sha256). O SERVIDOR recalcula o SHA-256 do corpo e recusa se divergir
// do informado na URL; o arquivo é gravado no armazém por conteúdo, de forma imutável. O vínculo com o
// vestígio (tabela anexo) nasce no cadastro do vestígio, que confere a existência do arquivo.
'use strict';

const { ErroAplicacao, requisicaoInvalida, acessoNegado } = require('../domain/erros');
const { pode, podeComCargo } = require('../domain/permissoes');
const { ehAutoridadeDeDestinacao } = require('../domain/destinacao');
const { sha256Hex, PADRAO_SHA256 } = require('../infra/armazemDeAnexos');

function criarCasosDeUsoDeAnexos({ armazem }) {
  async function guardarAnexo({ ator, sha256Informado, conteudo }) {
    // Usam o mesmo armazém por sha256: o anexo do cadastro (quem cadastra), a decisão da destinação (juiz ou delegado), o recibo do
    // encerramento (a Central), o PDF do laudo (o perito) e o documento de vínculo (administrador).
    const podeEnviar = podeComCargo(ator, 'cadastrar') || podeComCargo(ator, 'executarDestinacao') || pode(ator, 'gerirVinculos')
      || pode(ator, 'emitirLaudo')
      || (pode(ator, 'autorizarDestinacao') && ehAutoridadeDeDestinacao(ator));
    if (!podeEnviar) throw acessoNegado();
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
