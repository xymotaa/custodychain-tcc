// Autoria: Lucas Barros Mota (2026)
// Atalho dos contratos de repositório: os procedimentos (TODOS, página a página) por id, que é a ordem em que as migrations os semeiam
// (Ipê, Jatobá, Buriti, Aroeira). A consulta do repositório ordena por número e o banco real é compartilhado (outros testes criam
// procedimentos `P-<uuid>`, que ordenam antes dos `SINTETICO-*`): por isso percorre todas as páginas em vez de confiar na primeira.
'use strict';

const TODOS = Object.freeze({ limite: 100, deslocamento: 0 });

const listarProcessosPorId = async (unidade, extras = {}) => {
  const processos = [];
  for (let deslocamento = 0; ; deslocamento += TODOS.limite) {
    const pagina = await unidade.vestigios.pesquisarProcessos({ ...extras, limite: TODOS.limite, deslocamento });
    processos.push(...pagina);
    if (pagina.length < TODOS.limite) break;
  }
  return processos.sort((a, b) => Number(a.id) - Number(b.id));
};

module.exports = { TODOS, listarProcessosPorId };
