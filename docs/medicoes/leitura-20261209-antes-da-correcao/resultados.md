> **Execução ANTES da correção** da consulta de movimentações (índice `ix_registro_ledger_remessas` na migration 015, junção adiada e contagem sem junção em `repositorioDeLedger.js`). Guardada como evidência do defeito: movimentações com 50 mil vestígios tinham p95 de 552 ms (página 1) e 1079 ms (última página). A medição válida, depois da correção, está em `docs/medicoes/leitura-20261209/`.

# Teste de carga de leitura (API real em processo, MySQL real descartável)

Executado em 2026-12-09T23:13:33.312Z. Metas: SPEC 09/12/2026, A.8: p95 <= 150 ms com 10 mil vestígios e <= 300 ms com 50 mil (um cliente, em processo); <= 1 s com 10 clientes simultâneos; nenhuma página com mais de `limite` linhas.

## Ambiente

- CPU: AMD Ryzen 5 3500U with Radeon Vega Mobile Gfx (8 núcleos); memória: 9.6 GiB; sistema: Linux 7.3.8-1-cachyos (x64)
- Node.js v24.22.3; Docker version 29.10.1, build c48360f51c
- MySQL 8.4.9 (imagem mysql:8.4.9), `innodb_buffer_pool_size` = 134217728 bytes (128 MiB), dados em tmpfs; opções extras do servidor: nenhuma (as do compose do projeto)
- Commit b83d65c84282176edfdc6b31103e8ce42c4b4304 (com alterações não commitadas)
- Medição: HTTP em loopback contra a API real em processo (`criarApp`), repositórios MySQL reais e sessão fixa por perfil (sem wallet nem gateway). O tempo inclui a leitura do usuário da sessão, a gravação de CONSULTA_EXTERNA (perfil sujeito a vínculo), as consultas e a serialização JSON.

## Massa de 10000 vestígios

| Item | Quantidade |
| --- | ---: |
| Vestígios | 10000 |
| Vestígios por estado | Armazenado 4000, Coletado 1000, CustodiaComprometida 500, Descartado 1000, EmPericia 500, EmTransporte 500, Periciado 1000, Recebido 1500 |
| Procedimentos (inclui os 4 das migrations) | 104 (INQUERITO 26, NOTICIA_DE_FATO 25, PIC 25, PROCESSO 28) |
| Usuários | 300 |
| Anexos | 6200 |
| Lacres | 10000 |
| Remessas (movimentacao) | 9000 |
| registro_ledger PUBLICADO (todos os eventos) | 37000 |
| registro_ledger de remessa (criar/receber) | 17500 |
| Descartes | 1200 |
| Vínculos vigentes | 20 |
| Vestígios com a marca de não conformidade | 750 |

Geração da massa: 3.3 s. Migration 015 aplicada sobre a massa já povoada (índices, coluna gerada, preenchimento da marca e trigger): 533.6 ms. `ANALYZE TABLE` das tabelas lidas: 76.5 ms.

### Um cliente (5 aquecimentos, 30 repetições medidas; meta: p95 ≤ 150 ms)

Dentro da meta: 101 de 102 cenários. Fora: `movimentacoes/admin/ultima-pagina-875`.

#### vestigios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/10000 | 8.4 | 12.0 | 13.3 | 16642 | dentro (≤ 150) |
| Página do meio (250) | admin | 20/10000 | 7.9 | 10.9 | 11.0 | 17263 | dentro (≤ 150) |
| Última página (500) | admin | 20/10000 | 9.3 | 11.1 | 11.6 | 17598 | dentro (≤ 150) |
| Página 1 com limite 100 | admin | 100/10000 | 11.2 | 17.0 | 17.1 | 84489 | dentro (≤ 150) |
| Filtro: rótulo exato (RE completo) | admin | 1/1 | 5.8 | 6.7 | 12.4 | 854 | dentro (≤ 150) |
| Filtro: rótulo exato em minúsculas | admin | 1/1 | 4.1 | 5.7 | 6.4 | 854 | dentro (≤ 150) |
| Filtro: rótulo por trecho | admin | 10/10 | 12.2 | 16.0 | 16.3 | 8213 | dentro (≤ 150) |
| Filtro: procedimento pelo número completo | admin | 20/100 | 6.0 | 12.3 | 12.3 | 16808 | dentro (≤ 150) |
| Filtro: procedimento por trecho que casa com todos ("2026") | admin | 20/10000 | 8.7 | 14.9 | 16.3 | 16642 | dentro (≤ 150) |
| Filtro: procedimento pelo nome da operação | admin | 20/1000 | 6.0 | 7.8 | 9.0 | 16565 | dentro (≤ 150) |
| Filtro: processoId | admin | 20/100 | 5.6 | 8.8 | 9.4 | 16808 | dentro (≤ 150) |
| Filtro: estado Armazenado (40% da massa) | admin | 20/4000 | 7.1 | 10.0 | 10.0 | 15575 | dentro (≤ 150) |
| Filtro: estado Coletado | admin | 20/1000 | 8.2 | 11.4 | 11.9 | 14721 | dentro (≤ 150) |
| Filtro: três estados | admin | 20/3000 | 6.8 | 9.3 | 11.0 | 15155 | dentro (≤ 150) |
| Filtro: categoria | admin | 20/589 | 6.0 | 9.5 | 9.8 | 17369 | dentro (≤ 150) |
| Filtro: hash do vestígio | admin | 1/1 | 4.3 | 5.3 | 5.6 | 854 | dentro (≤ 150) |
| Filtro: hash de anexo | admin | 1/1 | 3.9 | 5.4 | 5.5 | 854 | dentro (≤ 150) |
| Filtro: responsável (nome completo) | admin | 20/298 | 24.8 | 39.9 | 41.5 | 16373 | dentro (≤ 150) |
| Filtro: responsável por trecho comum ("Carga") | admin | 20/10000 | 23.2 | 42.1 | 43.9 | 16642 | dentro (≤ 150) |
| Filtro: lacre exato | admin | 1/1 | 4.2 | 5.4 | 6.7 | 854 | dentro (≤ 150) |
| Filtro: coleta num intervalo de 6 dias | admin | 20/163 | 5.7 | 8.6 | 10.3 | 17233 | dentro (≤ 150) |
| Filtro: destinação DETERMINADA | admin | 20/200 | 6.0 | 7.4 | 17.0 | 28335 | dentro (≤ 150) |
| Filtro: sem destinação ativa (NENHUMA) | admin | 20/8800 | 7.2 | 12.2 | 12.2 | 15034 | dentro (≤ 150) |
| Filtro: com marca de não conformidade | admin | 20/750 | 6.0 | 9.0 | 10.7 | 13795 | dentro (≤ 150) |
| Filtro: custodiante = eu (Central) | central | 20/297 | 4.1 | 8.4 | 12.5 | 16331 | dentro (≤ 150) |
| Filtro: em trânsito para mim (Central) | central | 18/18 | 5.5 | 8.7 | 8.8 | 15742 | dentro (≤ 150) |
| Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 1/1 | 4.9 | 8.0 | 8.1 | 854 | dentro (≤ 150) |
| Combinação: três estados + responsável, por tipo, página 3 | admin | 20/2405 | 16.6 | 25.4 | 28.1 | 15272 | dentro (≤ 150) |
| Combinação: Central, custodiante = eu + Armazenado + sem destinação | central | 20/142 | 5.4 | 7.4 | 7.8 | 14854 | dentro (≤ 150) |
| Ordenação: cadastro asc | admin | 20/10000 | 6.1 | 9.4 | 18.9 | 16642 | dentro (≤ 150) |
| Ordenação: cadastro desc | admin | 20/10000 | 5.9 | 8.5 | 9.4 | 17596 | dentro (≤ 150) |
| Ordenação: rotulo asc | admin | 20/10000 | 7.9 | 9.9 | 10.1 | 16642 | dentro (≤ 150) |
| Ordenação: rotulo desc | admin | 20/10000 | 4.7 | 9.3 | 16.8 | 17596 | dentro (≤ 150) |
| Ordenação: estado asc | admin | 20/10000 | 7.5 | 8.8 | 8.8 | 15576 | dentro (≤ 150) |
| Ordenação: estado desc | admin | 20/10000 | 5.0 | 6.7 | 7.2 | 15387 | dentro (≤ 150) |
| Ordenação: tipo asc | admin | 20/10000 | 9.7 | 12.0 | 12.8 | 16768 | dentro (≤ 150) |
| Ordenação: tipo desc | admin | 20/10000 | 10.8 | 13.8 | 14.1 | 17435 | dentro (≤ 150) |
| Ordenação: procedimento asc | admin | 20/10000 | 10.4 | 12.9 | 13.9 | 16767 | dentro (≤ 150) |
| Ordenação: procedimento desc | admin | 20/10000 | 12.4 | 15.2 | 18.0 | 17279 | dentro (≤ 150) |
| Ordenação: coleta asc | admin | 20/10000 | 5.5 | 8.9 | 14.1 | 15176 | dentro (≤ 150) |
| Ordenação: coleta desc | admin | 20/10000 | 5.6 | 8.3 | 8.5 | 16869 | dentro (≤ 150) |

#### painel

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Painel: admin | admin | - | 6.8 | 13.5 | 19.1 | 352 | dentro (≤ 150) |
| Painel: central | central | - | 6.5 | 8.7 | 10.7 | 709 | dentro (≤ 150) |
| Painel: coletor | coletor | - | 7.0 | 7.7 | 7.7 | 359 | dentro (≤ 150) |
| Painel: perito | perito | - | 6.4 | 6.9 | 7.9 | 559 | dentro (≤ 150) |
| Painel: externo | externo | - | 8.9 | 20.4 | 26.3 | 346 | dentro (≤ 150) |

#### movimentacoes

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/17500 | 64.5 | 72.4 | 83.9 | 6393 | dentro (≤ 150) |
| Página do meio (438) | admin | 20/17500 | 62.0 | 77.7 | 86.9 | 6385 | dentro (≤ 150) |
| Última página (875) | admin | 20/17500 | 160.5 | 193.1 | 210.6 | 6274 | FORA (≤ 150) |
| Página 1 com limite 100 | admin | 100/17500 | 60.6 | 72.2 | 80.0 | 31618 | dentro (≤ 150) |
| Filtro: rótulo exato | admin | 2/2 | 3.7 | 4.4 | 4.7 | 700 | dentro (≤ 150) |
| Filtro: rótulo por trecho | admin | 20/20 | 10.9 | 13.8 | 14.0 | 6393 | dentro (≤ 150) |

#### arquivo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | central | 20/4000 | 5.6 | 7.9 | 9.6 | 12302 | dentro (≤ 150) |
| Página do meio (100) | central | 20/4000 | 7.8 | 11.2 | 20.0 | 12205 | dentro (≤ 150) |
| Última página (200) | central | 20/4000 | 6.5 | 12.6 | 17.5 | 12108 | dentro (≤ 150) |
| Filtro: rótulo exato | central | 1/1 | 4.1 | 6.0 | 6.7 | 1559 | dentro (≤ 150) |
| Filtro: rótulo por trecho | central | 8/8 | 13.3 | 15.7 | 16.5 | 5456 | dentro (≤ 150) |
| Filtro: procedimento pelo número completo | central | 20/40 | 4.6 | 7.0 | 16.0 | 12123 | dentro (≤ 150) |
| Filtro: hash do vestígio | central | 1/1 | 5.9 | 6.5 | 6.6 | 1559 | dentro (≤ 150) |
| Filtro: hash de anexo | central | 1/1 | 5.3 | 7.0 | 8.0 | 1559 | dentro (≤ 150) |
| Filtro: responsável (nome completo) | central | 20/148 | 19.1 | 21.6 | 28.8 | 12105 | dentro (≤ 150) |
| Filtro: categoria | central | 20/237 | 7.6 | 13.6 | 14.3 | 12233 | dentro (≤ 150) |
| Filtro: lacre exato | central | 1/1 | 4.0 | 5.6 | 5.8 | 1559 | dentro (≤ 150) |
| Filtro: coleta num intervalo de 6 dias | central | 20/67 | 4.7 | 5.5 | 5.7 | 12111 | dentro (≤ 150) |
| Combinação: procedimento + categoria + coleta, por coleta asc | central | 1/1 | 6.2 | 8.1 | 8.7 | 1559 | dentro (≤ 150) |
| Ordenação: cadastro asc | central | 20/4000 | 8.5 | 9.3 | 10.1 | 12106 | dentro (≤ 150) |
| Ordenação: rotulo asc | central | 20/4000 | 6.2 | 9.2 | 18.2 | 12106 | dentro (≤ 150) |
| Ordenação: tipo asc | central | 20/4000 | 16.9 | 19.1 | 19.9 | 12201 | dentro (≤ 150) |
| Ordenação: procedimento asc | central | 20/4000 | 7.9 | 9.7 | 10.0 | 12145 | dentro (≤ 150) |
| Ordenação: coleta asc | central | 20/4000 | 7.9 | 15.5 | 20.2 | 12134 | dentro (≤ 150) |

#### usuarios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/300 | 1.8 | 2.0 | 2.2 | 2992 | dentro (≤ 150) |
| Página do meio (8) | admin | 20/300 | 2.9 | 3.2 | 3.3 | 3017 | dentro (≤ 150) |
| Última página (15) | admin | 20/300 | 4.2 | 5.0 | 5.0 | 2833 | dentro (≤ 150) |
| Filtro: texto (nome ou login) | admin | 20/72 | 3.6 | 4.2 | 4.9 | 3519 | dentro (≤ 150) |
| Filtro: perfil | admin | 20/73 | 2.9 | 3.8 | 3.9 | 3519 | dentro (≤ 150) |
| Filtro: cargo | admin | 20/24 | 2.2 | 4.0 | 4.2 | 3733 | dentro (≤ 150) |
| Filtro: instituição | admin | 12/12 | 2.1 | 3.1 | 3.4 | 2259 | dentro (≤ 150) |
| Filtro: situação | admin | 20/31 | 2.2 | 3.4 | 3.6 | 2993 | dentro (≤ 150) |
| Combinação: perfil + cargo + instituição + situação + texto | admin | 9/9 | 3.1 | 3.7 | 3.8 | 1703 | dentro (≤ 150) |

#### processos

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/104 | 1.7 | 2.8 | 2.8 | 2169 | dentro (≤ 150) |
| Página do meio (3) | admin | 20/104 | 1.7 | 2.9 | 3.1 | 2100 | dentro (≤ 150) |
| Última página (6) | admin | 4/104 | 1.7 | 2.5 | 2.7 | 391 | dentro (≤ 150) |
| Filtro: texto (número) | admin | 1/1 | 2.0 | 2.9 | 3.2 | 150 | dentro (≤ 150) |
| Filtro: texto (nome da operação) | admin | 10/10 | 2.6 | 3.1 | 3.2 | 1046 | dentro (≤ 150) |
| Filtro: tipo | admin | 20/26 | 1.8 | 2.6 | 2.6 | 2107 | dentro (≤ 150) |

#### detalhe

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detalhe do vestígio | admin | - | 3.3 | 5.9 | 7.1 | 838 | dentro (≤ 150) |
| Linha do tempo do vestígio | admin | - | 4.1 | 6.4 | 17.6 | 1685 | dentro (≤ 150) |
| Detalhe do vestígio Descartado (descarte executado) | admin | - | 2.9 | 5.9 | 6.1 | 1651 | dentro (≤ 150) |
| Linha do tempo do vestígio Descartado (6 eventos) | admin | - | 6.0 | 8.0 | 8.0 | 2565 | dentro (≤ 150) |

#### externo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Vestígios: página 1 | externo | 20/2000 | 7.8 | 9.3 | 9.6 | 16641 | dentro (≤ 150) |
| Vestígios: página do meio (50) | externo | 20/2000 | 9.0 | 13.2 | 26.2 | 17260 | dentro (≤ 150) |
| Vestígios: última página (100) | externo | 20/2000 | 8.5 | 10.9 | 11.2 | 17545 | dentro (≤ 150) |
| Vestígios: filtro de estado Armazenado | externo | 20/800 | 7.8 | 12.1 | 16.4 | 15574 | dentro (≤ 150) |
| Vestígios: rótulo por trecho | externo | 9/9 | 11.2 | 17.9 | 22.5 | 6635 | dentro (≤ 150) |
| Vestígios: procedimento por trecho que casa com todos ("2026") | externo | 20/2000 | 7.7 | 9.3 | 9.5 | 16641 | dentro (≤ 150) |
| Arquivo: página 1 | externo | 20/800 | 7.0 | 8.8 | 12.2 | 12217 | dentro (≤ 150) |
| Movimentações: página 1 | externo | 20/3500 | 35.9 | 41.8 | 52.3 | 6368 | dentro (≤ 150) |
| Procedimentos: página 1 | externo | 20/20 | 3.7 | 4.9 | 5.0 | 2059 | dentro (≤ 150) |
| Meus vínculos | externo | - | 4.3 | 7.2 | 12.9 | 3387 | dentro (≤ 150) |
| Detalhe de vestígio vinculado | externo | - | 4.8 | 5.3 | 5.4 | 719 | dentro (≤ 150) |
| Linha do tempo de vestígio vinculado | externo | - | 5.7 | 10.6 | 10.7 | 1681 | dentro (≤ 150) |
| Detalhe de vestígio SEM vínculo (404 igual ao inexistente) | externo | - | 4.4 | 4.9 | 5.0 | 76 | dentro (≤ 150) |

### 10 clientes simultâneos × 30 (meta: p95 ≤ 1000 ms; pool de 10 conexões como na API real)

Dentro da meta: 18 de 18.

| Cenário | Perfil | Clientes × repetições | p50 (ms) | p95 (ms) | máx (ms) | Duração total (ms) | Meta p95 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| vestigios: Página 1 | admin | 10 × 30 | 18.9 | 29.0 | 46.3 | 611.7 | dentro (≤ 1000) |
| vestigios: Página do meio (250) | admin | 10 × 30 | 22.2 | 30.0 | 40.7 | 701.8 | dentro (≤ 1000) |
| vestigios: Filtro: rótulo exato (RE completo) | admin | 10 × 30 | 11.5 | 13.3 | 14.6 | 346.7 | dentro (≤ 1000) |
| vestigios: Filtro: estado Armazenado (40% da massa) | admin | 10 × 30 | 17.4 | 21.2 | 24.7 | 527.7 | dentro (≤ 1000) |
| vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 10 × 30 | 14.8 | 18.2 | 19.5 | 453.5 | dentro (≤ 1000) |
| painel: Painel: admin | admin | 10 × 30 | 20.0 | 24.9 | 30.2 | 613.0 | dentro (≤ 1000) |
| painel: Painel: central | central | 10 × 30 | 24.1 | 30.3 | 38.3 | 733.6 | dentro (≤ 1000) |
| painel: Painel: externo | externo | 10 × 30 | 25.3 | 35.3 | 58.5 | 804.4 | dentro (≤ 1000) |
| movimentacoes: Página 1 | admin | 10 × 30 | 137.8 | 206.4 | 241.3 | 4489.5 | dentro (≤ 1000) |
| arquivo: Página 1 | central | 10 × 30 | 18.4 | 22.3 | 24.9 | 565.4 | dentro (≤ 1000) |
| arquivo: Filtro: hash do vestígio | central | 10 × 30 | 13.1 | 16.0 | 19.7 | 402.4 | dentro (≤ 1000) |
| usuarios: Página 1 | admin | 10 × 30 | 8.1 | 9.5 | 10.5 | 245.1 | dentro (≤ 1000) |
| usuarios: Filtro: texto (nome ou login) | admin | 10 × 30 | 8.9 | 11.0 | 12.4 | 270.5 | dentro (≤ 1000) |
| detalhe: Detalhe do vestígio | admin | 10 × 30 | 10.7 | 13.4 | 14.9 | 332.2 | dentro (≤ 1000) |
| detalhe: Linha do tempo do vestígio | admin | 10 × 30 | 16.3 | 22.4 | 26.3 | 505.4 | dentro (≤ 1000) |
| externo: Vestígios: página 1 | externo | 10 × 30 | 26.9 | 31.6 | 35.9 | 821.6 | dentro (≤ 1000) |
| externo: Vestígios: filtro de estado Armazenado | externo | 10 × 30 | 26.7 | 30.6 | 35.5 | 808.6 | dentro (≤ 1000) |
| externo: Movimentações: página 1 | externo | 10 × 30 | 143.6 | 192.3 | 228.7 | 4374.2 | dentro (≤ 1000) |

### EXPLAIN ANALYZE das consultas canônicas (10000 vestígios)

#### vestigios: Página 1 (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0455..0.137 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.118 rows=20) (actual time=0.0283..0.0603 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.29..1.29 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.695..12 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.681..11.8 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.669..11.6 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.654..11.3 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.638..11.1 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.623..10.9 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.607..10.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.59..10.5 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.571..10.3 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.52..9.24 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.505..9.04 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.489..8.84 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.422..7.81 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.395..7.29 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.343..5.58 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.327..5.38 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.174..2.91 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0633..0.847 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0471..0.507 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=9.04 rows=20) (actual time=0.03..0.19 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0233..0.119 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00548..0.007 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00535..0.0069 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0904..0.095 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0586..0.0601 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0181..0.0202 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00546..0.00827 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.111..0.116 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0727..0.0741 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0261..0.0277 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0131..0.018 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00662..0.00846 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00338..0.00338 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.076..0.0783 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0523..0.0531 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0255..0.0272 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0139..0.0177 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Última página (500) (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 9980
```
```
-> Limit/Offset: 20/9980 row(s)  (cost=1046 rows=0) (actual time=34..34.1 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=1046 rows=9900) (actual time=0.403..18.5 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.09..1.09 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.657..11.8 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.642..11.6 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.63..11.4 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.616..11.2 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.604..11 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.586..10.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.566..10.6 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.551..10.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.538..10.2 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.478..9.03 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.465..8.84 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.453..8.63 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.398..7.6 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.375..7.11 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.324..5.41 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.308..5.22 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.182..2.8 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0686..0.818 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.051..0.497 rows=20 loops=1)
                                                                            -> Filter: (v.id in (9981,9982,9983,9984,9985,9986,9987,9988,9989,9990,9991,9992,9993,9994,9995,9996,9997,9998,9999,10000))  (cost=9.04 rows=20) (actual time=0.0295..0.187 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 9981) OR (id = 9982) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0219..0.115 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00531..0.00679 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00473..0.00624 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.086..0.0906 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0554..0.0569 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0172..0.0189 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00595..0.00808 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.109..0.113 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0709..0.0724 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0255..0.027 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0127..0.0175 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00663..0.00844 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00333..0.00333 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0753..0.0775 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.053..0.0537 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0251..0.0269 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0127..0.0169 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: rótulo exato (RE completo) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0104..0.0147 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00426..0.00573 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002'
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0138..0.0157 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00475 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00342..0.00531 rows=1 loops=1)
```

#### vestigios: Filtro: rótulo por trecho (admin)

```sql
SELECT v.id FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.69 rows=4.2) (actual time=19.9..39 rows=10 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|'))  (cost=1.69 rows=4.2) (actual time=19.9..38.9 rows=10 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.69 rows=20) (actual time=0.0242..19.4 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=1254 rows=1) (actual time=36.6..36.6 rows=1 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|'))  (cost=1046 rows=2078) (actual time=18.4..36.6 rows=10 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.112..18.1 rows=10000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=71 rows=10) (actual time=0.86..6 rows=10 loops=1)
    -> Nested loop left join  (cost=67.5 rows=10) (actual time=0.848..5.9 rows=10 loops=1)
        -> Nested loop left join  (cost=64 rows=10) (actual time=0.835..5.8 rows=10 loops=1)
            -> Nested loop left join  (cost=60.5 rows=10) (actual time=0.819..5.7 rows=10 loops=1)
                -> Nested loop left join  (cost=57 rows=10) (actual time=0.8..5.6 rows=10 loops=1)
                    -> Nested loop left join  (cost=53.5 rows=10) (actual time=0.788..5.49 rows=10 loops=1)
                        -> Nested loop left join  (cost=50 rows=10) (actual time=0.775..5.39 rows=10 loops=1)
                            -> Nested loop left join  (cost=46.5 rows=10) (actual time=0.76..5.29 rows=10 loops=1)
                                -> Nested loop left join  (cost=43 rows=10) (actual time=0.744..5.19 rows=10 loops=1)
                                    -> Nested loop left join  (cost=39.5 rows=10) (actual time=0.591..4.6 rows=10 loops=1)
                                        -> Nested loop left join  (cost=36 rows=10) (actual time=0.578..4.49 rows=10 loops=1)
                                            -> Nested loop left join  (cost=32.5 rows=10) (actual time=0.565..4.39 rows=10 loops=1)
                                                -> Nested loop left join  (cost=29 rows=10) (actual time=0.509..3.94 rows=10 loops=1)
                                                    -> Nested loop left join  (cost=25.5 rows=10) (actual time=0.485..3.69 rows=10 loops=1)
                                                        -> Nested loop left join  (cost=22 rows=10) (actual time=0.322..2.81 rows=10 loops=1)
                                                            -> Nested loop inner join  (cost=18.5 rows=10) (actual time=0.309..2.71 rows=10 loops=1)
                                                                -> Nested loop inner join  (cost=15 rows=10) (actual time=0.178..1.51 rows=10 loops=1)
                                                                    -> Nested loop inner join  (cost=11.5 rows=10) (actual time=0.0613..0.456 rows=10 loops=1)
                                                                        -> Nested loop inner join  (cost=8.03 rows=10) (actual time=0.0457..0.267 rows=10 loops=1)
                                                                            -> Filter: (v.id in (5000,5001,5002,5003,5004,5005,5006,5007,5008,5009))  (cost=4.53 rows=10) (actual time=0.0265..0.102 rows=10 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 5000) OR (id = 5001) OR (8 more)  (cost=4.53 rows=10) (actual time=0.0188..0.0606 rows=10 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.26 rows=1) (actual time=0.0052..0.00667 rows=1 loops=10)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.26 rows=1) (actual time=0.00599..0.00747 rows=1 loops=10)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.26 rows=1) (actual time=0.0925..0.097 rows=1 loops=10)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.26 rows=1) (actual time=0.0595..0.061 rows=1 loops=10)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0179..0.0202 rows=1 loops=30)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.0046..0.00746 rows=1 loops=30)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.26 rows=1) (actual time=0.107..0.112 rows=1 loops=10)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.26 rows=1) (actual time=0.0695..0.0709 rows=1 loops=10)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0255..0.0269 rows=1 loops=30)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0129..0.0176 rows=1 loops=30)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00671..0.00842 rows=1 loops=30)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.26 rows=1) (actual time=0.00307..0.00307 rows=0 loops=10)
                                                        -> Filter: (a.id = (select #4))  (cost=0.26 rows=1) (actual time=0.0788..0.0811 rows=0.5 loops=10)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.26 rows=1) (actual time=0.0561..0.0568 rows=0.5 loops=10)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0264..0.0283 rows=1 loops=20)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0133..0.0176 rows=0.75 loops=20)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: procedimento pelo número completo (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=1.5..1.58 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=1.49..1.52 rows=20 loops=1)
        -> Stream results  (cost=233 rows=2161) (actual time=0.284..1.29 rows=100 loops=1)
            -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.277..0.963 rows=100 loops=1)
                -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.238..0.446 rows=1 loops=1)
                    -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.018..0.223 rows=104 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0286..0.192 rows=100 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=449 rows=1) (actual time=1.1..1.1 rows=1 loops=1)
    -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.26..0.929 rows=100 loops=1)
        -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.227..0.416 rows=1 loops=1)
            -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0133..0.204 rows=104 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0219..0.181 rows=100 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.704..11.8 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.683..11.6 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.671..11.4 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.658..11.2 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.645..11 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.632..10.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.616..10.6 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.597..10.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.581..10.2 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.519..9.1 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.506..8.9 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.494..8.7 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.432..7.71 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.407..7.2 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.345..5.51 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.33..5.32 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.192..2.93 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0629..0.827 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0469..0.503 rows=20 loops=1)
                                                                            -> Filter: (v.id in (5001,5002,5003,5004,5005,5006,5007,5008,5009,5010,5011,5012,5013,5014,5015,5016,5017,5018,5019,5020))  (cost=9.04 rows=20) (actual time=0.0286..0.198 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 5001) OR (id = 5002) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0205..0.122 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00475..0.00629 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.005..0.00649 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0927..0.0971 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0594..0.061 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0184..0.0207 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00467..0.00735 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.107..0.111 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0693..0.0708 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0253..0.0267 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0125..0.0172 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00623..0.00799 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00321..0.00321 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0746..0.0768 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0527..0.0534 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0245..0.0262 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0126..0.0166 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: procedimento por trecho que casa com todos ("2026") (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=94.1..94.2 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=94.1..94.1 rows=20 loops=1)
        -> Stream results  (cost=233 rows=2161) (actual time=0.0942..78.3 rows=10000 loops=1)
            -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.0844..47.5 rows=10000 loops=1)
                -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.0448..0.561 rows=100 loops=1)
                    -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0199..0.218 rows=104 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0154..0.167 rows=100 loops=100)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=449 rows=1) (actual time=63.6..63.6 rows=1 loops=1)
    -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.0751..48 rows=10000 loops=1)
        -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.0416..0.55 rows=100 loops=1)
            -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0163..0.209 rows=104 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0136..0.166 rows=100 loops=100)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.662..11.6 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.649..11.4 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.636..11.2 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.623..11 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.61..10.8 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.597..10.6 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.584..10.4 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.571..10.2 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.558..10 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.508..8.98 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.493..8.79 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.478..8.59 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.418..7.6 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.394..7.11 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.325..5.48 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.31..5.28 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.187..2.91 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0645..0.826 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.049..0.479 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=9.04 rows=20) (actual time=0.0244..0.174 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0173..0.106 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00454..0.00597 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00529..0.0068 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0917..0.0962 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0588..0.0603 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0175..0.0198 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00477..0.00753 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.107..0.111 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0694..0.0709 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.025..0.0265 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0124..0.0171 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00633..0.0081 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00327..0.00327 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0726..0.0749 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0508..0.0515 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0242..0.0257 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0126..0.0165 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: estado Armazenado (40% da massa) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=464 rows=20) (actual time=0.0735..0.187 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.0663..0.102 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=864 rows=1) (actual time=13..13 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.0458..6.98 rows=4000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.701..11.6 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.686..11.4 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.667..11.2 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.648..11 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.633..10.8 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.62..10.6 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.608..10.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.592..10.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.577..10.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.513..9.04 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.498..8.85 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.482..8.66 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.407..7.73 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.361..7.21 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.311..5.58 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.295..5.37 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.176..2.97 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0591..0.831 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0429..0.492 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,20,21,22,23,24,25,26,27,40,41,42,43,44))  (cost=9.04 rows=20) (actual time=0.0254..0.184 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0177..0.112 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00474..0.00624 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00536..0.00686 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0945..0.0989 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0611..0.0626 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0182..0.0205 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00493..0.00779 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.107..0.112 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0701..0.0716 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0255..0.027 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0124..0.0174 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00631..0.00811 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00385..0.00385 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0714..0.0736 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0497..0.0504 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0234..0.0251 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0124..0.016 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: categoria (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.107..0.134 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0182..0.052 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'DROGA' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=59.3 rows=20) (actual time=0.0433..0.136 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='5')  (cost=59.3 rows=589) (actual time=0.0321..0.0622 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'DROGA'
```
```
-> Aggregate: count(0)  (cost=118 rows=1) (actual time=1.99..1.99 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='5')  (cost=59.3 rows=589) (actual time=0.0316..1.07 rows=589 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.777..11.9 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.763..11.7 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.75..11.5 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.731..11.2 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.713..11 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.697..10.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.681..10.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.661..10.5 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.648..10.2 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.598..9.08 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.581..8.88 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.566..8.67 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.499..7.68 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.472..7.19 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.343..5.51 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.329..5.31 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.18..2.82 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0636..0.703 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0464..0.439 rows=20 loops=1)
                                                                            -> Filter: (v.id in (4,21,38,55,72,89,106,123,140,157,174,191,208,225,242,259,276,293,310,327))  (cost=9.04 rows=20) (actual time=0.0264..0.184 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 4) OR (id = 21) OR (18 more)  (cost=9.04 rows=20) (actual time=0.02..0.117 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00342..0.00491 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.0037..0.00527 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0934..0.0978 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0592..0.0607 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0181..0.0205 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.0049..0.00774 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.111..0.116 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0715..0.073 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.026..0.0276 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.013..0.0179 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00638..0.00823 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00316..0.00316 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0746..0.0768 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0522..0.0529 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0248..0.0266 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0134..0.0172 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: hash do vestígio (admin)

```sql
SELECT v.id FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd') hh ON hh.id = v.id ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.127..0.132 rows=1 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=0.121..0.123 rows=1 loops=1)
        -> Stream results  (cost=4.62 rows=2) (actual time=0.0883..0.102 rows=1 loops=1)
            -> Nested loop inner join  (cost=4.62 rows=2) (actual time=0.0812..0.0921 rows=1 loops=1)
                -> Table scan on hh  (cost=2.16..3.42 rows=2) (actual time=0.0556..0.0603 rows=1 loops=1)
                    -> Union materialize with deduplication  (cost=0.9..0.9 rows=2) (actual time=0.0452..0.0452 rows=1 loops=1)
                        -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.0145..0.0191 rows=1 loops=1)
                        -> Index lookup on anexo using ix_anexo_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.00712..0.00712 rows=0 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.0115..0.0129 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd') hh ON hh.id = v.id
```
```
-> Aggregate: count(0)  (cost=4.83 rows=1) (actual time=0.103..0.107 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.62 rows=2) (actual time=0.0741..0.0942 rows=1 loops=1)
        -> Table scan on hh  (cost=2.16..3.42 rows=2) (actual time=0.0513..0.0595 rows=1 loops=1)
            -> Union materialize with deduplication  (cost=0.9..0.9 rows=2) (actual time=0.0413..0.0413 rows=1 loops=1)
                -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.0117..0.0166 rows=1 loops=1)
                -> Index lookup on anexo using ix_anexo_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.00726..0.00726 rows=0 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.011..0.0148 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00475 rows=1 loops=1)
```

#### vestigios: Filtro: responsável (nome completo) (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga CUSTODIA 0008%' ESCAPE '|' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2494 rows=20) (actual time=0.234..17.4 rows=20 loops=1)
    -> Nested loop inner join  (cost=2494 rows=20) (actual time=0.227..17.3 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.35 rows=180) (actual time=0.0265..1.89 rows=655 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA 0008%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0172..0.0174 rows=0.0305 loops=655)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00444..0.00702 rows=1 loops=655)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga CUSTODIA 0008%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=4621 rows=1) (actual time=271..271 rows=1 loops=1)
    -> Nested loop inner join  (cost=4511 rows=1100) (actual time=0.243..270 rows=298 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.0478..29.9 rows=10000 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA 0008%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0175..0.0177 rows=0.0298 loops=10000)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00422..0.00708 rows=1 loops=10000)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.698..11.6 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.675..11.4 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.656..11.2 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.643..11 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.626..10.8 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.607..10.6 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.589..10.4 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.57..10.2 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.557..9.95 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.503..8.83 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.484..8.63 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.469..8.44 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.4..7.52 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.357..7.05 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.308..5.5 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.295..5.31 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.166..2.9 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0621..0.84 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.044..0.507 rows=20 loops=1)
                                                                            -> Filter: (v.id in (7,61,88,115,142,169,196,223,250,277,304,358,385,439,466,520,547,601,628,655))  (cost=9.04 rows=20) (actual time=0.0263..0.187 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 7) OR (id = 61) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0186..0.114 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00544..0.00691 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00547..0.00693 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0905..0.095 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0563..0.0578 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0175..0.0198 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00494..0.00764 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.108..0.112 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0706..0.0721 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0256..0.0271 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0125..0.0175 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00636..0.00831 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00303..0.00303 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0685..0.0705 rows=0.45 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0483..0.049 rows=0.45 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0238..0.0254 rows=1 loops=38)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0125..0.0163 rows=0.711 loops=38)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: lacre exato (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0104..0.0147 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00482 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0129..0.0144 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00244..0.0044 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00524 rows=1 loops=1)
```

#### vestigios: Filtro: coleta num intervalo de 6 dias (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=33.9 rows=20) (actual time=1.1..1.19 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (cost=33.9 rows=163) (actual time=1.09..1.12 rows=20 loops=1)
        -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=33.9 rows=163) (actual time=0.0272..0.814 rows=163 loops=1)
            -> Covering index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000')  (cost=33.9 rows=163) (actual time=0.0172..0.297 rows=163 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000'
```
```
-> Aggregate: count(0)  (cost=50.2 rows=1) (actual time=1.11..1.11 rows=1 loops=1)
    -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=33.9 rows=163) (actual time=0.0224..0.846 rows=163 loops=1)
        -> Covering index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000')  (cost=33.9 rows=163) (actual time=0.0153..0.308 rows=163 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.626..11.9 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.612..11.7 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.599..11.5 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.585..11.3 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.572..11.1 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.558..10.9 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.545..10.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.532..10.5 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.519..10.3 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.468..9.1 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.455..8.91 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.442..8.71 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.383..7.71 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.358..7.22 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.31..5.57 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.296..5.37 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.174..2.97 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0596..0.833 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0434..0.481 rows=20 loops=1)
                                                                            -> Filter: (v.id in (4921,4922,4923,4924,4925,4926,4927,4928,4929,4930,4931,4932,4933,4934,4935,4936,4937,4938,4939,4940))  (cost=9.04 rows=20) (actual time=0.0268..0.177 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 4921) OR (id = 4922) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0183..0.107 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00461..0.00613 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00535..0.00688 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0942..0.0986 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0588..0.0603 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0183..0.0206 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00518..0.00796 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.108..0.112 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0696..0.0712 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0254..0.0271 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0129..0.0177 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00623..0.00808 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00312..0.00312 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0726..0.0748 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0501..0.0508 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0241..0.0257 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0126..0.0166 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: destinação DETERMINADA (admin)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=5.11..5.2 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=5.1..5.13 rows=20 loops=1)
        -> Stream results  (cost=91.9 rows=200) (actual time=0.0591..4.77 rows=200 loops=1)
            -> Nested loop inner join  (cost=91.9 rows=200) (actual time=0.0515..4.13 rows=200 loops=1)
                -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=21.9 rows=200) (actual time=0.0277..1.02 rows=200 loops=1)
                    -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=21.9 rows=200) (actual time=0.02..0.382 rows=200 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=50.1 rows=1) (actual time=0.00637..0.00791 rows=1 loops=200)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=112 rows=1) (actual time=4.43..4.43 rows=1 loops=1)
    -> Nested loop inner join  (cost=91.9 rows=200) (actual time=0.0419..4.1 rows=200 loops=1)
        -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=21.9 rows=200) (actual time=0.0232..1 rows=200 loops=1)
            -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=21.9 rows=200) (actual time=0.0165..0.378 rows=200 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=50.1 rows=1) (actual time=0.00626..0.00779 rows=1 loops=200)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.78..13.5 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.766..13.3 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.754..13.2 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.738..13 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.72..12.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.704..12.5 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.689..12.3 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.675..12.1 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.659..11.8 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.52..9.27 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.507..9.08 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.492..8.89 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.423..7.92 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.39..7.42 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.317..5.52 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.305..5.33 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.183..2.89 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0596..0.85 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0433..0.533 rows=20 loops=1)
                                                                            -> Filter: (v.id in (25,100,125,200,225,300,325,400,425,500,525,600,625,700,725,800,825,900,925,1000))  (cost=9.04 rows=20) (actual time=0.0254..0.193 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 25) OR (id = 100) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0182..0.121 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00557..0.00709 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00517..0.00667 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0889..0.0934 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0562..0.0577 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.017..0.019 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00497..0.00743 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.109..0.114 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0704..0.0719 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0259..0.0274 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0126..0.0177 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00623..0.00808 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00313..0.00313 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0834..0.0869 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0591..0.0605 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0292..0.0308 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0146..0.0214 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: com marca de não conformidade (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.custodia_comprometida = 1 ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.91 rows=2) (actual time=0.0497..1.19 rows=20 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1.91 rows=2) (actual time=0.0402..1.12 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.91 rows=20) (actual time=0.0203..0.648 rows=257 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=1145 rows=1) (actual time=35.9..35.9 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1046 rows=990) (actual time=0.0581..34.7 rows=750 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.041..18.1 rows=10000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.696..10.6 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.683..10.4 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.661..10.2 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.641..10 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.626..9.85 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.608..9.65 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.587..9.46 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.568..9.26 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.551..9.07 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.498..8.13 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.483..7.93 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.468..7.74 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.406..6.84 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.375..6.35 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.323..5.47 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.307..5.27 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.186..2.91 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0622..0.844 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0456..0.493 rows=20 loops=1)
                                                                            -> Filter: (v.id in (3,17,37,43,57,77,83,97,117,123,137,157,163,177,197,203,217,237,243,257))  (cost=9.04 rows=20) (actual time=0.025..0.183 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 3) OR (id = 17) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0179..0.113 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00444..0.00592 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.0058..0.00724 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.09..0.0951 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0576..0.0591 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0175..0.0198 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00448..0.0074 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.106..0.11 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0687..0.0702 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0249..0.0264 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0122..0.017 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00612..0.00788 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00324..0.00324 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0375..0.0375 rows=0 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0316..0.0316 rows=0 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0186..0.021 rows=1 loops=20)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0116..0.0116 rows=0 loops=20)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: custodiante = eu (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.custodiante_atual_id = '2' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=30.1 rows=20) (actual time=0.0513..0.247 rows=20 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=30.1 rows=297) (actual time=0.0414..0.159 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=30.1 rows=297) (actual time=0.0302..0.0737 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=59.8 rows=1) (actual time=2.07..2.07 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=30.1 rows=297) (actual time=0.0336..1.57 rows=297 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=30.1 rows=297) (actual time=0.0259..0.568 rows=297 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.716..11.8 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.699..11.6 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.682..11.4 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.663..11.2 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.634..11 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.621..10.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.606..10.6 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.592..10.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.577..10.2 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.524..9.11 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.511..8.91 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.496..8.72 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.434..7.77 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.405..7.3 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.346..5.61 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.332..5.42 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.198..2.9 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0777..0.851 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0544..0.534 rows=20 loops=1)
                                                                            -> Filter: (v.id in (27,81,108,135,162,189,216,243,270,297,324,378,405,459,486,540,567,621,648,675))  (cost=9.04 rows=20) (actual time=0.0324..0.217 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 27) OR (id = 81) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0214..0.138 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00545..0.00701 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00484..0.00643 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0893..0.0939 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0564..0.0579 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0176..0.0196 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00557..0.00822 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.112..0.117 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0723..0.0739 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0264..0.028 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.013..0.0181 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00645..0.00838 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00319..0.00319 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0752..0.0772 rows=0.45 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0536..0.0543 rows=0.45 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0247..0.0274 rows=1 loops=38)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0132..0.017 rows=0.711 loops=38)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Filtro: em trânsito para mim (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.868..0.951 rows=18 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=0.86..0.887 rows=18 loops=1)
        -> Stream results  (cost=12.6 rows=0.909) (actual time=0.141..0.807 rows=18 loops=1)
            -> Remove duplicate v rows using temporary table (weedout)  (cost=12.6 rows=0.909) (actual time=0.132..0.717 rows=18 loops=1)
                -> Nested loop inner join  (cost=12.6 rows=0.909) (actual time=0.121..0.641 rows=18 loops=1)
                    -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=6.3 rows=18) (actual time=0.083..0.119 rows=18 loops=1)
                    -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0505) (actual time=0.0154..0.0201 rows=1 loops=18)
                        -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00866..0.0103 rows=1 loops=18)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=12.7 rows=1) (actual time=0.705..0.709 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=12.6 rows=0.909) (actual time=0.113..0.667 rows=18 loops=1)
        -> Nested loop inner join  (cost=12.6 rows=0.909) (actual time=0.101..0.592 rows=18 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=6.3 rows=18) (actual time=0.069..0.102 rows=18 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0505) (actual time=0.0142..0.0188 rows=1 loops=18)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00781..0.00933 rows=1 loops=18)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=128 rows=18) (actual time=0.84..11.4 rows=18 loops=1)
    -> Nested loop left join  (cost=122 rows=18) (actual time=0.824..11.2 rows=18 loops=1)
        -> Nested loop left join  (cost=115 rows=18) (actual time=0.808..11 rows=18 loops=1)
            -> Nested loop left join  (cost=109 rows=18) (actual time=0.792..10.9 rows=18 loops=1)
                -> Nested loop left join  (cost=103 rows=18) (actual time=0.776..10.7 rows=18 loops=1)
                    -> Nested loop left join  (cost=96.3 rows=18) (actual time=0.76..10.5 rows=18 loops=1)
                        -> Nested loop left join  (cost=90 rows=18) (actual time=0.745..10.3 rows=18 loops=1)
                            -> Nested loop left join  (cost=83.7 rows=18) (actual time=0.73..10.2 rows=18 loops=1)
                                -> Nested loop left join  (cost=77.4 rows=18) (actual time=0.713..9.98 rows=18 loops=1)
                                    -> Nested loop left join  (cost=71.1 rows=18) (actual time=0.655..9.2 rows=18 loops=1)
                                        -> Nested loop left join  (cost=64.8 rows=18) (actual time=0.637..8.92 rows=18 loops=1)
                                            -> Nested loop left join  (cost=58.5 rows=18) (actual time=0.618..8.68 rows=18 loops=1)
                                                -> Nested loop left join  (cost=52.2 rows=18) (actual time=0.485..6.42 rows=18 loops=1)
                                                    -> Nested loop left join  (cost=45.9 rows=18) (actual time=0.457..5.95 rows=18 loops=1)
                                                        -> Nested loop left join  (cost=39.6 rows=18) (actual time=0.389..5.14 rows=18 loops=1)
                                                            -> Nested loop inner join  (cost=33.3 rows=18) (actual time=0.374..4.96 rows=18 loops=1)
                                                                -> Nested loop inner join  (cost=27 rows=18) (actual time=0.221..2.71 rows=18 loops=1)
                                                                    -> Nested loop inner join  (cost=20.7 rows=18) (actual time=0.0736..0.835 rows=18 loops=1)
                                                                        -> Nested loop inner join  (cost=14.4 rows=18) (actual time=0.0542..0.516 rows=18 loops=1)
                                                                            -> Filter: (v.id in (513,1053,1593,2133,2673,3213,3753,4293,4833,5373,5913,6453,6993,7533,8073,8613,9153,9693))  (cost=8.14 rows=18) (actual time=0.0346..0.199 rows=18 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 513) OR (id = 1053) OR (16 more)  (cost=8.14 rows=18) (actual time=0.027..0.134 rows=18 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.256 rows=1) (actual time=0.00768..0.00916 rows=1 loops=18)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.256 rows=1) (actual time=0.00672..0.00824 rows=1 loops=18)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.256 rows=1) (actual time=0.0912..0.0956 rows=1 loops=18)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.256 rows=1) (actual time=0.0586..0.0601 rows=1 loops=18)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0175..0.0194 rows=1 loops=54)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00621..0.0086 rows=1 loops=54)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.256 rows=1) (actual time=0.112..0.117 rows=1 loops=18)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.256 rows=1) (actual time=0.0748..0.0763 rows=1 loops=18)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0262..0.0277 rows=1 loops=54)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0132..0.0181 rows=1 loops=54)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00676..0.00864 rows=1 loops=54)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.256 rows=1) (actual time=0.00331..0.00331 rows=0 loops=18)
                                                        -> Filter: (a.id = (select #4))  (cost=0.256 rows=1) (actual time=0.0384..0.0384 rows=0 loops=18)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.256 rows=1) (actual time=0.0323..0.0323 rows=0 loops=18)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0215..0.0233 rows=1 loops=18)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0132..0.0132 rows=0 loops=18)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.111..0.138 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0177..0.0568 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'DROGA' AND v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000' ORDER BY v.data_hora_coleta DESC, v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=75 rows=0.822) (actual time=0.619..1.14 rows=1 loops=1)
    -> Nested loop inner join  (cost=75 rows=0.822) (actual time=0.613..1.13 rows=1 loops=1)
        -> Filter: ((v.tipo_vestigio_id = '5') and (v.estado = 'Armazenado'))  (cost=73.6 rows=3.92) (actual time=0.579..1.07 rows=2 loops=1)
            -> Index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000') (reverse), with index condition: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=73.6 rows=163) (actual time=0.119..0.802 rows=163 loops=1)
        -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=0.255 rows=0.21) (actual time=0.0221..0.0245 rows=0.5 loops=2)
            -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.0111..0.0131 rows=1 loops=2)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'DROGA' AND v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000'
```
```
-> Aggregate: count(0)  (cost=75.1 rows=1) (actual time=0.992..0.994 rows=1 loops=1)
    -> Nested loop inner join  (cost=75 rows=0.822) (actual time=0.505..0.98 rows=1 loops=1)
        -> Filter: ((v.tipo_vestigio_id = '5') and (v.estado = 'Armazenado'))  (cost=73.6 rows=3.92) (actual time=0.368..0.921 rows=2 loops=1)
            -> Index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000'), with index condition: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=73.6 rows=163) (actual time=0.0544..0.643 rows=163 loops=1)
        -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=0.255 rows=0.21) (actual time=0.0174..0.0196 rows=0.5 loops=2)
            -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00807..0.0095 rows=1 loops=2)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00384 rows=1 loops=1)
```

#### vestigios: Combinação: três estados + responsável, por tipo, página 3 (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|' ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 40
```
```
-> Limit/Offset: 20/40 row(s)  (actual time=130..130 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 60 row(s) per chunk  (actual time=130..130 rows=60 loops=1)
        -> Stream results  (cost=2876 rows=278) (actual time=0.43..123 rows=2405 loops=1)
            -> Nested loop inner join  (cost=2876 rows=278) (actual time=0.417..110 rows=2405 loops=1)
                -> Nested loop inner join  (cost=2001 rows=2500) (actual time=0.379..43.6 rows=2500 loops=1)
                    -> Index range scan on v using ix_vestigio_estado over (estado = 'Periciado') OR (estado = 'Recebido'), with index condition: (v.estado in ('Recebido','Periciado'))  (cost=1126 rows=2500) (actual time=0.354..10.1 rows=2500 loops=1)
                    -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00399..0.00552 rows=1 loops=2500)
                -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0126..0.0171 rows=0.962 loops=2500)
                    -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00466..0.00626 rows=1 loops=2500)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=2028 rows=1) (actual time=85..85 rows=1 loops=1)
    -> Nested loop inner join  (cost=2001 rows=278) (actual time=0.224..79.1 rows=2405 loops=1)
        -> Index range scan on v using ix_vestigio_estado over (estado = 'Periciado') OR (estado = 'Recebido'), with index condition: (v.estado in ('Recebido','Periciado'))  (cost=1126 rows=2500) (actual time=0.177..10.1 rows=2500 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0124..0.0181 rows=0.962 loops=2500)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00486..0.00678 rows=1 loops=2500)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.788..11.7 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.773..11.5 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.758..11.3 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.742..11.1 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.73..10.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.716..10.7 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.703..10.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.689..10.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.676..10.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.622..9.24 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.609..9.05 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.596..8.86 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.515..7.88 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.488..7.35 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.339..5.47 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.32..5.27 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.184..2.8 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0674..0.768 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0518..0.461 rows=20 loops=1)
                                                                            -> Filter: (v.id in (3016,3050,3135,3169,3288,3356,3390,3475,3509,3628,3696,3730,3815,3849,3968,4036,4070,4155,4189,4308))  (cost=9.04 rows=20) (actual time=0.0274..0.193 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 3016) OR (id = 3050) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0203..0.122 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00361..0.00505 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00516..0.00666 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0887..0.0933 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0558..0.0573 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0174..0.0195 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00578..0.00814 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.11..0.115 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0717..0.0732 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0261..0.0276 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.013..0.018 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00638..0.00828 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00326..0.00326 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0835..0.0862 rows=0.6 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0563..0.0572 rows=0.6 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0254..0.027 rows=1 loops=44)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0131..0.0174 rows=0.818 loops=44)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: rotulo asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0337..0.129 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.118 rows=20) (actual time=0.0261..0.0596 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.67..1.67 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.777..12.1 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.759..11.9 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.739..11.7 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.723..11.5 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.706..11.3 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.688..11.1 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.668..10.9 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.652..10.7 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.636..10.5 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.578..9.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.562..9.19 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.546..8.98 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.481..7.93 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.45..7.39 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.39..5.59 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.374..5.39 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.211..2.83 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0738..0.839 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0534..0.544 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=9.04 rows=20) (actual time=0.0318..0.208 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0218..0.128 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00675..0.00827 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00358..0.0052 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0856..0.0907 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0558..0.0574 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.017..0.0187 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00644..0.00846 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.115..0.12 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0758..0.0773 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0274..0.0289 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0136..0.019 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00702..0.00912 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00339..0.00339 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.079..0.0819 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0549..0.0557 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0267..0.0282 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0144..0.0188 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: estado asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.estado ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0276..0.129 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=0.118 rows=20) (actual time=0.02..0.0575 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.29..1.3 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.667..11.7 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.653..11.5 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.641..11.3 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.623..11.1 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.604..10.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.589..10.7 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.577..10.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.56..10.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.54..10.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.492..9.1 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.48..8.91 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.467..8.72 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.416..7.8 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.393..7.28 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.328..5.57 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.315..5.38 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.191..2.92 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0591..0.818 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0426..0.541 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,20,21,22,23,24,25,26,27,40,41,42,43,44))  (cost=9.04 rows=20) (actual time=0.0254..0.216 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0183..0.147 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00585..0.00734 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00378..0.00523 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0922..0.0967 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0584..0.0599 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0177..0.0201 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00562..0.00821 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.111..0.115 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0719..0.0734 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0263..0.0279 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0135..0.0185 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00706..0.00895 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00318..0.00318 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0758..0.0781 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0532..0.054 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0251..0.0272 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0132..0.0169 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: tipo asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=101..101 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 20 row(s) per chunk  (actual time=101..101 rows=20 loops=1)
        -> Stream results  (cost=999 rows=9900) (actual time=0.0962..83.2 rows=10000 loops=1)
            -> Nested loop inner join  (cost=999 rows=9900) (actual time=0.0829..50 rows=10000 loops=1)
                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0211..0.0897 rows=17 loops=1)
                -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id=t.id)  (cost=3.85 rows=582) (actual time=0.0377..1.06 rows=588 loops=17)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.33..1.33 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.771..11.8 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.751..11.6 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.736..11.4 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.721..11.2 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.706..11 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.69..10.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.672..10.6 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.649..10.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.63..10.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.572..9.11 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.55..8.89 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.531..8.68 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.47..7.67 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.444..7.16 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.382..5.41 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.363..5.21 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.203..2.72 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0786..0.762 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0586..0.492 rows=20 loops=1)
                                                                            -> Filter: (v.id in (7,24,41,58,75,92,109,126,143,160,177,194,211,228,245,262,279,296,313,330))  (cost=9.04 rows=20) (actual time=0.0305..0.206 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 7) OR (id = 24) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0216..0.132 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00459..0.00608 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00408..0.00561 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0847..0.0892 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0543..0.0558 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0165..0.0184 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00612..0.00836 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.112..0.116 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0728..0.0742 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0261..0.0276 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.013..0.0182 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00658..0.00872 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00341..0.00341 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0778..0.08 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0533..0.054 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0255..0.0274 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0136..0.0177 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: procedimento asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id ORDER BY pr.numero ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=101..101 rows=20 loops=1)
    -> Sort: pr.numero, v.id, limit input to 20 row(s) per chunk  (actual time=101..101 rows=20 loops=1)
        -> Stream results  (cost=1071 rows=10296) (actual time=0.0883..83.3 rows=10000 loops=1)
            -> Nested loop inner join  (cost=1071 rows=10296) (actual time=0.075..50.8 rows=10000 loops=1)
                -> Covering index scan on pr using uq_processo_numero  (cost=10.7 rows=104) (actual time=0.0221..0.22 rows=104 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.393 rows=99) (actual time=0.0236..0.183 rows=96.2 loops=104)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.29..1.3 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.761..12.2 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.744..12 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.725..11.7 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.71..11.5 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.694..11.3 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.677..11.1 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.655..10.9 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.636..10.7 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.62..10.5 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.534..9.37 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.515..9.17 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.5..8.96 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.441..7.92 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.413..7.39 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.347..5.64 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.333..5.43 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.185..2.93 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0687..0.818 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0486..0.536 rows=20 loops=1)
                                                                            -> Filter: (v.id in (301,302,303,304,305,306,307,308,309,310,311,312,313,314,315,316,317,318,319,320))  (cost=9.04 rows=20) (actual time=0.0262..0.211 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 301) OR (id = 302) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0195..0.137 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00628..0.00775 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00383..0.00545 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0927..0.0972 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0562..0.0577 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.018..0.0202 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00639..0.00882 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.112..0.117 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0723..0.0738 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0264..0.0279 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0133..0.0183 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00682..0.00875 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00327..0.00327 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0778..0.0801 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0548..0.0556 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0258..0.0275 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0138..0.018 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: coleta asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.data_hora_coleta ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0262..0.119 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_coleta  (cost=0.118 rows=20) (actual time=0.0185..0.053 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.31..1.31 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.738..11.8 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.718..11.6 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.705..11.4 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.692..11.1 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.677..10.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.659..10.7 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.638..10.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.617..10.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.597..10.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.533..9.22 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.518..9.02 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.503..8.82 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.415..7.73 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.387..7.2 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.324..5.49 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.308..5.28 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.172..2.79 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0625..0.79 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0448..0.505 rows=20 loops=1)
                                                                            -> Filter: (v.id in (7548,1,7549,2,7550,3,7551,4,7552,5,7553,6,7554,7,7555,8,7556,9,7557,10))  (cost=9.04 rows=20) (actual time=0.0263..0.192 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0182..0.12 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00608..0.00761 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00444..0.00595 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.087..0.0916 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0554..0.057 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0172..0.0191 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00581..0.00832 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.112..0.117 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0736..0.0752 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0265..0.028 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.013..0.0182 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00663..0.00857 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00385..0.00385 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0755..0.0778 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0529..0.0536 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0247..0.0265 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0131..0.0169 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### painel: Painel: admin (admin)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=2036 rows=8) (actual time=13.4..33.6 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=1046 rows=9900) (actual time=0.043..17 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=1145 rows=1) (actual time=37.1..37.1 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1046 rows=990) (actual time=0.0587..36 rows=750 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.042..19.2 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('CustodiaComprometida')
```
```
-> Aggregate: count(0)  (cost=109 rows=1) (actual time=1.77..1.77 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='CustodiaComprometida')  (cost=58.9 rows=500) (actual time=0.029..0.97 rows=500 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=11.7 rows=1) (actual time=0.706..0.708 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=10.7 rows=10.4) (actual time=0.02..0.535 rows=104 loops=1)
        -> Table scan on processo  (cost=10.7 rows=104) (actual time=0.0129..0.2 rows=104 loops=1)
```

#### painel: Painel: central (central)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=2036 rows=8) (actual time=13.3..33.4 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=1046 rows=9900) (actual time=0.0444..16.7 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=1145 rows=1) (actual time=37.2..37.2 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1046 rows=990) (actual time=0.0582..36 rows=750 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.0415..19.1 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=12.7 rows=1) (actual time=0.697..0.701 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=12.6 rows=0.909) (actual time=0.115..0.661 rows=18 loops=1)
        -> Nested loop inner join  (cost=12.6 rows=0.909) (actual time=0.102..0.589 rows=18 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=6.3 rows=18) (actual time=0.0677..0.103 rows=18 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0505) (actual time=0.0136..0.0184 rows=1 loops=18)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00733..0.00897 rows=1 loops=18)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Recebido', 'Periciado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=31 rows=1) (actual time=0.697..0.699 rows=1 loops=1)
    -> Filter: ((v.custodiante_atual_id = 2) and (v.estado in ('Recebido','Periciado')))  (cost=21.5 rows=95) (actual time=0.0314..0.54 rows=95 loops=1)
        -> Covering index range scan on v using ix_vestigio_custodiante_estado over (custodiante_atual_id = 2 AND estado = 'Periciado') OR (custodiante_atual_id = 2 AND estado = 'Recebido')  (cost=21.5 rows=95) (actual time=0.0224..0.22 rows=95 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.custodiante_atual_id = '2' AND EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=72.5 rows=1) (actual time=3.78..3.78 rows=1 loops=1)
    -> Nested loop semijoin  (cost=70 rows=25.1) (actual time=0.747..3.76 rows=6 loops=1)
        -> Filter: (v.custodiante_atual_id = 2)  (cost=18.2 rows=148) (actual time=0.0273..1.11 rows=148 loops=1)
            -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Armazenado')  (cost=18.2 rows=148) (actual time=0.0197..0.434 rows=148 loops=1)
        -> Filter: (dd.situacao = 'DETERMINADA')  (cost=0.0424 rows=0.169) (actual time=0.0122..0.0122 rows=0.0405 loops=148)
            -> Index lookup on dd using ix_descarte_vestigio (vestigio_id=v.id)  (cost=0.0424 rows=1) (actual time=0.00477..0.00477 rows=0.0405 loops=148)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Coletado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=1.16 rows=1) (actual time=0.0247..0.0265 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=1.06 rows=1) (actual time=0.0172..0.0172 rows=0 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Coletado')  (cost=1.06 rows=1) (actual time=0.0115..0.0115 rows=0 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=11.7 rows=1) (actual time=0.722..0.723 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=10.7 rows=10.4) (actual time=0.0201..0.556 rows=104 loops=1)
        -> Table scan on processo  (cost=10.7 rows=104) (actual time=0.0129..0.21 rows=104 loops=1)
```

#### movimentacoes: Página 1 (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' ORDER BY rl.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=8149 rows=19.1) (actual time=0.0929..1.08 rows=20 loops=1)
    -> Nested loop inner join  (cost=8149 rows=19.1) (actual time=0.0872..0.999 rows=20 loops=1)
        -> Nested loop inner join  (cost=4076 rows=19.1) (actual time=0.0628..0.689 rows=20 loops=1)
            -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=3.09 rows=19.1) (actual time=0.04..0.339 rows=20 loops=1)
                -> Index scan on rl using PRIMARY (reverse)  (cost=3.09 rows=39) (actual time=0.0209..0.2 rows=44 loops=1)
            -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00631..0.00774 rows=1 loops=20)
        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00526..0.00687 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA'
```
```
-> Aggregate: count(0)  (cost=11596 rows=1) (actual time=443..443 rows=1 loops=1)
    -> Nested loop inner join  (cost=9968 rows=16284) (actual time=0.0839..415 rows=17500 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=4268 rows=16284) (actual time=0.062..176 rows=17500 loops=1)
            -> Table scan on rl  (cost=4268 rows=33309) (actual time=0.0463..79.5 rows=37000 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00459..0.00609 rows=1 loops=17500)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (117,20,116,18,115,17,114,16,113,15,112,14,111,13,109,12,106,2,105,38,104,37))  (cost=9.92 rows=22) (actual time=0.0242..0.226 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 2) OR (id = 12) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0175..0.0904 rows=22 loops=1)
```

#### movimentacoes: Última página (875) (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' ORDER BY rl.id DESC LIMIT 20 OFFSET 17480
```
```
-> Limit/Offset: 20/17480 row(s)  (actual time=807..807 rows=20 loops=1)
    -> Sort row IDs: rl.id DESC, limit input to 17500 row(s) per chunk  (actual time=732..771 rows=17500 loops=1)
        -> Table scan on <temporary>  (cost=16795..17002 rows=16335) (actual time=618..702 rows=17500 loops=1)
            -> Temporary table  (cost=16795..16795 rows=16335) (actual time=618..618 rows=17500 loops=1)
                -> Nested loop inner join  (cost=15162 rows=16335) (actual time=0.204..572 rows=17500 loops=1)
                    -> Nested loop inner join  (cost=3467 rows=9900) (actual time=0.156..71.2 rows=10000 loops=1)
                        -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0129..0.0886 rows=17 loops=1)
                        -> Index lookup on v using ix_vestigio_tipo (tipo_vestigio_id=t.id)  (cost=149 rows=582) (actual time=0.126..2.22 rows=588 loops=17)
                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.844 rows=1.65) (actual time=0.0207..0.0389 rows=1.75 loops=10000)
                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.844 rows=3.38) (actual time=0.00736..0.0214 rows=3.7 loops=10000)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA'
```
```
-> Aggregate: count(0)  (cost=11596 rows=1) (actual time=485..485 rows=1 loops=1)
    -> Nested loop inner join  (cost=9968 rows=16284) (actual time=0.0878..456 rows=17500 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=4268 rows=16284) (actual time=0.0615..197 rows=17500 loops=1)
            -> Table scan on rl  (cost=4268 rows=33309) (actual time=0.0448..88.9 rows=37000 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.0049..0.00653 rows=1 loops=17500)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (51,20,49,18,48,17,47,16,46,15,45,14,44,13,43,12,42,11,41,10))  (cost=9.02 rows=20) (actual time=0.0258..0.157 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 10) OR (id = 11) OR (18 more)  (cost=9.02 rows=20) (actual time=0.018..0.0878 rows=20 loops=1)
```

#### movimentacoes: Filtro: rótulo exato (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND v.rotulo_evidencia = 'RE-2026-5002' ORDER BY rl.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.2 rows=1.96) (actual time=0.0478..0.0774 rows=2 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=1.2 rows=1.96) (actual time=0.0411..0.0645 rows=2 loops=1)
        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='5002') (reverse)  (cost=1.2 rows=4) (actual time=0.0189..0.0408 rows=4 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND v.rotulo_evidencia = 'RE-2026-5002'
```
```
-> Aggregate: count(0)  (cost=1.39 rows=1) (actual time=0.0686..0.0719 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=1.2 rows=1.96) (actual time=0.0309..0.0543 rows=2 loops=1)
        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='5002')  (cost=1.2 rows=4) (actual time=0.0159..0.0288 rows=4 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN ('156', '16')
```
```
-> Filter: (interveniente.id in (156,16))  (cost=0.91 rows=2) (actual time=0.0248..0.0449 rows=2 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 16) OR (id = 156)  (cost=0.91 rows=2) (actual time=0.0142..0.021 rows=2 loops=1)
```

#### movimentacoes: Filtro: rótulo por trecho (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|') …
```
```
-> Limit: 20 row(s)  (actual time=39.8..39.9 rows=20 loops=1)
    -> Sort row IDs: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=39.8..39.8 rows=20 loops=1)
        -> Table scan on <temporary>  (cost=4570..4616 rows=3428) (actual time=39.6..39.7 rows=20 loops=1)
            -> Temporary table  (cost=4570..4570 rows=3428) (actual time=39.6..39.6 rows=20 loops=1)
                -> Nested loop inner join  (cost=4228 rows=3428) (actual time=20.7..39.5 rows=20 loops=1)
                    -> Nested loop inner join  (cost=1773 rows=2078) (actual time=20.6..38.9 rows=10 loops=1)
                        -> Filter: ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|'))  (cost=1046 rows=2078) (actual time=20.6..38.8 rows=10 loops=1)
                            -> Table scan on v  (cost=1046 rows=9900) (actual time=0.205..19.6 rows=10000 loops=1)
                        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00533..0.00696 rows=1 loops=10)
                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.844 rows=1.65) (actual time=0.0255..0.0444 rows=2 loops=10)
                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.844 rows=3.38) (actual time=0.00904..0.0229 rows=3.8 loops=10)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=3843 rows=1) (actual time=40.6..40.6 rows=1 loops=1)
    -> Nested loop inner join  (cost=3500 rows=3428) (actual time=21.3..40.6 rows=20 loops=1)
        -> Filter: ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|'))  (cost=1046 rows=2078) (actual time=21.2..40.1 rows=10 loops=1)
            -> Table scan on v  (cost=1046 rows=9900) (actual time=0.106..20.2 rows=10000 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.844 rows=1.65) (actual time=0.0213..0.0361 rows=2 loops=10)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.844 rows=3.38) (actual time=0.0107..0.0197 rows=3.8 loops=10)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (165,24,164,23,163,22,162,21,161,20,158,18,157,17,156,16,155,15,154,14))  (cost=9.02 rows=20) (actual time=0.0314..0.202 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 14) OR (id = 15) OR (18 more)  (cost=9.02 rows=20) (actual time=0.0239..0.107 rows=20 loops=1)
```

#### arquivo: Página 1 (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.117..0.145 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0228..0.06 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=464 rows=20) (actual time=0.136..0.245 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=464 rows=4000) (actual time=0.113..0.15 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=864 rows=1) (actual time=16.8..16.8 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.058..9.04 rows=4000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.655..14.4 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.642..14 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.63..13.7 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.616..13.3 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.601..13 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.588..12.6 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.577..12.2 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.561..11.9 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.548..11.5 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.503..10.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.491..10.2 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.478..10 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.394..9.11 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.363..8.49 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.304..6.71 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.292..6.49 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.166..3.65 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0611..0.999 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0458..0.58 rows=20 loops=1)
                                                                            -> Filter: (v.id in (10000,9987,9986,9985,9984,9983,9982,9981,9980,9967,9966,9965,9964,9963,9962,9961,9960,9947,9946,9945))  (cost=9.04 rows=20) (actual time=0.0258..0.189 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 9945) OR (id = 9946) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0191..0.106 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00506..0.00761 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00608..0.00801 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.114..0.12 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0727..0.0746 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0217..0.0242 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00614..0.00931 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.125..0.131 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0836..0.0855 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0286..0.0302 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0141..0.0193 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00658..0.0084 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00366..0.00366 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0778..0.0805 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0538..0.0547 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0252..0.0271 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0134..0.0172 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### arquivo: Última página (200) (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.156..0.182 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0205..0.0793 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 3980
```
```
-> Limit/Offset: 20/3980 row(s)  (cost=464 rows=20) (actual time=14.1..14.2 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=464 rows=4000) (actual time=0.0696..7.68 rows=4000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=864 rows=1) (actual time=16.6..16.6 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.0443..10.1 rows=4000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.743..14.6 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.724..14.3 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.704..14.1 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.687..13.8 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.671..13.6 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.655..13.3 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.639..13.1 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.623..12.8 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.607..12.6 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.548..11.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.532..11.1 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.516..10.8 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.446..9.59 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.403..8.96 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.345..6.66 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.329..6.38 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.202..3.27 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0802..0.927 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0592..0.616 rows=20 loops=1)
                                                                            -> Filter: (v.id in (44,43,42,41,40,27,26,25,24,23,22,21,20,7,6,5,4,3,2,1))  (cost=9.04 rows=20) (actual time=0.0357..0.259 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0271..0.174 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.0063..0.00811 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00424..0.00603 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.102..0.108 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0695..0.0713 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0205..0.0224 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00752..0.00997 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.139..0.144 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0914..0.0932 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0332..0.0353 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0162..0.0227 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00819..0.0108 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00448..0.00448 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.103..0.106 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0734..0.0744 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0351..0.0373 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0183..0.0232 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### arquivo: Filtro: rótulo exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.152..0.211 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0167..0.0744 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002' AND v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0108..0.0156 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00524 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002' AND v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0142..0.0156 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00468 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00293..0.00489 rows=1 loops=1)
```

#### arquivo: Filtro: lacre exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.142..0.168 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.017..0.0666 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00999..0.0144 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00475 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0137..0.0156 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00426 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00517 rows=1 loops=1)
```

#### usuarios: Página 1 (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=136 rows=20) (actual time=1.32..1.98 rows=20 loops=1)
    -> Nested loop inner join  (cost=136 rows=300) (actual time=1.32..1.85 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.29..1.36 rows=20 loops=1)
            -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0419..0.675 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.25 rows=1) (actual time=0.00661..0.00961 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id
```
```
-> Aggregate: count(0)  (cost=62.1 rows=1) (actual time=3.47..3.47 rows=1 loops=1)
    -> Nested loop inner join  (cost=32.1 rows=300) (actual time=0.0447..2.59 rows=300 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0133..0.0272 rows=5 loops=1)
        -> Covering index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=1.47 rows=60) (actual time=0.01..0.181 rows=60 loops=5)
```

#### usuarios: Filtro: texto (nome ou login) (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|') ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=77 rows=20) (actual time=1.56..1.86 rows=20 loops=1)
    -> Nested loop inner join  (cost=77 rows=300) (actual time=1.55..1.8 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.53..1.56 rows=20 loops=1)
            -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=31.2 rows=300) (actual time=1.02..1.39 rows=72 loops=1)
                -> Table scan on i  (cost=31.2 rows=300) (actual time=0.042..0.683 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.252 rows=1) (actual time=0.00342..0.00477 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=55.8 rows=1) (actual time=1.85..1.86 rows=1 loops=1)
    -> Nested loop inner join  (cost=49.5 rows=63) (actual time=0.879..1.74 rows=72 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.011..0.0214 rows=5 loops=1)
        -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=4 rows=12.6) (actual time=0.212..0.292 rows=14.4 loops=5)
            -> Index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=4 rows=60) (actual time=0.0121..0.155 rows=60 loops=5)
```

#### processos: Página 1 (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.89 rows=2) (actual time=0.0334..0.31 rows=20 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=1.89 rows=2) (actual time=0.0267..0.208 rows=20 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=1.89 rows=20) (actual time=0.0196..0.109 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=11.7 rows=1) (actual time=0.676..0.677 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=10.7 rows=10.4) (actual time=0.018..0.515 rows=104 loops=1)
        -> Table scan on processo  (cost=10.7 rows=104) (actual time=0.0118..0.195 rows=104 loops=1)
```

#### processos: Filtro: texto (número) (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000051/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2.01 rows=0.42) (actual time=0.376..0.569 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000051/2026%' escape '|') or (processo.nome_operacao like '%NF 000051/2026%' escape '|')))  (cost=2.01 rows=0.42) (actual time=0.37..0.559 rows=1 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=2.01 rows=20) (actual time=0.022..0.305 rows=104 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000051/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=10.9 rows=1) (actual time=0.424..0.428 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000051/2026%' escape '|') or (processo.nome_operacao like '%NF 000051/2026%' escape '|')))  (cost=10.6 rows=2.18) (actual time=0.215..0.416 rows=1 loops=1)
        -> Table scan on processo  (cost=10.6 rows=104) (actual time=0.0125..0.205 rows=104 loops=1)
```

#### detalhe: Detalhe do vestígio (admin)

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Limit: 1 row(s)  (cost=0..0 rows=1) (actual time=0.00957..0.0129 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00286 rows=1 loops=1)
```

```sql
SELECT l.id, l.numero, l.versao, l.conteudo, l.hash_laudo AS hashLaudo, l.hash_vestigios AS hashVestigios, l.assinado_em AS assinadoEm, ax.id AS arquivoId, ax.nome_arquivo AS arquivoNome, ax.tamanho_bytes AS arquivoTamanho, ax.hash_sha256 AS arquivoSha256 FROM laudo l JOIN pericia p ON p.id = l.pericia_id LEFT JOIN anexo ax ON ax.id = l.anexo_pdf_id WHERE p.vestigio_id = '5002' AND l.assinado_em IS NOT NULL ORDER BY l.versao DESC LIMIT 1
```
```
-> Limit: 1 row(s)  (cost=1.05 rows=1) (actual time=0.0511..0.0511 rows=0 loops=1)
    -> Nested loop left join  (cost=1.05 rows=1) (actual time=0.0448..0.0448 rows=0 loops=1)
        -> Nested loop inner join  (cost=0.7 rows=1) (actual time=0.0387..0.0387 rows=0 loops=1)
            -> Sort row IDs: l.versao DESC  (cost=0.35 rows=1) (actual time=0.0324..0.0324 rows=0 loops=1)
                -> Filter: (l.assinado_em is not null)  (cost=0.35 rows=1) (actual time=0.0175..0.0175 rows=0 loops=1)
                    -> Table scan on l  (cost=0.35 rows=1) (actual time=0.00852..0.00852 rows=0 loops=1)
            -> Filter: (p.vestigio_id = 5002)  (cost=0.35 rows=1) (never executed)
                -> Single-row index lookup on p using PRIMARY (id=l.pericia_id)  (cost=0.35 rows=1) (never executed)
        -> Single-row index lookup on ax using PRIMARY (id=l.anexo_pdf_id)  (cost=0.35 rows=1) (never executed)
```

#### detalhe: Linha do tempo do vestígio (admin)

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Limit: 1 row(s)  (cost=0..0 rows=1) (actual time=0.00964..0.0134 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00335 rows=1 loops=1)
```

```sql
SELECT id, operation_id AS operationId, tipo_envelope AS tipoEnvelope, envelope_json AS envelopeJson, hash_canonico AS hashCanonico, comando_json AS comandoJson, agregado_id AS agregadoId, solicitante_id AS solicitanteId, entidade_origem AS entidadeOrigem, registro_origem_id AS registroOrigemId, evento, vestigio_id AS vestigioId, estado, tentativas, lease_ate AS leaseAte, lease_token AS leaseToken, proxima_tentativa_em AS proximaTentativaEm, expires_at AS expiraEm, tx_hash AS txHash, bloco, erro, erro_codigo AS erroCodigo, criado_em AS criadoEm, ancorado_em AS ancoradoEm FROM registro_ledger W …
```
```
-> Index lookup on registro_ledger using ix_registro_ledger_vestigio (vestigio_id=5002), with index condition: (registro_ledger.vestigio_id = 5002)  (cost=1.4 rows=4) (actual time=0.0249..0.0448 rows=4 loops=1)
```

#### externo: Vestígios: página 1 (externo)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.418000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=18.9..19 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=18.9..18.9 rows=20 loops=1)
        -> Stream results  (cost=12.4 rows=99) (actual time=0.075..15.7 rows=2000 loops=1)
            -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.0679..9.62 rows=2000 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.418')))  (cost=2.25 rows=1) (actual time=0.0279..0.134 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0163..0.0554 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.0177..0.17 rows=100 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.418000'))
```
```
-> Aggregate: count(0)  (cost=22.3 rows=1) (actual time=12.2..12.2 rows=1 loops=1)
    -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.0501..9.28 rows=2000 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.418')))  (cost=2.25 rows=1) (actual time=0.0201..0.142 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.011..0.0502 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.0152..0.163 rows=100 loops=20)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.736..14.2 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.713..13.9 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.692..13.5 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.67..13.2 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.652..12.8 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.636..12.5 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.614..12.2 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.593..11.9 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.575..11.6 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.521..10.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.5..10.2 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.482..9.96 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.411..8.9 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.381..8.26 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.333..6.54 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.318..6.34 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.193..3.49 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0615..0.939 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0456..0.569 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=9.04 rows=20) (actual time=0.0249..0.187 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0177..0.102 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00487..0.00673 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00519..0.00699 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.11..0.116 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0722..0.074 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0203..0.0229 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.0052..0.00807 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.125..0.131 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0827..0.0845 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0284..0.03 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0141..0.0192 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00641..0.00823 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00327..0.00327 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0746..0.0773 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0511..0.052 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0243..0.0262 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0124..0.0167 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### externo: Vestígios: filtro de estado Armazenado (externo)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.491000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.97..9.05 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=8.96..8.99 rows=20 loops=1)
        -> Stream results  (cost=4.63 rows=12.4) (actual time=0.0592..7.6 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0511..4.85 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.491')))  (cost=2.25 rows=1) (actual time=0.0245..0.139 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0145..0.0608 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00849..0.0935 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.491000'))
```
```
-> Aggregate: count(0)  (cost=5.87 rows=1) (actual time=5.56..5.56 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0439..4.35 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.491')))  (cost=2.25 rows=1) (actual time=0.0205..0.132 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0109..0.0455 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00759..0.0861 rows=40 loops=20)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.653..14.7 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.639..14.3 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.626..14 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.614..13.7 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.602..13.4 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.588..13 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.576..12.6 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.563..12.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.548..12 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.496..10.9 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.477..10.6 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.462..10.4 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.406..9.42 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.378..8.84 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.317..6.98 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.298..6.75 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.179..3.72 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0601..0.968 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0448..0.555 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,20,21,22,23,24,25,26,27,40,41,42,43,44))  (cost=9.04 rows=20) (actual time=0.0233..0.209 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0167..0.129 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00501..0.00688 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00552..0.00734 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.12..0.126 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0751..0.077 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.022..0.0254 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00627..0.00931 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.135..0.14 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0887..0.0906 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0307..0.0327 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.0149..0.0204 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00662..0.00862 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00374..0.00374 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0805..0.0839 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0555..0.0566 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0256..0.0275 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0132..0.017 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### externo: Arquivo: página 1 (externo)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.102..0.127 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0177..0.0502 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.553000')) ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.33..8.56 rows=20 loops=1)
    -> Sort: v.id DESC, limit input to 20 row(s) per chunk  (actual time=8.33..8.39 rows=20 loops=1)
        -> Stream results  (cost=4.63 rows=12.4) (actual time=0.0596..7 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0507..4.53 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.553')))  (cost=2.25 rows=1) (actual time=0.023..0.133 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0119..0.0536 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00793..0.0902 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.553000'))
```
```
-> Aggregate: count(0)  (cost=5.87 rows=1) (actual time=6.52..6.52 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0459..5.08 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.553')))  (cost=2.25 rows=1) (actual time=0.0191..0.135 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0115..0.0572 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00751..0.0942 rows=40 loops=20)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=0.846..12.4 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=0.823..12.2 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=0.801..11.9 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=0.783..11.7 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=0.764..11.5 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=0.747..11.3 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=0.728..11 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=0.71..10.8 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=0.691..10.6 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=0.63..9.64 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=0.611..9.43 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=0.59..9.23 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=0.516..8.24 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=0.482..7.68 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=0.406..5.78 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=0.384..5.55 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=0.218..2.85 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=0.0897..0.815 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=0.0625..0.537 rows=20 loops=1)
                                                                            -> Filter: (v.id in (9600,9587,9586,9585,9584,9583,9582,9581,9580,9567,9566,9565,9564,9563,9562,9561,9560,9547,9546,9545))  (cost=9.04 rows=20) (actual time=0.0346..0.203 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 9545) OR (id = 9546) OR (18 more)  (cost=9.04 rows=20) (actual time=0.0234..0.122 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00618..0.0077 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00377..0.0052 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.0885..0.0929 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.0578..0.0592 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.45 rows=1) (actual time=0.0176..0.0193 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.35 rows=1) (actual time=0.00639..0.00841 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.255 rows=1) (actual time=0.121..0.126 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.255 rows=1) (actual time=0.0781..0.0796 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=0.43 rows=1) (actual time=0.0288..0.0305 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.34 rows=0.9) (actual time=0.014..0.0195 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.34 rows=1) (actual time=0.00686..0.00893 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.255 rows=1) (actual time=0.00373..0.00373 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.255 rows=1) (actual time=0.0847..0.0871 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.255 rows=1) (actual time=0.0591..0.0598 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=0.432 rows=1) (actual time=0.0279..0.0298 rows=1 loops=40)
                                                                    -> Filter: (anexo.tipo not in ('AUTORIZACAO','RECIBO','LAUDO'))  (cost=0.355 rows=0.775) (actual time=0.0144..0.0192 rows=0.75 loops=40)
… (25 linhas a mais no resultados.json)
```

#### externo: Movimentações: página 1 (externo)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente …
```
```
-> Limit: 20 row(s)  (actual time=172..172 rows=20 loops=1)
    -> Sort row IDs: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=172..172 rows=20 loops=1)
        -> Table scan on <temporary>  (cost=205..209 rows=163) (actual time=150..166 rows=3500 loops=1)
            -> Temporary table  (cost=205..205 rows=163) (actual time=150..150 rows=3500 loops=1)
                -> Nested loop inner join  (cost=188 rows=163) (actual time=0.277..141 rows=3500 loops=1)
                    -> Nested loop inner join  (cost=71.6 rows=99) (actual time=0.206..40.4 rows=2000 loops=1)
                        -> Nested loop inner join  (cost=36.9 rows=99) (actual time=0.181..13.3 rows=2000 loops=1)
                            -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.607')))  (cost=2.25 rows=1) (actual time=0.0279..0.182 rows=20 loops=1)
                                -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0173..0.0809 rows=20 loops=1)
                            -> Index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=34.6 rows=99) (actual time=0.0532..0.342 rows=100 loops=20)
                        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.251 rows=1) (actual time=0.00402..0.00558 rows=1 loops=2000)
                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.845 rows=1.65) (actual time=0.0197..0.0387 rows=1.75 loops=2000)
                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.845 rows=3.38) (actual time=0.00656..0.0209 rows=3.7 loops=2000)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.607000'))
```
```
-> Aggregate: count(0)  (cost=146 rows=1) (actual time=107..107 rows=1 loops=1)
    -> Nested loop inner join  (cost=129 rows=163) (actual time=0.103..102 rows=3500 loops=1)
        -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.0563..10.2 rows=2000 loops=1)
            -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.607')))  (cost=2.25 rows=1) (actual time=0.0227..0.159 rows=20 loops=1)
                -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0128..0.0729 rows=20 loops=1)
            -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.019..0.184 rows=100 loops=20)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.845 rows=1.65) (actual time=0.0203..0.0355 rows=1.75 loops=2000)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.845 rows=3.38) (actual time=0.00972..0.019 rows=3.7 loops=2000)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (103,25,102,24,101,23,98,22,97,21,96,20,95,18,94,17,91,14,89,13,88,12))  (cost=9.92 rows=22) (actual time=0.0258..0.198 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 12) OR (id = 13) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0186..0.117 rows=22 loops=1)
```

#### externo: Procedimentos: página 1 (externo)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.959000')) ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.871..0.963 rows=20 loops=1)
    -> Sort: processo.numero, processo.id, limit input to 20 row(s) per chunk  (actual time=0.864..0.894 rows=20 loops=1)
        -> Stream results  (cost=2.6 rows=0.1) (actual time=0.0701..0.797 rows=20 loops=1)
            -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0592..0.699 rows=20 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.959')))  (cost=2.25 rows=1) (actual time=0.0248..0.139 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0133..0.0626 rows=20 loops=1)
                -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0139..0.0188 rows=1 loops=20)
                    -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.0069..0.00851 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:14:47.959000'))
```
```
-> Aggregate: count(0)  (cost=2.61 rows=1) (actual time=0.796..0.8 rows=1 loops=1)
    -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0514..0.731 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:14:47.959')))  (cost=2.25 rows=1) (actual time=0.0201..0.134 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.011..0.0584 rows=20 loops=1)
        -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0125..0.0184 rows=1 loops=20)
            -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00471..0.0065 rows=1 loops=20)
```

#### externo: Meus vínculos (externo)

```sql
SELECT vp.id, vp.interveniente_id AS intervenienteId, vp.processo_id AS processoId, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, vp.documento_tipo AS documentoTipo, vp.documento_numero AS documentoNumero, vp.documento_nome AS documentoNome, vp.documento_sha256 AS documentoSha256, vp.documento_tamanho AS documentoTamanho, vp.valida_ate AS validaAte, vp.concedido_em AS concedidoEm, cp.nome AS concedidoPorNome, vp.vigente, vp.revogado_em AS revogadoEm FROM vinculo_processo vp JOIN processo pr ON pr.id = vp.processo_id JOIN interveniente cp ON …
```
```
-> Nested loop inner join  (cost=3.65 rows=2) (actual time=0.0769..0.783 rows=20 loops=1)
    -> Nested loop inner join  (cost=2.95 rows=2) (actual time=0.0547..0.474 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5))  (cost=2.25 rows=2) (actual time=0.0279..0.145 rows=20 loops=1)
            -> Index scan on vp using PRIMARY  (cost=2.25 rows=20) (actual time=0.0184..0.0711 rows=20 loops=1)
        -> Single-row index lookup on pr using PRIMARY (id=vp.processo_id)  (cost=0.3 rows=1) (actual time=0.00614..0.00775 rows=1 loops=20)
    -> Single-row index lookup on cp using PRIMARY (id=vp.concedido_por_id)  (cost=0.3 rows=1) (actual time=0.00454..0.00622 rows=1 loops=20)
```

```sql
SELECT processo_id AS processoId, COUNT(*) AS total FROM vestigio WHERE processo_id IN (…lista de ids…) GROUP BY processo_id
```
```
-> Group aggregate: count(0)  (cost=601 rows=100) (actual time=0.719..13 rows=20 loops=1)
    -> Filter: (vestigio.processo_id in (5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100))  (cost=401 rows=2000) (actual time=0.0337..9.81 rows=2000 loops=1)
        -> Covering index range scan on vestigio using ix_vestigio_processo over (processo_id = 5) OR (processo_id = 10) OR (18 more)  (cost=401 rows=2000) (actual time=0.0267..3.59 rows=2000 loops=1)
```

## Massa de 50000 vestígios

| Item | Quantidade |
| --- | ---: |
| Vestígios | 50000 |
| Vestígios por estado | Armazenado 20000, Coletado 5000, CustodiaComprometida 2500, Descartado 5000, EmPericia 2500, EmTransporte 2500, Periciado 5000, Recebido 7500 |
| Procedimentos (inclui os 4 das migrations) | 504 (INQUERITO 126, NOTICIA_DE_FATO 125, PIC 125, PROCESSO 128) |
| Usuários | 300 |
| Anexos | 31000 |
| Lacres | 50000 |
| Remessas (movimentacao) | 45000 |
| registro_ledger PUBLICADO (todos os eventos) | 185000 |
| registro_ledger de remessa (criar/receber) | 87500 |
| Descartes | 6000 |
| Vínculos vigentes | 20 |
| Vestígios com a marca de não conformidade | 3750 |

Geração da massa: 18.7 s. Migration 015 aplicada sobre a massa já povoada (índices, coluna gerada, preenchimento da marca e trigger): 2653.1 ms. `ANALYZE TABLE` das tabelas lidas: 106.9 ms.

### Um cliente (5 aquecimentos, 30 repetições medidas; meta: p95 ≤ 300 ms)

Dentro da meta: 98 de 102 cenários. Fora: `movimentacoes/admin/pagina-1`, `movimentacoes/admin/pagina-do-meio-2188`, `movimentacoes/admin/ultima-pagina-4375`, `movimentacoes/admin/pagina-1-com-limite-100`.

#### vestigios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/50000 | 16.6 | 22.7 | 23.0 | 16642 | dentro (≤ 300) |
| Página do meio (1250) | admin | 20/50000 | 14.6 | 19.1 | 19.8 | 17364 | dentro (≤ 300) |
| Última página (2500) | admin | 20/50000 | 22.0 | 28.5 | 28.5 | 17671 | dentro (≤ 300) |
| Página 1 com limite 100 | admin | 100/50000 | 21.3 | 24.9 | 25.2 | 84489 | dentro (≤ 300) |
| Filtro: rótulo exato (RE completo) | admin | 1/1 | 4.5 | 5.8 | 5.8 | 838 | dentro (≤ 300) |
| Filtro: rótulo exato em minúsculas | admin | 1/1 | 3.6 | 4.6 | 4.6 | 838 | dentro (≤ 300) |
| Filtro: rótulo por trecho | admin | 11/11 | 39.0 | 46.2 | 56.9 | 9664 | dentro (≤ 300) |
| Filtro: procedimento pelo número completo | admin | 20/100 | 5.8 | 7.1 | 7.8 | 16869 | dentro (≤ 300) |
| Filtro: procedimento por trecho que casa com todos ("2026") | admin | 20/50000 | 19.4 | 24.7 | 33.7 | 16642 | dentro (≤ 300) |
| Filtro: procedimento pelo nome da operação | admin | 20/1000 | 5.3 | 8.8 | 9.1 | 16640 | dentro (≤ 300) |
| Filtro: processoId | admin | 20/100 | 5.8 | 6.6 | 6.9 | 16869 | dentro (≤ 300) |
| Filtro: estado Armazenado (40% da massa) | admin | 20/20000 | 10.2 | 16.6 | 18.4 | 15576 | dentro (≤ 300) |
| Filtro: estado Coletado | admin | 20/5000 | 7.4 | 9.5 | 9.7 | 14721 | dentro (≤ 300) |
| Filtro: três estados | admin | 20/15000 | 16.3 | 25.5 | 26.4 | 15156 | dentro (≤ 300) |
| Filtro: categoria | admin | 20/2941 | 5.6 | 9.1 | 9.1 | 16295 | dentro (≤ 300) |
| Filtro: hash do vestígio | admin | 1/1 | 4.1 | 5.9 | 6.1 | 838 | dentro (≤ 300) |
| Filtro: hash de anexo | admin | 1/1 | 3.8 | 4.6 | 4.6 | 838 | dentro (≤ 300) |
| Filtro: responsável (nome completo) | admin | 20/1482 | 87.9 | 105.1 | 106.2 | 16332 | dentro (≤ 300) |
| Filtro: responsável por trecho comum ("Carga") | admin | 20/50000 | 83.1 | 108.8 | 116.3 | 16642 | dentro (≤ 300) |
| Filtro: lacre exato | admin | 1/1 | 3.5 | 5.5 | 5.6 | 838 | dentro (≤ 300) |
| Filtro: coleta num intervalo de 6 dias | admin | 20/1143 | 6.0 | 8.1 | 9.4 | 16812 | dentro (≤ 300) |
| Filtro: destinação DETERMINADA | admin | 20/1000 | 10.2 | 15.4 | 15.8 | 28336 | dentro (≤ 300) |
| Filtro: sem destinação ativa (NENHUMA) | admin | 20/44000 | 23.2 | 27.6 | 28.8 | 15035 | dentro (≤ 300) |
| Filtro: com marca de não conformidade | admin | 20/3750 | 21.6 | 39.3 | 44.7 | 13796 | dentro (≤ 300) |
| Filtro: custodiante = eu (Central) | central | 20/1482 | 5.2 | 5.5 | 6.3 | 16332 | dentro (≤ 300) |
| Filtro: em trânsito para mim (Central) | central | 20/92 | 6.2 | 7.7 | 7.8 | 17472 | dentro (≤ 300) |
| Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 1/1 | 4.5 | 4.8 | 5.6 | 838 | dentro (≤ 300) |
| Combinação: três estados + responsável, por tipo, página 3 | admin | 20/12035 | 62.4 | 69.2 | 91.6 | 15273 | dentro (≤ 300) |
| Combinação: Central, custodiante = eu + Armazenado + sem destinação | central | 20/704 | 6.0 | 8.7 | 9.2 | 14854 | dentro (≤ 300) |
| Ordenação: cadastro asc | admin | 20/50000 | 8.6 | 19.4 | 19.5 | 16642 | dentro (≤ 300) |
| Ordenação: cadastro desc | admin | 20/50000 | 8.9 | 11.0 | 15.4 | 17668 | dentro (≤ 300) |
| Ordenação: rotulo asc | admin | 20/50000 | 14.8 | 20.1 | 22.2 | 16642 | dentro (≤ 300) |
| Ordenação: rotulo desc | admin | 20/50000 | 8.4 | 10.1 | 12.3 | 17668 | dentro (≤ 300) |
| Ordenação: estado asc | admin | 20/50000 | 8.4 | 10.0 | 12.2 | 15576 | dentro (≤ 300) |
| Ordenação: estado desc | admin | 20/50000 | 8.1 | 10.8 | 12.7 | 15440 | dentro (≤ 300) |
| Ordenação: tipo asc | admin | 20/50000 | 22.0 | 37.0 | 46.7 | 16768 | dentro (≤ 300) |
| Ordenação: tipo desc | admin | 20/50000 | 24.6 | 28.4 | 30.1 | 16835 | dentro (≤ 300) |
| Ordenação: procedimento asc | admin | 20/50000 | 24.4 | 30.3 | 31.8 | 16767 | dentro (≤ 300) |
| Ordenação: procedimento desc | admin | 20/50000 | 34.0 | 44.9 | 46.8 | 17365 | dentro (≤ 300) |
| Ordenação: coleta asc | admin | 20/50000 | 8.6 | 9.0 | 9.0 | 15871 | dentro (≤ 300) |
| Ordenação: coleta desc | admin | 20/50000 | 8.0 | 10.6 | 12.2 | 16103 | dentro (≤ 300) |

#### painel

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Painel: admin | admin | - | 18.6 | 20.8 | 21.3 | 358 | dentro (≤ 300) |
| Painel: central | central | - | 18.9 | 21.3 | 21.7 | 716 | dentro (≤ 300) |
| Painel: coletor | coletor | - | 19.1 | 24.3 | 25.3 | 365 | dentro (≤ 300) |
| Painel: perito | perito | - | 19.3 | 24.8 | 44.9 | 564 | dentro (≤ 300) |
| Painel: externo | externo | - | 10.8 | 15.6 | 15.6 | 346 | dentro (≤ 300) |

#### movimentacoes

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/87500 | 521.7 | 552.4 | 569.8 | 6428 | FORA (≤ 300) |
| Página do meio (2188) | admin | 20/87500 | 545.2 | 589.6 | 613.5 | 6423 | FORA (≤ 300) |
| Última página (4375) | admin | 20/87500 | 1055.5 | 1079.4 | 1081.7 | 6275 | FORA (≤ 300) |
| Página 1 com limite 100 | admin | 100/87500 | 557.6 | 588.2 | 610.4 | 31898 | FORA (≤ 300) |
| Filtro: rótulo exato | admin | 2/2 | 3.9 | 5.1 | 5.5 | 669 | dentro (≤ 300) |
| Filtro: rótulo por trecho | admin | 20/22 | 46.9 | 63.5 | 75.0 | 6382 | dentro (≤ 300) |

#### arquivo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | central | 20/20000 | 9.4 | 11.3 | 18.6 | 12348 | dentro (≤ 300) |
| Página do meio (500) | central | 20/20000 | 11.8 | 17.4 | 23.4 | 12206 | dentro (≤ 300) |
| Última página (1000) | central | 20/20000 | 13.4 | 17.4 | 26.9 | 12110 | dentro (≤ 300) |
| Filtro: rótulo exato | central | 1/1 | 5.7 | 6.9 | 7.1 | 1543 | dentro (≤ 300) |
| Filtro: rótulo por trecho | central | 9/9 | 60.8 | 70.5 | 105.6 | 6032 | dentro (≤ 300) |
| Filtro: procedimento pelo número completo | central | 20/40 | 6.8 | 10.9 | 14.5 | 12310 | dentro (≤ 300) |
| Filtro: hash do vestígio | central | 1/1 | 5.1 | 7.3 | 8.4 | 1543 | dentro (≤ 300) |
| Filtro: hash de anexo | central | 1/1 | 6.1 | 7.4 | 7.6 | 1543 | dentro (≤ 300) |
| Filtro: responsável (nome completo) | central | 20/740 | 73.0 | 82.2 | 83.8 | 12149 | dentro (≤ 300) |
| Filtro: categoria | central | 20/1176 | 12.4 | 23.0 | 23.1 | 11875 | dentro (≤ 300) |
| Filtro: lacre exato | central | 1/1 | 4.1 | 6.1 | 7.1 | 1543 | dentro (≤ 300) |
| Filtro: coleta num intervalo de 6 dias | central | 20/459 | 10.7 | 15.1 | 16.4 | 12143 | dentro (≤ 300) |
| Combinação: procedimento + categoria + coleta, por coleta asc | central | 1/1 | 5.0 | 8.7 | 8.7 | 1543 | dentro (≤ 300) |
| Ordenação: cadastro asc | central | 20/20000 | 9.7 | 18.6 | 21.9 | 12107 | dentro (≤ 300) |
| Ordenação: rotulo asc | central | 20/20000 | 8.5 | 13.1 | 15.3 | 12107 | dentro (≤ 300) |
| Ordenação: tipo asc | central | 20/20000 | 65.4 | 75.1 | 92.5 | 12202 | dentro (≤ 300) |
| Ordenação: procedimento asc | central | 20/20000 | 25.8 | 29.2 | 39.8 | 12146 | dentro (≤ 300) |
| Ordenação: coleta asc | central | 20/20000 | 7.5 | 8.3 | 8.3 | 12268 | dentro (≤ 300) |

#### usuarios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/300 | 3.0 | 4.0 | 4.0 | 2992 | dentro (≤ 300) |
| Página do meio (8) | admin | 20/300 | 2.7 | 3.6 | 3.6 | 3017 | dentro (≤ 300) |
| Última página (15) | admin | 20/300 | 4.1 | 5.5 | 5.9 | 2833 | dentro (≤ 300) |
| Filtro: texto (nome ou login) | admin | 20/72 | 5.1 | 5.6 | 5.7 | 3519 | dentro (≤ 300) |
| Filtro: perfil | admin | 20/73 | 2.5 | 3.2 | 3.5 | 3519 | dentro (≤ 300) |
| Filtro: cargo | admin | 20/24 | 2.9 | 4.1 | 4.5 | 3733 | dentro (≤ 300) |
| Filtro: instituição | admin | 12/12 | 2.4 | 2.5 | 2.6 | 2259 | dentro (≤ 300) |
| Filtro: situação | admin | 20/31 | 3.3 | 3.8 | 3.9 | 2993 | dentro (≤ 300) |
| Combinação: perfil + cargo + instituição + situação + texto | admin | 9/9 | 3.3 | 3.8 | 3.8 | 1703 | dentro (≤ 300) |

#### processos

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/504 | 1.8 | 2.1 | 2.4 | 2169 | dentro (≤ 300) |
| Página do meio (13) | admin | 20/504 | 2.5 | 2.9 | 2.9 | 2110 | dentro (≤ 300) |
| Última página (26) | admin | 4/504 | 2.2 | 2.8 | 3.1 | 392 | dentro (≤ 300) |
| Filtro: texto (número) | admin | 1/1 | 2.6 | 3.7 | 4.2 | 151 | dentro (≤ 300) |
| Filtro: texto (nome da operação) | admin | 10/10 | 4.7 | 5.8 | 5.9 | 1056 | dentro (≤ 300) |
| Filtro: tipo | admin | 20/126 | 2.1 | 2.8 | 2.9 | 2108 | dentro (≤ 300) |

#### detalhe

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detalhe do vestígio | admin | - | 4.2 | 6.8 | 7.0 | 822 | dentro (≤ 300) |
| Linha do tempo do vestígio | admin | - | 4.5 | 6.9 | 6.9 | 1692 | dentro (≤ 300) |
| Detalhe do vestígio Descartado (descarte executado) | admin | - | 3.4 | 5.9 | 6.0 | 1670 | dentro (≤ 300) |
| Linha do tempo do vestígio Descartado (6 eventos) | admin | - | 4.4 | 5.4 | 5.8 | 2577 | dentro (≤ 300) |

#### externo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Vestígios: página 1 | externo | 20/2000 | 8.9 | 14.0 | 25.6 | 16641 | dentro (≤ 300) |
| Vestígios: página do meio (50) | externo | 20/2000 | 8.4 | 10.6 | 12.6 | 17349 | dentro (≤ 300) |
| Vestígios: última página (100) | externo | 20/2000 | 9.0 | 10.6 | 12.6 | 17639 | dentro (≤ 300) |
| Vestígios: filtro de estado Armazenado | externo | 20/800 | 7.8 | 12.3 | 22.6 | 15574 | dentro (≤ 300) |
| Vestígios: rótulo por trecho | externo | 9/9 | 12.3 | 18.2 | 19.1 | 6642 | dentro (≤ 300) |
| Vestígios: procedimento por trecho que casa com todos ("2026") | externo | 20/2000 | 9.2 | 11.4 | 12.3 | 16641 | dentro (≤ 300) |
| Arquivo: página 1 | externo | 20/800 | 8.2 | 10.9 | 20.1 | 12294 | dentro (≤ 300) |
| Movimentações: página 1 | externo | 20/3500 | 51.4 | 65.2 | 66.2 | 6399 | dentro (≤ 300) |
| Procedimentos: página 1 | externo | 20/20 | 5.1 | 6.1 | 6.3 | 2074 | dentro (≤ 300) |
| Meus vínculos | externo | - | 7.5 | 9.7 | 9.7 | 3402 | dentro (≤ 300) |
| Detalhe de vestígio vinculado | externo | - | 7.3 | 9.1 | 10.8 | 713 | dentro (≤ 300) |
| Linha do tempo de vestígio vinculado | externo | - | 8.4 | 11.7 | 11.8 | 1692 | dentro (≤ 300) |
| Detalhe de vestígio SEM vínculo (404 igual ao inexistente) | externo | - | 7.7 | 8.4 | 8.4 | 76 | dentro (≤ 300) |

### 10 clientes simultâneos × 30 (meta: p95 ≤ 1000 ms; pool de 10 conexões como na API real)

Dentro da meta: 18 de 18.

| Cenário | Perfil | Clientes × repetições | p50 (ms) | p95 (ms) | máx (ms) | Duração total (ms) | Meta p95 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| vestigios: Página 1 | admin | 10 × 30 | 36.8 | 56.2 | 71.6 | 1139.2 | dentro (≤ 1000) |
| vestigios: Página do meio (1250) | admin | 10 × 30 | 41.2 | 50.2 | 64.2 | 1256.0 | dentro (≤ 1000) |
| vestigios: Filtro: rótulo exato (RE completo) | admin | 10 × 30 | 13.6 | 19.1 | 27.5 | 424.2 | dentro (≤ 1000) |
| vestigios: Filtro: estado Armazenado (40% da massa) | admin | 10 × 30 | 25.3 | 33.6 | 42.7 | 782.5 | dentro (≤ 1000) |
| vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 10 × 30 | 16.6 | 22.0 | 30.7 | 514.9 | dentro (≤ 1000) |
| painel: Painel: admin | admin | 10 × 30 | 75.2 | 97.2 | 109.8 | 2324.0 | dentro (≤ 1000) |
| painel: Painel: central | central | 10 × 30 | 86.6 | 110.4 | 135.7 | 2681.3 | dentro (≤ 1000) |
| painel: Painel: externo | externo | 10 × 30 | 28.1 | 31.4 | 39.6 | 852.9 | dentro (≤ 1000) |
| movimentacoes: Página 1 | admin | 10 × 30 | 852.2 | 930.6 | 1003.2 | 25718.4 | dentro (≤ 1000) |
| arquivo: Página 1 | central | 10 × 30 | 30.9 | 39.9 | 44.8 | 959.5 | dentro (≤ 1000) |
| arquivo: Filtro: hash do vestígio | central | 10 × 30 | 13.9 | 16.7 | 26.5 | 430.1 | dentro (≤ 1000) |
| usuarios: Página 1 | admin | 10 × 30 | 9.0 | 11.1 | 12.9 | 273.2 | dentro (≤ 1000) |
| usuarios: Filtro: texto (nome ou login) | admin | 10 × 30 | 10.4 | 13.0 | 14.7 | 317.6 | dentro (≤ 1000) |
| detalhe: Detalhe do vestígio | admin | 10 × 30 | 10.8 | 12.2 | 13.5 | 322.1 | dentro (≤ 1000) |
| detalhe: Linha do tempo do vestígio | admin | 10 × 30 | 15.9 | 21.3 | 25.5 | 498.8 | dentro (≤ 1000) |
| externo: Vestígios: página 1 | externo | 10 × 30 | 31.5 | 41.4 | 48.3 | 993.2 | dentro (≤ 1000) |
| externo: Vestígios: filtro de estado Armazenado | externo | 10 × 30 | 30.7 | 40.6 | 52.0 | 967.0 | dentro (≤ 1000) |
| externo: Movimentações: página 1 | externo | 10 × 30 | 151.2 | 249.2 | 379.2 | 4846.4 | dentro (≤ 1000) |

### EXPLAIN ANALYZE das consultas canônicas (50000 vestígios)

#### vestigios: Página 1 (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.104 rows=20) (actual time=0.052..0.168 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.104 rows=20) (actual time=0.0429..0.0844 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=20.5..20.5 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=152 rows=3.4) (actual time=0.95..13.7 rows=20 loops=1)
    -> Nested loop left join  (cost=151 rows=3.4) (actual time=0.934..13.4 rows=20 loops=1)
        -> Nested loop left join  (cost=150 rows=3.4) (actual time=0.919..13.1 rows=20 loops=1)
            -> Nested loop left join  (cost=149 rows=3.4) (actual time=0.903..12.8 rows=20 loops=1)
                -> Nested loop left join  (cost=149 rows=3.4) (actual time=0.883..12.5 rows=20 loops=1)
                    -> Nested loop left join  (cost=148 rows=3.4) (actual time=0.86..12.2 rows=20 loops=1)
                        -> Nested loop left join  (cost=147 rows=3.4) (actual time=0.836..11.9 rows=20 loops=1)
                            -> Nested loop left join  (cost=147 rows=3.4) (actual time=0.813..11.6 rows=20 loops=1)
                                -> Nested loop left join  (cost=145 rows=3.4) (actual time=0.791..11.2 rows=20 loops=1)
                                    -> Nested loop left join  (cost=144 rows=3.4) (actual time=0.714..9.95 rows=20 loops=1)
                                        -> Nested loop left join  (cost=143 rows=3.4) (actual time=0.696..9.72 rows=20 loops=1)
                                            -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.678..9.46 rows=20 loops=1)
                                                -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.608..8.45 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.573..7.87 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.509..6 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=137 rows=3.4) (actual time=0.491..5.79 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=135 rows=3.4) (actual time=0.359..2.92 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=134 rows=3.4) (actual time=0.225..0.724 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=133 rows=3.4) (actual time=0.191..0.438 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=12 rows=2) (actual time=0.06..0.231 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=12 rows=20) (actual time=0.0257..0.128 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0205..0.0626 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0282 rows=1) (actual time=0.00378..0.00543 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0628 rows=1) (actual time=0.0946..0.0995 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0628 rows=1) (actual time=0.06..0.0616 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.16 rows=1) (actual time=0.0182..0.0207 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00547..0.00811 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0628 rows=1) (actual time=0.128..0.133 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0628 rows=1) (actual time=0.0845..0.0862 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0294..0.0311 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0144..0.0197 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00674..0.00868 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0628 rows=1) (actual time=0.00338..0.00338 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0629 rows=1) (actual time=0.0828..0.0853 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0629 rows=1) (actual time=0.0604..0.0612 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.25 rows=1) (actual time=0.0274..0.0292 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Última página (2500) (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 49980
```
```
-> Limit/Offset: 20/49980 row(s)  (cost=5149 rows=0) (actual time=163..163 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=5149 rows=49159) (actual time=1.53..88.4 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=19.1..19.1 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.872..12.2 rows=20 loops=1)
    -> Nested loop left join  (cost=143 rows=3.4) (actual time=0.854..11.9 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.831..11.7 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.808..11.4 rows=20 loops=1)
                -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.784..11.1 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.761..10.9 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.737..10.6 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.716..10.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.702..10.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.64..8.88 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.626..8.69 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.609..8.5 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.54..7.54 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.515..6.99 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=131 rows=3.4) (actual time=0.447..5.26 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.426..5.07 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.261..2.54 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.152..0.607 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.126..0.345 rows=20 loops=1)
                                                                            -> Filter: (v.id in (49981,49982,49983,49984,49985,49986,49987,49988,49989,49990,49991,49992,49993,49994,49995,49996,49997,49998,49999,50000))  (cost=11.3 rows=2) (actual time=0.0228..0.175 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 49981) OR (id = 49982) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0161..0.104 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0127..0.0437 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0282 rows=1) (actual time=0.0034..0.00487 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0628 rows=1) (actual time=0.0839..0.0885 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0628 rows=1) (actual time=0.0538..0.0553 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.16 rows=1) (actual time=0.0166..0.0183 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00583..0.00797 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0628 rows=1) (actual time=0.113..0.118 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0628 rows=1) (actual time=0.0757..0.0773 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0267..0.0283 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0136..0.0185 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00632..0.00814 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0628 rows=1) (actual time=0.00305..0.00305 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0629 rows=1) (actual time=0.0766..0.0787 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0629 rows=1) (actual time=0.0529..0.0536 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.25 rows=1) (actual time=0.0254..0.0272 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: rótulo exato (RE completo) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00999..0.0143 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00482 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002'
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0129..0.0143 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00475 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00475 rows=1 loops=1)
```

#### vestigios: Filtro: rótulo por trecho (admin)

```sql
SELECT v.id FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.68 rows=4.2) (actual time=15.2..206 rows=11 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|'))  (cost=1.68 rows=4.2) (actual time=15.2..206 rows=11 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.68 rows=20) (actual time=0.0362..103 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=6180 rows=1) (actual time=203..203 rows=1 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|'))  (cost=5149 rows=10316) (actual time=10.7..203 rows=11 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.192..101 rows=50000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=80.3 rows=1.87) (actual time=1.27..7.94 rows=11 loops=1)
    -> Nested loop left join  (cost=79.4 rows=1.87) (actual time=1.25..7.76 rows=11 loops=1)
        -> Nested loop left join  (cost=79 rows=1.87) (actual time=1.23..7.59 rows=11 loops=1)
            -> Nested loop left join  (cost=78.7 rows=1.87) (actual time=1.21..7.41 rows=11 loops=1)
                -> Nested loop left join  (cost=78.3 rows=1.87) (actual time=1.19..7.23 rows=11 loops=1)
                    -> Nested loop left join  (cost=78 rows=1.87) (actual time=1.17..7.05 rows=11 loops=1)
                        -> Nested loop left join  (cost=77.6 rows=1.87) (actual time=1.15..6.88 rows=11 loops=1)
                            -> Nested loop left join  (cost=77.2 rows=1.87) (actual time=1.13..6.7 rows=11 loops=1)
                                -> Nested loop left join  (cost=76.4 rows=1.87) (actual time=1.11..6.51 rows=11 loops=1)
                                    -> Nested loop left join  (cost=75.5 rows=1.87) (actual time=0.925..5.67 rows=11 loops=1)
                                        -> Nested loop left join  (cost=75.2 rows=1.87) (actual time=0.908..5.52 rows=11 loops=1)
                                            -> Nested loop left join  (cost=74.8 rows=1.87) (actual time=0.89..5.4 rows=11 loops=1)
                                                -> Nested loop left join  (cost=74 rows=1.87) (actual time=0.824..4.85 rows=11 loops=1)
                                                    -> Nested loop left join  (cost=73.6 rows=1.87) (actual time=0.795..4.51 rows=11 loops=1)
                                                        -> Nested loop left join  (cost=72.7 rows=1.87) (actual time=0.47..3.27 rows=11 loops=1)
                                                            -> Nested loop inner join  (cost=71.9 rows=1.87) (actual time=0.449..3.14 rows=11 loops=1)
                                                                -> Nested loop inner join  (cost=71 rows=1.87) (actual time=0.251..1.6 rows=11 loops=1)
                                                                    -> Nested loop inner join  (cost=70.1 rows=1.87) (actual time=0.142..0.444 rows=11 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=69.7 rows=1.87) (actual time=0.119..0.256 rows=11 loops=1)
                                                                            -> Filter: (v.id in (2500,25000,25001,25002,25003,25004,25005,25006,25007,25008,25009))  (cost=6.21 rows=1.1) (actual time=0.0233..0.116 rows=11 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 2500) OR (id = 25000) OR (9 more)  (cost=6.21 rows=11) (actual time=0.0161..0.0681 rows=11 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0142..0.0486 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0321 rows=1) (actual time=0.00535..0.00733 rows=1 loops=11)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0664 rows=1) (actual time=0.0884..0.0944 rows=1 loops=11)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0664 rows=1) (actual time=0.0552..0.0573 rows=1 loops=11)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.14 rows=1) (actual time=0.0173..0.0193 rows=1 loops=33)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.04 rows=1) (actual time=0.00523..0.00795 rows=1 loops=33)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0664 rows=1) (actual time=0.124..0.13 rows=1 loops=11)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0664 rows=1) (actual time=0.0787..0.0807 rows=1 loops=11)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0291..0.0308 rows=1 loops=33)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0143..0.0198 rows=1 loops=33)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00686..0.009 rows=1 loops=33)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0664 rows=1) (actual time=0.00368..0.00368 rows=0 loops=11)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0663 rows=1) (actual time=0.0998..0.103 rows=0.545 loops=11)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0663 rows=1) (actual time=0.0663..0.0674 rows=0.545 loops=11)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.24 rows=1) (actual time=0.0337..0.0357 rows=1 loops=23)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: procedimento pelo número completo (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=3..3.08 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=2.99..3.02 rows=20 loops=1)
        -> Stream results  (cost=1196 rows=10504) (actual time=1.05..2.81 rows=100 loops=1)
            -> Nested loop inner join  (cost=1196 rows=10504) (actual time=1.04..2.48 rows=100 loops=1)
                -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=1..1.97 rows=1 loops=1)
                    -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0303..0.969 rows=504 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.979 rows=99.3) (actual time=0.0276..0.188 rows=100 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=2246 rows=1) (actual time=2.53..2.53 rows=1 loops=1)
    -> Nested loop inner join  (cost=1196 rows=10504) (actual time=1..2.36 rows=100 loops=1)
        -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.965..1.85 rows=1 loops=1)
            -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0239..0.9 rows=504 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.979 rows=99.3) (actual time=0.0206..0.185 rows=100 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.841..13.5 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.823..13.2 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.804..12.9 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.788..12.6 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.773..12.3 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.757..12 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.742..11.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.727..11.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.711..11 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.659..9.71 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.644..9.48 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.629..9.23 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.568..8.11 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.539..7.58 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.463..5.83 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.447..5.63 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.281..2.88 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.144..0.722 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.116..0.408 rows=20 loops=1)
                                                                            -> Filter: (v.id in (25001,25002,25003,25004,25005,25006,25007,25008,25009,25010,25011,25012,25013,25014,25015,25016,25017,25018,25019,25020))  (cost=11.3 rows=2) (actual time=0.0234..0.211 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 25001) OR (id = 25002) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0163..0.127 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0141..0.0438 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00435..0.00596 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0626 rows=1) (actual time=0.0931..0.0982 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0626 rows=1) (actual time=0.0597..0.0613 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.14 rows=1) (actual time=0.0182..0.0203 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.04 rows=1) (actual time=0.00614..0.00856 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0626 rows=1) (actual time=0.124..0.129 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0626 rows=1) (actual time=0.0814..0.083 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0288..0.0305 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.014..0.0193 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00652..0.00844 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0626 rows=1) (actual time=0.0031..0.0031 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0624 rows=1) (actual time=0.0772..0.0799 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0624 rows=1) (actual time=0.0541..0.0551 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.24 rows=1) (actual time=0.0256..0.0274 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: procedimento por trecho que casa com todos ("2026") (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=504..504 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=504..504 rows=20 loops=1)
        -> Stream results  (cost=1134 rows=10504) (actual time=0.123..420 rows=50000 loops=1)
            -> Nested loop inner join  (cost=1134 rows=10504) (actual time=0.111..257 rows=50000 loops=1)
                -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.069..2.98 rows=500 loops=1)
                    -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0273..1.12 rows=504 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.392 rows=99.3) (actual time=0.0177..0.182 rows=100 loops=500)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=2184 rows=1) (actual time=318..318 rows=1 loops=1)
    -> Nested loop inner join  (cost=1134 rows=10504) (actual time=0.0905..241 rows=50000 loops=1)
        -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.0592..2.59 rows=500 loops=1)
            -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0372..0.945 rows=504 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.392 rows=99.3) (actual time=0.0145..0.17 rows=100 loops=500)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.799..14.8 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.78..14.5 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.768..14.1 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.752..13.8 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.735..13.4 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.713..13.1 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.695..12.8 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.682..12.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.67..12.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.619..10.7 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.603..10.4 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.591..10.2 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.528..8.97 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.498..8.31 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.442..6.45 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.423..6.21 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.301..3.21 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.177..0.761 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.153..0.417 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=11.3 rows=2) (actual time=0.0236..0.2 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0167..0.11 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0152..0.0633 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00439..0.00644 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0626 rows=1) (actual time=0.104..0.11 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0626 rows=1) (actual time=0.0633..0.0653 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.14 rows=1) (actual time=0.0196..0.0222 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.04 rows=1) (actual time=0.00562..0.00831 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0626 rows=1) (actual time=0.132..0.138 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0626 rows=1) (actual time=0.088..0.0901 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0304..0.0322 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0144..0.0199 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00636..0.00832 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0626 rows=1) (actual time=0.00429..0.00429 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0624 rows=1) (actual time=0.0808..0.0842 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0624 rows=1) (actual time=0.0567..0.0578 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.24 rows=1) (actual time=0.0264..0.0283 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: estado Armazenado (40% da massa) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2869 rows=20) (actual time=0.0663..0.152 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2869 rows=24579) (actual time=0.0601..0.0889 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=5326 rows=1) (actual time=69.5..69.5 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2869 rows=24579) (actual time=0.0405..36.8 rows=20000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.794..14.2 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.771..13.8 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.75..13.4 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.731..13.1 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.715..12.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.693..12.3 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.671..12 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.653..11.6 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.625..11.3 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.565..10.1 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.55..9.94 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.538..9.72 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.471..8.77 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.447..8.14 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.389..6.35 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.374..6.13 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.252..3 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.137..0.697 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.116..0.389 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,20,21,22,23,24,25,26,27,40,41,42,43,44))  (cost=11.3 rows=2) (actual time=0.0221..0.215 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0159..0.108 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0138..0.0443 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00372..0.00572 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0626 rows=1) (actual time=0.096..0.104 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0626 rows=1) (actual time=0.0584..0.0628 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.14 rows=1) (actual time=0.0185..0.0211 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.04 rows=1) (actual time=0.00519..0.00788 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0626 rows=1) (actual time=0.137..0.143 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0626 rows=1) (actual time=0.0914..0.0935 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0315..0.0333 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0147..0.0205 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00632..0.00837 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0626 rows=1) (actual time=0.00365..0.00365 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0624 rows=1) (actual time=0.0771..0.0802 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0624 rows=1) (actual time=0.0538..0.0548 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.24 rows=1) (actual time=0.0249..0.0268 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: categoria (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.102..0.128 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0177..0.049 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'ARMA' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=295 rows=20) (actual time=0.0585..0.152 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='13')  (cost=295 rows=2941) (actual time=0.0504..0.0814 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'ARMA'
```
```
-> Aggregate: count(0)  (cost=589 rows=1) (actual time=9.24..9.24 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='13')  (cost=295 rows=2941) (actual time=0.0474..4.81 rows=2941 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.859..14.5 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.845..14.2 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.832..13.9 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.819..13.6 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.806..13.3 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.793..13 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.78..12.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.765..12.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.752..12.1 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.705..10.9 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.693..10.7 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.68..10.5 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.619..9.3 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.594..8.73 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.458..6.6 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.417..6.28 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.296..2.93 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.183..0.671 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.156..0.387 rows=20 loops=1)
                                                                            -> Filter: (v.id in (12,29,46,63,80,97,114,131,148,165,182,199,216,233,250,267,284,301,318,335))  (cost=11.3 rows=2) (actual time=0.0263..0.191 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 12) OR (id = 29) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0177..0.115 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0148..0.0635 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00422..0.00576 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0622 rows=1) (actual time=0.0989..0.104 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0622 rows=1) (actual time=0.0571..0.0586 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.14 rows=1) (actual time=0.0188..0.0211 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.04 rows=1) (actual time=0.00549..0.00805 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0622 rows=1) (actual time=0.151..0.156 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0622 rows=1) (actual time=0.0986..0.1 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.16 rows=1) (actual time=0.0356..0.0376 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.07 rows=0.901) (actual time=0.0173..0.0241 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.07 rows=1) (actual time=0.00822..0.0107 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0622 rows=1) (actual time=0.0061..0.0061 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0622 rows=1) (actual time=0.0947..0.0969 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0622 rows=1) (actual time=0.0659..0.0667 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.24 rows=1) (actual time=0.0311..0.0331 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: hash do vestígio (admin)

```sql
SELECT v.id FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f') hh ON hh.id = v.id ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.124..0.13 rows=1 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=0.113..0.114 rows=1 loops=1)
        -> Stream results  (cost=6.1 rows=2) (actual time=0.0816..0.095 rows=1 loops=1)
            -> Nested loop inner join  (cost=6.1 rows=2) (actual time=0.0749..0.0854 rows=1 loops=1)
                -> Table scan on hh  (cost=3.63..4.9 rows=2) (actual time=0.052..0.0563 rows=1 loops=1)
                    -> Union materialize with deduplication  (cost=2.37..2.37 rows=2) (actual time=0.0421..0.0421 rows=1 loops=1)
                        -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=1.1 rows=1) (actual time=0.0129..0.0177 rows=1 loops=1)
                        -> Index lookup on anexo using ix_anexo_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=1.08 rows=1) (actual time=0.00733..0.00733 rows=0 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.0134..0.0149 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f') hh ON hh.id = v.id
```
```
-> Aggregate: count(0)  (cost=6.3 rows=1) (actual time=0.093..0.0945 rows=1 loops=1)
    -> Nested loop inner join  (cost=6.1 rows=2) (actual time=0.0711..0.0816 rows=1 loops=1)
        -> Table scan on hh  (cost=3.63..4.9 rows=2) (actual time=0.0504..0.0546 rows=1 loops=1)
            -> Union materialize with deduplication  (cost=2.37..2.37 rows=2) (actual time=0.0404..0.0404 rows=1 loops=1)
                -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=1.1 rows=1) (actual time=0.0133..0.0182 rows=1 loops=1)
                -> Index lookup on anexo using ix_anexo_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=1.08 rows=1) (actual time=0.00656..0.00656 rows=0 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.0108..0.0126 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00433 rows=1 loops=1)
```

#### vestigios: Filtro: responsável (nome completo) (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga Sessao central%' ESCAPE '|' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=12309 rows=20) (actual time=0.753..17.1 rows=20 loops=1)
    -> Nested loop inner join  (cost=12309 rows=20) (actual time=0.744..17 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=0.918 rows=180) (actual time=0.0331..1.62 rows=675 loops=1)
        -> Filter: ((resp.nome like '%Carga Sessao central%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.017..0.0172 rows=0.0296 loops=675)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00616..0.00795 rows=1 loops=675)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga Sessao central%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=22900 rows=1) (actual time=1843..1843 rows=1 loops=1)
    -> Nested loop inner join  (cost=22354 rows=5462) (actual time=0.71..1838 rows=1482 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.043..164 rows=50000 loops=1)
        -> Filter: ((resp.nome like '%Carga Sessao central%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0242..0.0244 rows=0.0296 loops=50000)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00646..0.00949 rows=1 loops=50000)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.824..13.8 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.808..13.4 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.792..13.1 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.774..12.8 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.759..12.4 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.746..12.1 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.73..11.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.708..11.4 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.69..11 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.641..9.85 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.625..9.65 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.594..9.43 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.536..8.32 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.506..7.74 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.437..6.05 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.424..5.83 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.306..2.97 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.197..0.747 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.176..0.428 rows=20 loops=1)
                                                                            -> Filter: (v.id in (27,81,108,135,162,189,216,243,270,297,324,378,405,459,486,540,567,621,648,675))  (cost=11.3 rows=2) (actual time=0.0258..0.202 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 27) OR (id = 81) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0163..0.12 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0138..0.0725 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00471..0.00646 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.062 rows=1) (actual time=0.0956..0.101 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.062 rows=1) (actual time=0.0582..0.06 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.13 rows=1) (actual time=0.0179..0.0204 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.03 rows=1) (actual time=0.00533..0.00786 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.062 rows=1) (actual time=0.126..0.132 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.062 rows=1) (actual time=0.084..0.0858 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.16 rows=1) (actual time=0.0291..0.0307 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.07 rows=0.901) (actual time=0.0146..0.0197 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.07 rows=1) (actual time=0.00692..0.00876 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.062 rows=1) (actual time=0.00442..0.00442 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.062 rows=1) (actual time=0.0732..0.076 rows=0.45 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.062 rows=1) (actual time=0.0525..0.0534 rows=0.45 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.23 rows=1) (actual time=0.0247..0.0265 rows=1 loops=38)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: lacre exato (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00957..0.0142 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00426 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0124..0.0162 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00279..0.00419 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00433 rows=1 loops=1)
```

#### vestigios: Filtro: coleta num intervalo de 6 dias (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=232 rows=20) (actual time=7.16..7.25 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (cost=232 rows=1143) (actual time=7.15..7.18 rows=20 loops=1)
        -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=232 rows=1143) (actual time=0.0434..5.33 rows=1143 loops=1)
            -> Covering index range scan on v using ix_vestigio_coleta over ('2026-03-25 21:06:00.000000' <= data_hora_coleta <= '2026-03-31 21:06:00.000000')  (cost=232 rows=1143) (actual time=0.0324..1.9 rows=1143 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000'
```
```
-> Aggregate: count(0)  (cost=346 rows=1) (actual time=10.5..10.5 rows=1 loops=1)
    -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=232 rows=1143) (actual time=0.0383..7.89 rows=1143 loops=1)
        -> Covering index range scan on v using ix_vestigio_coleta over ('2026-03-25 21:06:00.000000' <= data_hora_coleta <= '2026-03-31 21:06:00.000000')  (cost=232 rows=1143) (actual time=0.0287..2.74 rows=1143 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.924..17.1 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.909..16.8 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.893..16.4 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.876..16.1 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.858..15.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.843..15.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.821..15 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.802..14.7 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.787..14.3 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.659..13 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.639..12.7 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.626..12.4 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.565..11.1 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.535..10.4 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.458..7.89 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.436..7.61 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.253..3.39 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.134..0.781 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.109..0.414 rows=20 loops=1)
                                                                            -> Filter: (v.id in (2279,2280,2281,2282,2283,2284,2285,2286,2287,2288,2289,2290,2291,2292,2293,2294,2295,2296,2297,2298))  (cost=11.3 rows=2) (actual time=0.0225..0.235 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 2279) OR (id = 2280) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0153..0.114 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0119..0.0413 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00461..0.0069 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0618 rows=1) (actual time=0.11..0.119 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0618 rows=1) (actual time=0.0669..0.0695 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.13 rows=1) (actual time=0.021..0.0235 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.03 rows=1) (actual time=0.00574..0.00851 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0618 rows=1) (actual time=0.191..0.198 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0618 rows=1) (actual time=0.126..0.128 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.15 rows=1) (actual time=0.045..0.048 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.06 rows=0.901) (actual time=0.0215..0.0299 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00997..0.0129 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0618 rows=1) (actual time=0.00445..0.00445 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0619 rows=1) (actual time=0.11..0.113 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0619 rows=1) (actual time=0.0759..0.0771 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.23 rows=1) (actual time=0.0372..0.0396 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: destinação DETERMINADA (admin)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=26.1..26.2 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=26.1..26.1 rows=20 loops=1)
        -> Stream results  (cost=458 rows=1000) (actual time=0.0892..24.4 rows=1000 loops=1)
            -> Nested loop inner join  (cost=458 rows=1000) (actual time=0.0797..21.2 rows=1000 loops=1)
                -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=108 rows=1000) (actual time=0.0529..5.23 rows=1000 loops=1)
                    -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=108 rows=1000) (actual time=0.0415..1.91 rows=1000 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=250 rows=1) (actual time=0.00636..0.00796 rows=1 loops=1000)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=558 rows=1) (actual time=22.3..22.3 rows=1 loops=1)
    -> Nested loop inner join  (cost=458 rows=1000) (actual time=0.0597..20.7 rows=1000 loops=1)
        -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=108 rows=1000) (actual time=0.0387..5.09 rows=1000 loops=1)
            -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=108 rows=1000) (actual time=0.0325..1.83 rows=1000 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=250 rows=1) (actual time=0.00631..0.00787 rows=1 loops=1000)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.894..15 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.874..14.8 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.862..14.6 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.848..14.4 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.828..14.1 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.813..13.9 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.802..13.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.79..13.5 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.773..13.2 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.649..10.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.634..10.2 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.622..9.98 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.566..9.04 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.518..8.47 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.45..6.21 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.428..5.96 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.26..2.82 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.136..0.65 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.112..0.348 rows=20 loops=1)
                                                                            -> Filter: (v.id in (25,100,125,200,225,300,325,400,425,500,525,600,625,700,725,800,825,900,925,1000))  (cost=11.3 rows=2) (actual time=0.0226..0.189 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 25) OR (id = 100) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0159..0.12 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0141..0.0446 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00475..0.00628 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0614 rows=1) (actual time=0.0944..0.0989 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0614 rows=1) (actual time=0.0585..0.06 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.13 rows=1) (actual time=0.018..0.0204 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.03 rows=1) (actual time=0.00501..0.0076 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0614 rows=1) (actual time=0.142..0.147 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0614 rows=1) (actual time=0.0937..0.0952 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.15 rows=1) (actual time=0.0329..0.0349 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.06 rows=0.901) (actual time=0.016..0.0221 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00731..0.00948 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0614 rows=1) (actual time=0.00445..0.00445 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0615 rows=1) (actual time=0.102..0.104 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0615 rows=1) (actual time=0.0708..0.0716 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.22 rows=1) (actual time=0.0367..0.0386 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: com marca de não conformidade (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.custodia_comprometida = 1 ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.89 rows=2) (actual time=0.0423..1.31 rows=20 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1.89 rows=2) (actual time=0.0351..1.24 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.89 rows=20) (actual time=0.0177..0.696 rows=257 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=5640 rows=1) (actual time=193..193 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=5149 rows=4916) (actual time=0.0541..187 rows=3750 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0411..97.9 rows=50000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.863..11.1 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.845..10.9 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.832..10.7 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.815..10.5 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.799..10.3 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.784..10 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.769..9.83 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.752..9.62 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.733..9.4 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.674..8.42 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.655..8.22 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.639..8 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.556..7.03 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.526..6.47 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.442..5.54 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.423..5.35 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.248..2.74 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.142..0.692 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.121..0.383 rows=20 loops=1)
                                                                            -> Filter: (v.id in (3,17,37,43,57,77,83,97,117,123,137,157,163,177,197,203,217,237,243,257))  (cost=11.3 rows=2) (actual time=0.0267..0.213 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 3) OR (id = 17) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0186..0.13 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0147..0.0457 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00466..0.00627 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0614 rows=1) (actual time=0.0889..0.0936 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0614 rows=1) (actual time=0.0569..0.0585 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.13 rows=1) (actual time=0.0178..0.0195 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.03 rows=1) (actual time=0.00638..0.00841 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0614 rows=1) (actual time=0.117..0.122 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0614 rows=1) (actual time=0.0765..0.078 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.15 rows=1) (actual time=0.0269..0.0285 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.06 rows=0.901) (actual time=0.0135..0.0184 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00683..0.0087 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0614 rows=1) (actual time=0.0032..0.0032 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0615 rows=1) (actual time=0.0388..0.0388 rows=0 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0615 rows=1) (actual time=0.0319..0.0319 rows=0 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.22 rows=1) (actual time=0.0198..0.022 rows=1 loops=20)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: custodiante = eu (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.custodiante_atual_id = '2' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=152 rows=20) (actual time=0.0519..0.22 rows=20 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=152 rows=1482) (actual time=0.0434..0.137 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=152 rows=1482) (actual time=0.0349..0.0704 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=300 rows=1) (actual time=10.7..10.7 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=152 rows=1482) (actual time=0.0423..8.09 rows=1482 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=152 rows=1482) (actual time=0.0343..2.91 rows=1482 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.847..11.4 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.83..11.2 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.81..11 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.794..10.8 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.778..10.6 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.762..10.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.747..10.2 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.731..10 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.715..9.81 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.651..8.81 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.635..8.62 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.619..8.43 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.556..7.5 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.529..7.04 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.468..5.41 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.453..5.21 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.296..2.67 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.167..0.667 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.137..0.382 rows=20 loops=1)
                                                                            -> Filter: (v.id in (27,81,108,135,162,189,216,243,270,297,324,378,405,459,486,540,567,621,648,675))  (cost=11.3 rows=2) (actual time=0.0305..0.205 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 27) OR (id = 81) OR (18 more)  (cost=11.3 rows=20) (actual time=0.021..0.131 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0181..0.0542 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00461..0.00607 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0614 rows=1) (actual time=0.0866..0.091 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0614 rows=1) (actual time=0.0556..0.0571 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.13 rows=1) (actual time=0.017..0.0188 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.03 rows=1) (actual time=0.00637..0.00832 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0614 rows=1) (actual time=0.115..0.119 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0614 rows=1) (actual time=0.074..0.0756 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.15 rows=1) (actual time=0.0271..0.0286 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.06 rows=0.901) (actual time=0.0138..0.0188 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00675..0.00867 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0614 rows=1) (actual time=0.00328..0.00328 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0615 rows=1) (actual time=0.0719..0.0739 rows=0.45 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0615 rows=1) (actual time=0.051..0.0517 rows=0.45 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.22 rows=1) (actual time=0.0251..0.0267 rows=1 loops=38)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Filtro: em trânsito para mim (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=4..4.08 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=3.99..4.02 rows=20 loops=1)
        -> Stream results  (cost=116 rows=4.68) (actual time=0.248..3.83 rows=92 loops=1)
            -> Remove duplicate v rows using temporary table (weedout)  (cost=116 rows=4.68) (actual time=0.236..3.52 rows=92 loops=1)
                -> Nested loop inner join  (cost=116 rows=4.68) (actual time=0.225..3.21 rows=92 loops=1)
                    -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=83.5 rows=92) (actual time=0.192..0.827 rows=92 loops=1)
                    -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0509) (actual time=0.0134..0.0181 rows=1 loops=92)
                        -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00674..0.00826 rows=1 loops=92)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=116 rows=1) (actual time=3.72..3.72 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=116 rows=4.68) (actual time=0.221..3.57 rows=92 loops=1)
        -> Nested loop inner join  (cost=116 rows=4.68) (actual time=0.213..3.25 rows=92 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=83.5 rows=92) (actual time=0.172..0.803 rows=92 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0509) (actual time=0.0138..0.0185 rows=1 loops=92)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00691..0.00847 rows=1 loops=92)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=0.948..14.9 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.929..14.6 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.918..14.4 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.903..14.1 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.887..13.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.873..13.7 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.857..13.4 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.838..13.1 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.811..12.9 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.755..11.9 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.734..11.6 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.709..11.2 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.494..7.47 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.464..6.94 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.399..5.99 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.38..5.77 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.249..2.71 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.135..0.668 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.115..0.352 rows=20 loops=1)
                                                                            -> Filter: (v.id in (513,1053,1593,2133,2673,3213,3753,4293,4833,5373,5913,6453,6993,7533,8073,8613,9153,9693,10233,10773))  (cost=11.3 rows=2) (actual time=0.0225..0.194 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 513) OR (id = 1053) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0154..0.122 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0133..0.0427 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00624..0.0078 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0582 rows=1) (actual time=0.0889..0.0936 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0582 rows=1) (actual time=0.0568..0.0584 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.999 rows=1) (actual time=0.0176..0.0195 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.899 rows=1) (actual time=0.00595..0.00866 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0582 rows=1) (actual time=0.139..0.143 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0582 rows=1) (actual time=0.0904..0.0919 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.09 rows=1) (actual time=0.0335..0.0354 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1 rows=0.901) (actual time=0.0168..0.0237 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1 rows=1) (actual time=0.00899..0.0119 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0582 rows=1) (actual time=0.00372..0.00372 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0615 rows=1) (actual time=0.0407..0.0407 rows=0 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0615 rows=1) (actual time=0.0338..0.0338 rows=0 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.22 rows=1) (actual time=0.0229..0.0245 rows=1 loops=20)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.101..0.126 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0171..0.0477 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'ARMA' AND v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000' ORDER BY v.data_hora_coleta DESC, v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=2.44..2.45 rows=1 loops=1)
    -> Sort: v.data_hora_coleta DESC, v.id DESC, limit input to 20 row(s) per chunk  (actual time=2.44..2.44 rows=1 loops=1)
        -> Stream results  (cost=519 rows=5.29) (actual time=1.26..2.42 rows=1 loops=1)
            -> Nested loop inner join  (cost=519 rows=5.29) (actual time=1.25..2.4 rows=1 loops=1)
                -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=1.19..2.13 rows=1 loops=1)
                    -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.024..1.06 rows=504 loops=1)
                -> Filter: ((v.tipo_vestigio_id = '13') and (v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=3.15 rows=0.05) (actual time=0.0436..0.253 rows=1 loops=1)
                    -> Index lookup on v using ix_vestigio_processo_estado (processo_id=pr.id, estado='Armazenado')  (cost=3.15 rows=12.6) (actual time=0.0291..0.18 rows=40 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'ARMA' AND v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000'
```
```
-> Aggregate: count(0)  (cost=519 rows=1) (actual time=2.06..2.06 rows=1 loops=1)
    -> Nested loop inner join  (cost=519 rows=5.29) (actual time=0.987..2.05 rows=1 loops=1)
        -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.939..1.81 rows=1 loops=1)
            -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0207..0.871 rows=504 loops=1)
        -> Filter: ((v.tipo_vestigio_id = '13') and (v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=3.15 rows=0.05) (actual time=0.0357..0.223 rows=1 loops=1)
            -> Index lookup on v using ix_vestigio_processo_estado (processo_id=pr.id, estado='Armazenado')  (cost=3.15 rows=12.6) (actual time=0.0219..0.154 rows=40 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00475 rows=1 loops=1)
```

#### vestigios: Combinação: três estados + responsável, por tipo, página 3 (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|' ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 40
```
```
-> Limit/Offset: 20/40 row(s)  (actual time=1069..1070 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 60 row(s) per chunk  (actual time=1069..1069 rows=60 loops=1)
        -> Stream results  (cost=18136 rows=2061) (actual time=0.189..1038 rows=12035 loops=1)
            -> Nested loop inner join  (cost=18136 rows=2061) (actual time=0.178..977 rows=12035 loops=1)
                -> Nested loop inner join  (cost=11643 rows=18554) (actual time=0.144..520 rows=12500 loops=1)
                    -> Filter: (v.estado in ('Recebido','Periciado'))  (cost=5149 rows=18554) (actual time=0.12..281 rows=12500 loops=1)
                        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0731..136 rows=50000 loops=1)
                    -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00518..0.00743 rows=1 loops=12500)
                -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0176..0.0243 rows=0.963 loops=12500)
                    -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00657..0.00887 rows=1 loops=12500)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=11849 rows=1) (actual time=652..652 rows=1 loops=1)
    -> Nested loop inner join  (cost=11643 rows=2061) (actual time=0.134..627 rows=12035 loops=1)
        -> Filter: (v.estado in ('Recebido','Periciado'))  (cost=5149 rows=18554) (actual time=0.0967..249 rows=12500 loops=1)
            -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0558..118 rows=50000 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0146..0.0204 rows=0.963 loops=12500)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00628..0.00828 rows=1 loops=12500)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=1.21..12.7 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=1.2..12.4 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=1.18..12.1 rows=20 loops=1)
            -> Nested loop left join  (cost=140 rows=3.4) (actual time=1.16..11.9 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=1.13..11.6 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=1.11..11.3 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=1.09..11 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=1.07..10.7 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=1.05..10.4 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.961..9.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.939..9.21 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.918..9.01 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.821..8.04 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.782..7.53 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.537..5.58 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.516..5.38 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.292..2.7 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.131..0.636 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.109..0.347 rows=20 loops=1)
                                                                            -> Filter: (v.id in (3016,3050,3135,3169,3288,3356,3390,3475,3509,3628,3696,3730,3815,3849,3968,4036,4070,4155,4189,4308))  (cost=11.3 rows=2) (actual time=0.023..0.191 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 3016) OR (id = 3050) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0163..0.123 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0138..0.0448 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00512..0.00666 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0574 rows=1) (actual time=0.0884..0.0947 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0574 rows=1) (actual time=0.0551..0.0566 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.999 rows=1) (actual time=0.0171..0.0193 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.899 rows=1) (actual time=0.00508..0.00756 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0574 rows=1) (actual time=0.12..0.124 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0574 rows=1) (actual time=0.0781..0.0796 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.08 rows=1) (actual time=0.0278..0.0294 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.988 rows=0.901) (actual time=0.0136..0.0188 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.988 rows=1) (actual time=0.00656..0.00846 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0574 rows=1) (actual time=0.00331..0.00331 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0607 rows=1) (actual time=0.086..0.0889 rows=0.6 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0607 rows=1) (actual time=0.0585..0.0595 rows=0.6 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.21 rows=1) (actual time=0.0265..0.0285 rows=1 loops=44)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: rotulo asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=0.0367..0.193 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.0955 rows=20) (actual time=0.0295..0.0833 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=6.4..6.4 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=0.735..13.8 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.722..13.5 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.709..13.2 rows=20 loops=1)
            -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.694..12.9 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.68..12.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.666..12.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.654..12.1 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.639..11.8 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.626..11.5 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.578..10.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.566..10.2 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.553..9.95 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.5..8.81 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.475..8.2 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.4..6.31 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.382..6.08 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.259..3.05 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.141..0.694 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.117..0.371 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=11.3 rows=2) (actual time=0.0226..0.197 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0153..0.113 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0142..0.0448 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00397..0.00577 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0574 rows=1) (actual time=0.101..0.108 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0574 rows=1) (actual time=0.0621..0.0639 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.999 rows=1) (actual time=0.0188..0.0216 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.899 rows=1) (actual time=0.00552..0.00825 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0574 rows=1) (actual time=0.134..0.139 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0574 rows=1) (actual time=0.0893..0.0911 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.08 rows=1) (actual time=0.0307..0.0325 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.988 rows=0.901) (actual time=0.015..0.0206 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.988 rows=1) (actual time=0.00676..0.00874 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0574 rows=1) (actual time=0.00346..0.00346 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0607 rows=1) (actual time=0.0813..0.0844 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0607 rows=1) (actual time=0.0569..0.0579 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.21 rows=1) (actual time=0.0267..0.0286 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: estado asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.estado ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=0.0325..0.159 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=0.0955 rows=20) (actual time=0.0201..0.0675 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=7.75..7.75 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=0.899..12.8 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.884..12.6 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.871..12.4 rows=20 loops=1)
            -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.857..12.2 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.841..11.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.828..11.7 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.814..11.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.8..11.2 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.785..11 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.731..9.87 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.716..9.63 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.701..9.38 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.643..8.32 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.61..7.74 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.547..5.9 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.532..5.68 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.33..2.86 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.183..0.727 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.159..0.416 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,20,21,22,23,24,25,26,27,40,41,42,43,44))  (cost=11.3 rows=2) (actual time=0.0279..0.205 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0207..0.127 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0157..0.064 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00436..0.00599 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0574 rows=1) (actual time=0.0925..0.0974 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0574 rows=1) (actual time=0.0577..0.0593 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.999 rows=1) (actual time=0.0178..0.0197 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.899 rows=1) (actual time=0.00595..0.00807 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0574 rows=1) (actual time=0.127..0.132 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0574 rows=1) (actual time=0.0846..0.0862 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.08 rows=1) (actual time=0.0295..0.0313 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.988 rows=0.901) (actual time=0.0147..0.0203 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.988 rows=1) (actual time=0.00671..0.00872 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0574 rows=1) (actual time=0.00365..0.00365 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0607 rows=1) (actual time=0.0816..0.0839 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0607 rows=1) (actual time=0.0566..0.0573 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.21 rows=1) (actual time=0.027..0.0288 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: tipo asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=520..520 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 20 row(s) per chunk  (actual time=520..520 rows=20 loops=1)
        -> Stream results  (cost=5245 rows=52231) (actual time=0.153..431 rows=50000 loops=1)
            -> Nested loop inner join  (cost=5245 rows=52231) (actual time=0.139..258 rows=50000 loops=1)
                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0274..0.096 rows=17 loops=1)
                -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id=t.id)  (cost=19.3 rows=3072) (actual time=0.0458..5.31 rows=2941 loops=17)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=5.01..5.01 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=0.759..13.5 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.743..13.1 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.731..12.8 rows=20 loops=1)
            -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.716..12.5 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.701..12.1 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.689..11.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.675..11.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.662..11.2 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.649..10.8 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.592..9.67 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.573..9.46 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.56..9.26 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.49..8.29 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.46..7.7 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.395..5.89 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.376..5.67 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.242..2.76 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.139..0.627 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.115..0.355 rows=20 loops=1)
                                                                            -> Filter: (v.id in (7,24,41,58,75,92,109,126,143,160,177,194,211,228,245,262,279,296,313,330))  (cost=11.3 rows=2) (actual time=0.0229..0.195 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 7) OR (id = 24) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0167..0.128 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0156..0.0475 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.0038..0.00524 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0574 rows=1) (actual time=0.0934..0.0976 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0574 rows=1) (actual time=0.0571..0.0585 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.999 rows=1) (actual time=0.0179..0.0203 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.899 rows=1) (actual time=0.00528..0.00792 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0574 rows=1) (actual time=0.129..0.133 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0574 rows=1) (actual time=0.0849..0.0864 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.08 rows=1) (actual time=0.0295..0.0312 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.988 rows=0.901) (actual time=0.0143..0.0197 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.988 rows=1) (actual time=0.00649..0.00846 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0574 rows=1) (actual time=0.00365..0.00365 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0607 rows=1) (actual time=0.0801..0.0822 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0607 rows=1) (actual time=0.0574..0.0582 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.21 rows=1) (actual time=0.0255..0.0274 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: procedimento asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id ORDER BY pr.numero ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=488..488 rows=20 loops=1)
    -> Sort: pr.numero, v.id, limit input to 20 row(s) per chunk  (actual time=488..488 rows=20 loops=1)
        -> Stream results  (cost=5207 rows=50053) (actual time=0.13..404 rows=50000 loops=1)
            -> Nested loop inner join  (cost=5207 rows=50053) (actual time=0.116..244 rows=50000 loops=1)
                -> Covering index scan on pr using uq_processo_numero  (cost=51.9 rows=504) (actual time=0.0447..1.01 rows=504 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.318 rows=99.3) (actual time=0.0161..0.171 rows=99.2 loops=504)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=4.95..4.95 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=0.76..13.8 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.746..13.4 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.734..13.1 rows=20 loops=1)
            -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.719..12.7 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.704..12.4 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.689..12 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.676..11.7 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.66..11.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.639..11 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.567..9.74 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.554..9.52 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.541..9.3 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.484..8.3 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.454..7.66 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.398..5.96 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.378..5.76 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.257..2.94 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.143..0.728 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.12..0.391 rows=20 loops=1)
                                                                            -> Filter: (v.id in (301,302,303,304,305,306,307,308,309,310,311,312,313,314,315,316,317,318,319,320))  (cost=11.3 rows=2) (actual time=0.0269..0.216 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 301) OR (id = 302) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0189..0.114 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0149..0.0445 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00374..0.00569 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0574 rows=1) (actual time=0.0945..0.1 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0574 rows=1) (actual time=0.0579..0.0598 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.999 rows=1) (actual time=0.0181..0.0209 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.899 rows=1) (actual time=0.00512..0.00783 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0574 rows=1) (actual time=0.124..0.13 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0574 rows=1) (actual time=0.0836..0.0855 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.08 rows=1) (actual time=0.0285..0.03 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.988 rows=0.901) (actual time=0.0144..0.0193 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.988 rows=1) (actual time=0.00661..0.00847 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0574 rows=1) (actual time=0.00317..0.00317 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0607 rows=1) (actual time=0.0735..0.0766 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0607 rows=1) (actual time=0.0511..0.0521 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.21 rows=1) (actual time=0.0236..0.0254 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### vestigios: Ordenação: coleta asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.data_hora_coleta ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=0.0271..0.127 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_coleta  (cost=0.0955 rows=20) (actual time=0.0196..0.0603 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=4.99..4.99 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=143 rows=3.4) (actual time=0.805..14.1 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.792..13.8 rows=20 loops=1)
        -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.779..13.6 rows=20 loops=1)
            -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.744..13.3 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.728..13.1 rows=20 loops=1)
                    -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.708..12.8 rows=20 loops=1)
                        -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.686..12.5 rows=20 loops=1)
                            -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.665..12.3 rows=20 loops=1)
                                -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.646..12 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.598..11 rows=20 loops=1)
                                        -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.585..10.8 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.572..10.5 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.499..9.47 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=131 rows=3.4) (actual time=0.465..8.9 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.401..6.36 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=128 rows=3.4) (actual time=0.381..6.1 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.258..2.69 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.136..0.639 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.112..0.347 rows=20 loops=1)
                                                                            -> Filter: (v.id in (37736,30189,22642,15095,7548,45284,1,37737,30190,22643,15096,7549,45285,2,37738,30191,22644,15097,7550,45286))  (cost=11.3 rows=2) (actual time=0.0216..0.187 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0154..0.114 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0142..0.0458 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00471..0.00624 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0565 rows=1) (actual time=0.0895..0.0941 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0565 rows=1) (actual time=0.0559..0.0574 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=0.943 rows=1) (actual time=0.0179..0.02 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.843 rows=1) (actual time=0.00621..0.00948 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0565 rows=1) (actual time=0.156..0.16 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0565 rows=1) (actual time=0.0995..0.101 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.06 rows=1) (actual time=0.0382..0.0402 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=0.971 rows=0.901) (actual time=0.0195..0.0276 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=0.971 rows=1) (actual time=0.011..0.0149 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0565 rows=1) (actual time=0.00447..0.00447 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0597 rows=1) (actual time=0.115..0.118 rows=0.55 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0597 rows=1) (actual time=0.0782..0.0791 rows=0.55 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.19 rows=1) (actual time=0.039..0.0411 rows=1 loops=42)
… (26 linhas a mais no resultados.json)
```

#### painel: Painel: admin (admin)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=10065 rows=7) (actual time=73..177 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=5149 rows=49159) (actual time=0.0476..89.1 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=5640 rows=1) (actual time=186..186 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=5149 rows=4916) (actual time=0.0596..180 rows=3750 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0434..93.8 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('CustodiaComprometida')
```
```
-> Aggregate: count(0)  (cost=542 rows=1) (actual time=8.64..8.64 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='CustodiaComprometida')  (cost=292 rows=2500) (actual time=0.0694..4.75 rows=2500 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=56.9 rows=1) (actual time=3.16..3.16 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=51.9 rows=50.4) (actual time=0.0281..2.39 rows=504 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0205..0.844 rows=504 loops=1)
```

#### painel: Painel: central (central)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=10065 rows=7) (actual time=69.6..170 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=5149 rows=49159) (actual time=0.053..85.3 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=5640 rows=1) (actual time=187..187 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=5149 rows=4916) (actual time=0.0573..181 rows=3750 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0415..94.6 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=114 rows=1) (actual time=3.37..3.37 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=114 rows=4.68) (actual time=0.146..3.22 rows=92 loops=1)
        -> Nested loop inner join  (cost=114 rows=4.68) (actual time=0.133..2.9 rows=92 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=81.8 rows=92) (actual time=0.102..0.527 rows=92 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0509) (actual time=0.0135..0.0181 rows=1 loops=92)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00734..0.00897 rows=1 loops=92)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Recebido', 'Periciado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=148 rows=1) (actual time=3.16..3.16 rows=1 loops=1)
    -> Filter: ((v.custodiante_atual_id = 2) and (v.estado in ('Recebido','Periciado')))  (cost=102 rows=465) (actual time=0.0513..2.43 rows=465 loops=1)
        -> Covering index range scan on v using ix_vestigio_custodiante_estado over (custodiante_atual_id = 2 AND estado = 'Periciado') OR (custodiante_atual_id = 2 AND estado = 'Recebido')  (cost=102 rows=465) (actual time=0.0424..0.908 rows=465 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.custodiante_atual_id = '2' AND EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=148162 rows=1) (actual time=18.4..18.4 rows=1 loops=1)
    -> Nested loop inner join  (cost=74162 rows=740000) (actual time=4.07..18.3 rows=36 loops=1)
        -> Filter: (v.custodiante_atual_id = 2)  (cost=87.5 rows=740) (actual time=0.0491..3.78 rows=740 loops=1)
            -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Armazenado')  (cost=87.5 rows=740) (actual time=0.0424..1.44 rows=740 loops=1)
        -> Single-row index lookup on <subquery2> using <auto_distinct_key> (vestigio_id=v.id)  (cost=209..209 rows=1) (actual time=0.0145..0.0147 rows=0.0486 loops=740)
            -> Materialize with deduplication  (cost=208..208 rows=1000) (actual time=3.48..3.48 rows=1000 loops=1)
                -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=108 rows=1000) (actual time=0.0307..1.79 rows=1000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Coletado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=1.2 rows=1) (actual time=0.0248..0.0287 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=1.1 rows=1) (actual time=0.0186..0.0186 rows=0 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Coletado')  (cost=1.1 rows=1) (actual time=0.0119..0.0119 rows=0 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=56.9 rows=1) (actual time=3.12..3.12 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=51.9 rows=50.4) (actual time=0.0325..2.37 rows=504 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0254..0.852 rows=504 loops=1)
```

#### movimentacoes: Página 1 (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' ORDER BY rl.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=40150 rows=19.3) (actual time=0.131..1.17 rows=20 loops=1)
    -> Nested loop inner join  (cost=40150 rows=19.3) (actual time=0.124..1.09 rows=20 loops=1)
        -> Nested loop inner join  (cost=20077 rows=19.3) (actual time=0.107..0.79 rows=20 loops=1)
            -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=5.39 rows=19.3) (actual time=0.0812..0.415 rows=20 loops=1)
                -> Index scan on rl using PRIMARY (reverse)  (cost=5.39 rows=39) (actual time=0.0443..0.257 rows=44 loops=1)
            -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00655..0.00824 rows=1 loops=20)
        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00497..0.00655 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA'
```
```
-> Aggregate: count(0)  (cost=66543 rows=1) (actual time=2565..2565 rows=1 loops=1)
    -> Nested loop inner join  (cost=58515 rows=80280) (actual time=0.131..2424 rows=87500 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=30417 rows=80280) (actual time=0.0976..1159 rows=87500 loops=1)
            -> Table scan on rl  (cost=30417 rows=161883) (actual time=0.0699..640 rows=185000 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00485..0.00643 rows=1 loops=87500)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (129,35,128,34,127,33,126,32,125,31,124,30,123,27,122,26,117,23,116,22,115,21))  (cost=9.92 rows=22) (actual time=0.027..0.229 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 21) OR (id = 22) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0195..0.0939 rows=22 loops=1)
```

#### movimentacoes: Última página (4375) (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' ORDER BY rl.id DESC LIMIT 20 OFFSET 87480
```
```
-> Limit/Offset: 20/87480 row(s)  (cost=86591 rows=0) (actual time=5009..5010 rows=20 loops=1)
    -> Nested loop inner join  (cost=86591 rows=80280) (actual time=0.153..4833 rows=87500 loops=1)
        -> Nested loop inner join  (cost=58493 rows=80280) (actual time=0.127..3418 rows=87500 loops=1)
            -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=30395 rows=80280) (actual time=0.0902..1827 rows=87500 loops=1)
                -> Index scan on rl using PRIMARY (reverse)  (cost=30395 rows=161883) (actual time=0.0625..1163 rows=184999 loops=1)
            -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00571..0.00771 rows=1 loops=87500)
        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00424..0.00626 rows=1 loops=87500)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA'
```
```
-> Aggregate: count(0)  (cost=66058 rows=1) (actual time=2607..2607 rows=1 loops=1)
    -> Nested loop inner join  (cost=58030 rows=80280) (actual time=0.0867..2460 rows=87500 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=29932 rows=80280) (actual time=0.0625..1146 rows=87500 loops=1)
            -> Table scan on rl  (cost=29932 rows=161883) (actual time=0.0462..617 rows=185000 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00499..0.00664 rows=1 loops=87500)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (51,20,49,18,48,17,47,16,46,15,45,14,44,13,43,12,42,11,41,10))  (cost=20.3 rows=20) (actual time=0.0905..0.421 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 10) OR (id = 11) OR (18 more)  (cost=20.3 rows=20) (actual time=0.0838..0.286 rows=20 loops=1)
```

#### movimentacoes: Filtro: rótulo exato (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND v.rotulo_evidencia = 'RE-2026-25002' ORDER BY rl.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=3.04 rows=1.98) (actual time=0.0935..0.166 rows=2 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=3.04 rows=1.98) (actual time=0.0825..0.144 rows=2 loops=1)
        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='25002') (reverse)  (cost=3.04 rows=4) (actual time=0.0429..0.109 rows=4 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND v.rotulo_evidencia = 'RE-2026-25002'
```
```
-> Aggregate: count(0)  (cost=3.24 rows=1) (actual time=0.0799..0.0814 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=3.04 rows=1.98) (actual time=0.0471..0.0694 rows=2 loops=1)
        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='25002')  (cost=3.04 rows=4) (actual time=0.0308..0.0493 rows=4 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN ('163', '2')
```
```
-> Filter: (interveniente.id in (163,2))  (cost=0.91 rows=2) (actual time=0.0257..0.0418 rows=2 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 2) OR (id = 163)  (cost=0.91 rows=2) (actual time=0.0195..0.0295 rows=2 loops=1)
```

#### movimentacoes: Filtro: rótulo por trecho (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '| …
```
```
-> Limit: 20 row(s)  (actual time=197..197 rows=20 loops=1)
    -> Sort row IDs: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=197..197 rows=20 loops=1)
        -> Table scan on <temporary>  (cost=37452..37661 rows=16556) (actual time=197..197 rows=22 loops=1)
            -> Temporary table  (cost=37452..37452 rows=16556) (actual time=197..197 rows=22 loops=1)
                -> Nested loop inner join  (cost=35796 rows=16556) (actual time=9.48..197 rows=22 loops=1)
                    -> Nested loop inner join  (cost=8759 rows=10316) (actual time=9.41..196 rows=11 loops=1)
                        -> Filter: ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|'))  (cost=5149 rows=10316) (actual time=9.38..196 rows=11 loops=1)
                            -> Table scan on v  (cost=5149 rows=49159) (actual time=0.144..99.5 rows=50000 loops=1)
                        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00583..0.0074 rows=1 loops=11)
                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.3 rows=1.6) (actual time=0.035..0.0638 rows=2 loops=11)
                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.3 rows=3.24) (actual time=0.0164..0.0439 rows=3.82 loops=11)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=33841 rows=1) (actual time=210..210 rows=1 loops=1)
    -> Nested loop inner join  (cost=32185 rows=16556) (actual time=10.6..210 rows=22 loops=1)
        -> Filter: ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|'))  (cost=5149 rows=10316) (actual time=10.5..209 rows=11 loops=1)
            -> Table scan on v  (cost=5149 rows=49159) (actual time=0.112..105 rows=50000 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.3 rows=1.6) (actual time=0.0398..0.0621 rows=2 loops=11)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.3 rows=3.24) (actual time=0.0291..0.0446 rows=3.82 loops=11)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (171,16,169,15,168,14,167,13,166,12,165,11,164,10,163,2,162,38,161,37))  (cost=9.02 rows=20) (actual time=0.0291..0.318 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 2) OR (id = 10) OR (18 more)  (cost=9.02 rows=20) (actual time=0.0219..0.178 rows=20 loops=1)
```

#### arquivo: Página 1 (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.1..0.126 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0163..0.0491 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2869 rows=20) (actual time=0.0839..0.189 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=2869 rows=24579) (actual time=0.0773..0.11 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=5326 rows=1) (actual time=68.1..68.1 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2869 rows=24579) (actual time=0.0589..36.5 rows=20000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=145 rows=3.4) (actual time=0.858..14.5 rows=20 loops=1)
    -> Nested loop left join  (cost=143 rows=3.4) (actual time=0.838..14.3 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.826..14 rows=20 loops=1)
            -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.813..13.7 rows=20 loops=1)
                -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.8..13.4 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.788..13.2 rows=20 loops=1)
                        -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.775..12.9 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.763..12.7 rows=20 loops=1)
                                -> Nested loop left join  (cost=138 rows=3.4) (actual time=0.749..12.4 rows=20 loops=1)
                                    -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.692..11.1 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.67..10.8 rows=20 loops=1)
                                            -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.637..10.5 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.551..8.96 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.517..8.32 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=131 rows=3.4) (actual time=0.454..6.2 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.442..5.99 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=128 rows=3.4) (actual time=0.262..2.79 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.14..0.697 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.114..0.411 rows=20 loops=1)
                                                                            -> Filter: (v.id in (50000,49987,49986,49985,49984,49983,49982,49981,49980,49967,49966,49965,49964,49963,49962,49961,49960,49947,49946,49945))  (cost=11.3 rows=2) (actual time=0.0232..0.25 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 49945) OR (id = 49946) OR (18 more)  (cost=11.3 rows=20) (actual time=0.017..0.171 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0143..0.0439 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0459 rows=1) (actual time=0.00363..0.0053 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0631 rows=1) (actual time=0.0914..0.0965 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0631 rows=1) (actual time=0.0582..0.0599 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.18 rows=1) (actual time=0.0192..0.0207 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.00778..0.0113 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0631 rows=1) (actual time=0.145..0.151 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0631 rows=1) (actual time=0.0962..0.098 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0366..0.0383 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0206..0.0277 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.0139..0.0177 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0631 rows=1) (actual time=0.00329..0.00329 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0631 rows=1) (actual time=0.0957..0.0981 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0631 rows=1) (actual time=0.0626..0.0634 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.25 rows=1) (actual time=0.0343..0.0359 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### arquivo: Última página (1000) (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.168..0.201 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0251..0.0844 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 19980
```
```
-> Limit/Offset: 20/19980 row(s)  (cost=2869 rows=20) (actual time=76.4..76.5 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=2869 rows=24579) (actual time=0.174..41.9 rows=20000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=5326 rows=1) (actual time=70.8..70.8 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2869 rows=24579) (actual time=0.0541..37.9 rows=20000 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=1.05..18.9 rows=20 loops=1)
    -> Nested loop left join  (cost=143 rows=3.4) (actual time=1.03..18.6 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=1.02..18.3 rows=20 loops=1)
            -> Nested loop left join  (cost=142 rows=3.4) (actual time=1..18 rows=20 loops=1)
                -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.988..17.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.974..17.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.958..17 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.943..16.7 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.917..16.4 rows=20 loops=1)
                                    -> Nested loop left join  (cost=136 rows=3.4) (actual time=0.818..14.7 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.79..14.3 rows=20 loops=1)
                                            -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.765..14 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.618..12.2 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.584..11.4 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=131 rows=3.4) (actual time=0.525..8.2 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.508..7.88 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=128 rows=3.4) (actual time=0.297..3.21 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.164..0.681 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.136..0.389 rows=20 loops=1)
                                                                            -> Filter: (v.id in (44,43,42,41,40,27,26,25,24,23,22,21,20,7,6,5,4,3,2,1))  (cost=11.3 rows=2) (actual time=0.0242..0.205 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0167..0.133 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0142..0.0566 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0371 rows=1) (actual time=0.00443..0.00595 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.063 rows=1) (actual time=0.113..0.118 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.063 rows=1) (actual time=0.068..0.0695 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.17 rows=1) (actual time=0.0236..0.0255 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.07 rows=1) (actual time=0.0093..0.0136 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.063 rows=1) (actual time=0.218..0.223 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.063 rows=1) (actual time=0.141..0.142 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0547..0.0572 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0318..0.0419 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.0219..0.0272 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.063 rows=1) (actual time=0.00514..0.00514 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.063 rows=1) (actual time=0.146..0.149 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.063 rows=1) (actual time=0.0952..0.096 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.25 rows=1) (actual time=0.0521..0.0555 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### arquivo: Filtro: rótulo exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.131..0.155 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0172..0.0643 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002' AND v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00985..0.0142 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00475 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002' AND v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0118..0.0156 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00426 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00663..0.00992 rows=1 loops=1)
```

#### arquivo: Filtro: lacre exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.142..0.171 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0205..0.0717 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.02..0.0305 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00664..0.00992 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0177..0.021 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00293..0.00671 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00279..0.00419 rows=1 loops=1)
```

#### usuarios: Página 1 (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=136 rows=20) (actual time=1.39..1.71 rows=20 loops=1)
    -> Nested loop inner join  (cost=136 rows=300) (actual time=1.38..1.64 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.35..1.38 rows=20 loops=1)
            -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0566..0.723 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.25 rows=1) (actual time=0.00363..0.00508 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id
```
```
-> Aggregate: count(0)  (cost=62.1 rows=1) (actual time=2..2 rows=1 loops=1)
    -> Nested loop inner join  (cost=32.1 rows=300) (actual time=0.0557..1.53 rows=300 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0309..0.0457 rows=5 loops=1)
        -> Covering index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=1.47 rows=60) (actual time=0.0116..0.111 rows=60 loops=5)
```

#### usuarios: Filtro: texto (nome ou login) (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|') ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=77 rows=20) (actual time=1.68..1.99 rows=20 loops=1)
    -> Nested loop inner join  (cost=77 rows=300) (actual time=1.67..1.93 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.64..1.67 rows=20 loops=1)
            -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=31.2 rows=300) (actual time=1.1..1.49 rows=72 loops=1)
                -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0724..0.78 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.252 rows=1) (actual time=0.00351..0.00509 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=55.8 rows=1) (actual time=5.92..5.92 rows=1 loops=1)
    -> Nested loop inner join  (cost=49.5 rows=63) (actual time=3.33..5.71 rows=72 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0186..0.0381 rows=5 loops=1)
        -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=4 rows=12.6) (actual time=0.799..1.05 rows=14.4 loops=5)
            -> Index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=4 rows=60) (actual time=0.0809..0.793 rows=60 loops=5)
```

#### processos: Página 1 (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.87 rows=2) (actual time=0.0874..0.599 rows=20 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=1.87 rows=2) (actual time=0.0798..0.475 rows=20 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=1.87 rows=20) (actual time=0.0708..0.35 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=56.9 rows=1) (actual time=3.68..3.68 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=51.9 rows=50.4) (actual time=0.0365..2.81 rows=504 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0299..1.02 rows=504 loops=1)
```

#### processos: Filtro: texto (número) (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000251/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2.02 rows=0.42) (actual time=5.61..7.69 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000251/2026%' escape '|') or (processo.nome_operacao like '%NF 000251/2026%' escape '|')))  (cost=2.02 rows=0.42) (actual time=5.6..7.67 rows=1 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=2.02 rows=20) (actual time=0.0765..6.08 rows=504 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000251/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=53 rows=1) (actual time=2.06..2.06 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000251/2026%' escape '|') or (processo.nome_operacao like '%NF 000251/2026%' escape '|')))  (cost=51.9 rows=10.6) (actual time=1.02..2.05 rows=1 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0335..0.981 rows=504 loops=1)
```

#### detalhe: Detalhe do vestígio (admin)

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Limit: 1 row(s)  (cost=0..0 rows=1) (actual time=0.00852..0.00999 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00279..0.00279 rows=1 loops=1)
```

```sql
SELECT l.id, l.numero, l.versao, l.conteudo, l.hash_laudo AS hashLaudo, l.hash_vestigios AS hashVestigios, l.assinado_em AS assinadoEm, ax.id AS arquivoId, ax.nome_arquivo AS arquivoNome, ax.tamanho_bytes AS arquivoTamanho, ax.hash_sha256 AS arquivoSha256 FROM laudo l JOIN pericia p ON p.id = l.pericia_id LEFT JOIN anexo ax ON ax.id = l.anexo_pdf_id WHERE p.vestigio_id = '25002' AND l.assinado_em IS NOT NULL ORDER BY l.versao DESC LIMIT 1
```
```
-> Limit: 1 row(s)  (cost=2.54 rows=1) (actual time=0.0568..0.0568 rows=0 loops=1)
    -> Nested loop left join  (cost=2.54 rows=1) (actual time=0.0483..0.0483 rows=0 loops=1)
        -> Nested loop inner join  (cost=1.45 rows=1) (actual time=0.0406..0.0406 rows=0 loops=1)
            -> Sort row IDs: l.versao DESC  (cost=0.35 rows=1) (actual time=0.0324..0.0324 rows=0 loops=1)
                -> Filter: (l.assinado_em is not null)  (cost=0.35 rows=1) (actual time=0.0205..0.0205 rows=0 loops=1)
                    -> Table scan on l  (cost=0.35 rows=1) (actual time=0.0138..0.0138 rows=0 loops=1)
            -> Filter: (p.vestigio_id = 25002)  (cost=1.1 rows=1) (never executed)
                -> Single-row index lookup on p using PRIMARY (id=l.pericia_id)  (cost=1.1 rows=1) (never executed)
        -> Single-row index lookup on ax using PRIMARY (id=l.anexo_pdf_id)  (cost=1.09 rows=1) (never executed)
```

#### detalhe: Linha do tempo do vestígio (admin)

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Limit: 1 row(s)  (cost=0..0 rows=1) (actual time=0.021..0.0243 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00663..0.00663 rows=1 loops=1)
```

```sql
SELECT id, operation_id AS operationId, tipo_envelope AS tipoEnvelope, envelope_json AS envelopeJson, hash_canonico AS hashCanonico, comando_json AS comandoJson, agregado_id AS agregadoId, solicitante_id AS solicitanteId, entidade_origem AS entidadeOrigem, registro_origem_id AS registroOrigemId, evento, vestigio_id AS vestigioId, estado, tentativas, lease_ate AS leaseAte, lease_token AS leaseToken, proxima_tentativa_em AS proximaTentativaEm, expires_at AS expiraEm, tx_hash AS txHash, bloco, erro, erro_codigo AS erroCodigo, criado_em AS criadoEm, ancorado_em AS ancoradoEm FROM registro_ledger W …
```
```
-> Index lookup on registro_ledger using ix_registro_ledger_vestigio (vestigio_id=25002), with index condition: (registro_ledger.vestigio_id = 25002)  (cost=3.26 rows=4) (actual time=0.0272..0.0654 rows=4 loops=1)
```

#### externo: Vestígios: página 1 (externo)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.510000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=21.9..22 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=21.9..21.9 rows=20 loops=1)
        -> Stream results  (cost=13.1 rows=99.3) (actual time=0.0717..18.3 rows=2000 loops=1)
            -> Nested loop inner join  (cost=13.1 rows=99.3) (actual time=0.064..11.2 rows=2000 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.51')))  (cost=2.25 rows=1) (actual time=0.0268..0.163 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0182..0.0738 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.8 rows=99.3) (actual time=0.021..0.198 rows=100 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.510000'))
```
```
-> Aggregate: count(0)  (cost=23 rows=1) (actual time=13.2..13.2 rows=1 loops=1)
    -> Nested loop inner join  (cost=13.1 rows=99.3) (actual time=0.0588..10.1 rows=2000 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.51')))  (cost=2.25 rows=1) (actual time=0.023..0.141 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.014..0.0643 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.8 rows=99.3) (actual time=0.0191..0.18 rows=100 loops=20)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.949..18.2 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.933..17.9 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.921..17.6 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.893..17.2 rows=20 loops=1)
                -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.878..16.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.863..16.6 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.85..16.3 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.836..15.9 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.823..15.6 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.745..13.9 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.723..13.5 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.702..13.2 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.618..11.3 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.583..10.5 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.521..7.75 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.499..7.48 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.273..3.44 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.144..0.708 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.116..0.366 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=11.3 rows=2) (actual time=0.0229..0.189 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0166..0.1 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0129..0.0442 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00457..0.00661 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0628 rows=1) (actual time=0.118..0.124 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0628 rows=1) (actual time=0.0763..0.0784 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.16 rows=1) (actual time=0.0245..0.0265 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.0096..0.0138 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0628 rows=1) (actual time=0.185..0.191 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0628 rows=1) (actual time=0.12..0.122 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0457..0.0479 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0256..0.0345 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.0167..0.0214 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0628 rows=1) (actual time=0.00449..0.00449 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0629 rows=1) (actual time=0.126..0.129 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0629 rows=1) (actual time=0.0856..0.0866 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.25 rows=1) (actual time=0.0448..0.047 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### externo: Vestígios: filtro de estado Armazenado (externo)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.591000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.53..8.61 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=8.52..8.55 rows=20 loops=1)
        -> Stream results  (cost=4.7 rows=12.6) (actual time=0.0825..7.23 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.7 rows=12.6) (actual time=0.073..4.81 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.591')))  (cost=2.25 rows=1) (actual time=0.0277..0.136 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0173..0.0608 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.45 rows=12.6) (actual time=0.0162..0.109 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.591000'))
```
```
-> Aggregate: count(0)  (cost=5.96 rows=1) (actual time=6.23..6.24 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.7 rows=12.6) (actual time=0.0524..4.94 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.591')))  (cost=2.25 rows=1) (actual time=0.0213..0.133 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0143..0.0573 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.45 rows=12.6) (actual time=0.0153..0.108 rows=40 loops=20)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=1.01..15.6 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.987..15.4 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.966..15.1 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.944..14.9 rows=20 loops=1)
                -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.923..14.6 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.902..14.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.88..14.1 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.859..13.9 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.84..13.7 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.774..12.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.759..12.2 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.743..11.9 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.639..10.6 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.597..10 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.506..7.51 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.485..7.24 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.278..3.27 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.147..0.702 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.119..0.375 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,20,21,22,23,24,25,26,27,40,41,42,43,44))  (cost=11.3 rows=2) (actual time=0.0256..0.201 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.019..0.119 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0143..0.0457 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.0046..0.00653 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0628 rows=1) (actual time=0.113..0.118 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0628 rows=1) (actual time=0.0705..0.0724 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.16 rows=1) (actual time=0.0235..0.0255 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.06 rows=1) (actual time=0.00901..0.0137 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0628 rows=1) (actual time=0.182..0.188 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0628 rows=1) (actual time=0.118..0.12 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0456..0.0478 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0256..0.0346 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.017..0.0216 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0628 rows=1) (actual time=0.00463..0.00463 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0629 rows=1) (actual time=0.112..0.115 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0629 rows=1) (actual time=0.0817..0.0831 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.25 rows=1) (actual time=0.0389..0.0409 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### externo: Arquivo: página 1 (externo)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.136..0.194 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.017..0.068 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.650000')) ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=9.37..9.46 rows=20 loops=1)
    -> Sort: v.id DESC, limit input to 20 row(s) per chunk  (actual time=9.36..9.39 rows=20 loops=1)
        -> Stream results  (cost=4.7 rows=12.6) (actual time=0.0691..7.93 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.7 rows=12.6) (actual time=0.0601..5.23 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.65')))  (cost=2.25 rows=1) (actual time=0.0257..0.162 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0154..0.0795 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.45 rows=12.6) (actual time=0.0178..0.113 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.650000'))
```
```
-> Aggregate: count(0)  (cost=5.96 rows=1) (actual time=6.08..6.08 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.7 rows=12.6) (actual time=0.0549..4.86 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.65')))  (cost=2.25 rows=1) (actual time=0.0219..0.137 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0142..0.0604 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.45 rows=12.6) (actual time=0.0178..0.109 rows=40 loops=20)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=144 rows=3.4) (actual time=0.736..15.9 rows=20 loops=1)
    -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.716..15.6 rows=20 loops=1)
        -> Nested loop left join  (cost=142 rows=3.4) (actual time=0.704..15.4 rows=20 loops=1)
            -> Nested loop left join  (cost=141 rows=3.4) (actual time=0.69..15.1 rows=20 loops=1)
                -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.677..14.9 rows=20 loops=1)
                    -> Nested loop left join  (cost=140 rows=3.4) (actual time=0.665..14.6 rows=20 loops=1)
                        -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.652..14.4 rows=20 loops=1)
                            -> Nested loop left join  (cost=139 rows=3.4) (actual time=0.639..14.1 rows=20 loops=1)
                                -> Nested loop left join  (cost=137 rows=3.4) (actual time=0.625..13.9 rows=20 loops=1)
                                    -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.575..12.6 rows=20 loops=1)
                                        -> Nested loop left join  (cost=135 rows=3.4) (actual time=0.561..12.3 rows=20 loops=1)
                                            -> Nested loop left join  (cost=134 rows=3.4) (actual time=0.548..12.1 rows=20 loops=1)
                                                -> Nested loop left join  (cost=133 rows=3.4) (actual time=0.486..10.8 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=132 rows=3.4) (actual time=0.463..10.3 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=0.414..7.84 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=129 rows=3.4) (actual time=0.401..7.58 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=0.251..3.25 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=0.135..0.668 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.11..0.355 rows=20 loops=1)
                                                                            -> Filter: (v.id in (47600,47587,47586,47585,47584,47583,47582,47581,47580,47567,47566,47565,47564,47563,47562,47561,47560,47547,47546,47545))  (cost=11.3 rows=2) (actual time=0.0216..0.192 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 47545) OR (id = 47546) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0149..0.116 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0134..0.0464 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00434..0.00596 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0626 rows=1) (actual time=0.115..0.119 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.0626 rows=1) (actual time=0.0662..0.0679 rows=1 loops=20)
                                                                        -> Select #2 (subquery in condition; dependent)
                                                                            -> Aggregate: min(lacre.id)  (cost=1.14 rows=1) (actual time=0.0244..0.0263 rows=1 loops=60)
                                                                                -> Covering index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.04 rows=1) (actual time=0.0095..0.0137 rows=1 loops=60)
                                                                -> Filter: (lv.id = (select #3))  (cost=0.0626 rows=1) (actual time=0.199..0.204 rows=1 loops=20)
                                                                    -> Single-row index lookup on lv using PRIMARY (id=(select #3))  (cost=0.0626 rows=1) (actual time=0.129..0.131 rows=1 loops=20)
                                                                    -> Select #3 (subquery in condition; dependent)
                                                                        -> Aggregate: max(lacre.id)  (cost=1.17 rows=1) (actual time=0.0503..0.0526 rows=1 loops=60)
                                                                            -> Filter: (lacre.situacao <> 'SUBSTITUIDO')  (cost=1.08 rows=0.901) (actual time=0.0291..0.0385 rows=1 loops=60)
                                                                                -> Index lookup on lacre using ix_lacre_vestigio (vestigio_id=v.id)  (cost=1.08 rows=1) (actual time=0.0192..0.024 rows=1 loops=60)
                                                            -> Single-row index lookup on la using PRIMARY (id=lv.lacre_anterior_id)  (cost=0.0626 rows=1) (actual time=0.00443..0.00443 rows=0 loops=20)
                                                        -> Filter: (a.id = (select #4))  (cost=0.0626 rows=1) (actual time=0.109..0.112 rows=0.5 loops=20)
                                                            -> Single-row index lookup on a using PRIMARY (id=(select #4))  (cost=0.0626 rows=1) (actual time=0.0754..0.0763 rows=0.5 loops=20)
                                                            -> Select #4 (subquery in condition; dependent)
                                                                -> Aggregate: min(anexo.id)  (cost=1.24 rows=1) (actual time=0.0385..0.0404 rows=1 loops=40)
… (26 linhas a mais no resultados.json)
```

#### externo: Movimentações: página 1 (externo)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente …
```
```
-> Limit: 20 row(s)  (actual time=221..221 rows=20 loops=1)
    -> Sort row IDs: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=221..221 rows=20 loops=1)
        -> Table scan on <temporary>  (cost=351..356 rows=159) (actual time=200..216 rows=3500 loops=1)
            -> Temporary table  (cost=351..351 rows=159) (actual time=200..200 rows=3500 loops=1)
                -> Nested loop inner join  (cost=335 rows=159) (actual time=0.231..191 rows=3500 loops=1)
                    -> Nested loop inner join  (cost=71.8 rows=99.3) (actual time=0.184..50.8 rows=2000 loops=1)
                        -> Nested loop inner join  (cost=37 rows=99.3) (actual time=0.165..20.6 rows=2000 loops=1)
                            -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.711')))  (cost=2.25 rows=1) (actual time=0.024..0.165 rows=20 loops=1)
                                -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0144..0.0756 rows=20 loops=1)
                            -> Index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=34.8 rows=99.3) (actual time=0.119..0.661 rows=100 loops=20)
                        -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.251 rows=1) (actual time=0.00429..0.00607 rows=1 loops=2000)
                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.33 rows=1.6) (actual time=0.028..0.0571 rows=1.75 loops=2000)
                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.33 rows=3.24) (actual time=0.0108..0.0375 rows=3.7 loops=2000)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl JOIN vestigio v ON v.id = rl.vestigio_id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:43.711000'))
```
```
-> Aggregate: count(0)  (cost=292 rows=1) (actual time=144..144 rows=1 loops=1)
    -> Nested loop inner join  (cost=277 rows=159) (actual time=0.122..138 rows=3500 loops=1)
        -> Nested loop inner join  (cost=13.1 rows=99.3) (actual time=0.066..11 rows=2000 loops=1)
            -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:43.711')))  (cost=2.25 rows=1) (actual time=0.0255..0.149 rows=20 loops=1)
                -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0149..0.0716 rows=20 loops=1)
            -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.8 rows=99.3) (actual time=0.02..0.2 rows=100 loops=20)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.33 rows=1.6) (actual time=0.0317..0.053 rows=1.75 loops=2000)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.33 rows=3.24) (actual time=0.0206..0.0359 rows=3.7 loops=2000)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (189,38,188,37,187,36,186,35,185,34,184,33,183,32,182,31,177,26,176,25,175,24))  (cost=9.92 rows=22) (actual time=0.0248..0.236 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 24) OR (id = 25) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0176..0.0955 rows=22 loops=1)
```

#### externo: Procedimentos: página 1 (externo)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:44.179000')) ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.981..1.07 rows=20 loops=1)
    -> Sort: processo.numero, processo.id, limit input to 20 row(s) per chunk  (actual time=0.975..1 rows=20 loops=1)
        -> Stream results  (cost=2.6 rows=0.1) (actual time=0.0672..0.913 rows=20 loops=1)
            -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0601..0.821 rows=20 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:44.179')))  (cost=2.25 rows=1) (actual time=0.0257..0.159 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0156..0.0735 rows=20 loops=1)
                -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.016..0.0217 rows=1 loops=20)
                    -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00798..0.00989 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:18:44.179000'))
```
```
-> Aggregate: count(0)  (cost=2.61 rows=1) (actual time=0.883..0.884 rows=1 loops=1)
    -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0628..0.825 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:18:44.179')))  (cost=2.25 rows=1) (actual time=0.0219..0.155 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0147..0.0667 rows=20 loops=1)
        -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0173..0.0229 rows=1 loops=20)
            -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00844..0.0103 rows=1 loops=20)
```

#### externo: Meus vínculos (externo)

```sql
SELECT vp.id, vp.interveniente_id AS intervenienteId, vp.processo_id AS processoId, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, vp.documento_tipo AS documentoTipo, vp.documento_numero AS documentoNumero, vp.documento_nome AS documentoNome, vp.documento_sha256 AS documentoSha256, vp.documento_tamanho AS documentoTamanho, vp.valida_ate AS validaAte, vp.concedido_em AS concedidoEm, cp.nome AS concedidoPorNome, vp.vigente, vp.revogado_em AS revogadoEm FROM vinculo_processo vp JOIN processo pr ON pr.id = vp.processo_id JOIN interveniente cp ON …
```
```
-> Nested loop inner join  (cost=3.65 rows=2) (actual time=0.0688..0.833 rows=20 loops=1)
    -> Nested loop inner join  (cost=2.95 rows=2) (actual time=0.0478..0.446 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5))  (cost=2.25 rows=2) (actual time=0.0238..0.156 rows=20 loops=1)
            -> Index scan on vp using PRIMARY  (cost=2.25 rows=20) (actual time=0.0162..0.0805 rows=20 loops=1)
        -> Single-row index lookup on cp using PRIMARY (id=vp.concedido_por_id)  (cost=0.3 rows=1) (actual time=0.00375..0.00554 rows=1 loops=20)
    -> Single-row index lookup on pr using PRIMARY (id=vp.processo_id)  (cost=0.3 rows=1) (actual time=0.00719..0.00912 rows=1 loops=20)
```

```sql
SELECT processo_id AS processoId, COUNT(*) AS total FROM vestigio WHERE processo_id IN (…lista de ids…) GROUP BY processo_id
```
```
-> Group aggregate: count(0)  (cost=604 rows=495) (actual time=1.46..13 rows=20 loops=1)
    -> Filter: (vestigio.processo_id in (5,30,55,80,105,130,155,180,205,230,255,280,305,330,355,380,405,430,455,480))  (cost=404 rows=2000) (actual time=0.0365..9.83 rows=2000 loops=1)
        -> Covering index range scan on vestigio using ix_vestigio_processo over (processo_id = 5) OR (processo_id = 30) OR (18 more)  (cost=404 rows=2000) (actual time=0.029..3.57 rows=2000 loops=1)
```

