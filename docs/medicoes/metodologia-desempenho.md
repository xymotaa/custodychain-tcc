# Metodologia de medição de desempenho (Hyperledger Caliper)

Autoria: Lucas Barros Mota (2026). Este documento descreve o procedimento e o significado dos números. **Ele não contém
resultados**: todo número do artigo deve vir dos arquivos `caliper-*.json/csv` gerados por `backend/benchmark` na VPS, e
nunca de estimativa. A tabela de ambiente da seção 9 é preenchida a partir desses arquivos.

## 1. Objetivo

Caracterizar o desempenho do chaincode `custodychain` (Hyperledger Fabric 3.1.5) em três eixos: latência (laço fechado),
vazão (carga aberta) e conflitos de versão (MVCC) sob contenção, mais o crescimento do ledger. Decisão do grupo de 24/11/2026 (via Rodrigo Oscar): executar os testes quantitativos de latência; a vazão e a contenção MVCC
foram acrescentadas a esta ferramenta (a contenção com aprovação do coorientador) e a contenção é a **última na ordem de
corte**: se o tempo apertar, ela é a primeira a sair.

## 2. Desenho

- **Alvo.** O Caliper chama o chaincode DIRETO (`RegistrarOperacaoAssinadaV1` para escrita, `LerAtivo` para leitura) pelo
  conector `peer-gateway` (Caliper 0.7.1, fabric-gateway 1.7.1), contra o peer da Org1.
- **Canal próprio.** Tudo ocorre em `benchchannel` (nome `^bench[a-z0-9-]*$`, nunca `mychannel`), com o mesmo pacote do
  chaincode (`./custody.sh bench-preparar`). Identidades sintéticas e descartáveis (administrador, coletor e central) existem
  só nesse canal. O canal de produção/demonstração não é tocado; sua altura é lida antes e depois como prova de não
  interferência.
- **Operações.** Escrita: `COLETA_REGISTRAR` de um ativo novo por transação (assetRef e hash únicos). Leitura: `LerAtivo` de
  um ativo semeado no preparo. Cada worker monta e assina cada operação na hora (UUID, nonce e janela atuais), com os mesmos
  builders da API (`envelopeAssinado.js`, `comandosDid.js`, `shared/ed25519.cjs`).
- **Rede.** Máquina única; ordenação Raft de 1 nó (SmartBFT: não); `BatchTimeout` 2 s e `MaxMessageCount` 10 (configuração do
  `configtx.yaml` da rede do repositório; os valores efetivos são lidos e registrados em cada execução).

## 3. O que NÃO é medido

Assinatura e montagem da operação (feitas antes de o Caliper marcar o início); a API de aplicação; o HTTPS do gateway; a
wallet (derivação de chave por senha e assinatura custodial); o MySQL e a outbox; o polling do frontend. A latência medida é
a do chaincode via Fabric (proposta, endosso, ordenação, validação e commit), **não** a latência percebida pelo usuário
final do sistema.

## 4. Rodadas

| Execução | Workers | Rodada | Tipo de carga | Medida |
| --- | ---: | --- | --- | --- |
| smoke | 1 | smoke-escrita, smoke-leitura | fixed-load 1, 5 tx cada | só verifica a cadeia; não é medição |
| latencia | 1 | aquecimento | fixed-rate 5 tps, 30 s | descartada |
| | | latencia-escrita | fixed-load 1 (laço fechado), 300 tx | latência de escrita |
| | | latencia-leitura | fixed-load 1, 300 tx | latência de leitura |
| vazao | 4 | aquecimento | fixed-rate 20 tps, 30 s | descartada |
| | | vazao-escrita-{10,25,50,100} | fixed-rate (tps total), 60 s cada | vazão e latência sob carga |
| | | vazao-leitura-{50,200} | fixed-rate, 60 s cada | vazão e latência de leitura |
| contencao | 4 | contencao-remessa | fixed-rate 8 tps, 200 tx (50 ativos x 4 workers) | conflitos MVCC |

Cada execução (`npm run medir`, `npm run contencao`) é repetida **3 vezes de forma independente** e consolidada pela
mediana, com mínimo e máximo entre as execuções.

## 5. Significado de cada número (por rodada, aquecimento excluído)

- **n**: transações com sucesso (entram nas estatísticas de latência). **Falhas**: transações que o Caliper registrou como
  falhas; ficam FORA da latência.
- **Latência (ms)**: do início da proposta (`time_create` do Caliper, logo antes do endosso) até o status final do commit
  (escrita) ou a resposta (leitura). Mediana, média, desvio-padrão amostral (n - 1), p95 e p99 (posto mais próximo, sempre um
  valor observado), mínimo e máximo, calculados com `backend/api/scripts/estatisticas.js`.
- **Vazão (tps)**: sucessos / (maior instante final - menor instante de criação das transações da rodada), em segundos. Na
  rodada com carga fixa em laço fechado é o inverso da latência média; nas rodadas de carga aberta mostra até onde o sistema
  acompanha a taxa pedida.
- **Bytes por transação e por bloco**: tamanho do envelope da transação e do bloco protobuf serializado, lidos do
  `benchchannel` (qscc `GetBlockByNumber`). É o crescimento do ledger em blocos; não inclui o banco de estado do peer.
- **Códigos de validação**: contagem de `VALID`, `MVCC_READ_CONFLICT` etc. das transações da rodada, cruzando os `txId`
  medidos pelo Caliper com os códigos gravados nos blocos. `NAO_CHEGOU_AO_BLOCO` indica falha antes do commit.
- **Execução INCOMPLETA**: Caliper com código de saída diferente de zero, execução sem registro de fim, rodada ausente ou com
  número de transações diferente do configurado. Fica marcada e fora da consolidação. A contagem do JSONL é conferida com a
  tabela de resumo do Caliper; divergência ou tabela ilegível vira aviso (a execução não falha por isso).

## 6. Contenção MVCC: definição

Na rodada `contencao-remessa`, 4 workers disparam `REMESSA_CRIAR` sobre os MESMOS 50 ativos, quase ao mesmo tempo (o k-ésimo
disparo de cada worker mira o ativo k). Os ativos são semeados com `COLETA_REGISTRAR` **antes** da medição (a rodada só grava
depois de todos existirem). Para cada ativo, uma transação vence; as outras falham de dois modos distintos:

1. **`MVCC_READ_CONFLICT`**: a transação foi endossada com a versão antiga do ativo e ordenada depois da vencedora. Ela chega
   ao bloco e é marcada inválida. É contada **dos blocos**, não do Caliper.
2. **Erro de domínio no endosso**: o chaincode já viu o ativo em `EmTransporte` e recusa a transição (`CC_TRANSICAO_INVALIDA`).
   A transação nunca chega a um bloco (`NAO_CHEGOU_AO_BLOCO` na análise). O Caliper não expõe o código do erro, então a
   classificação é por ausência no bloco.

Verificação de coerência: o número de `VALID` da rodada deve ser igual ao número de ativos (um vencedor por ativo); a análise
avisa se não for. A proporção entre os dois modos de falha depende do tempo de endosso e do `BatchTimeout`; ela descreve o
comportamento sob esta configuração, não uma taxa geral de conflito do sistema.

## 7. Procedimento

Ver `backend/benchmark/README.md` (passo a passo na VPS). Resumo: `fabric-up`, `bench-preparar`, `npm ci`, `npm test`,
`npm run preparar`, `npm run smoke` (confere e resolve a dúvida do Node), 3 x `npm run medir`, 3 x `npm run contencao`,
`npm run analisar -- --consolidar`. A VPS deve ficar sem outras cargas durante as execuções; as execuções devem ser
independentes (não reutilizar a mesma sessão de aquecimento).

## 8. Ameaças à validade

1. **Máquina única.** Peers, orderer, Caliper e workers dividem CPU, memória e disco; a rede é loopback e não tem latência
   real entre nós.
2. **VPS compartilhada.** Vizinhos ruidosos e variação de desempenho do hospedeiro afetam as repetições.
3. **Ambientes nunca misturados.** Números da VPS e da máquina local não são comparáveis nem consolidáveis (a consolidação
   recusa ambientes diferentes).
4. **Versão do Node.** O desenvolvimento usa Node 24 e o Caliper 0.7.1 declara Node >= 22; a versão usada em cada execução é
   registrada e Node 22 e 24 não devem ser misturados.
5. **Só 3 repetições.** Mediana de 3 execuções com mínimo e máximo; não há intervalo de confiança nem teste de hipótese.
6. **Zero MVCC nas rodadas normais é propriedade do desenho** (cada coleta toca só chaves próprias, sem contador global),
   **não evidência de robustez**. O MVCC só aparece na rodada de contenção, construída para provocá-lo.
7. **Assinatura e montagem fora da medição.** A latência exclui o custo de assinar no worker; a latência de ponta a ponta do
   sistema é maior.
8. **Camadas ignoradas.** API, HTTPS do gateway, wallet, MySQL e outbox não participam; o resultado é do chaincode e da rede
   Fabric, não do sistema completo.
9. **Orderer Raft de 1 nó.** Sem custo de consenso entre vários orderers; não se extrapola para uma rede multi-organização.
10. **Parâmetros de bloco fixos.** `BatchTimeout` 2 s e `MaxMessageCount` 10 dominam a latência de escrita com poucas
    transações em voo (o lote nunca enche e fecha por tempo); outros valores mudam os resultados.
11. **Ledger inicialmente pequeno.** O canal começa praticamente vazio; o efeito de um estado grande ou de um ativo com
    histórico longo na leitura e no endosso não é medido.
12. **Carga sintética limitada.** Uma operação de escrita (`COLETA_REGISTRAR`), uma de leitura e uma de contenção; o mix real
    do sistema (remessas, perícia, destinação) não é reproduzido, e o payload tem tamanho fixo.
13. **Medição no worker.** Tempos de `Date.now()` em milissegundos no processo do Caliper; o laço "fechado" do `fixed-load` é
    uma aproximação; aquecimento de 30 s pode não estabilizar totalmente caches e o contêiner do chaincode.

## 9. Ambiente (preencher a partir de `caliper-*.json`; não inventar)

| Item | Valor |
| --- | --- |
| Data das execuções | |
| Provedor / tipo da VPS | |
| vCPU | |
| Memória (GiB) | |
| Disco (tipo e tamanho) | |
| Sistema operacional e kernel | |
| Docker | |
| Hyperledger Fabric / fabric-ca | |
| Hyperledger Caliper | |
| Node.js | |
| fabric-gateway / grpc-js | |
| Chaincode e versão no benchchannel | |
| Ordenação (Raft, nós; SmartBFT) | |
| BatchTimeout / MaxMessageCount | |
| Outros contêineres em execução | |
| Commit do repositório | |
| Carimbos das 3 execuções (medir) | |
| Carimbos das 3 execuções (contencao) | |
