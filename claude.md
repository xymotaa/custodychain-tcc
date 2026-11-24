# CustodyChain: contexto do projeto

Resumo para quem abre este repositório (pessoa ou sessão do Claude Code). Estado em **12/11/2026** (seção "Estado atual e próximos passos" logo abaixo).
Responda sempre em português do Brasil. Identificadores, comandos e nomes de arquivos ficam no idioma original.

## O que é
Artigo de **Lucas Barros Mota** (Unifesspa, FACSI) cujo artefato é um **produto de software**: sistema de **cadeia de custódia de evidências com blockchain** (Hyperledger Fabric), cobrindo as dez etapas do art. 158-B do CPP e a Central de Custódia do art. 158-E. Exige software, documentação técnica, demonstração funcional e registro no INPI.

A especificação normativa original é o **documento técnico v3.0 (23/09/2026)**; a versão atual é a **v4.0 (08/11/2026)**, em LaTeX do Overleaf, em `docs/documentação versão 4.md` (comparativo em `docs/comparativo versão 3 para 4.md`), um PDF que **não está neste repositório** (BaF_CoC_doc_tecnica_overleaf-1.pdf). Ele define 58 requisitos funcionais (RF), 20 não funcionais (RNF), 21 regras de negócio (RN), 16 entidades, 11 telas (T-01 a T-11) e 18 decisões (D-01 a D-18). Este código **diverge dele em pontos deliberados** (ver "Desvios do documento").

## Estado atual e próximos passos (12/11/2026)
- **Objetivo geral:** entregar um **artigo** (não TCC) cujo artefato é este sistema de cadeia de custódia com Hyperledger Fabric. Entregas: documentação técnica, demonstração funcional e registro no INPI. Alicerce: tese do Loffi (citar sempre). Escopo congela em 20/11/2026; sistema pronto até 30/11/2026.
- **Novo prazo (reunião de 10/11/2026, elogiada pelo orientador):** terminar até **25/11/2026**, com revisão do design, qualidade, **desempenho** (a ferramenta de medição deixa de ser opcional) e **aceitação técnica** (tema citado pelo professor; ainda sem definição de método). Isto substitui o congelamento de 20/11 e o prazo de 30/11.
- **Terminologia (feedback de um dev que leu a documentação):** usar **"Cadeia de Custódia de Vestígios"** (termo do CPP, art. 158-A), não "evidências", no título, na documentação e no artigo. Ele também perguntou se o ator principal é a polícia científica: resposta é que não, o sistema serve a coletor, central, perito, externo e admin; a polícia científica entra como coletor e perito.
- **Plano até 25/11 (a fazer):** o usuário quer um plano para fechar o projeto até 25/11/2026. Ainda **não foi feito**; na próxima sessão, rodar o fluxo `architecture` → SPEC + PLAN → aprovação do usuário antes de implementar. Itens a cobrir: (1) ferramenta de medição de desempenho (latência, vazão, conflitos de versão, taxa de detecção, crescimento do ledger); (2) método de aceitação técnica, citado pelo professor; (3) validações ao vivo pendentes (adulteração, resiliência, destinação/Arquivo, PDF); (4) revisão de design e qualidade; (5) troca de "evidências" por "vestígios" na documentação e no artigo; (6) decisões abertas (norma do artigo, desvios, D-12) e compilar a v4 no Overleaf.
- **Código:** completo no escopo do MVP (Fatias 1 a 7), frontend aprovado pelo usuário, sem alterações de design pendentes. Rede Fabric 3.1.5 recriada e validada ao vivo em 08/11.
- **Documentação:** a v4.0 foi gerada a partir da v3 (decisões D-19 a D-27, 51 RF no MVP, 15 riscos) e foi conferida contra o código em 08/11 (11 operações, 16 rotas `/v2`, migrations 001 a 008). **Não foi compilada** (compilar no Overleaf). O usuário vai enviá-la a uma pessoa para leitura e só depois parte para o artigo.
- **Decisões abertas do usuário:** norma aplicável ao artigo (capa e D-18, hoje "a confirmar"), aprovação formal dos desvios em relação à v3 e confirmação da descrição de D-12.
- **Validações ao vivo pendentes:** simulação de adulteração (`./custody.sh simular-adulteracao RE-2026-0009`, exige o usuário digitar o RE; depois conferir no Verificador e restaurar), resiliência (derrubar o gateway no meio de um cadastro; a outbox deve concluir), destinação e Arquivo no ledger real, impressão em PDF. A **ferramenta de medição** (latência, vazão etc.) foi adiada pelo usuário.
- **Proposta futura, só documentada:** armazenamento de provas em nuvem (`docs/proposta-armazenamento-em-nuvem.md`); não implementar sem pedido.
- **Git:** os arquivos `docs/documentação versão 3.md`, `versão 4.md` e `comparativo versão 3 para 4.md` ainda **não estão versionados**; o usuário decide quando commitar.
- **Como subir:** `./custody.sh up` (precisa da rede Fabric de pé; se os contêineres só estiverem parados, `docker start` por nome: ca_orderer ca_org1 ca_org2 orderer.example.com peer0.org1.example.com peer0.org2.example.com) e, em `frontend/`, `VITE_DATA_MODE=api npm run dev`. Em terminal fish, use `bash` para comandos com `read -rsp`. Senhas o usuário digita; nunca pedir nem imprimir.
- **Preferências do usuário:** respostas diretas em português; para tarefas de documentação, fazer sem executar subagentes; o que for só "documentar" não vira código.

## Origem e atribuição
- É um repositório **independente** (não é fork), criado a partir do clone de `leandroloffi/CustodyChain` (tese de doutorado de Leandro Loffi, UFSC, 2025).
- O Loffi autorizou **cópia e alteração em 23/09/2026**, com a **única condição de citar o trabalho**. Ele registrou que o repositório público **não integra o resultado do doutorado dele**.
- Manter sempre: `NOTICE`, a seção "Origem e atribuição" do `README.md`, os cabeçalhos de atribuição nos arquivos e a **tag `upstream-loffi-2024`** (commit `8f522ab`, último do Loffi). Não fazer squash do histórico.
- Cabeçalhos: `Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026)` em arquivos derivados, `Autoria: Lucas Barros Mota (2026)` nos novos.
- Remotes: `origin` = `github.com/xymotaa/custodychain-tcc` (**privado**); `upstream` = repositório do Loffi (só leitura, push desativado). O fork antigo `xymotaa/CustodyChain` continua público e intocado.

## Estado do código
O repositório tem **backend completo no código** (Fatias 1 a 6, ver `docs/fatia-1..6`) e o frontend nos dois modos. **A suíte automatizada passa, mas nada das Fatias 4, 5 e 6 foi validado ao vivo** (Fabric, wallet, gateway e MySQL reais): isso fica para uma sessão com o usuário presente (reset F0b, upgrade do chaincode, e2e).

**Frontend** (`frontend/`, Svelte 5.x + Vite 5 + Tailwind 3, sem SvelteKit; `VITE_DATA_MODE=mock|api`):
- Telas: T-01 Login, T-02 Painel, T-03 Cadastro de vestígio (com local e data/hora da coleta), T-04 Recebimento, T-05 Movimentações, T-06 Arquivo, T-07 Destinação, **T-08 Relatórios** (relatório por processo e comprovante por vestígio; PDF pela impressão do navegador), **T-09 Perícia** (iniciar, laudo e nova versão, reselar, devolver), T-10 Usuários, T-11 Verificador (inclui "Conferir arquivo"; a T-11 só mantém "Armazenar" como ação de custódia).
- Modo mock: dados simulados em `localStorage`, tudo com o selo "Simulado", 5 usuários de seed (`admin`, `central`, `coletor`, `perito`, `externo`), senha de demonstração `demo2026`. Use "Reiniciar demonstração" depois de mudanças de semente. Modo api: `httpAdapter.js` real (202 escondido pelo polling de `GET /api/operacoes/:id`).
- Camada de dados: `frontend/src/lib/data/` (contrato em `index.js`, incl. `listarLaudos`, `relatorioDoProcesso`, `comprovanteDoVestigio`; a composição dos relatórios é `relatorios.js`, comum aos dois modos). As telas falam só com `lib/data`. Domínio puro: `lib/domain/estados.js` (9 estados, D2, S1) e `vestigio.js`; hash SHA-256 via WebCrypto com JSON canônico. Testes `node:test` (121 no frontend).
- Regras no mock e na API: RN16, RN19, RN21 + S1, nada é apagado ou editado (RN03/RNF11), D3 em duas etapas, lacre rompido ao iniciar a perícia (R1).

**Backend** (`backend/`): `wallet` (chaves Ed25519 cifradas pela senha; nunca exporta), `gateway` (Express em HTTPS, 14+ rotas do contrato, recibo `txId`/bloco), `chaincode-custodychain` (DID/VC, operação assinada genérica com política de domínio por operação, ASSET + índice AOP com `txId`), `api` (Express, MySQL 8.4, outbox com N laços, verificador contra o ledger, trilha de auditoria encadeada), `verificador-externo` (CLI que confia só no ledger, via peer da Org2), `shared` (c14n e Ed25519), `contracts` (códigos de erro, operações, vetores de hash). Migrations 001 a 008 (nenhuma editada; **005 a 008 ainda não aplicadas no banco real**). `backend/chaincode/` (`basic`, Loffi) e `backend/network/` seguem como herança; **não usar `TransferAsset` / `/transferAsset`** (`new Date()` não determinístico).
- Testes: shared 15, wallet 28, gateway 27, chaincode 98, verificador-externo 15, api 244 (suíte padrão; `CCTCC_TEST_DB=1` e `e2e:*` escrevem no MySQL/ledger reais e **não** foram rodados nesta fatia).

## Decisões já tomadas pelo usuário (não reabrir)
- Frontend em **Svelte 5, sem .NET** (o design do projeto anterior em ASP.NET foi considerado ruim). Não é SvelteKit.
- **Login e senha simples**; ao entrar, a pessoa cai direto no painel do seu perfil. **Sem criação de DID e sem código de pareamento visíveis ao usuário.**
- Identidade por trás, opção **b2**: DID/credenciais verificáveis e chaves Ed25519 existem só no backend (wallet), com a chave do usuário cifrada por uma chave derivada da **senha de login** (scrypt), destravada só durante a sessão.
- **Só o administrador emite credencial de permissão** (RN07).
- Visual: **minimalista, estilo ERP padrão**. Barra superior clara, conteúdo em largura total (alinhado ao botão Sair), tabelas só com linhas horizontais, sem sombras.
- Prazos: **demo em 06/11/2026** (frontend em modo simulado) e **sistema pronto até 30/11/2026**, com janela de testes dentro de novembro.

## Arquitetura-alvo (aprovada)
```
Svelte 5 (SPA) → API de aplicação (Node/Express, MySQL 8.4 em contêiner)
                   ├─ Wallet (Node + SQLite): chaves, assina; nunca exporta
                   └─ Gateway (Node, 14 rotas do contrato do Loffi, TLS) → Fabric (chaincode custodychain)
```
- Modelo híbrido (D-09): no ledger só hashes, identificadores, DIDs e credenciais (RN15/RNF17); estado operacional e dados pessoais no MySQL; binários em volume por sha256.
- Chaincode novo `custodychain` (ao lado do `basic`): `RegisterDID` (a chave é gerada na wallet, **nunca no chaincode**), `ActivateDID`, `ResolveDID`, credenciais de permissão e de CoC, `VerifyCredential`, históricos. Sem `Date`/aleatoriedade (usar `getTxTimestamp`); serialização determinística; nenhuma função apaga estado.
- Fila assíncrona por **outbox** no MySQL, com idempotência por `(entidade_origem, registro_origem_id, evento)`. RN03 por GRANT sem DELETE e triggers. Trilha de auditoria encadeada por hash (RN14).
- Plano: Incremento 0 (demo, **feito**) → 1 (07 a 11/11: chaincode de identidade, wallet, login real, CoC assinada) → 2 (11 a 14/11: outbox, gateway completo, sai o mock) → 3 (14 a 18/11: ciclo de custódia T-03 a T-06, T-09, T-11) → 4 (18 a 20/11: T-07, T-08, T-10, `./custody.sh up`, Fabric com versões fixadas). **Congelamento de escopo em 20/11**; testes e medição de 21 a 27/11; documento e ensaio de 28 a 30/11.
- Cortes para evolução: fracionamento/unificação (RN18), relatório XML, alerta de prazo, recuperação de senha por e-mail (vira reset pelo admin), wallet do titular, identidade Fabric por usuário, multi-org, IPFS.
- Defaults adotados, salvo objeção: todo campo textual vai como hash; o número do lacre fica só no MySQL (D8: **sem `sealHash` no ledger**; a conferência vai como o booleano assinado `lacreConfere`, calculado pela API).

## Desvios do documento (precisam atualizar o PDF; política 14.2 exige aprovação)
**Fatias 4 a 6:** D2 (transferência também de Recebido/Periciado/CustodiaComprometida), S1 (custódia comprometida persiste), R1 (perícia rompe o lacre; reselagem `LACRE_RESSELAR`; sem `LACRE_ROMPER`), V1 (verificador externo CLI + pacote de verificação), txId (recibo do gateway e índice do ledger no lugar de `ASSET.criadoEmTx`), L1 (local e instante da coleta no `hashVestigio`), P1 (outbox concorrente). D-03 (ASP.NET MVC vira SPA Svelte + API Node), D-04 (MySQL mantido, SQL puro em vez de EF Core), D-08 (`HttpClient` vira `fetch`), RF01/T-01 (login por usuário e senha), RF02 e RNF04 (voltam: hash de senha e reset pelo admin), RF03/RF47 a RF50/T-10 (DID gerado internamente), RNF15 e RNF18 (não-repúdio "custodiado"; a chave nunca sai da wallet, mas a senha trafega da API para ela), Seção 4.5 (wallet custodial e invisível; a cifragem é AES-256-GCM, não "Ed25519"), Quadro 6 (`GenerateAndRegisterDID` vira `RegisterDID`), Quadros 5, 37 e 41, R-07. O custo para a defesa: o sistema deixa de ser SSI estrito e passa a ser identidade descentralizada **custodiada**.

## Fatias 5a e 6 (validadas ao vivo em 08/11/2026)
- **5a:** destinação final em duas etapas (D3, T-07), Arquivo (T-06), revogação de VC e reset de senha pelo admin (T-10), gateway só em HTTPS com CA local (`backend/certs/`), rate limit do login. Fora: 5b (rede Fabric neste repositório, versões fixas), alerta de prazo, backup (`./custody.sh backup` é stub).
- **6** (`docs/fatia-6-pericia-reselagem-relatorios-verificador.md`): L1 (local e instante da coleta no hash), S1, recibo `txId`/bloco, P1 (`OUTBOX_CONCORRENCIA`), `./custody.sh verificar-trilha`, T-09, R1 (iniciar a perícia rompe o lacre; `LACRE_RESSELAR`; `CC_LACRE_ROMPIDO`), T-08, V1 (`backend/verificador-externo`, `GET .../pacote-verificacao`). Cortados/não feitos: DP-9 backup, DP-12 e a ferramenta de medição (F8); DP-10 só documentado (lacre novo após cadastro falho).
- Ao vivo em 08/11/2026: `fabric-reset` -> `fabric-up` (Fabric 3.1.5) -> `deploy-cc` -> `up` (migrations 001 a 008) -> `seed` -> `CCTCC_TEST_DB=1` (297 de 299, 2 ignorados) -> `e2e:ciclo` (6 de 6). Também validados: roteiro pelas telas no modo api (sem erros nos logs), `verificar-trilha` no MySQL real (188 registros íntegros) e o verificador externo contra a Org2 (íntegro, alterado e ativo inexistente). `e2e:vestigios` também passou (5 de 5, 08/11). Falta a resiliência (gateway derrubado), a simulação de adulteração ao vivo, destinação/Arquivo no ledger real, a impressão em PDF e a ferramenta de medição.

## Pendências e riscos conhecidos
- **Perícia (D2 + R1):** a transferência parte também de Recebido, Periciado e CustodiaComprometida e a recusa volta ao `estadoAnterior`; o Perito devolve à Central, que arquiva (`policy.js`: `movimentar` inclui o Perito). Iniciar a perícia rompe o lacre (justificativa); o Perito reseala antes de devolver. Ver `docs/fatia-4-ciclo-custodia.md` e `docs/fatia-6-*.md`. Até a validação ao vivo, **na demo ao vivo não percorrer a perícia/reselagem sem ensaio prévio**.
- **Vestígios antigos:** os ancorados antes da L1/R1 (hash v1, sem local/instante, ledger sem `txId`) ficam Divergentes; o reset da F0b resolve.
- A tela de login ainda mostra a faixa "Ambiente de demonstração: dados simulados" (foi removida só do navbar). `docs/roteiro-demo.md` ainda cita essa faixa. Não houve conferência visual no navegador de T-08/T-09 nem da impressão em PDF (só build).
- **WebCrypto exige contexto seguro:** abrir sempre `http://localhost:5173`, não o IP da rede, senão o hash não funciona.
- `backend/bin/` tem ~280 MB de binários do Fabric versionados (herança do Loffi; o `peer` tem 57 MB). Possível limpeza futura com script de download.
- Registro no INPI (P-03) é caminho crítico. Licença do código próprio ainda indefinida.
- `frontend/.env.demo` foi criado com `VITE_DATA_MODE=mock` e a URL do gateway (conteúdo não verificado nesta sessão, pois a leitura de `.env*` é bloqueada).

## Ambiente local (CachyOS)
- Frontend: `cd frontend && npm run dev -- --host` → `http://localhost:5173`. `npm test` (121 testes), `npm run build`. **Se mexer em `tailwind.config.js` ou instalar dependência, reinicie o Vite** (ele não relê a configuração do Tailwind sozinho).
- Rede Fabric **deste repositório**, com versões fixas (`backend/network/versoes.env`: Fabric 3.1.5, fabric-ca 1.5.12; ver `docs/fatia-7-ambiente-fabric.md`). Sequência: `./custody.sh fabric-reset` (lista por nome exato e exige digitar CONFIRMO; só se houver rede antiga) -> `fabric-up` -> `deploy-cc` -> `up` (exige a rede de pé) -> `seed`. Também `status`, `verificar-trilha`, `stop`. `network.sh down` e `restart` estão desativados; o `createChannel` do network.sh não derruba mais nada. **Código pronto, nunca executado ao vivo** (nem `fabric-reset` nem `fabric-up`).
- **`./network.sh down` apagava imagens e contêineres `dev-peer*` do Docker inteiro** (filtro global) e já destruiu parte de um laboratório antigo do usuário; por isso está desativado aqui e o `fabric-reset` remove só por nome exato. Nesta máquina existem também contêineres de um lab anterior (`lab-*`, MySQL em 3307, IPFS em 5001/8899) e um Supabase: **não mexer neles**.
- Design: tokens de cor em `frontend/src/app.css` (`:root` e `.dark`), mapeados em `tailwind.config.js`. Cores só via token (nada de hex/rgb nos `.svelte`). Destaque azul-petróleo em `--primary`; fontes IBM Plex Sans e Mono empacotadas via `@fontsource` (funciona offline).

## Como trabalhar aqui
- O fluxo global do usuário (`~/.claude/CLAUDE.md`) manda orquestrar os agentes `architecture` → `code` → `review`, com **aprovação do usuário do SPEC + PLAN antes de implementar**. Tarefas triviais podem ser feitas direto.
- **Nunca** ler, imprimir ou sobrescrever `.env`, chaves ou segredos. Não criar commit nem push sem o usuário pedir (os commits até aqui foram feitos por ele).
- Nunca afirmar que build, teste ou verificação passou sem ter executado. Todo texto e dado simulado precisa ser rotulado como tal; a interface não pode sugerir integração com o ledger que não existe.
- Menor mudança correta; sem escopo extra. Qualquer coisa fora do documento é "extensão" e exige aprovação explícita antes de codificar.
