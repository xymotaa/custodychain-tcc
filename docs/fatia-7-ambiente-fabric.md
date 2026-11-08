# Fatia 7: ambiente Fabric reproduzível (F0b, DP-1 = 5b-2)

Autoria: Lucas Barros Mota (2026)

Estado: **código pronto; nada disto foi executado ao vivo.** Não foram rodados `fabric-reset`, `fabric-up`, `network.sh`, `deploy-cc` nem qualquer remoção de contêiner ou volume. Foram validados apenas: `bash -n`, a suíte `backend/api/test/custody-sh.test.js` (com `docker` falso no PATH), `docker compose config` com as variáveis de versão, `docker manifest inspect` e `docker pull` das tags.

## O que mudou
A rede Fabric passa a nascer **deste repositório** (`backend/network`), com imagens de versão fixa (RNF19), em vez de `hyperledger/*:latest` (a rede antiga rodava peer v3.1.5 e vivia em outro diretório, que não é mais usado).

| Item | Valor |
|---|---|
| Fonte única das versões | `backend/network/versoes.env` (lida por `network.sh`, pelos compose e por `custody.sh`) |
| `hyperledger/fabric-peer` e `fabric-orderer` | `3.1.5` (os binários de `backend/bin` seguem em 2.5.9 e o chaincode usa `fabric-shim ~2.5`; o `network.sh` só avisa da diferença) |
| `hyperledger/fabric-ca` | `1.5.12` (igual ao `fabric-ca-client` de `backend/bin`) |
| Digests (índice multiarquitetura, 2026-11-08) | peer `sha256:e07c735b...a82c`, orderer `sha256:dcb4c042...3d5`, ca `sha256:67f49405...6369` (completos em `versoes.env`) |

Os compose usam `${FABRIC_VERSION:?}` e `${FABRIC_CA_VERSION:?}`: sem `versoes.env` carregado, falham em vez de cair em `:latest`. `addOrg3/` e `prometheus-grafana/` (não usados) continuam com `:latest`; o perfil BFT (`-bft`) herdou as variáveis, mas BFT exige orderer 3.x e **não é suportado** com 2.5.

## Comandos
| Comando | O que faz |
|---|---|
| `./custody.sh fabric-reset` | Lista o que existe e será removido; só remove depois de digitar `CONFIRMO` num terminal. Sem terminal ou sem a palavra, aborta sem remover nada. |
| `./custody.sh fabric-up` | Baixa as imagens fixadas (`docker pull`), roda `network.sh up -ca` e `network.sh createChannel` (CAs, 2 orgs, orderer, canal `mychannel`). **Recusa** se existir qualquer contêiner `peer0.org1/2.example.com`, `orderer.example.com`, `ca_org1`, `ca_org2`, `ca_orderer` ou `dev-peer*`, volume `compose_*` da rede ou artefato gerado. |
| `./custody.sh up` | Como antes, mas **exige** orderer e os dois peers em execução e o material criptográfico; senão aborta indicando a sequência. Nunca sobe a rede sozinho. |
| `./custody.sh status` | Passou a listar a imagem em uso por cada contêiner Fabric. |

Sequência: `fabric-reset` (confirmado) -> `fabric-up` -> `deploy-cc` -> `up` -> `seed`. Se os serviços Node estiverem no ar, `./custody.sh stop` antes do reset. Depois do reset, o ledger zera: DIDs, VCs e vestígios precisam ser recriados (`seed` e cadastro), e o MySQL/wallet antigos deixam de bater com o ledger; trate-os à parte (o reset **não** mexe neles).

## O que o `fabric-reset` remove (lista fechada, só o que existir)
- Contêineres: `peer0.org1.example.com`, `peer0.org2.example.com`, `orderer.example.com`, `ca_org1`, `ca_org2`, `ca_orderer` e os que casam com `^dev-peer0\.org[12]\.example\.com-(custodychain|basic)_1\.0-[0-9a-f-]+$`.
- Volumes: `compose_orderer.example.com`, `compose_peer0.org1.example.com`, `compose_peer0.org2.example.com`.
- Em `backend/network`, os filhos diretos de `organizations/ordererOrganizations`, `organizations/peerOrganizations`, `organizations/fabric-ca/{org1,org2,ordererOrg}` e `channel-artifacts`, e o `log.txt`, **somente** se `git check-ignore` confirmar que são ignorados e `git ls-files` que não são versionados. Arquivos criados como root pelas CAs são apagados por um contêiner `alpine:3.20` efêmero que monta apenas `backend/network`.

Não remove: imagens (inclusive as `dev-peer*`), a rede Docker `fabric_test`, `wallet.db`, o volume do MySQL e nada de outros projetos (Supabase, frutou-api, `custodychain_lab_*`, `custodychain-v062-*`, `baf-coc-custodychain_*`). Um contêiner `dev-peer*` fora do padrão acima não é removido e faz o `fabric-up` recusar; trate-o à mão.

## Por que o `createChannel` do network.sh não é perigoso aqui
`network.sh createChannel` chamava `networkDown` (filtros globais `dev-peer*` e `image rm` da máquina inteira) quando via 4 ou mais contêineres `hyperledger/` sem `organizations/peerOrganizations`. Mudanças em `backend/network/network.sh`: essa ramificação agora é um erro (`fatalln`), e os modos `down` e `restart` recusam rodar. O `fabric-up` ainda faz `up` e `createChannel` em dois passos, de modo que o `createChannel` sempre encontra `peerOrganizations` e segue direto para `scripts/createChannel.sh`. O `checkPrereqs` do network.sh passou a comparar com as imagens fixadas.

## Avisos
- **Por que 3.1.5 e não 2.5.9:** a primeira tentativa com peer/orderer 2.5.9 subiu a rede e o canal, mas o `deploy-cc` falhou no peer (`Error building image: write unix @->/run/docker.sock: write: broken pipe`) com Docker 29.9.3. A rede anterior, com peer 3.1.5, construía o chaincode nesta máquina. A causa exata não foi confirmada (sem acesso aos logs do daemon); a troca para 3.1.5 é a combinação que já havia funcionado.
- O peer constrói o chaincode Node com `hyperledger/fabric-nodeenv:3.1` (tag móvel; não existe tag de patch publicada). O `deploy-cc` precisa dessa imagem (já presente nesta máquina) ou de rede para baixá-la.
- `network.sh up -ca` espera `organizations/fabric-ca/org1/tls-cert.pem` num laço sem limite: se a CA não subir, o comando fica preso (interrompa e investigue `docker logs ca_org1`).
- Imagens `dev-peer*` antigas (do chaincode, na rede v3) ficam na máquina; o peer pode reaproveitar imagem de mesmo nome (comportamento não verificado). Se o `deploy-cc` falhar ao subir o chaincode, remova **à mão** a imagem `dev-peer0.org*.example.com-custodychain*` específica.
- Vestígios ancorados antes da L1/R1 ficam Divergentes; o reset da F0b resolve (ver `fatia-6`).

- **Pastas marcadoras (corrigido):** o `network.sh up` só gera o material criptográfico se `organizations/peerOrganizations` não existir. A primeira versão do `fabric-reset` removia o conteúdo mas deixava a pasta vazia, então o `fabric-up` pulava a geração, o Docker criava pastas vazias como root e peers e orderer caíam sem `msp`. Agora o `fabric-reset` remove essas duas pastas quando ficam vazias (`rmdir`, que nunca apaga conteúdo) e o `fabric-up` recusa se `peerOrganizations` ainda existir.

## Validação ao vivo (08/11/2026)
Executado de verdade nesta máquina (Docker 29.9.3), com o usuário confirmando o reset:
- `./custody.sh fabric-reset` (duas vezes: a rede antiga e a tentativa com 2.5.9; a primeira versão do reset deixava `peerOrganizations` vazia, bug corrigido acima) e `./custody.sh fabric-up` com peer/orderer 3.1.5 e fabric-ca 1.5.12: canal `mychannel` com as duas organizações e as anchor peers.
- `./custody.sh deploy-cc`: `custodychain` 1.0-5c03e8adf192, sequência 1, aprovado por Org1MSP e Org2MSP (build do chaincode com `fabric-nodeenv:3.1`).
- `./custody.sh up` (MySQL recriado, migrations 001 a 008, wallet, gateway HTTPS, API) e `./custody.sh seed`; `status` com Outbox PENDENTE=0 FALHA=0.
- TLS do gateway: com a CA local responde `conectado`; HTTP puro falha (curl 52); HTTPS sem a CA falha (curl 60).
- `CCTCC_TEST_DB=1 node --test` na API: 299 testes, 297 passam, 0 falham, 2 ignorados.
- `npm run e2e:ciclo`: 6 de 6 (ver `docs/fatia-6-*.md`).

**Ainda não validado ao vivo:** a tentativa com peer 2.5.9 falhou no build do chaincode (`broken pipe` no socket do Docker 29) e a causa exata não foi confirmada; o `fabric-nodeenv:3.1` é tag móvel; o laço de espera da CA em `network.sh up -ca` não tem limite.
