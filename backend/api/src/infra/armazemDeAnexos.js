// Autoria: Lucas Barros Mota (2026)
// Armazém de anexos endereçado por conteúdo: o arquivo se chama exatamente o
// SHA-256 (hex), então o nome em disco nunca carrega caractere especial e dois envios iguais são o mesmo
// arquivo. Imutável: nunca sobrescreve (link() falha com EEXIST se o destino existe) e a escrita é atômica
// (arquivo temporário completo e sincronizado, depois link). Diretório 0700, arquivos 0400.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const path = require('node:path');

const PADRAO_SHA256 = /^[0-9a-f]{64}$/;
const MODO_DO_DIRETORIO = 0o700;
const MODO_DO_ARQUIVO = 0o400;

const sha256Hex = (conteudo) => crypto.createHash('sha256').update(conteudo).digest('hex');

function exigirSha256(sha256) {
  if (typeof sha256 !== 'string' || !PADRAO_SHA256.test(sha256)) throw new Error('sha256 inválido para o armazém de anexos.');
}

function criarArmazemDeAnexos({ diretorio }) {
  const caminhoDe = (sha256) => {
    exigirSha256(sha256);
    return path.join(diretorio, sha256);
  };

  async function sha256DoArquivo(caminho) {
    const hash = crypto.createHash('sha256');
    for await (const pedaco of createReadStream(caminho)) hash.update(pedaco);
    return hash.digest('hex');
  }

  async function garantirDiretorio() {
    await fs.mkdir(diretorio, { recursive: true, mode: MODO_DO_DIRETORIO });
    await fs.chmod(diretorio, MODO_DO_DIRETORIO);
  }

  return {
    /**
     * Grava o conteúdo sob o seu SHA-256 (já conferido por quem chama). Devolve { criado }: false se o arquivo
     * já existia. Se existir com conteúdo DIFERENTE do nome, lança (o armazém foi adulterado) e não toca nele.
     */
    async gravar(sha256, conteudo) {
      const destino = caminhoDe(sha256);
      await garantirDiretorio();
      const temporario = path.join(diretorio, `.tmp-${crypto.randomUUID()}`);
      const arquivo = await fs.open(temporario, 'wx', MODO_DO_ARQUIVO);
      try {
        await arquivo.writeFile(conteudo);
        await arquivo.sync();
      } catch (erro) {
        await fs.unlink(temporario).catch(() => {});
        throw erro;
      } finally {
        await arquivo.close();
      }
      try {
        await fs.link(temporario, destino);
        return { criado: true };
      } catch (erro) {
        if (erro.code !== 'EEXIST') throw erro;
        if (await sha256DoArquivo(destino) !== sha256) throw Object.assign(new Error('Anexo existente não confere com o nome.'), { code: 'ANEXO_INCONSISTENTE' });
        return { criado: false };
      } finally {
        await fs.unlink(temporario).catch(() => {});
      }
    },

    async existe(sha256) {
      try {
        await fs.access(caminhoDe(sha256));
        return true;
      } catch (erro) {
        if (erro.code === 'ENOENT') return false;
        throw erro;
      }
    },

    /** SHA-256 do que está em disco AGORA, ou null se o arquivo não existe (usado pelo verificador). */
    async calcularSha256(sha256) {
      try {
        return await sha256DoArquivo(caminhoDe(sha256));
      } catch (erro) {
        if (erro.code === 'ENOENT') return null;
        throw erro;
      }
    },

    /** Os primeiros `quantidade` bytes (ou menos, se o arquivo for menor), ou null se o arquivo não existe. */
    async lerInicio(sha256, quantidade) {
      let arquivo;
      try {
        arquivo = await fs.open(caminhoDe(sha256), 'r');
      } catch (erro) {
        if (erro.code === 'ENOENT') return null;
        throw erro;
      }
      try {
        const { bytesRead, buffer } = await arquivo.read(Buffer.alloc(quantidade), 0, quantidade, 0);
        return buffer.subarray(0, bytesRead);
      } finally {
        await arquivo.close();
      }
    },

    /** O arquivo inteiro, ou null se não existe. O chamador confere o SHA-256 antes de servi-lo. */
    async ler(sha256) {
      try {
        return await fs.readFile(caminhoDe(sha256));
      } catch (erro) {
        if (erro.code === 'ENOENT') return null;
        throw erro;
      }
    },

    async tamanho(sha256) {
      try {
        return (await fs.stat(caminhoDe(sha256))).size;
      } catch (erro) {
        if (erro.code === 'ENOENT') return null;
        throw erro;
      }
    },
  };
}

module.exports = { criarArmazemDeAnexos, sha256Hex, PADRAO_SHA256 };
