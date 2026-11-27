// Autoria: Lucas Barros Mota (2026)
// Baixa o PDF de uma versão do laudo e o entrega ao navegador como arquivo (T-08 e T-09). Só o modo api guarda o arquivo.
import { baixarArquivoDoLaudo } from '../data/index.js';
import { avisar } from './toast.js';

function salvarBlob(blob, nome) {
  const endereco = URL.createObjectURL(blob);
  const ancora = document.createElement('a');
  ancora.href = endereco;
  ancora.download = nome;
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
  // Liberar na hora pode cancelar o download em alguns navegadores: espera o clique ser processado.
  setTimeout(() => URL.revokeObjectURL(endereco), 1000);
}

/** O erro do servidor (vínculo, arquivo alterado...) vira aviso; nunca é engolido em silêncio. */
export async function baixarLaudo(vestigioId, versao) {
  try {
    const { blob, nome } = await baixarArquivoDoLaudo(vestigioId, versao);
    salvarBlob(blob, nome);
  } catch (erro) {
    avisar('erro', erro.message);
  }
}
