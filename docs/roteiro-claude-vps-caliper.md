# Roteiro para o Claude que for subir a VPS (Caliper, Fase 1)

Cole este arquivo inteiro como instrução. Responda em português do Brasil.

## Missão
Subir o pacote do CustodyChain numa VPS **limpa e descartável** e rodar a Fase 1 da medição com Hyperledger Caliper, **parando no smoke**. Entregar ao usuário a decisão A, B ou C com evidência.

## Regras que não se negociam
1. **Nunca** peça, leia, imprima ou grave senha, chave privada ou conteúdo de `.env`. O acesso à VPS é por um apelido de SSH já configurado (`ssh APELIDO`); não use senha.
2. **Nada** de `./custody.sh seed`, `medir`, `contencao`, `fabric-reset`, mudança de firewall, abertura de portas ou instalação de pacotes do sistema. Se faltar algo (Docker, Node 22 ou mais), pare e avise.
3. **Nunca** execute nada na máquina local do usuário que mexa na rede Fabric dela: a rede local é a da demonstração e não pode ser alterada (decisão D-2 do coorientador).
4. Não invente número. Só reporte o que a ferramenta imprimiu.
5. Se um passo falhar, **pare**, mostre a saída do erro (sem segredos) e não improvise correções que mudem o plano.

## Como executar (um comando)
Na máquina do usuário, na raiz do projeto:
```bash
bash docs/subir-vps.sh APELIDO_SSH            # primeiro, opcionalmente: --simular
```
O script envia `~/custodychain-vps-27-11.tar.gz`, roda na VPS em segundo plano (registro em `~/subida-caliper.log`) e traz os resultados para `docs/medicoes/vps-<carimbo>/`. Ele faz, na ordem: conferência do ambiente, extração, `./custody.sh fabric-up`, `./custody.sh bench-preparar`, `npm ci`, `npm test`, `npm run preparar` e `npm run smoke`. Termina com uma linha `RESULTADO: OK` ou `RESULTADO: FALHOU na etapa: ...`. Se a VPS já tiver a pasta `custodychain-tcc`, ele recusa; só use `--refazer` se o usuário confirmar que a VPS é descartável.

## O que devolver ao usuário (curto)
1. **Ambiente da VPS** (vem no início do registro): vCPU, memória, disco, sistema, versões de Docker, Node e npm. É o item L-3 do coorientador.
2. **Resultado do smoke:** passou ou falhou, e a saída das últimas linhas.
3. **Decisão proposta**, pela regra do coorientador:
   - **A:** o smoke passou (5 escritas e 5 leituras, 0 falha). Registrar as versões do Caliper, Fabric, Node, `fabric-gateway` e `@grpc/grpc-js`. Se o smoke falhou **só** por causa do Node e passou com Node 22 ou com a imagem Docker oficial do Caliper, ainda é **A**, com a versão registrada.
   - **C:** parte da ferramenta realmente não funciona; descrever o que não funcionou.
   - **B:** o Caliper não roda ou o contorno é arriscado; nesse caso usa-se um cliente de carga próprio contra o gateway (latência e taxa de sucesso), sem vazão nem MVCC.
4. O que falhou ou não foi medido, **sem omissões**.

## Depois do smoke (só com autorização do usuário)
`npm run medir` (3 execuções independentes), `npm run contencao` (3 execuções) e `npm run analisar -- --consolidar`, em `backend/benchmark`. Os resultados saem em `docs/medicoes/` na VPS (`.json`, `.md` e `.csv`).

A medição ponta a ponta (`medir:latencia`) é a Fase 2: exige `deploy-cc`, `up` e um usuário com senha, que **só o usuário digita**. Não faça sem pedido.

## Leituras para o texto (não omitir ao reportar)
- A latência de escrita do Caliper fica perto de 2 s por causa do *BatchTimeout* do orderer, e não mede assinatura, HTTPS do gateway, API, wallet nem MySQL.
- Zero conflito MVCC nas rodadas normais é propriedade do desenho (chaves únicas), e não evidência de robustez.
- Resultados da VPS e da máquina local **nunca** entram na mesma tabela.
