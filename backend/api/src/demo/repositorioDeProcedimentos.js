// Autoria: Lucas Barros Mota (2026)
// Cadastro de procedimentos (tabela `processo`) para a demonstração. A API não tem rota de cadastro de procedimento (fora do
// escopo do MVP), então o seeder insere por SQL com o pool da própria aplicação (usuário `app`: SELECT, INSERT, UPDATE).
// Idempotente pelo número do procedimento (UNIQUE `uq_processo_numero`): o que já existe não é tocado, pois `numero` e `tipo`
// são imutáveis (RN03, trigger trg_processo_bu).
'use strict';

function criarRepositorioDeProcedimentos(pool) {
  return {
    async garantir({ numero, nomeOperacao, orgaoOrigem, tipo, abertura }) {
      const buscar = async () => (await pool.query('SELECT id FROM processo WHERE numero = ?', [numero]))[0][0];
      const existente = await buscar();
      if (existente) return { id: String(existente.id), criado: false };
      try {
        const [resultado] = await pool.query(
          "INSERT INTO processo (numero, nome_operacao, orgao_origem, data_abertura, situacao, tipo) VALUES (?, ?, ?, ?, 'ATIVO', ?)",
          [numero, nomeOperacao, orgaoOrigem, abertura, tipo],
        );
        return { id: String(resultado.insertId), criado: true };
      } catch (erro) {
        if (erro.code !== 'ER_DUP_ENTRY') throw erro;
        return { id: String((await buscar()).id), criado: false }; // outra execução inseriu entre o SELECT e o INSERT
      }
    },
  };
}

module.exports = { criarRepositorioDeProcedimentos };
