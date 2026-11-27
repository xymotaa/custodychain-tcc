# Decisão sobre o Caliper: opção A (com evidência do teste mínimo)

Data: 27/11/2026
De: Lucas Barros Mota
Para: Rodrigo
Referência: briefing técnico N-10; sua resposta de 27/11/2026 (D-1; itens L-1 e L-3)

## Decisão
**Opção A: o Hyperledger Caliper roda com o Fabric 3.1.5.** O teste mínimo (*smoke*, 5 escritas e 5 leituras) foi **executado** na rede Fabric 3.1.5 da VPS e passou com **0 falha**. Vale a regra D-1: o teste passou, então a decisão é A, com as versões registradas abaixo.

O teste foi rodado direto com o **Node 22**, que é a versão para a qual o Caliper 0.7.1 é publicado. O Node 24 não foi testado na VPS, então a dúvida que levantei sobre o Node 24 ficou sem resposta e **não** afeta a decisão.

## Versões (item de registro de D-1)
| Componente | Versão |
|---|---|
| Hyperledger Fabric | 3.1.5 (fabric-ca 1.5.12) |
| Caliper | 0.7.1, conector `peer-gateway` |
| `@hyperledger/fabric-gateway` | 1.7.1 |
| `@grpc/grpc-js` | 1.13.1 |
| Node.js | v22.23.5 |
| npm | 11.21.3 |
| Docker | 29.1.3 (compose 2.40.3) |
| Chaincode `custodychain` no canal de medição | versão 1.0-154185118b2b, sequência 1, canal `benchchannel` |
| Ordenação | Raft, 1 orderer. **SmartBFT: não** |
| *BatchTimeout* / *MaxMessageCount* | 2 s / 10 |
| Banco de estado | LevelDB |

## Saída do teste mínimo
Execução `20261127-154743` (smoke), registrada pela ferramenta, situação **COMPLETA**:

| Rodada | Sucessos | Falhas | Latência mín. / média / máx. |
|---|---:|---:|---|
| escrita (5) | 5 | 0 | 1,27 s / 1,68 s / 2,14 s |
| leitura (5) | 5 | 0 | 5 ms / 10 ms / 16 ms |

- Códigos de validação lidos dos blocos: `VALID` = 5 nas escritas.
- Crescimento do ledger observado: 1 bloco com 5 transações, 40.657 bytes no bloco, **7.880 bytes por transação**.
- O canal da aplicação (`mychannel`) **não foi alterado**: altura 3 antes e 3 depois. O canal de medição (`benchchannel`) subiu de 14 para 15.

**Leitura obrigatória (D-7):** estes números são só a **prova de que a ferramenta funciona**. Com 5 amostras, **não são resultado de desempenho** e não devem ir ao texto como tal. A latência de escrita fica perto de 2 s por causa do *BatchTimeout* do orderer, e o Caliper não mede assinatura, HTTPS do gateway, API, wallet nem MySQL (D-6).

## Ambiente (item L-3)
**VPS, rotulada como "VPS". Nenhum resultado local entra nesta tabela.**

| Item | Valor |
|---|---|
| Provedor | VPS (KVM) |
| vCPU | 1 (CPU exposta: AMD EPYC 9355P) |
| Memória | 3,8 GiB |
| Disco | 48 GB |
| Sistema operacional | Ubuntu 24.04.5 LTS, kernel 6.8.0-151 |
| Contêineres em execução antes da medição | 0 (VPS limpa) |
| Data da execução | 27/11/2026 |

## O que precisou ser ajustado para o Fabric subir na VPS
Registro para a lista de limitações, sem omissões:
1. **`jq` ausente:** o `fabric-up` exige `jq`; foi instalado.
2. **Imagem `hyperledger/fabric-nodeenv:3.1` inexistente no Docker Hub:** o peer a usa para construir o chaincode Node, mas a tag não é publicada. Foi usada a imagem `:2.5`, marcada localmente com a tag `:3.1`. É o mesmo procedimento já usado no ambiente local, e o hash da imagem é idêntico nos dois (`17e2d447ca0d…`).
3. **Pacotes instalados no sistema:** Docker (pacotes do Ubuntu), Node 22 (tarball oficial, com SHA-256 conferido) e npm 11.

## O que ainda não foi medido
Nada além do smoke foi executado. Pendentes, na ordem de corte do Rodrigo: latência de registro e de consulta, crescimento do ledger (com amostra real), confiabilidade da ancoragem, detecção de adulteração, resiliência, transferência off-chain com banda limitada e, só pela opção A, vazão e conflitos MVCC.

## Limite do ambiente (ameaça à validade)
A VPS tem **1 vCPU e 3,8 GiB**. Os peers, o orderer, o chaincode e a carga disputam a mesma CPU, então os números de vazão serão bem menores que os de uma máquina com mais núcleos. Esse ambiente não representa produção.
