# Resposta ao briefing técnico: Caliper no BaF-CoC (decisão N-10)

Data: 27/11/2026
De: Lucas Barros Mota
Para: Rodrigo
Referência: briefing técnico de 27/11/2026 (`registro-decisoes-27-11-2026.md`, N-10)

## 0. Situação em uma linha

**Ainda não existe nenhuma medição.** A análise e o plano estão prontos, mas nada foi executado, então a decisão A, B ou C **não pode ser registrada hoje**. Abaixo estão o que já está definido, o que depende de um teste mínimo e o que preciso que você decida.

## 1. Pergunta bloqueante: o Caliper é compatível com o Fabric 3.1.5?

Resultado atual, **somente por leitura de documentação e do pacote publicado** (nada foi instalado nem executado):

| Item | Resultado |
|---|---|
| Versão indicada | Caliper **0.7.1** (versão estável atual) |
| Adaptador | conector **peer-gateway**, com `@hyperledger/fabric-gateway` 1.7.1 e `@grpc/grpc-js` 1.13.1 |
| Aceita Fabric 3.x? | Pela documentação, sim: os bindings `3` e `fabric-gateway` apontam para o mesmo SDK. É o mesmo SDK, na mesma linha de versão, que o gateway do sistema já usa contra esta rede. |
| Alternativa antiga | Caliper 0.6.0 com o binding `fabric:2.4` instalaria SDK mais antigo (fabric-gateway 1.5.0). Não recomendado. |
| Restrições do conector | sem mTLS (os peers não exigem certificado de cliente); não aceita `targetPeers`; a latência vai do início da proposta até a confirmação do commit |
| Risco aberto | o Caliper 0.7 é publicado para Node 22 e o ambiente tem Node 24 |

**Isto NÃO comprova a opção A.** O briefing exige um teste mínimo executado, e ele ainda não foi feito. O teste mínimo é um *smoke* (5 escritas e 5 leituras contra a rede 3.1.5, com 0 falha).

Regra proposta para registrar a decisão:
- **A:** o smoke passa. Registro as versões e a saída do teste.
- **C:** o smoke falha só por causa do Node 24 e funciona com contorno (imagem Docker oficial do Caliper ou Node 22). Registro a limitação.
- **B:** o Caliper não roda ou o contorno é arriscado. Uso um cliente de carga próprio contra o gateway (latência e taxa de sucesso), sem vazão nem MVCC.

## 2. O que será medido e como

O Caliper mede a **camada do ledger** (endosso nas duas organizações, ordenação e commit), chamando o chaincode direto. A ponta a ponta (API, wallet, fila de publicação e gateway) é medida pela ferramenta própria `latencia.js`. Cada uma mede coisas diferentes e os resultados não se misturam.

### 2.1 Escopo mínimo (independe da opção)

| Item | Como será medido | Situação |
|---|---|---|
| 1. Latência de registro | `latencia.js` (ponta a ponta, 3 repetições de aquecimento + 30 medidas) e rodada de latência do Caliper (uma transação por vez) | a executar |
| 1. Latência de consulta | consulta do ativo no Caliper e `GET` na API, de ponta a ponta | a executar (a medição pela API ainda precisa ser incluída) |
| 2. Confiabilidade da ancoragem | proporção de vestígios que chegam a ANCORADO nas N coletas, com contagem de FALHA e retentativas da fila | script simples, a fazer |
| 3. Resiliência | derrubar o gateway (ou um peer) no meio de um cadastro e medir o tempo até a fila concluir | roteiro ao vivo, a executar |
| 4. Detecção de adulteração | simular a adulteração N vezes, em campos diferentes, e registrar a taxa e o tempo de detecção pelo verificador | script, a fazer |
| 5. Crescimento do ledger | bytes por transação e por bloco, a partir dos blocos da execução | a fazer (será obrigatório, não opcional) |
| 6. Transferência off-chain com banda limitada | envio de anexos de vários tamanhos com banda limitada (`tc` ou `curl --limit-rate`), medindo o tempo do envio | a fazer |

### 2.2 Só se a opção A for confirmada

| Item | Como |
|---|---|
| Vazão | rodadas de escrita com taxa crescente (10, 25, 50 e 100 tps) e de leitura |
| Conflitos MVCC | **lacuna a corrigir no plano:** o registro de coleta usa chaves únicas por vestígio, então tem **zero conflito por construção**. Para medir MVCC de verdade, é preciso uma rodada de **contenção**: vários workers operando sobre o **mesmo vestígio** ao mesmo tempo (por exemplo, criar remessa do mesmo ativo). Será incluída. |

### 2.3 Parâmetros (serão registrados em cada execução)
Número de transações, taxa de envio, número de workers, duração e repetições. A latência isolada será medida com 300 transações por rodada, 1 worker, 3 execuções independentes, consolidadas pela mediana (com mínimo e máximo). O aquecimento é descartado.

## 3. Como interpretar a latência (precisa constar no texto)

- Na rede de teste, o orderer tem **BatchTimeout de 2 s**. Com uma transação por vez, cada uma espera o tempo do lote inteiro. A latência de escrita fica perto de 2 s mais o endosso e o commit. Isso é efeito da configuração, não do desenho do sistema.
- Acima de uns 5 tps os blocos passam a ser cortados pelo limite de 10 mensagens.
- O Caliper não mede a assinatura, o HTTPS do gateway, a API, a wallet nem o MySQL. Esses custos só aparecem na medição ponta a ponta.
- Ambiente de máquina única, com os peers, o orderer, o chaincode e a carga disputando a mesma CPU. Não representa produção.

## 4. Ambiente e restrições (pontos que preciso que você confirme)

1. **Qual ambiente?** O briefing prevê a VPS Hostinger (KVM 1). A máquina local tem 8 núcleos e 9 GiB de memória, mas está com **95% do disco** (12 GiB livres) e uns 3 GiB de memória livres, com outras pilhas rodando. Os resultados dos dois ambientes **não serão misturados** e cada execução trará o ambiente rotulado: vCPU, memória, disco, distribuição, versões (Fabric, Caliper, Node), data e se o SmartBFT foi usado. Neste caso é Raft com um orderer.
2. **Conflito com a restrição de não alterar a rede da demonstração.** O plano cria um **canal separado** (`benchchannel`) e instala o chaincode nos **mesmos peers** da rede local. Isso não toca no canal da aplicação, no banco nem na API, mas **altera o estado da rede**. O canal de medição é permanente até a rede ser recriada, porque o ledger não apaga. **A rede local é a da demonstração de Perícia Forense Computacional?** Se for, não crio o canal nela e uso outro ambiente.
3. Somente **dados sintéticos**. As identidades do benchmark são descartáveis e só existem no canal de medição.
4. Durante as rodadas do Caliper, a aplicação (API, gateway e wallet) fica parada, para não haver escrita concorrente no canal da aplicação.

## 5. Prazo

O prazo do briefing é hoje. O plano completo é de 1 a 1,5 dia de implementação, mais 3 execuções de uns 25 a 30 minutos. Proposta de ordem para ter algo defensável:

1. Decidir o ambiente (item 4.1 e 4.2).
2. Rodar o teste mínimo e registrar a decisão A, B ou C com a evidência.
3. Medir latência de registro e de consulta.
4. Executar os scripts de ancoragem, adulteração, crescimento do ledger e banda limitada.
5. Resiliência ao vivo.
6. Vazão e MVCC só se for A.

O que não couber no prazo sai na **lista de itens não medidos**, sem omissões, como o briefing pede.

## 6. Questão de arquitetura (seção 7): lacre é estado ou marcação?

**No código atual é um estado persistente, acompanhado de uma marcação.** Conferido no código:

- **Estado:** a divergência de lacre faz o vestígio passar para `CustodiaComprometida`. É uma transição da máquina de estados na operação de recebimento, tanto na aplicação quanto no chaincode.
- **Marcação:** o que vai ao ledger é só o valor booleano assinado `lacreConfere`. O número do lacre fica apenas no banco da aplicação.
- **A cadeia não é interrompida pela divergência.** A custódia comprometida **persiste** (mesmo que um recebimento posterior confira), e a partir dela ainda é possível transferir. A cadeia só é interrompida na **recusa**: a remessa volta ao responsável de origem.
- **Regra de 26/11 (decisão sua):** na **entrada inicial** na Central, lacre divergente só permite recusar. Nos recebimentos seguintes, é não conformidade e a cadeia segue.

Portanto o comportamento coincide com o C-01 (a divergência é registrada como não conformidade e a cadeia só é interrompida na recusa, Res. 478/2024, art. 8º §4º e art. 9º §2º). A diferença é de **modelagem**: na documentação, "não conformidade" pode ser descrita como marcação, mas no sistema ela é implementada como um estado persistente da máquina de estados, com o booleano `lacreConfere` registrado no ledger.

Impactos já tratados na documentação técnica v4.1 (D-39 e RN21 revisada). Para a dissertação, vale descrever a máquina de estados com `CustodiaComprometida` como estado que **não bloqueia** a movimentação seguinte.

Limitação declarada: a regra "entrada inicial só recusa" é aplicada pela API. O chaincode ainda aceitaria o recebimento divergente (risco R-17 da v4.1).

## 7. Entregáveis, conforme o briefing

1. Decisão A, B ou C, com a evidência (versões e saída do teste mínimo): **pendente do teste**.
2. Parâmetros de cada teste: **definidos** (seção 2.3), serão registrados em cada execução.
3. Resultados brutos (CSV e relatório do Caliper) e o ambiente de cada execução: **pendentes**.
4. Lista do que falhou ou não pôde ser medido, sem omissões: **será preenchida ao final**.

Com a decisão e os dados, monto a tabela de resultados, as duas versões da frase de escopo e o parágrafo de limitação.

## 8. O que preciso de você

1. Qual é o ambiente das medições (VPS ou local) e se a VPS estará disponível hoje.
2. Se a rede local é a da demonstração de Perícia Forense Computacional (item 4.2).
3. Confirmar que posso incluir, além do escopo mínimo, a rodada de contenção para MVCC (só na opção A).
4. Confirmar a resposta da seção 6 sobre o lacre, ou indicar como prefere descrever na dissertação.
