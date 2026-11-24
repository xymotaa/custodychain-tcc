# Comparativo: documentação técnica v3.0 → v4.0

Autoria: Lucas Barros Mota (2026)

Arquivos comparados: `docs/documentação versão 3.md` (v3.0, 23/09/2026) e `docs/documentação versão 4.md` (v4.0, 08/11/2026). Ambos em LaTeX, no formato do Overleaf. A v3 não foi alterada.

## Resumo

A v3 descrevia um sistema ASP.NET Core MVC com credenciais DID em cada etapa. A v4 descreve o sistema como foi implementado: SPA Svelte, API Node.js, identidade custodiada com login e senha, operações assinadas de esquema fechado no *chaincode* `custodychain`, *outbox* idempotente, perícia com reselagem, verificador externo e rede Fabric 3.1.5 fixada. A v4 também registra, em um quadro próprio, o que foi **validado ao vivo em 08/11/2026** e o que **não foi medido**.

| Medida | v3 | v4 |
|---|---|---|
| Linhas do arquivo | 1.968 | 2.108 |
| Linhas acrescentadas / removidas (por seção) | | +475 / −335 |
| Decisões (D-xx) | 18 | 27 (D-19 a D-27 novas; D-01 a D-18 mantidas, com 10 reescritas: D-01 a D-05, D-07, D-08, D-10, D-15 e D-18) |
| Requisitos funcionais | 58 (56 no MVP) | 58 (**51** no MVP) |
| Requisitos não funcionais | 20 (RNF04 fora do MVP) | 20 (RNF07 fora do MVP) |
| Regras de negócio | 21 | 21 (3 reescritas) |
| Riscos | 10 | 15 (R-11 a R-15 novos) |
| Casos de teste | 18 (todos com situação do projeto antigo) | 18 (situação reavaliada para o sistema atual) |

Seções novas: **Histórico de versões** e **Situação de validação**. Nenhuma seção foi removida.

## Seções mais alteradas

| Seção | Linhas v3 → v4 | Acréscimos / remoções | O que mudou |
|---|---|---|---|
| Componentes a implementar | 144 → 161 | +63 / −46 | Tabela de funções do *chaincode*, *gateway*, *wallet* e origem dos componentes |
| Modelo de dados | 528 → 518 | +64 / −74 | `INTERVENIENTE` e `REGISTRO_LEDGER` reescritos, `OPERACAO_AMOSTRA` removida, `AUDITORIA_CABECA` e colunas reais do `VESTIGIO` |
| Arquitetura alvo | 88 → 89 | +49 / −48 | Diagrama, camadas da API, lista das operações e rotas `/v2` do *gateway* |
| Processo de desenvolvimento | 54 → 76 | +40 / −18 | Rastro de versões, política de aderência, defeitos encontrados |
| Requisitos | 209 → 212 | +35 / −32 | Status e escopo de 11 requisitos, regras RN10, RN18 e RN21 |
| Estratégia de testes | 64 → 75 | +34 / −23 | Níveis, situação dos 18 casos, critérios de aceitação |
| Situação de validação | novo | +29 | Quadro de validação |
| Ambiente local | 74 → 80 | +23 / −17 | Dependências, ordem de subida com `custody.sh`, pontos de atrito |
| Decisões consolidadas | 51 → 60 | +22 / −13 | Dez decisões reescritas e D-19 a D-27 |
| Histórico de versões | novo | +19 | Quadro de versões |
| Situação do desenvolvimento | 32 → 31 | +18 / −19 | Passa a refletir as fatias do projeto atual |
| Riscos e pontos de atenção | 34 → 44 | +15 / −5 | R-11 a R-15 e reescrita de R-04, R-06, R-07, R-10 |
| Perfis e papéis | 74 → 82 | +14 / −6 | Matriz de permissões |
| Ciclo de vida do vestígio | 53 → 60 | +10 / −3 | Seta de divergência de lacre e nota das devoluções |
| Telas do MVP | 36 → 37 | +10 / −9 | Texto das telas T-01, T-03, T-06 a T-11 |
| Escopo do MVP | 28 → 35 | +12 / −5 | Itens fora do escopo |
| Capa e preâmbulo | 211 → 210 | +8 / −9 | Versão, data e tipo de trabalho |
| Referências, Trabalhos relacionados (conteúdo), FAV | | ≈ 0 | Praticamente intactos |

## Mudanças por tema

### 1. Pilha tecnológica (desvios das decisões D-03, D-04, D-08)

| Item | v3 | v4 |
|---|---|---|
| Camada web | ASP.NET Core MVC, .NET 10, Razor | SPA Svelte 5 (Vite, Tailwind) |
| Servidor | Controllers, Services, Repositories em C# | API Node.js (Express), rotas → casos de uso → repositórios |
| Acesso a dados | EF Core com Pomelo | SQL puro (`mysql2`), migrações `.sql` 001 a 008 |
| Banco | MySQL 8 | MySQL 8.4 em contêiner |
| Integração com o *gateway* | `HttpClient` sobre TLS autoassinado | `fetch` sobre HTTPS com CA local |
| Anexos | IPFS privado ou sistema de arquivos (P-01 aberta) | Volume local por SHA-256; IPFS cortado (P-01 decidida) |

### 2. Identidade e *wallet* (D-20)

| Item | v3 | v4 |
|---|---|---|
| Login | Credencial DID e senha da *wallet* | Usuário e senha |
| Criação de DID | Visível, com ativação por emissor | Gerado e ativado internamente pelo administrador |
| Chave Ed25519 | Na *wallet* local do titular, nunca trafega | Na *wallet* custodial, cifrada por `scrypt` (N=32768) e AES-256-GCM da senha de login; nunca exportada, mas a senha trafega da API à *wallet* em *loopback* |
| RF02 e RNF04 | Removidos (SSI estrito) | **Voltam**: redefinição pelo administrador e *hash* `scrypt` da senha |
| Não-repúdio | Absoluto do titular | Custodiado (RNF15) |
| Risco | R-07 perda da chave | R-07 reescrito e R-11 novo (superfície de confiança) |

### 3. *Chaincode*, *gateway* e escrita no ledger (D-21)

- A v3 tinha onze funções (`GenerateAndRegisterDID`, `RegisterCredentialCoC` etc.) e catorze rotas do contrato de Loffi. A v4 lista as funções reais do `custodychain` (`BootstrapAdminDid`, `RegistrarDidV2Pendente`, `AtivarDidV2`, `RotacionarChaveDidV2`, `RecuperarChaveDidV2`, `RevogarDidV2Assinado`, `ResolverDid`, `EmitirCredencialPermissaoV2`, `RevogarCredencialV2`, `VerificarCredencial`, `ObterCredencial`, `RegistrarOperacaoAssinadaV1`, `LerAtivo`, `HistoricoDoAtivo`) e as dezessete rotas `/v2`.
- A credencial de cadeia de custódia por etapa (RF51, "Credencial #1 a #7") foi substituída por **onze operações assinadas de esquema fechado**: `COLETA_REGISTRAR`, `REMESSA_CRIAR`, `REMESSA_RECEBER`, `REMESSA_RECUSAR`, `PERICIA_INICIAR`, `LACRE_RESSELAR`, `LAUDO_EMITIR`, `GUARDA_REGISTRAR`, `DESTINACAO_SOLICITAR`, `DESTINACAO_APROVAR`, `DESTINACAO_RECUSAR`. A matriz de rastreabilidade por etapa legal foi reescrita com esses nomes.
- O contrato do *gateway* deixa de ser idêntico ao de Loffi (texto da seção de endpoints reescrito).
- A cifragem da credencial de custódia pelo identificador do processo (decisão de Loffi) **não foi adotada**; a nota da *wallet* explica o motivo e a alternativa (verificador externo).
- *Outbox* assíncrona com reivindicação atômica, ordem por ativo e N laços concorrentes (`OUTBOX_CONCORRENCIA`); dicionário de `REGISTRO_LEDGER` reescrito.

### 4. Regras e fluxo

| ID | Mudança |
|---|---|
| D-22 | A transferência também parte de Recebido, Periciado e CustodiaComprometida; a recusa volta ao estado anterior (a v3 só previa recebimento e arquivamento direto) |
| D-23 | Custódia comprometida persiste em qualquer recebimento posterior (reescreve RN21) |
| D-24 | Iniciar a perícia rompe o lacre, com justificativa; reselagem por `LACRE_RESSELAR`; remessa e guarda recusadas com lacre rompido (reescreve RN10) |
| D-25 | O *hash* do vestígio cobre também local e instante da coleta |
| D-26 | Verificador externo próprio (linha de comando) que lê só o ledger pelo peer da Org2, e pacote de verificação |
| D-27 | Destinação final em duas etapas (solicitação e aprovação por atores distintos) |
| Figura de estados | A seta de divergência de lacre passou de Recebido para EmTransporte, e uma nota textual descreve as devoluções (as setas de devolução não foram desenhadas) |

### 5. Ambiente (D-19)

- Fabric: peer e orderer **3.1.5**, `fabric-ca` **1.5.12**, fixados em `backend/network/versoes.env`. A tentativa com 2.5.9 falhou ao construir o *chaincode* com Docker 29 (*broken pipe*); a causa exata não foi confirmada.
- Subida: `fabric-reset` → `fabric-up` → `deploy-cc` → `up` → `seed` (RNF19 passa de "uma única instrução" para "sequência curta").
- Dependências: saem `dotnet-sdk` e `mariadb`; entram `jq` e `openssl`, Node 22.13 ou superior e o MySQL em contêiner.
- Atritos novos registrados: `network.sh down` com filtro global, Docker 29 e peer 2.5.9, contexto seguro do WebCrypto.

### 6. Requisitos, escopo e matriz de permissões

Requisitos funcionais alterados:

| ID | v3 | v4 |
|---|---|---|
| RF01 | Credencial DID e senha da *wallet* | Login e senha, sessão destrava a chave (A) |
| RF02 | Removido (R, fora do MVP) | Redefinição pelo administrador (A, dentro) |
| RF03 | Gerar DID e ativar com assinatura do emissor | DID gerado e ativado internamente |
| RF47 | Chaves na *wallet* local | *Wallet* custodial, rotação na troca de senha |
| RF52 | Verificar credencial a partir de arquivo | Verificador externo e conferência de arquivo |
| RF22 (XML) | Dentro | **Fora do MVP** |
| RF40 (alerta de prazo) | Dentro | **Fora do MVP** |
| RF54, RF55, RF56 (fracionamento, unificação, consumo) | Dentro | **Fora do MVP** |
| RF58 (nós e altura de bloco) | Dentro | **Fora do MVP** |

Requisitos não funcionais alterados: RNF03 (HTTPS entre API e *gateway*; demais serviços em *loopback*), **RNF04 volta** (*hash* da senha), **RNF07 sai do MVP** (*backup* é *stub*), RNF15 (não-repúdio custodiado), RNF18 (a senha trafega em *loopback*), RNF19 (sequência de comandos).

Matriz de permissões (conferida contra `backend/api/src/domain/permissoes.js`): a Central **deixa** de emitir credencial de permissão (RN07); o Perito **passa a** movimentar (D-22); Central e Perito passam a verificar e consultar; linhas novas para solicitar destinação, consultar o arquivo e gerar relatório.

### 7. Modelo de dados

- Dezesseis tabelas continuam, mas **`OPERACAO_AMOSTRA` não existe** (fora do MVP) e **`AUDITORIA_CABECA` foi acrescentada**.
- `INTERVENIENTE`: ganham `login`, `senha_hash` (`scrypt`), `deve_trocar_senha`, `key_id`, `public_key_multibase`, `identidade_estado`; a nota "não existe coluna de senha" foi substituída.
- `VESTIGIO`: ganham `asset_ref` e `ancoragem`; `local_coleta` e `data_hora_coleta` passam a compor o *hash*.
- `REGISTRO_LEDGER`: dicionário reescrito conforme a migração real (`operation_id`, `envelope_json`, `hash_canonico`, estados PENDENTE, PROCESSANDO, PUBLICADO, FALHA, EXPIRADA, `lease_*`, `tx_hash`, `bloco`).
- Notas de modelagem: `DeleteBehavior.Restrict` do EF Core virou `ON DELETE RESTRICT`; a proteção do RN03 cita também os *triggers*.
- O diagrama ER perdeu o nó `OPERACAO_AMOSTRA` e sua aresta.

### 8. Telas

T-01 (login por usuário e senha), T-03 (local e instante da coleta, `COLETA_REGISTRAR`), T-06 (sem alerta de prazo), T-07 (duas etapas), T-08 (PDF pela impressão do navegador, sem XML), T-09 (renomeada de "Processamento" para "Perícia", em quatro etapas), T-10 (gestão de usuários), T-11 (verificação e conferência de arquivo). Acrescentada a tela de troca obrigatória de senha, que não constava da v3.

## Decisões e requisitos que não mudaram

D-06, D-09, D-11, D-12, D-13, D-14, D-16 e D-17, e os trabalhos relacionados, a justificativa Belotti, a LGPD, a Rede Blockchain Brasil, os campos da FAV, as referências e a maior parte dos requisitos e regras. **Atenção:** esses requisitos mantêm o status da v3; **foram reconferidos por amostragem em 08/11/2026**: para RF05 a RF11, RF25 e RF42 há testes automatizados na suíte da API ou do *chaincode*; RF23 e RF24 têm apoio na auditoria de sessão (`LOGIN_FALHA`, `LOGIN_BLOQUEADO`). Não houve leitura linha a linha.

## O que a v4 afirma como validado (08/11/2026) e o que não

Validado ao vivo: rede Fabric 3.1.5 recriada e *chaincode* aprovado por Org1MSP e Org2MSP; HTTPS do *gateway*; suíte da API com MySQL real (297 de 299 passam, 2 ignorados); teste de ponta a ponta do cadastro de vestígio com anexo (5 de 5, com idempotência do reenvio); teste de ponta a ponta do ciclo (6 de 6, com perícia, reselagem, Armazenado e RN15 sem texto de caso no ledger); `verificar-trilha` (188 registros íntegros); verificador externo contra a Org2 (íntegro, alterado e ativo inexistente); roteiro pelas telas no modo api sem erro nos registros.

Não validado ou não medido: destinação final e Arquivo no ledger real; simulação de adulteração ao vivo; impressão em PDF e conferência visual das telas; resiliência (CT-17, CT-18); carga da *outbox* concorrente; e **toda a medição própria** (latência, vazão, conflitos de versão, taxa de detecção, crescimento do ledger), cuja ferramenta ainda não existe. As latências da seção de decisões continuam atribuídas à tese de Loffi.

## O que precisa da sua decisão

1. **Capa e D-18 (artigo).** Você disse que o trabalho é um artigo. A v4 trocou "TCC, modalidade Produto de Software, Portaria FACSI nº 004/2025, art. 16" por "Artigo, com produto de software como artefato" e manteve as entregas (documentação técnica, demonstração funcional e INPI). **A norma aplicável ao artigo está marcada como "a confirmar"**; se houver uma, informe qual para eu citar.
2. **Aprovação dos desvios** (política de aderência ao documento). A v4 afirma que D-03, D-04, D-08, D-19 a D-27 e as mudanças de RF/RNF acima precisam de aprovação formal antes de serem definitivas.
3. **D-12 (`did:legal:custodian`).** Mantida como na v3, mas a implementação usa cinco perfis; a v4 só ajustou a linha do quadro comparativo. Confirme se a extensão continua descrita como na dissertação de Oscar.

## Limites desta revisão (o que eu não fiz)

- **O LaTeX não foi compilado**: `pdflatex` não está instalado. Verifiquei por script que ambientes, chaves, rótulos, referências e número de colunas das tabelas estão consistentes (0 problemas nos dois arquivos; a v3 serviu de referência) e que nenhuma linha acrescentada tem `_`, `%` ou `#` sem escape. Compile no Overleaf antes de enviar; erros de composição (quebra de tabela, diagrama) só aparecem lá.
- O **diagrama TikZ de estados** foi alterado só na seta de divergência; as setas de devolução não foram desenhadas (há nota textual). O diagrama de arquitetura e o ER foram ajustados sem compilar.
- Os casos de teste marcados **"Automatizado"** (CT-02, CT-06, CT-08 a CT-12) têm testes correspondentes na suíte (localizados por busca de termos em 08/11/2026); a conferência foi por arquivo, não por asserção. CT-03 e CT-16 estão **Parcial**; CT-17 e CT-18 **Pendente**.
- Itens que a v3 listava e que eu **não reconferi** no código: tipos de vestígio, rótulo de conjunto (RC), campos de transporte (RF13 e RF14), e a tela de reconhecimento (RF31 a RF33).
- O quadro comparativo de trabalhos relacionados (Seção 1) e as referências foram mantidos, com uma única correção: a linha do "Este trabalho" (perfis) e a frase sobre reuso de código.

- **Vocabulário reservado de operações:** a v4 agora registra no texto que somente as 11 operações são executáveis e que `PERICIA_RECEBER`, `LACRE_ROMPER` e `AMOSTRA_*` continuam apenas no vocabulário de credenciais, rejeitados na execução (teste em `ciclo-de-custodia.test.js`).
