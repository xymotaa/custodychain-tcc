// Autoria: Lucas Barros Mota (2026)
// Pilha REAL em processo, sem Fabric: wallet (HTTP + SQLite em memória), gateway (Express) e chaincode
// `custodychain` (stub em memória) de verdade, ligados à API real. Só o banco é o fake em memória e o
// "peer" é o stub do chaincode. Prova que o que a API assina/envia é aceito pelas validações reais
// (formato dos comandos, dupla prova de rotação, janela temporal, sequência de chaves, códigos CC_*).
'use strict';

const { Armazenamento } = require('../../wallet/src/armazenamento');
const { RepositorioSessoes } = require('../../wallet/src/sessoes');
const { ServicoWallet } = require('../../wallet/src/servico');
const { criarServidorWallet } = require('../../wallet/src/servidor');
const { ledgerComChaincode, iniciarServidor, TOKEN_DE_TESTE } = require('../../gateway/suporte-teste/suporte');
const { harness } = require('../../gateway/suporte-teste/suporte');
const { criarClienteDaWallet } = require('../src/infra/clienteDaWallet');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { iniciarApi, SENHA_ADMIN, SCRYPT_RAPIDO, INSTANTE_INICIAL } = require('./falsos');
const { montarCredencialDePermissao } = require('../src/domain/comandosDid');

const TOKEN_DA_WALLET = 'w'.repeat(40);
const DID_ADMIN = 'did:legal:admin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

/** O administrador também precisa de VC de permissão (RN17) para aprovar a destinação: emitida no ledger e projetada no banco. */
async function emitirCredencialDoAdmin({ carteira, ledger, api, relogio }) {
  const { handle } = await carteira.abrirSessao({ did: DID_ADMIN, senha: SENHA_ADMIN });
  const { credencial, emitidaEm, validaAte } = montarCredencialDePermissao(
    { emissorDid: DID_ADMIN, titularDid: DID_ADMIN, perfilCodigo: 'ADMIN' }, { agora: () => new Date(relogio.agora) },
  );
  await ledger.submeter('EmitirCredencialPermissaoV2', JSON.stringify(await carteira.assinarCredencial(handle, credencial)));
  await api.repositorio.inserirCredencialDePermissao({
    identificador: credencial.id, titularId: api.admin.id, emissorId: api.admin.id, emitidaEm, validaAte,
  });
  await carteira.encerrarSessao(handle);
}

async function iniciarPilhaReal(opcoes = {}) {
  const relogio = { agora: INSTANTE_INICIAL };
  const armazenamento = new Armazenamento(':memory:');
  const sessoes = new RepositorioSessoes({ agora: () => relogio.agora });
  const servico = new ServicoWallet({ armazenamento, sessoes, agora: () => relogio.agora, parametrosScrypt: SCRYPT_RAPIDO });
  const servidorWallet = criarServidorWallet({ servico, serviceToken: TOKEN_DA_WALLET });
  await new Promise((resolver) => servidorWallet.listen(0, '127.0.0.1', resolver));
  const carteira = criarClienteDaWallet({ url: `http://127.0.0.1:${servidorWallet.address().port}`, token: TOKEN_DA_WALLET });

  const ledger = ledgerComChaincode(harness.contexto('Org1MSP', new Date(relogio.agora).toISOString()));
  if (opcoes.ledger) opcoes.ledger(ledger);
  const servidorGateway = await iniciarServidor(ledger);
  const gateway = criarClienteDoGateway({ url: servidorGateway.base, token: TOKEN_DE_TESTE });

  const identidade = await carteira.criarIdentidade({ did: DID_ADMIN, senha: SENHA_ADMIN, tipoChave: 'admin' });
  await ledger.submeter('BootstrapAdminDid', DID_ADMIN, identidade.keyId, identidade.publicKeyMultibase);

  const api = await iniciarApi({
    carteira, gateway, relogio, admin: { did: DID_ADMIN, keyId: identidade.keyId, publicKeyMultibase: identidade.publicKeyMultibase },
    limiteDeAnexoBytes: opcoes.limiteDeAnexoBytes, projecaoFalha: opcoes.projecaoFalha,
  });
  await emitirCredencialDoAdmin({ carteira, ledger, api, relogio });
  return {
    ...api, ledger, armazenamento, servicoDaWallet: servico,
    /** O relógio do ledger acompanha o da API (o chaincode só conhece o horário do stub). */
    avancar: (ms) => {
      api.avancar(ms);
      ledger.ctx.definirHorario(new Date(relogio.agora).toISOString());
    },
    fechar: async () => {
      await api.fechar();
      await servidorGateway.fechar();
      await new Promise((resolver) => servidorWallet.close(resolver));
      armazenamento.fechar();
    },
  };
}

module.exports = { iniciarPilhaReal, DID_ADMIN, SENHA_ADMIN };
