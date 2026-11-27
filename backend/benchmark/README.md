# Benchmark do CustodyChain (Hyperledger Caliper)

Autoria: Lucas Barros Mota (2026). Mede latência, vazão, contenção MVCC e crescimento do ledger do chaincode `custodychain`
em um canal PRÓPRIO (`benchchannel`), chamando o chaincode direto. O procedimento completo, o que cada número significa e
as ameaças à validade estão em `docs/medicoes/metodologia-desempenho.md`. **Nenhum resultado está versionado aqui: os números
só existem depois de você rodar na VPS.**

## O que roda onde

- Caliper 0.7.1 (conector `peer-gateway`) + `@hyperledger/fabric-gateway` 1.7.1 como dependências diretas deste pacote
  (`package.json` e `package-lock.json`; nada instalado na raiz; sem `caliper bind`).
- Só escreve no canal de benchmark (`^bench[a-z0-9-]*$`, nunca `mychannel`) com identidades sintéticas descartáveis.
- `gerado/`, `resultados/` e `log/` são ignorados pelo git. Saídas finais em `docs/medicoes/caliper-<carimbo>.{json,md,csv}`.

## Passo a passo na VPS (Linux limpa)

Pré-requisitos: Docker Engine com o plugin compose (usuário no grupo `docker`), git, Node.js >= 22 e npm >= 11.5.1.

```bash
git clone <URL do repositório> custodychain-tcc && cd custodychain-tcc

./custody.sh fabric-up          # rede Fabric 3.1.5 (imagens fixadas) e o canal mychannel
./custody.sh bench-preparar     # cria o benchchannel, implanta o custodychain nele e grava gerado/implantacao.json

cd backend/benchmark
npm ci                          # dependências travadas pelo lockfile (só aqui dentro)
npm test                        # testes offline (devem passar antes de qualquer medição)
npm run preparar                # identidades sintéticas, ativo de leitura e gerado/networkConfig.yaml
npm run smoke                   # 5 escritas + 5 leituras: confere a cadeia, NÃO é medição
npm run medir                   # latência e depois vazão (repita 3 vezes, em execuções independentes)
npm run contencao               # rodada de contenção MVCC (a última na ordem de corte; repita 3 vezes)
npm run analisar -- --consolidar   # mediana (mín-máx) das execuções COMPLETAS
```

Cada `smoke`/`medir`/`contencao` já chama a análise e grava `docs/medicoes/caliper-<carimbo>.*`. Para reanalisar uma
execução: `npm run analisar -- resultados/<carimbo>`. Execução interrompida ou com falha fica marcada **INCOMPLETA** e
fica fora da consolidação.

Variáveis de ambiente (todas opcionais): `BENCH_CANAL` (padrão `benchchannel`), `BENCH_PEER_ENDPOINT` (padrão
`localhost:7051`), `BENCH_PEER_HOST_ALIAS`, `BENCH_TLS_CERT_PATH`, `FABRIC_NETWORK_DIR`, `BENCH_ESPACO_MINIMO_GIB` (padrão 5).

## Guardas

Canal com nome fora do padrão (ou `mychannel`) é recusado; `identidades.json` só abre para o canal que o criou; é exigido
espaço livre no diretório de dados do Docker; a altura de `mychannel` é lida antes e depois (aviso se mudar); o
`networkConfig.yaml` gerado tem só caminhos (a chave do `User1` é resolvida na hora, exigindo exatamente um `*_sk`);
`identidades.json` é `0600`. Nenhum arquivo gerado contém PEM.

## Se o Caliper não rodar com o Node da VPS

O Caliper 0.7.1 declara `node >= 22`; o ambiente de desenvolvimento tem Node 24 e o smoke ao vivo é que confirma. Plano B
(não implementado aqui): usar Node 22 LTS na VPS, ou a imagem Docker oficial do Caliper montando este diretório como
workspace. Registre no ambiente da medição qual foi usado.
