# Medição com Caliper: consolidado (mediana entre execuções, mín-máx entre parênteses)

Execuções COMPLETAS consolidadas (4): 20261127-161124, 20261127-161944, 20261127-162811, 20261127-163628.

| Rodada | Execuções | Falhas | Mediana (ms) | p95 (ms) | p99 (ms) | Vazão (tps) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| latencia-escrita | 2 | 0.0 (0.0-0.0) | 2038.5 (2037.0-2040.0) | 2057.0 (2050.0-2064.0) | 2080.5 (2056.0-2105.0) | 0.7 (0.7-0.7) |
| latencia-leitura | 2 | 0.0 (0.0-0.0) | 4.0 (4.0-4.0) | 8.5 (8.0-9.0) | 12.5 (11.0-14.0) | 229.5 (220.3-238.7) |
| vazao-escrita-10 | 2 | 0.0 (0.0-0.0) | 480.0 (475.0-485.0) | 891.5 (883.0-900.0) | 943.0 (913.0-973.0) | 9.7 (9.7-9.7) |
| vazao-escrita-25 | 2 | 0.0 (0.0-0.0) | 239.0 (237.0-241.0) | 412.0 (408.0-416.0) | 454.0 (443.0-465.0) | 24.2 (24.2-24.2) |
| vazao-escrita-50 | 2 | 0.0 (0.0-0.0) | 155.0 (154.0-156.0) | 305.0 (270.0-340.0) | 460.5 (361.0-560.0) | 48.4 (48.4-48.4) |
| vazao-escrita-100 | 2 | 0.0 (0.0-0.0) | 30627.8 (28644.5-32611.0) | 47816.5 (45075.0-50558.0) | 49266.0 (46578.0-51954.0) | 84.4 (83.3-85.5) |
| vazao-leitura-50 | 2 | 0.0 (0.0-0.0) | 11.5 (11.0-12.0) | 17.0 (16.0-18.0) | 22.5 (22.0-23.0) | 50.1 (50.1-50.1) |
| vazao-leitura-200 | 2 | 0.0 (0.0-0.0) | 7.5 (6.0-9.0) | 20.5 (19.0-22.0) | 43.0 (40.0-46.0) | 200.0 (200.0-200.0) |

## Ambiente

- CPU: AMD EPYC 9355P 32-Core Processor (1 vCPU); memória: 3.8 GiB; disco do Docker: /var/lib/docker
- Sistema operacional: Linux 6.8.0-151-generic (x64); Docker: Docker version 29.1.3, build 29.1.3-0ubuntu3~24.04.2
- Fabric 3.1.5 (fabric-ca 1.5.12); Caliper 0.7.1; Node.js v22.23.5; fabric-gateway 1.7.1; grpc-js 1.13.1
- Chaincode no canal de benchmark: custodychain versão 1.0-154185118b2b (sequência 1) em benchchannel
- Ordenação: Raft de 1 nó; SmartBFT: não; BatchTimeout 2s; MaxMessageCount 10
- Outros contêineres em execução (sem nomes): 0
- Commit do repositório: indisponível (com alterações não commitadas)
