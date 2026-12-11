# Teste de carga de leitura (API real em processo, MySQL real descartável)

Executado em 2026-12-09T23:53:40.855Z. Metas: SPEC 09/12/2026, A.8: p95 <= 150 ms com 10 mil vestígios e <= 300 ms com 50 mil (um cliente, em processo); <= 1 s com 10 clientes simultâneos; nenhuma página com mais de `limite` linhas.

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

Geração da massa: 3.4 s. Migration 015 aplicada sobre a massa já povoada (índices, coluna gerada, preenchimento da marca e trigger): 508.3 ms. `ANALYZE TABLE` das tabelas lidas: 77.7 ms.

### Um cliente (5 aquecimentos, 30 repetições medidas; meta: p95 ≤ 150 ms)

Dentro da meta: 102 de 102 cenários.

#### vestigios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/10000 | 7.9 | 10.5 | 11.2 | 16642 | dentro (≤ 150) |
| Página do meio (250) | admin | 20/10000 | 7.8 | 12.5 | 14.4 | 17263 | dentro (≤ 150) |
| Última página (500) | admin | 20/10000 | 8.9 | 10.2 | 13.5 | 17598 | dentro (≤ 150) |
| Página 1 com limite 100 | admin | 100/10000 | 11.5 | 14.3 | 14.4 | 84489 | dentro (≤ 150) |
| Filtro: rótulo exato (RE completo) | admin | 1/1 | 4.4 | 6.1 | 8.1 | 854 | dentro (≤ 150) |
| Filtro: rótulo exato em minúsculas | admin | 1/1 | 4.2 | 5.6 | 5.6 | 854 | dentro (≤ 150) |
| Filtro: rótulo por trecho | admin | 10/10 | 11.6 | 14.8 | 15.2 | 8213 | dentro (≤ 150) |
| Filtro: procedimento pelo número completo | admin | 20/100 | 5.8 | 9.5 | 11.4 | 16808 | dentro (≤ 150) |
| Filtro: procedimento por trecho que casa com todos ("2026") | admin | 20/10000 | 8.4 | 16.1 | 16.9 | 16642 | dentro (≤ 150) |
| Filtro: procedimento pelo nome da operação | admin | 20/1000 | 5.9 | 10.8 | 11.0 | 16565 | dentro (≤ 150) |
| Filtro: processoId | admin | 20/100 | 5.6 | 8.7 | 9.0 | 16808 | dentro (≤ 150) |
| Filtro: estado Armazenado (40% da massa) | admin | 20/4000 | 8.4 | 9.4 | 13.7 | 15575 | dentro (≤ 150) |
| Filtro: estado Coletado | admin | 20/1000 | 5.1 | 6.5 | 6.6 | 14721 | dentro (≤ 150) |
| Filtro: três estados | admin | 20/3000 | 7.0 | 10.9 | 11.0 | 15155 | dentro (≤ 150) |
| Filtro: categoria | admin | 20/589 | 6.0 | 10.8 | 12.0 | 17369 | dentro (≤ 150) |
| Filtro: hash do vestígio | admin | 1/1 | 4.2 | 5.0 | 5.6 | 854 | dentro (≤ 150) |
| Filtro: hash de anexo | admin | 1/1 | 4.4 | 5.9 | 6.6 | 854 | dentro (≤ 150) |
| Filtro: responsável (nome completo) | admin | 20/298 | 23.5 | 35.4 | 38.0 | 16373 | dentro (≤ 150) |
| Filtro: responsável por trecho comum ("Carga") | admin | 20/10000 | 23.9 | 35.7 | 36.3 | 16642 | dentro (≤ 150) |
| Filtro: lacre exato | admin | 1/1 | 5.0 | 6.0 | 6.4 | 854 | dentro (≤ 150) |
| Filtro: coleta num intervalo de 6 dias | admin | 20/163 | 6.5 | 9.9 | 13.7 | 17233 | dentro (≤ 150) |
| Filtro: destinação DETERMINADA | admin | 20/200 | 5.9 | 8.5 | 9.0 | 28335 | dentro (≤ 150) |
| Filtro: sem destinação ativa (NENHUMA) | admin | 20/8800 | 6.7 | 11.6 | 14.4 | 15034 | dentro (≤ 150) |
| Filtro: com marca de não conformidade | admin | 20/750 | 7.2 | 12.0 | 22.5 | 13795 | dentro (≤ 150) |
| Filtro: custodiante = eu (Central) | central | 20/297 | 5.5 | 8.3 | 8.7 | 16331 | dentro (≤ 150) |
| Filtro: em trânsito para mim (Central) | central | 18/18 | 5.5 | 7.6 | 8.1 | 15742 | dentro (≤ 150) |
| Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 1/1 | 7.4 | 8.3 | 8.7 | 854 | dentro (≤ 150) |
| Combinação: três estados + responsável, por tipo, página 3 | admin | 20/2405 | 17.7 | 21.4 | 29.5 | 15272 | dentro (≤ 150) |
| Combinação: Central, custodiante = eu + Armazenado + sem destinação | central | 20/142 | 4.8 | 6.2 | 6.6 | 14854 | dentro (≤ 150) |
| Ordenação: cadastro asc | admin | 20/10000 | 7.6 | 8.5 | 9.4 | 16642 | dentro (≤ 150) |
| Ordenação: cadastro desc | admin | 20/10000 | 6.1 | 8.6 | 8.6 | 17596 | dentro (≤ 150) |
| Ordenação: rotulo asc | admin | 20/10000 | 5.0 | 10.7 | 15.1 | 16642 | dentro (≤ 150) |
| Ordenação: rotulo desc | admin | 20/10000 | 5.6 | 9.8 | 10.1 | 17596 | dentro (≤ 150) |
| Ordenação: estado asc | admin | 20/10000 | 7.0 | 8.4 | 8.6 | 15576 | dentro (≤ 150) |
| Ordenação: estado desc | admin | 20/10000 | 4.8 | 7.5 | 9.3 | 15387 | dentro (≤ 150) |
| Ordenação: tipo asc | admin | 20/10000 | 7.4 | 10.7 | 11.8 | 16768 | dentro (≤ 150) |
| Ordenação: tipo desc | admin | 20/10000 | 8.8 | 11.5 | 11.7 | 17435 | dentro (≤ 150) |
| Ordenação: procedimento asc | admin | 20/10000 | 7.7 | 10.7 | 10.9 | 16767 | dentro (≤ 150) |
| Ordenação: procedimento desc | admin | 20/10000 | 11.7 | 13.6 | 16.3 | 17279 | dentro (≤ 150) |
| Ordenação: coleta asc | admin | 20/10000 | 6.1 | 8.7 | 9.4 | 15176 | dentro (≤ 150) |
| Ordenação: coleta desc | admin | 20/10000 | 5.8 | 9.3 | 9.8 | 16869 | dentro (≤ 150) |

#### painel

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Painel: admin | admin | - | 6.2 | 7.3 | 8.9 | 352 | dentro (≤ 150) |
| Painel: central | central | - | 6.0 | 7.9 | 8.7 | 709 | dentro (≤ 150) |
| Painel: coletor | coletor | - | 5.9 | 7.6 | 7.8 | 359 | dentro (≤ 150) |
| Painel: perito | perito | - | 5.6 | 7.4 | 8.5 | 559 | dentro (≤ 150) |
| Painel: externo | externo | - | 11.0 | 15.8 | 16.0 | 346 | dentro (≤ 150) |

#### movimentacoes

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/17500 | 32.2 | 57.6 | 75.9 | 6393 | dentro (≤ 150) |
| Página do meio (438) | admin | 20/17500 | 28.9 | 34.0 | 39.8 | 6385 | dentro (≤ 150) |
| Última página (875) | admin | 20/17500 | 30.6 | 38.8 | 55.9 | 6274 | dentro (≤ 150) |
| Página 1 com limite 100 | admin | 100/17500 | 32.1 | 54.3 | 55.5 | 31618 | dentro (≤ 150) |
| Filtro: rótulo exato | admin | 2/2 | 3.9 | 4.2 | 4.3 | 700 | dentro (≤ 150) |
| Filtro: rótulo por trecho | admin | 20/20 | 11.9 | 14.4 | 15.6 | 6393 | dentro (≤ 150) |

#### arquivo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | central | 20/4000 | 8.7 | 10.4 | 17.0 | 12302 | dentro (≤ 150) |
| Página do meio (100) | central | 20/4000 | 6.4 | 10.4 | 10.9 | 12205 | dentro (≤ 150) |
| Última página (200) | central | 20/4000 | 6.6 | 7.5 | 7.9 | 12108 | dentro (≤ 150) |
| Filtro: rótulo exato | central | 1/1 | 4.7 | 6.6 | 16.2 | 1559 | dentro (≤ 150) |
| Filtro: rótulo por trecho | central | 8/8 | 15.3 | 22.8 | 31.9 | 5456 | dentro (≤ 150) |
| Filtro: procedimento pelo número completo | central | 20/40 | 5.2 | 7.5 | 7.5 | 12123 | dentro (≤ 150) |
| Filtro: hash do vestígio | central | 1/1 | 5.9 | 6.4 | 6.5 | 1559 | dentro (≤ 150) |
| Filtro: hash de anexo | central | 1/1 | 4.4 | 6.5 | 6.6 | 1559 | dentro (≤ 150) |
| Filtro: responsável (nome completo) | central | 20/148 | 18.5 | 31.6 | 32.3 | 12105 | dentro (≤ 150) |
| Filtro: categoria | central | 20/237 | 8.3 | 14.7 | 17.3 | 12233 | dentro (≤ 150) |
| Filtro: lacre exato | central | 1/1 | 4.6 | 6.4 | 6.5 | 1559 | dentro (≤ 150) |
| Filtro: coleta num intervalo de 6 dias | central | 20/67 | 5.6 | 8.3 | 8.7 | 12111 | dentro (≤ 150) |
| Combinação: procedimento + categoria + coleta, por coleta asc | central | 1/1 | 5.7 | 8.3 | 13.9 | 1559 | dentro (≤ 150) |
| Ordenação: cadastro asc | central | 20/4000 | 8.1 | 8.9 | 9.1 | 12106 | dentro (≤ 150) |
| Ordenação: rotulo asc | central | 20/4000 | 8.2 | 10.2 | 10.4 | 12106 | dentro (≤ 150) |
| Ordenação: tipo asc | central | 20/4000 | 15.6 | 20.0 | 21.8 | 12201 | dentro (≤ 150) |
| Ordenação: procedimento asc | central | 20/4000 | 7.2 | 12.7 | 17.0 | 12145 | dentro (≤ 150) |
| Ordenação: coleta asc | central | 20/4000 | 5.9 | 6.6 | 7.3 | 12134 | dentro (≤ 150) |

#### usuarios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/300 | 1.9 | 2.5 | 2.9 | 2992 | dentro (≤ 150) |
| Página do meio (8) | admin | 20/300 | 2.8 | 3.6 | 3.8 | 3017 | dentro (≤ 150) |
| Última página (15) | admin | 20/300 | 4.5 | 4.9 | 6.1 | 2833 | dentro (≤ 150) |
| Filtro: texto (nome ou login) | admin | 20/72 | 2.3 | 3.7 | 4.0 | 3519 | dentro (≤ 150) |
| Filtro: perfil | admin | 20/73 | 2.1 | 3.4 | 3.5 | 3519 | dentro (≤ 150) |
| Filtro: cargo | admin | 20/24 | 2.4 | 2.9 | 3.0 | 3733 | dentro (≤ 150) |
| Filtro: instituição | admin | 12/12 | 2.1 | 2.7 | 3.4 | 2259 | dentro (≤ 150) |
| Filtro: situação | admin | 20/31 | 2.3 | 2.7 | 2.7 | 2993 | dentro (≤ 150) |
| Combinação: perfil + cargo + instituição + situação + texto | admin | 9/9 | 1.8 | 2.6 | 2.7 | 1703 | dentro (≤ 150) |

#### processos

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/104 | 2.3 | 2.7 | 2.9 | 2169 | dentro (≤ 150) |
| Página do meio (3) | admin | 20/104 | 1.7 | 2.9 | 3.0 | 2100 | dentro (≤ 150) |
| Última página (6) | admin | 4/104 | 2.1 | 2.7 | 2.7 | 391 | dentro (≤ 150) |
| Filtro: texto (número) | admin | 1/1 | 2.1 | 3.2 | 3.5 | 150 | dentro (≤ 150) |
| Filtro: texto (nome da operação) | admin | 10/10 | 2.7 | 3.2 | 3.3 | 1046 | dentro (≤ 150) |
| Filtro: tipo | admin | 20/26 | 1.9 | 2.2 | 3.1 | 2107 | dentro (≤ 150) |

#### detalhe

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detalhe do vestígio | admin | - | 3.5 | 5.6 | 6.0 | 838 | dentro (≤ 150) |
| Linha do tempo do vestígio | admin | - | 5.1 | 7.4 | 8.0 | 1685 | dentro (≤ 150) |
| Detalhe do vestígio Descartado (descarte executado) | admin | - | 2.7 | 4.9 | 5.6 | 1651 | dentro (≤ 150) |
| Linha do tempo do vestígio Descartado (6 eventos) | admin | - | 5.8 | 7.6 | 7.9 | 2565 | dentro (≤ 150) |

#### externo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Vestígios: página 1 | externo | 20/2000 | 7.6 | 13.0 | 20.1 | 16641 | dentro (≤ 150) |
| Vestígios: página do meio (50) | externo | 20/2000 | 7.7 | 9.2 | 10.1 | 17260 | dentro (≤ 150) |
| Vestígios: última página (100) | externo | 20/2000 | 8.0 | 13.6 | 13.8 | 17545 | dentro (≤ 150) |
| Vestígios: filtro de estado Armazenado | externo | 20/800 | 8.3 | 12.7 | 13.0 | 15574 | dentro (≤ 150) |
| Vestígios: rótulo por trecho | externo | 9/9 | 11.0 | 18.1 | 18.4 | 6635 | dentro (≤ 150) |
| Vestígios: procedimento por trecho que casa com todos ("2026") | externo | 20/2000 | 7.8 | 10.8 | 12.5 | 16641 | dentro (≤ 150) |
| Arquivo: página 1 | externo | 20/800 | 7.8 | 11.0 | 16.5 | 12217 | dentro (≤ 150) |
| Movimentações: página 1 | externo | 20/3500 | 28.8 | 32.4 | 33.4 | 6368 | dentro (≤ 150) |
| Procedimentos: página 1 | externo | 20/20 | 3.6 | 6.0 | 6.1 | 2059 | dentro (≤ 150) |
| Meus vínculos | externo | - | 7.6 | 8.8 | 9.7 | 3387 | dentro (≤ 150) |
| Detalhe de vestígio vinculado | externo | - | 8.7 | 9.8 | 13.0 | 719 | dentro (≤ 150) |
| Linha do tempo de vestígio vinculado | externo | - | 6.5 | 9.2 | 9.4 | 1681 | dentro (≤ 150) |
| Detalhe de vestígio SEM vínculo (404 igual ao inexistente) | externo | - | 4.4 | 4.7 | 4.7 | 76 | dentro (≤ 150) |

### 10 clientes simultâneos × 30 (meta: p95 ≤ 1000 ms; pool de 10 conexões como na API real)

Dentro da meta: 18 de 18.

| Cenário | Perfil | Clientes × repetições | p50 (ms) | p95 (ms) | máx (ms) | Duração total (ms) | Meta p95 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| vestigios: Página 1 | admin | 10 × 30 | 19.3 | 32.6 | 52.2 | 642.6 | dentro (≤ 1000) |
| vestigios: Página do meio (250) | admin | 10 × 30 | 21.8 | 27.7 | 36.0 | 667.0 | dentro (≤ 1000) |
| vestigios: Filtro: rótulo exato (RE completo) | admin | 10 × 30 | 11.8 | 16.1 | 20.2 | 366.4 | dentro (≤ 1000) |
| vestigios: Filtro: estado Armazenado (40% da massa) | admin | 10 × 30 | 18.0 | 22.8 | 25.6 | 546.4 | dentro (≤ 1000) |
| vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 10 × 30 | 14.6 | 18.3 | 21.3 | 449.2 | dentro (≤ 1000) |
| painel: Painel: admin | admin | 10 × 30 | 20.4 | 25.5 | 32.7 | 620.2 | dentro (≤ 1000) |
| painel: Painel: central | central | 10 × 30 | 27.0 | 38.3 | 50.1 | 857.0 | dentro (≤ 1000) |
| painel: Painel: externo | externo | 10 × 30 | 27.9 | 46.6 | 60.0 | 924.5 | dentro (≤ 1000) |
| movimentacoes: Página 1 | admin | 10 × 30 | 69.0 | 98.6 | 131.4 | 2240.6 | dentro (≤ 1000) |
| arquivo: Página 1 | central | 10 × 30 | 18.0 | 21.3 | 25.2 | 552.2 | dentro (≤ 1000) |
| arquivo: Filtro: hash do vestígio | central | 10 × 30 | 13.1 | 16.3 | 21.1 | 409.9 | dentro (≤ 1000) |
| usuarios: Página 1 | admin | 10 × 30 | 8.0 | 9.8 | 11.2 | 244.3 | dentro (≤ 1000) |
| usuarios: Filtro: texto (nome ou login) | admin | 10 × 30 | 8.7 | 10.5 | 12.0 | 264.9 | dentro (≤ 1000) |
| detalhe: Detalhe do vestígio | admin | 10 × 30 | 10.4 | 12.3 | 13.2 | 315.2 | dentro (≤ 1000) |
| detalhe: Linha do tempo do vestígio | admin | 10 × 30 | 14.8 | 18.1 | 21.4 | 450.4 | dentro (≤ 1000) |
| externo: Vestígios: página 1 | externo | 10 × 30 | 27.7 | 36.9 | 40.1 | 865.3 | dentro (≤ 1000) |
| externo: Vestígios: filtro de estado Armazenado | externo | 10 × 30 | 27.1 | 38.0 | 49.2 | 848.5 | dentro (≤ 1000) |
| externo: Movimentações: página 1 | externo | 10 × 30 | 133.7 | 212.3 | 306.9 | 4298.4 | dentro (≤ 1000) |

### EXPLAIN ANALYZE das consultas canônicas (10000 vestígios)

#### vestigios: Página 1 (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=2.71..2.86 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.118 rows=20) (actual time=2.69..2.72 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=2.36..2.37 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=142 rows=20) (actual time=2.4..19.9 rows=20 loops=1)
    -> Nested loop left join  (cost=135 rows=20) (actual time=2.37..19.6 rows=20 loops=1)
        -> Nested loop left join  (cost=128 rows=20) (actual time=2.35..19.3 rows=20 loops=1)
            -> Nested loop left join  (cost=121 rows=20) (actual time=2.33..19 rows=20 loops=1)
                -> Nested loop left join  (cost=114 rows=20) (actual time=2.29..18.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=107 rows=20) (actual time=2.27..18.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=100 rows=20) (actual time=2.25..18.1 rows=20 loops=1)
                            -> Nested loop left join  (cost=93 rows=20) (actual time=2.22..17.8 rows=20 loops=1)
                                -> Nested loop left join  (cost=86 rows=20) (actual time=2.2..17.4 rows=20 loops=1)
                                    -> Nested loop left join  (cost=79 rows=20) (actual time=2.11..15.8 rows=20 loops=1)
                                        -> Nested loop left join  (cost=72 rows=20) (actual time=2.09..15.5 rows=20 loops=1)
                                            -> Nested loop left join  (cost=65 rows=20) (actual time=2.07..15.2 rows=20 loops=1)
                                                -> Nested loop left join  (cost=58 rows=20) (actual time=1.96..13.5 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=51 rows=20) (actual time=1.92..12.7 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=44 rows=20) (actual time=1.84..10.2 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=37 rows=20) (actual time=1.82..9.92 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=30 rows=20) (actual time=1.66..6.21 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=23 rows=20) (actual time=1.51..2.74 rows=20 loops=1)
                                                                        -> Nested loop inner join  (cost=16 rows=20) (actual time=1.49..2.43 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=9.04 rows=20) (actual time=0.1..0.596 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=9.04 rows=20) (actual time=0.088..0.479 rows=20 loops=1)
                                                                            -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.0121..0.0138 rows=1 loops=20)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00451..0.00626 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.255 rows=1) (actual time=0.153..0.161 rows=1 loops=20)
                                                                        -> Single-row index lookup on l using PRIMARY (id=(select #2))  (cost=0.255 rows=1) (actual time=0.112..0.116 rows=1 loops=20)
… (40 linhas a mais no resultados.json)
```

#### vestigios: Última página (500) (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 9980
```
```
-> Limit/Offset: 20/9980 row(s)  (cost=1046 rows=0) (actual time=48.4..48.5 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=1046 rows=9900) (actual time=0.293..28.5 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=2.18..2.19 rows=1 loops=1)
```

#### vestigios: Filtro: rótulo exato (RE completo) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0136..0.0192 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00524 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002'
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0257..0.0276 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00566..0.00901 rows=1 loops=1)
```

#### vestigios: Filtro: rótulo por trecho (admin)

```sql
SELECT v.id FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.69 rows=4.2) (actual time=27.8..53.1 rows=10 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|'))  (cost=1.69 rows=4.2) (actual time=27.7..53.1 rows=10 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.69 rows=20) (actual time=0.0396..28.5 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=1254 rows=1) (actual time=53.6..53.6 rows=1 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|'))  (cost=1046 rows=2078) (actual time=31.8..53.6 rows=10 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.234..27.9 rows=10000 loops=1)
```

#### vestigios: Filtro: procedimento pelo número completo (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=1.69..1.78 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=1.68..1.71 rows=20 loops=1)
        -> Stream results  (cost=233 rows=2161) (actual time=0.309..1.49 rows=100 loops=1)
            -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.301..1.14 rows=100 loops=1)
                -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.252..0.585 rows=1 loops=1)
                    -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0204..0.3 rows=104 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0358..0.205 rows=100 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=449 rows=1) (actual time=1.38..1.38 rows=1 loops=1)
    -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.445..1.19 rows=100 loops=1)
        -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.404..0.621 rows=1 loops=1)
            -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0238..0.3 rows=104 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0271..0.208 rows=100 loops=1)
```

#### vestigios: Filtro: procedimento por trecho que casa com todos ("2026") (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=129..129 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=129..129 rows=20 loops=1)
        -> Stream results  (cost=233 rows=2161) (actual time=0.173..108 rows=10000 loops=1)
            -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.161..67.4 rows=10000 loops=1)
                -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.0664..1.41 rows=100 loops=1)
                    -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0321..0.593 rows=104 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0432..0.255 rows=100 loops=100)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=449 rows=1) (actual time=95.1..95.1 rows=1 loops=1)
    -> Nested loop inner join  (cost=233 rows=2161) (actual time=0.129..72.9 rows=10000 loops=1)
        -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=10.6 rows=21.8) (actual time=0.0691..1.35 rows=100 loops=1)
            -> Table scan on pr  (cost=10.6 rows=104) (actual time=0.0272..0.552 rows=104 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.751 rows=99) (actual time=0.0382..0.28 rows=100 loops=100)
```

#### vestigios: Filtro: estado Armazenado (40% da massa) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=464 rows=20) (actual time=0.091..0.202 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.0839..0.122 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=864 rows=1) (actual time=17.1..17.1 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.092..9.45 rows=4000 loops=1)
```

#### vestigios: Filtro: categoria (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.164..0.193 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0258..0.0859 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'DROGA' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=59.3 rows=20) (actual time=0.0439..0.135 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='5')  (cost=59.3 rows=589) (actual time=0.0372..0.0687 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'DROGA'
```
```
-> Aggregate: count(0)  (cost=118 rows=1) (actual time=2.19..2.2 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='5')  (cost=59.3 rows=589) (actual time=0.0328..1.17 rows=589 loops=1)
```

#### vestigios: Filtro: hash do vestígio (admin)

```sql
SELECT v.id FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd') hh ON hh.id = v.id ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.126..0.137 rows=1 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=0.12..0.123 rows=1 loops=1)
        -> Stream results  (cost=4.62 rows=2) (actual time=0.0897..0.104 rows=1 loops=1)
            -> Nested loop inner join  (cost=4.62 rows=2) (actual time=0.0809..0.0921 rows=1 loops=1)
                -> Table scan on hh  (cost=2.16..3.42 rows=2) (actual time=0.055..0.0598 rows=1 loops=1)
                    -> Union materialize with deduplication  (cost=0.9..0.9 rows=2) (actual time=0.0416..0.0416 rows=1 loops=1)
                        -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.0142..0.0185 rows=1 loops=1)
                        -> Index lookup on anexo using ix_anexo_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.00678..0.00678 rows=0 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.0141..0.0156 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = 'ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd') hh ON hh.id = v.id
```
```
-> Aggregate: count(0)  (cost=4.83 rows=1) (actual time=0.114..0.118 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.62 rows=2) (actual time=0.0832..0.104 rows=1 loops=1)
        -> Table scan on hh  (cost=2.16..3.42 rows=2) (actual time=0.0592..0.0682 rows=1 loops=1)
            -> Union materialize with deduplication  (cost=0.9..0.9 rows=2) (actual time=0.0487..0.0487 rows=1 loops=1)
                -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.0154..0.02 rows=1 loops=1)
                -> Index lookup on anexo using ix_anexo_hash (hash_sha256='ae6f31e8c6fe967b96a003785acbdcbb1ab9902474eb320298a34af6f747becd')  (cost=0.35 rows=1) (actual time=0.00768..0.00768 rows=0 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.014..0.0172 rows=1 loops=1)
```

#### vestigios: Filtro: responsável (nome completo) (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga CUSTODIA 0008%' ESCAPE '|' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2494 rows=20) (actual time=0.185..15.6 rows=20 loops=1)
    -> Nested loop inner join  (cost=2494 rows=20) (actual time=0.178..15.5 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.35 rows=180) (actual time=0.0238..1.47 rows=655 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA 0008%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0161..0.0162 rows=0.0305 loops=655)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00555..0.00738 rows=1 loops=655)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga CUSTODIA 0008%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=4621 rows=1) (actual time=271..271 rows=1 loops=1)
    -> Nested loop inner join  (cost=4511 rows=1100) (actual time=0.236..270 rows=298 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.0494..26.8 rows=10000 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA 0008%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0183..0.0185 rows=0.0298 loops=10000)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00632..0.00832 rows=1 loops=10000)
```

#### vestigios: Filtro: lacre exato (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0206..0.0254 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00678..0.00866 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0133..0.0152 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00279..0.00419 rows=1 loops=1)
```

#### vestigios: Filtro: coleta num intervalo de 6 dias (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=33.9 rows=20) (actual time=1.35..1.47 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (cost=33.9 rows=163) (actual time=1.35..1.38 rows=20 loops=1)
        -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=33.9 rows=163) (actual time=0.0291..1.01 rows=163 loops=1)
            -> Covering index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000')  (cost=33.9 rows=163) (actual time=0.0194..0.356 rows=163 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000'
```
```
-> Aggregate: count(0)  (cost=50.2 rows=1) (actual time=1.39..1.39 rows=1 loops=1)
    -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=33.9 rows=163) (actual time=0.0929..1.07 rows=163 loops=1)
        -> Covering index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000')  (cost=33.9 rows=163) (actual time=0.0791..0.436 rows=163 loops=1)
```

#### vestigios: Filtro: destinação DETERMINADA (admin)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=5.35..5.44 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=5.35..5.38 rows=20 loops=1)
        -> Stream results  (cost=91.9 rows=200) (actual time=0.0623..5 rows=200 loops=1)
            -> Nested loop inner join  (cost=91.9 rows=200) (actual time=0.0547..4.32 rows=200 loops=1)
                -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=21.9 rows=200) (actual time=0.0305..1.08 rows=200 loops=1)
                    -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=21.9 rows=200) (actual time=0.0238..0.423 rows=200 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=50.1 rows=1) (actual time=0.00666..0.00826 rows=1 loops=200)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=112 rows=1) (actual time=5.05..5.05 rows=1 loops=1)
    -> Nested loop inner join  (cost=91.9 rows=200) (actual time=0.107..4.68 rows=200 loops=1)
        -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=21.9 rows=200) (actual time=0.0415..1.18 rows=200 loops=1)
            -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=21.9 rows=200) (actual time=0.0235..0.457 rows=200 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=50.1 rows=1) (actual time=0.00712..0.00888 rows=1 loops=200)
```

#### vestigios: Filtro: com marca de não conformidade (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.custodia_comprometida = 1 ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.91 rows=2) (actual time=0.0457..1.17 rows=20 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1.91 rows=2) (actual time=0.039..1.1 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.91 rows=20) (actual time=0.02..0.612 rows=257 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=1145 rows=1) (actual time=37.5..37.5 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1046 rows=990) (actual time=0.0723..36.3 rows=750 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.0415..19.1 rows=10000 loops=1)
```

#### vestigios: Filtro: custodiante = eu (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.custodiante_atual_id = '2' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=30.1 rows=20) (actual time=0.0369..0.184 rows=20 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=30.1 rows=297) (actual time=0.0302..0.121 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=30.1 rows=297) (actual time=0.0227..0.0557 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=59.8 rows=1) (actual time=2.08..2.09 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=30.1 rows=297) (actual time=0.0286..1.59 rows=297 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=30.1 rows=297) (actual time=0.021..0.601 rows=297 loops=1)
```

#### vestigios: Filtro: em trânsito para mim (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.85..0.939 rows=18 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=0.841..0.872 rows=18 loops=1)
        -> Stream results  (cost=12.6 rows=0.909) (actual time=0.156..0.793 rows=18 loops=1)
            -> Remove duplicate v rows using temporary table (weedout)  (cost=12.6 rows=0.909) (actual time=0.145..0.721 rows=18 loops=1)
                -> Nested loop inner join  (cost=12.6 rows=0.909) (actual time=0.132..0.643 rows=18 loops=1)
                    -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=6.3 rows=18) (actual time=0.0915..0.128 rows=18 loops=1)
                    -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0505) (actual time=0.0144..0.0193 rows=1 loops=18)
                        -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00715..0.00872 rows=1 loops=18)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=12.7 rows=1) (actual time=0.702..0.704 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=12.6 rows=0.909) (actual time=0.108..0.663 rows=18 loops=1)
        -> Nested loop inner join  (cost=12.6 rows=0.909) (actual time=0.0947..0.59 rows=18 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=6.3 rows=18) (actual time=0.0638..0.0989 rows=18 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0505) (actual time=0.0131..0.0188 rows=1 loops=18)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00651..0.0083 rows=1 loops=18)
```

#### vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.102..0.126 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0186..0.0495 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'DROGA' AND v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000' ORDER BY v.data_hora_coleta DESC, v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=75 rows=0.822) (actual time=0.537..1.02 rows=1 loops=1)
    -> Nested loop inner join  (cost=75 rows=0.822) (actual time=0.527..1.01 rows=1 loops=1)
        -> Filter: ((v.tipo_vestigio_id = '5') and (v.estado = 'Armazenado'))  (cost=73.6 rows=3.92) (actual time=0.495..0.944 rows=2 loops=1)
            -> Index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000') (reverse), with index condition: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=73.6 rows=163) (actual time=0.0552..0.669 rows=163 loops=1)
        -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=0.255 rows=0.21) (actual time=0.0198..0.0219 rows=0.5 loops=2)
            -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00835..0.011 rows=1 loops=2)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000051/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'DROGA' AND v.data_hora_coleta >= '2026-07-01 02:26:00.000000' AND v.data_hora_coleta <= '2026-07-07 02:26:00.000000'
```
```
-> Aggregate: count(0)  (cost=75.1 rows=1) (actual time=0.987..0.988 rows=1 loops=1)
    -> Nested loop inner join  (cost=75 rows=0.822) (actual time=0.559..0.976 rows=1 loops=1)
        -> Filter: ((v.tipo_vestigio_id = '5') and (v.estado = 'Armazenado'))  (cost=73.6 rows=3.92) (actual time=0.411..0.912 rows=2 loops=1)
            -> Index range scan on v using ix_vestigio_coleta over ('2026-07-01 02:26:00.000000' <= data_hora_coleta <= '2026-07-07 02:26:00.000000'), with index condition: ((v.data_hora_coleta >= TIMESTAMP'2026-07-01 02:26:00') and (v.data_hora_coleta <= TIMESTAMP'2026-07-07 02:26:00'))  (cost=73.6 rows=163) (actual time=0.0496..0.627 rows=163 loops=1)
        -> Filter: ((pr.numero like '%NF 000051/2026%' escape '|') or (pr.nome_operacao like '%NF 000051/2026%' escape '|'))  (cost=0.255 rows=0.21) (actual time=0.019..0.0212 rows=0.5 loops=2)
            -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.255 rows=1) (actual time=0.00779..0.00943 rows=1 loops=2)
```

#### vestigios: Combinação: três estados + responsável, por tipo, página 3 (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|' ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 40
```
```
-> Limit/Offset: 20/40 row(s)  (actual time=143..143 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 60 row(s) per chunk  (actual time=143..143 rows=60 loops=1)
        -> Stream results  (cost=2876 rows=278) (actual time=0.26..137 rows=2405 loops=1)
            -> Nested loop inner join  (cost=2876 rows=278) (actual time=0.253..128 rows=2405 loops=1)
                -> Nested loop inner join  (cost=2001 rows=2500) (actual time=0.228..54.1 rows=2500 loops=1)
                    -> Index range scan on v using ix_vestigio_estado over (estado = 'Periciado') OR (estado = 'Recebido'), with index condition: (v.estado in ('Recebido','Periciado'))  (cost=1126 rows=2500) (actual time=0.211..13.6 rows=2500 loops=1)
                    -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00514..0.00689 rows=1 loops=2500)
                -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0148..0.02 rows=0.962 loops=2500)
                    -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00628..0.00809 rows=1 loops=2500)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=2028 rows=1) (actual time=81.4..81.4 rows=1 loops=1)
    -> Nested loop inner join  (cost=2001 rows=278) (actual time=0.362..77.2 rows=2405 loops=1)
        -> Index range scan on v using ix_vestigio_estado over (estado = 'Periciado') OR (estado = 'Recebido'), with index condition: (v.estado in ('Recebido','Periciado'))  (cost=1126 rows=2500) (actual time=0.322..11.9 rows=2500 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.013..0.0178 rows=0.962 loops=2500)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.0059..0.00758 rows=1 loops=2500)
```

#### vestigios: Ordenação: rotulo asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0321..0.126 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.118 rows=20) (actual time=0.0249..0.058 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.41..1.41 rows=1 loops=1)
```

#### vestigios: Ordenação: estado asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.estado ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0234..0.116 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=0.118 rows=20) (actual time=0.0167..0.0534 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=2.03..2.04 rows=1 loops=1)
```

#### vestigios: Ordenação: tipo asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=104..104 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 20 row(s) per chunk  (actual time=104..104 rows=20 loops=1)
        -> Stream results  (cost=999 rows=9900) (actual time=0.0995..85.4 rows=10000 loops=1)
            -> Nested loop inner join  (cost=999 rows=9900) (actual time=0.0856..51.3 rows=10000 loops=1)
                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0209..0.0928 rows=17 loops=1)
                -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id=t.id)  (cost=3.85 rows=582) (actual time=0.0424..1.11 rows=588 loops=17)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.34..1.34 rows=1 loops=1)
```

#### vestigios: Ordenação: procedimento asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id ORDER BY pr.numero ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=97..97.1 rows=20 loops=1)
    -> Sort: pr.numero, v.id, limit input to 20 row(s) per chunk  (actual time=97..97 rows=20 loops=1)
        -> Stream results  (cost=1071 rows=10296) (actual time=0.0766..80.2 rows=10000 loops=1)
            -> Nested loop inner join  (cost=1071 rows=10296) (actual time=0.0675..48.5 rows=10000 loops=1)
                -> Covering index scan on pr using uq_processo_numero  (cost=10.7 rows=104) (actual time=0.0233..0.239 rows=104 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.393 rows=99) (actual time=0.0178..0.168 rows=96.2 loops=104)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.16..1.17 rows=1 loops=1)
```

#### vestigios: Ordenação: coleta asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.data_hora_coleta ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.118 rows=20) (actual time=0.0285..0.122 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_coleta  (cost=0.118 rows=20) (actual time=0.0181..0.0536 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=1.02..1.02 rows=1 loops=1)
```

#### painel: Painel: admin (admin)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=2036 rows=8) (actual time=13.2..33 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=1046 rows=9900) (actual time=0.0414..16.6 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=1145 rows=1) (actual time=36.6..36.6 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1046 rows=990) (actual time=0.0598..35.4 rows=750 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.0379..18.6 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('CustodiaComprometida')
```
```
-> Aggregate: count(0)  (cost=109 rows=1) (actual time=1.68..1.68 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='CustodiaComprometida')  (cost=58.9 rows=500) (actual time=0.0265..0.918 rows=500 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=11.7 rows=1) (actual time=0.675..0.677 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=10.7 rows=10.4) (actual time=0.0191..0.512 rows=104 loops=1)
        -> Table scan on processo  (cost=10.7 rows=104) (actual time=0.0119..0.195 rows=104 loops=1)
```

#### painel: Painel: central (central)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=2036 rows=8) (actual time=13.6..32.9 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=1046 rows=9900) (actual time=0.041..16.5 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=1145 rows=1) (actual time=36.5..36.5 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1046 rows=990) (actual time=0.0606..35.3 rows=750 loops=1)
        -> Table scan on v  (cost=1046 rows=9900) (actual time=0.0348..18.6 rows=10000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=12.7 rows=1) (actual time=0.647..0.651 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=12.6 rows=0.909) (actual time=0.1..0.614 rows=18 loops=1)
        -> Nested loop inner join  (cost=12.6 rows=0.909) (actual time=0.0892..0.548 rows=18 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=6.3 rows=18) (actual time=0.061..0.0899 rows=18 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0505) (actual time=0.0134..0.0179 rows=1 loops=18)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00726..0.00874 rows=1 loops=18)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Recebido', 'Periciado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=31 rows=1) (actual time=0.679..0.681 rows=1 loops=1)
    -> Filter: ((v.custodiante_atual_id = 2) and (v.estado in ('Recebido','Periciado')))  (cost=21.5 rows=95) (actual time=0.0244..0.525 rows=95 loops=1)
        -> Covering index range scan on v using ix_vestigio_custodiante_estado over (custodiante_atual_id = 2 AND estado = 'Periciado') OR (custodiante_atual_id = 2 AND estado = 'Recebido')  (cost=21.5 rows=95) (actual time=0.0167..0.204 rows=95 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.custodiante_atual_id = '2' AND EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=72.5 rows=1) (actual time=4.62..4.62 rows=1 loops=1)
    -> Nested loop semijoin  (cost=70 rows=25.1) (actual time=1.03..4.59 rows=6 loops=1)
        -> Filter: (v.custodiante_atual_id = 2)  (cost=18.2 rows=148) (actual time=0.0305..1.24 rows=148 loops=1)
            -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Armazenado')  (cost=18.2 rows=148) (actual time=0.021..0.461 rows=148 loops=1)
        -> Filter: (dd.situacao = 'DETERMINADA')  (cost=0.0424 rows=0.169) (actual time=0.0151..0.0151 rows=0.0405 loops=148)
            -> Index lookup on dd using ix_descarte_vestigio (vestigio_id=v.id)  (cost=0.0424 rows=1) (actual time=0.00543..0.00543 rows=0.0405 loops=148)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Coletado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=1.16 rows=1) (actual time=0.0262..0.0295 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=1.06 rows=1) (actual time=0.0182..0.0182 rows=0 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Coletado')  (cost=1.06 rows=1) (actual time=0.0124..0.0124 rows=0 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=11.7 rows=1) (actual time=0.701..0.702 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=10.7 rows=10.4) (actual time=0.0216..0.538 rows=104 loops=1)
        -> Table scan on processo  (cost=10.7 rows=104) (actual time=0.014..0.214 rows=104 loops=1)
```

#### movimentacoes: Página 1 (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL ORDER BY rl.id DESC LIMIT 20 OFFSET 0) pagina JOIN registro_ledger rl ON rl.id = pagina.id JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_ve …
```
```
-> Sort row IDs: rl.id DESC  (actual time=2.44..2.48 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=24.7..26.4 rows=3) (actual time=2.25..2.38 rows=20 loops=1)
        -> Temporary table  (cost=23.9..23.9 rows=3) (actual time=2.24..2.24 rows=20 loops=1)
            -> Nested loop inner join  (cost=23.6 rows=3) (actual time=0.816..2.13 rows=20 loops=1)
                -> Nested loop inner join  (cost=18.3 rows=3) (actual time=0.764..1.74 rows=20 loops=1)
                    -> Nested loop inner join  (cost=13 rows=3) (actual time=0.74..1.37 rows=20 loops=1)
                        -> Table scan on pagina  (cost=5.97..7.66 rows=3) (actual time=0.691..0.804 rows=20 loops=1)
                            -> Materialize  (cost=5.13..5.13 rows=3) (actual time=0.68..0.68 rows=20 loops=1)
                                -> Limit: 20 row(s)  (cost=4.83 rows=3) (actual time=0.0753..0.605 rows=20 loops=1)
                                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=4.83 rows=3) (actual time=0.0658..0.372 rows=20 loops=1)
                                        -> Covering index scan on rl using ix_registro_ledger_remessas (reverse)  (cost=4.83 rows=40) (actual time=0.0269..0.164 rows=44 loops=1)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.255 rows=1) (actual time=0.0137..0.0186 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.255 rows=1) (actual time=0.0073..0.00886 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.255 rows=1) (actual time=0.00668..0.00853 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00503..0.0069 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL
```
```
-> Aggregate: count(0)  (cost=4518 rows=1) (actual time=190..190 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=4268 rows=2498) (actual time=0.0438..163 rows=17500 loops=1)
        -> Covering index scan on rl using ix_registro_ledger_remessas  (cost=4268 rows=33309) (actual time=0.0294..64.4 rows=37000 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (117,20,116,18,115,17,114,16,113,15,112,14,111,13,109,12,106,2,105,38,104,37))  (cost=9.92 rows=22) (actual time=0.0267..0.242 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 2) OR (id = 12) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0196..0.0974 rows=22 loops=1)
```

#### movimentacoes: Última página (875) (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL ORDER BY rl.id DESC LIMIT 20 OFFSET 17480) pagina JOIN registro_ledger rl ON rl.id = pagina.id JOIN vestigio v ON v.id = rl.vestigio_id JOIN tip …
```
```
-> Sort row IDs: rl.id DESC  (actual time=203..203 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=4059..4059 rows=0) (actual time=203..203 rows=20 loops=1)
        -> Temporary table  (cost=4056..4056 rows=0) (actual time=203..203 rows=20 loops=1)
            -> Nested loop inner join  (cost=4056 rows=0) (actual time=202..203 rows=20 loops=1)
                -> Nested loop inner join  (cost=3432 rows=0) (actual time=202..203 rows=20 loops=1)
                    -> Nested loop inner join  (cost=2807 rows=0) (actual time=202..202 rows=20 loops=1)
                        -> Table scan on pagina  (cost=2183..2183 rows=0) (actual time=202..202 rows=20 loops=1)
                            -> Materialize  (cost=2180..2180 rows=0) (actual time=202..202 rows=20 loops=1)
                                -> Limit/Offset: 20/17480 row(s)  (cost=2180 rows=0) (actual time=201..202 rows=20 loops=1)
                                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=2180 rows=1313) (actual time=0.0906..173 rows=17500 loops=1)
                                        -> Covering index scan on rl using ix_registro_ledger_remessas (reverse)  (cost=2180 rows=17500) (actual time=0.0744..70.1 rows=36999 loops=1)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.25 rows=1) (actual time=0.0152..0.0213 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.25 rows=1) (actual time=0.00753..0.00954 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00486..0.00701 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00366..0.00592 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL
```
```
-> Aggregate: count(0)  (cost=4518 rows=1) (actual time=217..217 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=4268 rows=2498) (actual time=0.0444..185 rows=17500 loops=1)
        -> Covering index scan on rl using ix_registro_ledger_remessas  (cost=4268 rows=33309) (actual time=0.0287..72.9 rows=37000 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (51,20,49,18,48,17,47,16,46,15,45,14,44,13,43,12,42,11,41,10))  (cost=9.02 rows=20) (actual time=0.03..0.169 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 10) OR (id = 11) OR (18 more)  (cost=9.02 rows=20) (actual time=0.0229..0.103 rows=20 loops=1)
```

#### movimentacoes: Filtro: rótulo exato (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND v.rotulo_evidencia = 'RE-2026-5002' ORDER BY rl.id DESC LIMIT 20 OFFSET 0) pagina JOIN reg …
```
```
-> Sort row IDs: rl.id DESC  (actual time=5.94..5.94 rows=2 loops=1)
    -> Table scan on <temporary>  (cost=7.86..7.86 rows=0.6) (actual time=5.91..5.91 rows=2 loops=1)
        -> Temporary table  (cost=5.36..5.36 rows=0.6) (actual time=5.9..5.9 rows=2 loops=1)
            -> Nested loop inner join  (cost=5.3 rows=0.6) (actual time=5.79..5.87 rows=2 loops=1)
                -> Nested loop inner join  (cost=4.74 rows=0.6) (actual time=5.76..5.83 rows=2 loops=1)
                    -> Nested loop inner join  (cost=4.18 rows=0.6) (actual time=5.74..5.78 rows=2 loops=1)
                        -> Table scan on pagina  (cost=3.62..3.62 rows=0.6) (actual time=5.7..5.71 rows=2 loops=1)
                            -> Materialize  (cost=1.12..1.12 rows=0.6) (actual time=5.68..5.68 rows=2 loops=1)
                                -> Limit: 20 row(s)  (cost=1.06 rows=0.6) (actual time=5.63..5.66 rows=2 loops=1)
                                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=1.06 rows=0.6) (actual time=5.63..5.65 rows=2 loops=1)
                                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='5002') (reverse)  (cost=1.06 rows=4) (actual time=0.0438..0.0622 rows=4 loops=1)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.3 rows=1) (actual time=0.0192..0.0237 rows=1 loops=2)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.3 rows=1) (actual time=0.0119..0.0133 rows=1 loops=2)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.3 rows=1) (actual time=0.00901..0.0104 rows=1 loops=2)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.3 rows=1) (actual time=0.00643..0.00807 rows=1 loops=2)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND v.rotulo_evidencia = 'RE-2026-5002'
```
```
-> Aggregate: count(0)  (cost=1.12 rows=1) (actual time=0.0705..0.0724 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=1.06 rows=0.6) (actual time=0.036..0.0567 rows=2 loops=1)
        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='5002')  (cost=1.06 rows=4) (actual time=0.0224..0.0335 rows=4 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN ('156', '16')
```
```
-> Filter: (interveniente.id in (156,16))  (cost=0.91 rows=2) (actual time=0.0252..0.0376 rows=2 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 16) OR (id = 156)  (cost=0.91 rows=2) (actual time=0.0189..0.0247 rows=2 loops=1)
```

#### movimentacoes: Filtro: rótulo por trecho (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ES …
```
```
-> Sort row IDs: rl.id DESC  (actual time=44.4..44.4 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=20..20 rows=0) (actual time=44.2..44.3 rows=20 loops=1)
        -> Temporary table  (cost=17.5..17.5 rows=0) (actual time=44.2..44.2 rows=20 loops=1)
            -> Nested loop inner join  (cost=17.5 rows=0) (actual time=43..44.1 rows=20 loops=1)
                -> Nested loop inner join  (cost=12.5 rows=0) (actual time=43..43.8 rows=20 loops=1)
                    -> Nested loop inner join  (cost=7.5 rows=0) (actual time=42.9..43.5 rows=20 loops=1)
                        -> Table scan on pagina  (cost=2.5..2.5 rows=0) (actual time=42.9..43 rows=20 loops=1)
                            -> Materialize  (cost=0..0 rows=0) (actual time=42.9..42.9 rows=20 loops=1)
                                -> Limit: 20 row(s)  (actual time=42.7..42.8 rows=20 loops=1)
                                    -> Sort: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=42.7..42.7 rows=20 loops=1)
                                        -> Stream results  (cost=3527 rows=1063) (actual time=21.7..42.6 rows=20 loops=1)
                                            -> Nested loop inner join  (cost=3527 rows=1063) (actual time=21.7..42.6 rows=20 loops=1)
                                                -> Filter: ((v.id is not null) and ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|')))  (cost=1046 rows=2078) (actual time=21.6..42.1 rows=10 loops=1)
                                                    -> Table scan on v  (cost=1046 rows=9900) (actual time=0.219..21.3 rows=10000 loops=1)
                                                -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.853 rows=0.512) (actual time=0.022..0.0363 rows=2 loops=10)
                                                    -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.853 rows=3.41) (actual time=0.0114..0.0198 rows=3.8 loops=10)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.255 rows=1) (actual time=0.0136..0.0188 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.255 rows=1) (actual time=0.00694..0.00847 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.255 rows=1) (actual time=0.00533..0.00685 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00399..0.00561 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND (v.rotulo_evidencia LIKE '%2026-500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=3633 rows=1) (actual time=39..39 rows=1 loops=1)
    -> Nested loop inner join  (cost=3527 rows=1063) (actual time=19.4..38.9 rows=20 loops=1)
        -> Filter: ((v.id is not null) and ((v.rotulo_evidencia like '%2026-500%' escape '|') or (v.rotulo_conjunto like '%2026-500%' escape '|')))  (cost=1046 rows=2078) (actual time=19.3..38.4 rows=10 loops=1)
            -> Table scan on v  (cost=1046 rows=9900) (actual time=0.109..19.2 rows=10000 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.853 rows=0.512) (actual time=0.0229..0.0385 rows=2 loops=10)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.853 rows=3.41) (actual time=0.0123..0.0209 rows=3.8 loops=10)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (165,24,164,23,163,22,162,21,161,20,158,18,157,17,156,16,155,15,154,14))  (cost=9.02 rows=20) (actual time=0.0277..0.162 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 14) OR (id = 15) OR (18 more)  (cost=9.02 rows=20) (actual time=0.021..0.0822 rows=20 loops=1)
```

#### arquivo: Página 1 (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.135..0.187 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.021..0.0696 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=464 rows=20) (actual time=0.095..0.196 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=464 rows=4000) (actual time=0.0853..0.123 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=864 rows=1) (actual time=14.3..14.3 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.0562..7.72 rows=4000 loops=1)
```

#### arquivo: Última página (200) (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.104..0.133 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0182..0.0521 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 3980
```
```
-> Limit/Offset: 20/3980 row(s)  (cost=464 rows=20) (actual time=13.6..13.7 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=464 rows=4000) (actual time=0.0675..7.5 rows=4000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=864 rows=1) (actual time=13.2..13.2 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=464 rows=4000) (actual time=0.0539..7.13 rows=4000 loops=1)
```

#### arquivo: Filtro: rótulo exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.104..0.129 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0166..0.052 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002' AND v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00957..0.0139 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00237..0.00377 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-5002' AND v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0125..0.0162 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00482 rows=1 loops=1)
```

#### arquivo: Filtro: lacre exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.0978..0.125 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0148..0.0468 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00915..0.0196 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00615 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-005002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0125..0.0139 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00433 rows=1 loops=1)
```

#### usuarios: Página 1 (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=136 rows=20) (actual time=1.28..1.6 rows=20 loops=1)
    -> Nested loop inner join  (cost=136 rows=300) (actual time=1.27..1.53 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.24..1.27 rows=20 loops=1)
            -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0406..0.671 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.25 rows=1) (actual time=0.00394..0.00535 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id
```
```
-> Aggregate: count(0)  (cost=62.1 rows=1) (actual time=1.92..1.93 rows=1 loops=1)
    -> Nested loop inner join  (cost=32.1 rows=300) (actual time=0.0273..1.46 rows=300 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0113..0.0209 rows=5 loops=1)
        -> Covering index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=1.47 rows=60) (actual time=0.0074..0.0999 rows=60 loops=5)
```

#### usuarios: Filtro: texto (nome ou login) (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|') ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=77 rows=20) (actual time=1.51..1.83 rows=20 loops=1)
    -> Nested loop inner join  (cost=77 rows=300) (actual time=1.51..1.77 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.48..1.51 rows=20 loops=1)
            -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=31.2 rows=300) (actual time=0.947..1.33 rows=72 loops=1)
                -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0321..0.634 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.252 rows=1) (actual time=0.00346..0.00497 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=55.8 rows=1) (actual time=1.88..1.89 rows=1 loops=1)
    -> Nested loop inner join  (cost=49.5 rows=63) (actual time=0.92..1.77 rows=72 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0129..0.0219 rows=5 loops=1)
        -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=4 rows=12.6) (actual time=0.216..0.299 rows=14.4 loops=5)
            -> Index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=4 rows=60) (actual time=0.0123..0.158 rows=60 loops=5)
```

#### processos: Página 1 (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.89 rows=2) (actual time=0.0342..0.301 rows=20 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=1.89 rows=2) (actual time=0.0256..0.174 rows=20 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=1.89 rows=20) (actual time=0.017..0.0786 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=11.7 rows=1) (actual time=0.744..0.745 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=10.7 rows=10.4) (actual time=0.0199..0.555 rows=104 loops=1)
        -> Table scan on processo  (cost=10.7 rows=104) (actual time=0.0133..0.207 rows=104 loops=1)
```

#### processos: Filtro: texto (número) (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000051/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|') ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2.01 rows=0.42) (actual time=0.295..0.479 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000051/2026%' escape '|') or (processo.nome_operacao like '%NF 000051/2026%' escape '|')))  (cost=2.01 rows=0.42) (actual time=0.289..0.47 rows=1 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=2.01 rows=20) (actual time=0.0192..0.262 rows=104 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000051/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000051/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=10.9 rows=1) (actual time=0.441..0.443 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000051/2026%' escape '|') or (processo.nome_operacao like '%NF 000051/2026%' escape '|')))  (cost=10.6 rows=2.18) (actual time=0.226..0.43 rows=1 loops=1)
        -> Table scan on processo  (cost=10.6 rows=104) (actual time=0.0129..0.202 rows=104 loops=1)
```

#### detalhe: Detalhe do vestígio (admin)

```sql
SELECT l.id, l.numero, l.versao, l.conteudo, l.hash_laudo AS hashLaudo, l.hash_vestigios AS hashVestigios, l.assinado_em AS assinadoEm, ax.id AS arquivoId, ax.nome_arquivo AS arquivoNome, ax.tamanho_bytes AS arquivoTamanho, ax.hash_sha256 AS arquivoSha256 FROM laudo l JOIN pericia p ON p.id = l.pericia_id LEFT JOIN anexo ax ON ax.id = l.anexo_pdf_id WHERE p.vestigio_id = '5002' AND l.assinado_em IS NOT NULL ORDER BY l.versao DESC LIMIT 1
```
```
-> Limit: 1 row(s)  (cost=1.05 rows=1) (actual time=0.0519..0.0519 rows=0 loops=1)
    -> Nested loop left join  (cost=1.05 rows=1) (actual time=0.0452..0.0452 rows=0 loops=1)
        -> Nested loop inner join  (cost=0.7 rows=1) (actual time=0.039..0.039 rows=0 loops=1)
            -> Sort row IDs: l.versao DESC  (cost=0.35 rows=1) (actual time=0.0334..0.0334 rows=0 loops=1)
                -> Filter: (l.assinado_em is not null)  (cost=0.35 rows=1) (actual time=0.0172..0.0172 rows=0 loops=1)
                    -> Table scan on l  (cost=0.35 rows=1) (actual time=0.0105..0.0105 rows=0 loops=1)
            -> Filter: (p.vestigio_id = 5002)  (cost=0.35 rows=1) (never executed)
                -> Single-row index lookup on p using PRIMARY (id=l.pericia_id)  (cost=0.35 rows=1) (never executed)
        -> Single-row index lookup on ax using PRIMARY (id=l.anexo_pdf_id)  (cost=0.35 rows=1) (never executed)
```

#### detalhe: Linha do tempo do vestígio (admin)

```sql
SELECT id, operation_id AS operationId, tipo_envelope AS tipoEnvelope, envelope_json AS envelopeJson, hash_canonico AS hashCanonico, comando_json AS comandoJson, agregado_id AS agregadoId, solicitante_id AS solicitanteId, entidade_origem AS entidadeOrigem, registro_origem_id AS registroOrigemId, evento, vestigio_id AS vestigioId, estado, tentativas, lease_ate AS leaseAte, lease_token AS leaseToken, proxima_tentativa_em AS proximaTentativaEm, expires_at AS expiraEm, tx_hash AS txHash, bloco, erro, erro_codigo AS erroCodigo, criado_em AS criadoEm, ancorado_em AS ancoradoEm FROM registro_ledger W …
```
```
-> Index lookup on registro_ledger using ix_registro_ledger_vestigio (vestigio_id=5002), with index condition: (registro_ledger.vestigio_id = 5002)  (cost=1.4 rows=4) (actual time=0.0216..0.0393 rows=4 loops=1)
```

#### externo: Vestígios: página 1 (externo)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:43.831000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=18.8..18.9 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=18.8..18.9 rows=20 loops=1)
        -> Stream results  (cost=12.4 rows=99) (actual time=0.0657..15.7 rows=2000 loops=1)
            -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.058..9.64 rows=2000 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:43.831')))  (cost=2.25 rows=1) (actual time=0.0238..0.128 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0143..0.053 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.0178..0.172 rows=100 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:43.831000'))
```
```
-> Aggregate: count(0)  (cost=22.3 rows=1) (actual time=12.4..12.4 rows=1 loops=1)
    -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.0517..9.41 rows=2000 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:43.831')))  (cost=2.25 rows=1) (actual time=0.0199..0.125 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0119..0.0473 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.015..0.165 rows=100 loops=20)
```

#### externo: Vestígios: filtro de estado Armazenado (externo)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:43.900000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.04..8.13 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=8.03..8.06 rows=20 loops=1)
        -> Stream results  (cost=4.63 rows=12.4) (actual time=0.0592..6.77 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0524..4.39 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:43.9')))  (cost=2.25 rows=1) (actual time=0.0254..0.137 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0158..0.059 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00798..0.0871 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:43.900000'))
```
```
-> Aggregate: count(0)  (cost=5.87 rows=1) (actual time=5.64..5.64 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0434..4.41 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:43.9')))  (cost=2.25 rows=1) (actual time=0.0182..0.128 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.011..0.0506 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00771..0.0867 rows=40 loops=20)
```

#### externo: Arquivo: página 1 (externo)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.147..0.172 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0167..0.0643 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:43.949000')) ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.17..8.25 rows=20 loops=1)
    -> Sort: v.id DESC, limit input to 20 row(s) per chunk  (actual time=8.16..8.19 rows=20 loops=1)
        -> Stream results  (cost=4.63 rows=12.4) (actual time=0.0594..6.9 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0504..4.47 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:43.949')))  (cost=2.25 rows=1) (actual time=0.0205..0.151 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.00999..0.0557 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00844..0.0902 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:43.949000'))
```
```
-> Aggregate: count(0)  (cost=5.87 rows=1) (actual time=5.65..5.65 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.63 rows=12.4) (actual time=0.0443..4.42 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:43.949')))  (cost=2.25 rows=1) (actual time=0.0181..0.127 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0109..0.0557 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.38 rows=12.4) (actual time=0.00886..0.091 rows=40 loops=20)
```

#### externo: Movimentações: página 1 (externo)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.inte …
```
```
-> Sort row IDs: rl.id DESC  (actual time=123..123 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=20..20 rows=0) (actual time=123..123 rows=20 loops=1)
        -> Temporary table  (cost=17.5..17.5 rows=0) (actual time=123..123 rows=20 loops=1)
            -> Nested loop inner join  (cost=17.5 rows=0) (actual time=122..123 rows=20 loops=1)
                -> Nested loop inner join  (cost=12.5 rows=0) (actual time=122..123 rows=20 loops=1)
                    -> Nested loop inner join  (cost=7.5 rows=0) (actual time=122..122 rows=20 loops=1)
                        -> Table scan on pagina  (cost=2.5..2.5 rows=0) (actual time=122..122 rows=20 loops=1)
                            -> Materialize  (cost=0..0 rows=0) (actual time=122..122 rows=20 loops=1)
                                -> Limit: 20 row(s)  (actual time=121..122 rows=20 loops=1)
                                    -> Sort: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=121..121 rows=20 loops=1)
                                        -> Stream results  (cost=131 rows=50.7) (actual time=0.14..116 rows=3500 loops=1)
                                            -> Nested loop inner join  (cost=131 rows=50.7) (actual time=0.131..104 rows=3500 loops=1)
                                                -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.0778..16.2 rows=2000 loops=1)
                                                    -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:44.005')))  (cost=2.25 rows=1) (actual time=0.0273..0.154 rows=20 loops=1)
                                                        -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.016..0.0683 rows=20 loops=1)
                                                    -> Filter: (v.id is not null)  (cost=10.2 rows=99) (actual time=0.0235..0.492 rows=100 loops=20)
                                                        -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.0175..0.178 rows=100 loops=20)
                                                -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.853 rows=0.512) (actual time=0.019..0.0337 rows=1.75 loops=2000)
                                                    -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.853 rows=3.41) (actual time=0.00888..0.0177 rows=3.7 loops=2000)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.255 rows=1) (actual time=0.013..0.0179 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.255 rows=1) (actual time=0.00659..0.00822 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.255 rows=1) (actual time=0.00529..0.00691 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00363..0.00526 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:44.005000'))
```
```
-> Aggregate: count(0)  (cost=136 rows=1) (actual time=106..106 rows=1 loops=1)
    -> Nested loop inner join  (cost=131 rows=50.7) (actual time=0.0978..100 rows=3500 loops=1)
        -> Nested loop inner join  (cost=12.4 rows=99) (actual time=0.0576..15.9 rows=2000 loops=1)
            -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:44.005')))  (cost=2.25 rows=1) (actual time=0.0208..0.144 rows=20 loops=1)
                -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0114..0.0619 rows=20 loops=1)
            -> Filter: (v.id is not null)  (cost=10.2 rows=99) (actual time=0.0226..0.483 rows=100 loops=20)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.2 rows=99) (actual time=0.0164..0.176 rows=100 loops=20)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=0.853 rows=0.512) (actual time=0.0184..0.0325 rows=1.75 loops=2000)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=0.853 rows=3.41) (actual time=0.00848..0.0171 rows=3.7 loops=2000)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (103,25,102,24,101,23,98,22,97,21,96,20,95,18,94,17,91,14,89,13,88,12))  (cost=9.92 rows=22) (actual time=0.0239..0.22 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 12) OR (id = 13) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0178..0.0877 rows=22 loops=1)
```

#### externo: Procedimentos: página 1 (externo)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:44.293000')) ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.856..0.943 rows=20 loops=1)
    -> Sort: processo.numero, processo.id, limit input to 20 row(s) per chunk  (actual time=0.849..0.877 rows=20 loops=1)
        -> Stream results  (cost=2.6 rows=0.1) (actual time=0.0868..0.788 rows=20 loops=1)
            -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0748..0.692 rows=20 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:44.293')))  (cost=2.25 rows=1) (actual time=0.0475..0.163 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0142..0.0624 rows=20 loops=1)
                -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0122..0.017 rows=1 loops=20)
                    -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00556..0.00719 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:54:44.293000'))
```
```
-> Aggregate: count(0)  (cost=2.61 rows=1) (actual time=1.08..1.08 rows=1 loops=1)
    -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.049..1.01 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:54:44.293')))  (cost=2.25 rows=1) (actual time=0.0244..0.201 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.014..0.0761 rows=20 loops=1)
        -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0166..0.0262 rows=1 loops=20)
            -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00594..0.0087 rows=1 loops=20)
```

#### externo: Meus vínculos (externo)

```sql
SELECT vp.id, vp.interveniente_id AS intervenienteId, vp.processo_id AS processoId, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, vp.documento_tipo AS documentoTipo, vp.documento_numero AS documentoNumero, vp.documento_nome AS documentoNome, vp.documento_sha256 AS documentoSha256, vp.documento_tamanho AS documentoTamanho, vp.valida_ate AS validaAte, vp.concedido_em AS concedidoEm, cp.nome AS concedidoPorNome, vp.vigente, vp.revogado_em AS revogadoEm FROM vinculo_processo vp JOIN processo pr ON pr.id = vp.processo_id JOIN interveniente cp ON …
```
```
-> Nested loop inner join  (cost=3.65 rows=2) (actual time=0.106..0.972 rows=20 loops=1)
    -> Nested loop inner join  (cost=2.95 rows=2) (actual time=0.075..0.561 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5))  (cost=2.25 rows=2) (actual time=0.0444..0.182 rows=20 loops=1)
            -> Index scan on vp using PRIMARY  (cost=2.25 rows=20) (actual time=0.0306..0.0844 rows=20 loops=1)
        -> Single-row index lookup on pr using PRIMARY (id=vp.processo_id)  (cost=0.3 rows=1) (actual time=0.00581..0.00782 rows=1 loops=20)
    -> Single-row index lookup on cp using PRIMARY (id=vp.concedido_por_id)  (cost=0.3 rows=1) (actual time=0.00659..0.00856 rows=1 loops=20)
```

```sql
SELECT processo_id AS processoId, COUNT(*) AS total FROM vestigio WHERE processo_id IN (…lista de ids…) GROUP BY processo_id
```
```
-> Group aggregate: count(0)  (cost=601 rows=100) (actual time=0.697..12.6 rows=20 loops=1)
    -> Filter: (vestigio.processo_id in (5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90,95,100))  (cost=401 rows=2000) (actual time=0.0383..9.48 rows=2000 loops=1)
        -> Covering index range scan on vestigio using ix_vestigio_processo over (processo_id = 5) OR (processo_id = 10) OR (18 more)  (cost=401 rows=2000) (actual time=0.0263..3.44 rows=2000 loops=1)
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

Geração da massa: 19.4 s. Migration 015 aplicada sobre a massa já povoada (índices, coluna gerada, preenchimento da marca e trigger): 2558.2 ms. `ANALYZE TABLE` das tabelas lidas: 108.6 ms.

### Um cliente (5 aquecimentos, 30 repetições medidas; meta: p95 ≤ 300 ms)

Dentro da meta: 102 de 102 cenários.

#### vestigios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/50000 | 15.7 | 22.1 | 23.0 | 16642 | dentro (≤ 300) |
| Página do meio (1250) | admin | 20/50000 | 13.1 | 19.8 | 22.8 | 17364 | dentro (≤ 300) |
| Última página (2500) | admin | 20/50000 | 20.9 | 39.0 | 71.0 | 17671 | dentro (≤ 300) |
| Página 1 com limite 100 | admin | 100/50000 | 23.6 | 28.0 | 28.9 | 84489 | dentro (≤ 300) |
| Filtro: rótulo exato (RE completo) | admin | 1/1 | 3.9 | 5.1 | 5.5 | 838 | dentro (≤ 300) |
| Filtro: rótulo exato em minúsculas | admin | 1/1 | 4.0 | 6.3 | 8.1 | 838 | dentro (≤ 300) |
| Filtro: rótulo por trecho | admin | 11/11 | 48.0 | 66.1 | 89.9 | 9664 | dentro (≤ 300) |
| Filtro: procedimento pelo número completo | admin | 20/100 | 4.8 | 7.8 | 8.0 | 16869 | dentro (≤ 300) |
| Filtro: procedimento por trecho que casa com todos ("2026") | admin | 20/50000 | 23.3 | 27.1 | 27.5 | 16642 | dentro (≤ 300) |
| Filtro: procedimento pelo nome da operação | admin | 20/1000 | 6.0 | 7.0 | 9.2 | 16640 | dentro (≤ 300) |
| Filtro: processoId | admin | 20/100 | 4.8 | 5.6 | 6.0 | 16869 | dentro (≤ 300) |
| Filtro: estado Armazenado (40% da massa) | admin | 20/20000 | 9.8 | 18.6 | 19.2 | 15576 | dentro (≤ 300) |
| Filtro: estado Coletado | admin | 20/5000 | 7.1 | 11.9 | 12.4 | 14721 | dentro (≤ 300) |
| Filtro: três estados | admin | 20/15000 | 13.8 | 25.5 | 27.7 | 15156 | dentro (≤ 300) |
| Filtro: categoria | admin | 20/2941 | 5.8 | 10.9 | 15.3 | 16295 | dentro (≤ 300) |
| Filtro: hash do vestígio | admin | 1/1 | 3.7 | 4.7 | 5.7 | 838 | dentro (≤ 300) |
| Filtro: hash de anexo | admin | 1/1 | 4.0 | 5.7 | 5.7 | 838 | dentro (≤ 300) |
| Filtro: responsável (nome completo) | admin | 20/1482 | 93.5 | 112.1 | 117.8 | 16332 | dentro (≤ 300) |
| Filtro: responsável por trecho comum ("Carga") | admin | 20/50000 | 88.9 | 118.4 | 174.4 | 16642 | dentro (≤ 300) |
| Filtro: lacre exato | admin | 1/1 | 3.9 | 5.4 | 6.0 | 838 | dentro (≤ 300) |
| Filtro: coleta num intervalo de 6 dias | admin | 20/1143 | 6.5 | 13.2 | 14.3 | 16812 | dentro (≤ 300) |
| Filtro: destinação DETERMINADA | admin | 20/1000 | 10.6 | 13.4 | 16.7 | 28336 | dentro (≤ 300) |
| Filtro: sem destinação ativa (NENHUMA) | admin | 20/44000 | 25.9 | 29.3 | 36.0 | 15035 | dentro (≤ 300) |
| Filtro: com marca de não conformidade | admin | 20/3750 | 25.1 | 38.3 | 40.1 | 13796 | dentro (≤ 300) |
| Filtro: custodiante = eu (Central) | central | 20/1482 | 5.4 | 8.9 | 9.3 | 16332 | dentro (≤ 300) |
| Filtro: em trânsito para mim (Central) | central | 20/92 | 6.4 | 8.3 | 8.8 | 17472 | dentro (≤ 300) |
| Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 1/1 | 4.8 | 8.1 | 8.1 | 838 | dentro (≤ 300) |
| Combinação: três estados + responsável, por tipo, página 3 | admin | 20/12035 | 74.1 | 84.3 | 85.6 | 15273 | dentro (≤ 300) |
| Combinação: Central, custodiante = eu + Armazenado + sem destinação | central | 20/704 | 7.8 | 9.9 | 14.3 | 14854 | dentro (≤ 300) |
| Ordenação: cadastro asc | admin | 20/50000 | 10.3 | 18.4 | 20.0 | 16642 | dentro (≤ 300) |
| Ordenação: cadastro desc | admin | 20/50000 | 10.3 | 18.1 | 20.4 | 17668 | dentro (≤ 300) |
| Ordenação: rotulo asc | admin | 20/50000 | 10.6 | 14.0 | 37.8 | 16642 | dentro (≤ 300) |
| Ordenação: rotulo desc | admin | 20/50000 | 9.5 | 12.2 | 18.9 | 17668 | dentro (≤ 300) |
| Ordenação: estado asc | admin | 20/50000 | 10.3 | 16.1 | 18.4 | 15576 | dentro (≤ 300) |
| Ordenação: estado desc | admin | 20/50000 | 11.4 | 18.4 | 19.0 | 15440 | dentro (≤ 300) |
| Ordenação: tipo asc | admin | 20/50000 | 22.8 | 31.7 | 40.5 | 16768 | dentro (≤ 300) |
| Ordenação: tipo desc | admin | 20/50000 | 25.0 | 31.0 | 39.1 | 16835 | dentro (≤ 300) |
| Ordenação: procedimento asc | admin | 20/50000 | 32.4 | 40.6 | 42.9 | 16767 | dentro (≤ 300) |
| Ordenação: procedimento desc | admin | 20/50000 | 34.5 | 40.5 | 49.3 | 17365 | dentro (≤ 300) |
| Ordenação: coleta asc | admin | 20/50000 | 9.2 | 13.2 | 14.0 | 15871 | dentro (≤ 300) |
| Ordenação: coleta desc | admin | 20/50000 | 9.3 | 18.7 | 21.9 | 16103 | dentro (≤ 300) |

#### painel

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Painel: admin | admin | - | 21.5 | 25.2 | 26.0 | 358 | dentro (≤ 300) |
| Painel: central | central | - | 22.8 | 26.7 | 27.1 | 716 | dentro (≤ 300) |
| Painel: coletor | coletor | - | 21.8 | 27.9 | 39.9 | 365 | dentro (≤ 300) |
| Painel: perito | perito | - | 21.1 | 25.9 | 26.2 | 564 | dentro (≤ 300) |
| Painel: externo | externo | - | 13.5 | 17.4 | 17.4 | 346 | dentro (≤ 300) |

#### movimentacoes

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/87500 | 121.0 | 146.5 | 158.3 | 6428 | dentro (≤ 300) |
| Página do meio (2188) | admin | 20/87500 | 145.6 | 191.9 | 196.7 | 6423 | dentro (≤ 300) |
| Última página (4375) | admin | 20/87500 | 165.0 | 202.6 | 203.3 | 6275 | dentro (≤ 300) |
| Página 1 com limite 100 | admin | 100/87500 | 122.7 | 147.7 | 173.3 | 31898 | dentro (≤ 300) |
| Filtro: rótulo exato | admin | 2/2 | 3.8 | 5.8 | 7.1 | 669 | dentro (≤ 300) |
| Filtro: rótulo por trecho | admin | 20/22 | 52.9 | 98.1 | 108.4 | 6382 | dentro (≤ 300) |

#### arquivo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | central | 20/20000 | 10.6 | 17.5 | 18.5 | 12348 | dentro (≤ 300) |
| Página do meio (500) | central | 20/20000 | 9.0 | 11.1 | 11.8 | 12206 | dentro (≤ 300) |
| Última página (1000) | central | 20/20000 | 12.0 | 15.7 | 19.6 | 12110 | dentro (≤ 300) |
| Filtro: rótulo exato | central | 1/1 | 4.1 | 6.2 | 6.4 | 1543 | dentro (≤ 300) |
| Filtro: rótulo por trecho | central | 9/9 | 69.4 | 93.2 | 102.8 | 6032 | dentro (≤ 300) |
| Filtro: procedimento pelo número completo | central | 20/40 | 5.5 | 7.6 | 8.3 | 12310 | dentro (≤ 300) |
| Filtro: hash do vestígio | central | 1/1 | 4.7 | 5.7 | 6.2 | 1543 | dentro (≤ 300) |
| Filtro: hash de anexo | central | 1/1 | 6.1 | 6.7 | 6.8 | 1543 | dentro (≤ 300) |
| Filtro: responsável (nome completo) | central | 20/740 | 75.7 | 95.4 | 119.6 | 12149 | dentro (≤ 300) |
| Filtro: categoria | central | 20/1176 | 12.7 | 18.7 | 20.7 | 11875 | dentro (≤ 300) |
| Filtro: lacre exato | central | 1/1 | 3.9 | 5.9 | 6.3 | 1543 | dentro (≤ 300) |
| Filtro: coleta num intervalo de 6 dias | central | 20/459 | 9.8 | 15.4 | 16.0 | 12143 | dentro (≤ 300) |
| Combinação: procedimento + categoria + coleta, por coleta asc | central | 1/1 | 5.7 | 8.3 | 12.5 | 1543 | dentro (≤ 300) |
| Ordenação: cadastro asc | central | 20/20000 | 9.4 | 16.2 | 16.4 | 12107 | dentro (≤ 300) |
| Ordenação: rotulo asc | central | 20/20000 | 10.9 | 16.3 | 21.8 | 12107 | dentro (≤ 300) |
| Ordenação: tipo asc | central | 20/20000 | 69.3 | 91.6 | 121.6 | 12202 | dentro (≤ 300) |
| Ordenação: procedimento asc | central | 20/20000 | 23.8 | 28.1 | 62.0 | 12146 | dentro (≤ 300) |
| Ordenação: coleta asc | central | 20/20000 | 8.8 | 12.4 | 16.1 | 12268 | dentro (≤ 300) |

#### usuarios

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/300 | 2.7 | 3.5 | 3.7 | 2992 | dentro (≤ 300) |
| Página do meio (8) | admin | 20/300 | 2.3 | 2.4 | 2.9 | 3017 | dentro (≤ 300) |
| Última página (15) | admin | 20/300 | 3.0 | 5.5 | 5.7 | 2833 | dentro (≤ 300) |
| Filtro: texto (nome ou login) | admin | 20/72 | 4.0 | 4.3 | 4.3 | 3519 | dentro (≤ 300) |
| Filtro: perfil | admin | 20/73 | 3.0 | 3.7 | 4.6 | 3519 | dentro (≤ 300) |
| Filtro: cargo | admin | 20/24 | 2.0 | 2.7 | 2.9 | 3733 | dentro (≤ 300) |
| Filtro: instituição | admin | 12/12 | 2.0 | 2.3 | 2.3 | 2259 | dentro (≤ 300) |
| Filtro: situação | admin | 20/31 | 3.1 | 3.3 | 3.4 | 2993 | dentro (≤ 300) |
| Combinação: perfil + cargo + instituição + situação + texto | admin | 9/9 | 2.2 | 2.6 | 2.7 | 1703 | dentro (≤ 300) |

#### processos

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Página 1 | admin | 20/504 | 2.7 | 2.9 | 2.9 | 2169 | dentro (≤ 300) |
| Página do meio (13) | admin | 20/504 | 3.5 | 4.0 | 4.2 | 2110 | dentro (≤ 300) |
| Última página (26) | admin | 4/504 | 3.2 | 3.5 | 4.1 | 392 | dentro (≤ 300) |
| Filtro: texto (número) | admin | 1/1 | 3.2 | 4.0 | 5.3 | 151 | dentro (≤ 300) |
| Filtro: texto (nome da operação) | admin | 10/10 | 2.7 | 3.6 | 4.1 | 1056 | dentro (≤ 300) |
| Filtro: tipo | admin | 20/126 | 1.9 | 2.4 | 2.7 | 2108 | dentro (≤ 300) |

#### detalhe

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detalhe do vestígio | admin | - | 6.1 | 8.0 | 19.1 | 822 | dentro (≤ 300) |
| Linha do tempo do vestígio | admin | - | 4.2 | 7.0 | 7.5 | 1692 | dentro (≤ 300) |
| Detalhe do vestígio Descartado (descarte executado) | admin | - | 5.4 | 5.9 | 6.6 | 1670 | dentro (≤ 300) |
| Linha do tempo do vestígio Descartado (6 eventos) | admin | - | 7.1 | 7.7 | 7.9 | 2577 | dentro (≤ 300) |

#### externo

| Cenário | Perfil | Itens/total | p50 (ms) | p95 (ms) | máx (ms) | bytes | Meta p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Vestígios: página 1 | externo | 20/2000 | 8.2 | 12.4 | 12.4 | 16641 | dentro (≤ 300) |
| Vestígios: página do meio (50) | externo | 20/2000 | 6.8 | 8.6 | 9.6 | 17349 | dentro (≤ 300) |
| Vestígios: última página (100) | externo | 20/2000 | 8.3 | 10.4 | 10.8 | 17639 | dentro (≤ 300) |
| Vestígios: filtro de estado Armazenado | externo | 20/800 | 7.9 | 11.3 | 13.3 | 15574 | dentro (≤ 300) |
| Vestígios: rótulo por trecho | externo | 9/9 | 13.2 | 16.8 | 18.0 | 6642 | dentro (≤ 300) |
| Vestígios: procedimento por trecho que casa com todos ("2026") | externo | 20/2000 | 6.9 | 9.2 | 14.1 | 16641 | dentro (≤ 300) |
| Arquivo: página 1 | externo | 20/800 | 8.2 | 11.4 | 11.6 | 12294 | dentro (≤ 300) |
| Movimentações: página 1 | externo | 20/3500 | 39.5 | 57.8 | 97.1 | 6399 | dentro (≤ 300) |
| Procedimentos: página 1 | externo | 20/20 | 4.9 | 6.3 | 7.7 | 2074 | dentro (≤ 300) |
| Meus vínculos | externo | - | 5.9 | 11.3 | 11.9 | 3402 | dentro (≤ 300) |
| Detalhe de vestígio vinculado | externo | - | 6.1 | 9.3 | 9.4 | 713 | dentro (≤ 300) |
| Linha do tempo de vestígio vinculado | externo | - | 7.1 | 10.3 | 10.8 | 1692 | dentro (≤ 300) |
| Detalhe de vestígio SEM vínculo (404 igual ao inexistente) | externo | - | 4.3 | 6.2 | 7.1 | 76 | dentro (≤ 300) |

### 10 clientes simultâneos × 30 (meta: p95 ≤ 1000 ms; pool de 10 conexões como na API real)

Dentro da meta: 18 de 18.

| Cenário | Perfil | Clientes × repetições | p50 (ms) | p95 (ms) | máx (ms) | Duração total (ms) | Meta p95 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| vestigios: Página 1 | admin | 10 × 30 | 30.4 | 41.6 | 53.7 | 940.8 | dentro (≤ 1000) |
| vestigios: Página do meio (1250) | admin | 10 × 30 | 51.8 | 66.9 | 92.7 | 1613.8 | dentro (≤ 1000) |
| vestigios: Filtro: rótulo exato (RE completo) | admin | 10 × 30 | 12.6 | 14.8 | 21.1 | 381.2 | dentro (≤ 1000) |
| vestigios: Filtro: estado Armazenado (40% da massa) | admin | 10 × 30 | 29.9 | 40.5 | 46.6 | 932.1 | dentro (≤ 1000) |
| vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc | admin | 10 × 30 | 16.7 | 22.4 | 47.4 | 539.6 | dentro (≤ 1000) |
| painel: Painel: admin | admin | 10 × 30 | 91.7 | 117.8 | 130.3 | 2866.2 | dentro (≤ 1000) |
| painel: Painel: central | central | 10 × 30 | 104.2 | 139.1 | 158.2 | 3246.7 | dentro (≤ 1000) |
| painel: Painel: externo | externo | 10 × 30 | 31.1 | 39.3 | 57.2 | 987.5 | dentro (≤ 1000) |
| movimentacoes: Página 1 | admin | 10 × 30 | 393.0 | 572.0 | 752.4 | 12634.8 | dentro (≤ 1000) |
| arquivo: Página 1 | central | 10 × 30 | 30.8 | 42.5 | 59.2 | 975.4 | dentro (≤ 1000) |
| arquivo: Filtro: hash do vestígio | central | 10 × 30 | 14.1 | 18.0 | 22.6 | 436.8 | dentro (≤ 1000) |
| usuarios: Página 1 | admin | 10 × 30 | 8.9 | 11.0 | 13.3 | 269.7 | dentro (≤ 1000) |
| usuarios: Filtro: texto (nome ou login) | admin | 10 × 30 | 9.5 | 11.3 | 14.4 | 286.7 | dentro (≤ 1000) |
| detalhe: Detalhe do vestígio | admin | 10 × 30 | 11.3 | 13.5 | 15.4 | 342.2 | dentro (≤ 1000) |
| detalhe: Linha do tempo do vestígio | admin | 10 × 30 | 16.0 | 18.4 | 20.1 | 480.3 | dentro (≤ 1000) |
| externo: Vestígios: página 1 | externo | 10 × 30 | 30.4 | 41.3 | 48.4 | 954.4 | dentro (≤ 1000) |
| externo: Vestígios: filtro de estado Armazenado | externo | 10 × 30 | 30.2 | 67.0 | 90.6 | 1084.1 | dentro (≤ 1000) |
| externo: Movimentações: página 1 | externo | 10 × 30 | 157.0 | 234.7 | 281.9 | 5016.9 | dentro (≤ 1000) |

### EXPLAIN ANALYZE das consultas canônicas (50000 vestígios)

#### vestigios: Página 1 (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=12.3..12.4 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.0955 rows=20) (actual time=0.0375..0.0712 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=6.79..6.8 rows=1 loops=1)
```

```sql
SELECT v.id, v.rotulo_evidencia AS rotuloRE, v.rotulo_conjunto AS rotuloRC, v.processo_id AS processoId, t.descricao AS tipo, t.categoria, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, v.custodia_comprometida AS custodiaComprometida, v.descricao, l.numero AS lacre, l.situacao AS lacreSituacao, lv.id AS lacreVigenteId, lv.numero AS lacreVigente, lv.situacao AS lacreVigenteSituacao, la.numero AS lacreAnteriorNumero, la.justificativa_rompimento AS lacreAnteriorJustificativa, lv.justificativa_rompimento AS lacreVigenteJustificativa, v.local_col …
```
```
-> Nested loop left join  (cost=141 rows=3.4) (actual time=5.63..18.6 rows=20 loops=1)
    -> Nested loop left join  (cost=140 rows=3.4) (actual time=5.61..18.4 rows=20 loops=1)
        -> Nested loop left join  (cost=139 rows=3.4) (actual time=5.59..18.1 rows=20 loops=1)
            -> Nested loop left join  (cost=138 rows=3.4) (actual time=5.56..17.9 rows=20 loops=1)
                -> Nested loop left join  (cost=138 rows=3.4) (actual time=5.54..17.7 rows=20 loops=1)
                    -> Nested loop left join  (cost=137 rows=3.4) (actual time=5.52..17.4 rows=20 loops=1)
                        -> Nested loop left join  (cost=136 rows=3.4) (actual time=5.5..17.2 rows=20 loops=1)
                            -> Nested loop left join  (cost=136 rows=3.4) (actual time=5.48..17 rows=20 loops=1)
                                -> Nested loop left join  (cost=135 rows=3.4) (actual time=5.46..16.7 rows=20 loops=1)
                                    -> Nested loop left join  (cost=134 rows=3.4) (actual time=5.39..15.4 rows=20 loops=1)
                                        -> Nested loop left join  (cost=133 rows=3.4) (actual time=5.37..15.2 rows=20 loops=1)
                                            -> Nested loop left join  (cost=133 rows=3.4) (actual time=5.35..14.9 rows=20 loops=1)
                                                -> Nested loop left join  (cost=132 rows=3.4) (actual time=5.27..13.7 rows=20 loops=1)
                                                    -> Nested loop left join  (cost=131 rows=3.4) (actual time=5.23..13.1 rows=20 loops=1)
                                                        -> Nested loop left join  (cost=130 rows=3.4) (actual time=5.17..11 rows=20 loops=1)
                                                            -> Nested loop inner join  (cost=128 rows=3.4) (actual time=5.15..10.7 rows=20 loops=1)
                                                                -> Nested loop inner join  (cost=127 rows=3.4) (actual time=5..7.76 rows=20 loops=1)
                                                                    -> Nested loop inner join  (cost=126 rows=3.4) (actual time=4.86..5.48 rows=20 loops=1)
                                                                        -> Inner hash join (v.tipo_vestigio_id = t.id)  (cost=125 rows=3.4) (actual time=0.239..0.564 rows=20 loops=1)
                                                                            -> Filter: (v.id in (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20))  (cost=11.3 rows=2) (actual time=0.0471..0.275 rows=20 loops=1)
                                                                                -> Index range scan on v using PRIMARY over (id = 1) OR (id = 2) OR (18 more)  (cost=11.3 rows=20) (actual time=0.0356..0.184 rows=20 loops=1)
                                                                            -> Hash
                                                                                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0302..0.0751 rows=17 loops=1)
                                                                        -> Single-row index lookup on pr using PRIMARY (id=v.processo_id)  (cost=0.0194 rows=1) (actual time=0.00419..0.00591 rows=1 loops=20)
                                                                    -> Filter: (l.id = (select #2))  (cost=0.0563 rows=1) (actual time=0.0983..0.104 rows=1 loops=20)
… (41 linhas a mais no resultados.json)
```

#### vestigios: Última página (2500) (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 49980
```
```
-> Limit/Offset: 20/49980 row(s)  (cost=5149 rows=0) (actual time=163..163 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=5149 rows=49159) (actual time=1.65..88.9 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=4.83..4.83 rows=1 loops=1)
```

#### vestigios: Filtro: rótulo exato (RE completo) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00999..0.0142 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00286..0.00426 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002'
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0129..0.0167 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00377..0.00524 rows=1 loops=1)
```

#### vestigios: Filtro: rótulo por trecho (admin)

```sql
SELECT v.id FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.68 rows=4.2) (actual time=12.2..198 rows=11 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|'))  (cost=1.68 rows=4.2) (actual time=12.2..198 rows=11 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.68 rows=20) (actual time=0.0438..98.8 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=6180 rows=1) (actual time=188..188 rows=1 loops=1)
    -> Filter: ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|'))  (cost=5149 rows=10316) (actual time=9.11..188 rows=11 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.106..92.4 rows=50000 loops=1)
```

#### vestigios: Filtro: procedimento pelo número completo (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=4.3..4.4 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=4.3..4.33 rows=20 loops=1)
        -> Stream results  (cost=1147 rows=10633) (actual time=1.9..4.05 rows=100 loops=1)
            -> Nested loop inner join  (cost=1147 rows=10633) (actual time=1.89..3.63 rows=100 loops=1)
                -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=1.83..2.93 rows=1 loops=1)
                    -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0386..1.49 rows=504 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.394 rows=101) (actual time=0.0448..0.278 rows=100 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=2210 rows=1) (actual time=2.9..2.9 rows=1 loops=1)
    -> Nested loop inner join  (cost=1147 rows=10633) (actual time=1.13..2.71 rows=100 loops=1)
        -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=1.09..2.19 rows=1 loops=1)
            -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0319..1.11 rows=504 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.394 rows=101) (actual time=0.0286..0.195 rows=100 loops=1)
```

#### vestigios: Filtro: procedimento por trecho que casa com todos ("2026") (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=464..464 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=464..464 rows=20 loops=1)
        -> Stream results  (cost=1147 rows=10633) (actual time=0.106..387 rows=50000 loops=1)
            -> Nested loop inner join  (cost=1147 rows=10633) (actual time=0.099..237 rows=50000 loops=1)
                -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.0634..2.65 rows=500 loops=1)
                    -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0281..0.983 rows=504 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.394 rows=101) (actual time=0.0152..0.167 rows=100 loops=500)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id WHERE (pr.numero LIKE '%2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=2210 rows=1) (actual time=313..313 rows=1 loops=1)
    -> Nested loop inner join  (cost=1147 rows=10633) (actual time=0.0774..238 rows=50000 loops=1)
        -> Filter: ((pr.numero like '%2026%' escape '|') or (pr.nome_operacao like '%2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.0467..2.73 rows=500 loops=1)
            -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0233..1.01 rows=504 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.394 rows=101) (actual time=0.0136..0.167 rows=100 loops=500)
```

#### vestigios: Filtro: estado Armazenado (40% da massa) (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2864 rows=20) (actual time=0.0814..0.219 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2864 rows=24579) (actual time=0.0715..0.117 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=5322 rows=1) (actual time=64.8..64.8 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2864 rows=24579) (actual time=0.055..34.9 rows=20000 loops=1)
```

#### vestigios: Filtro: categoria (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.11..0.137 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0184..0.0551 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'ARMA' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=295 rows=20) (actual time=0.0881..0.189 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='13')  (cost=295 rows=2941) (actual time=0.0809..0.115 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE t.categoria = 'ARMA'
```
```
-> Aggregate: count(0)  (cost=589 rows=1) (actual time=9.78..9.78 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id='13')  (cost=295 rows=2941) (actual time=0.039..5.16 rows=2941 loops=1)
```

#### vestigios: Filtro: hash do vestígio (admin)

```sql
SELECT v.id FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f') hh ON hh.id = v.id ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.172..0.177 rows=1 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=0.163..0.165 rows=1 loops=1)
        -> Stream results  (cost=5.77 rows=2) (actual time=0.126..0.143 rows=1 loops=1)
            -> Nested loop inner join  (cost=5.77 rows=2) (actual time=0.115..0.129 rows=1 loops=1)
                -> Table scan on hh  (cost=3.31..4.57 rows=2) (actual time=0.0851..0.0913 rows=1 loops=1)
                    -> Union materialize with deduplication  (cost=2.05..2.05 rows=2) (actual time=0.0685..0.0685 rows=1 loops=1)
                        -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=1.09 rows=1) (actual time=0.0309..0.0351 rows=1 loops=1)
                        -> Index lookup on anexo using ix_anexo_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=0.754 rows=1) (actual time=0.0134..0.0134 rows=0 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.0177..0.0196 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN (SELECT id FROM vestigio WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f' UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = '333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f') hh ON hh.id = v.id
```
```
-> Aggregate: count(0)  (cost=5.97 rows=1) (actual time=0.104..0.108 rows=1 loops=1)
    -> Nested loop inner join  (cost=5.77 rows=2) (actual time=0.081..0.0916 rows=1 loops=1)
        -> Table scan on hh  (cost=3.31..4.57 rows=2) (actual time=0.0539..0.0582 rows=1 loops=1)
            -> Union materialize with deduplication  (cost=2.05..2.05 rows=2) (actual time=0.0439..0.0439 rows=1 loops=1)
                -> Covering index lookup on vestigio using ix_vestigio_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=1.09 rows=1) (actual time=0.016..0.0208 rows=1 loops=1)
                -> Index lookup on anexo using ix_anexo_hash (hash_sha256='333dfc62e5e0ce383fba663e5011e7add8a144a527548a664dad9358c023399f')  (cost=0.754 rows=1) (actual time=0.00705..0.00705 rows=0 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=hh.id)  (cost=0.275 rows=1) (actual time=0.0175..0.019 rows=1 loops=1)
```

#### vestigios: Filtro: responsável (nome completo) (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga Sessao central%' ESCAPE '|' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=12309 rows=20) (actual time=0.895..16.4 rows=20 loops=1)
    -> Nested loop inner join  (cost=12309 rows=20) (actual time=0.887..16.3 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=0.918 rows=180) (actual time=0.0452..1.51 rows=675 loops=1)
        -> Filter: ((resp.nome like '%Carga Sessao central%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0165..0.0166 rows=0.0296 loops=675)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.0061..0.00782 rows=1 loops=675)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE resp.nome LIKE '%Carga Sessao central%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=22900 rows=1) (actual time=1412..1412 rows=1 loops=1)
    -> Nested loop inner join  (cost=22354 rows=5462) (actual time=0.635..1408 rows=1482 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0398..124 rows=50000 loops=1)
        -> Filter: ((resp.nome like '%Carga Sessao central%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0189..0.0191 rows=0.0296 loops=50000)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00548..0.00794 rows=1 loops=50000)
```

#### vestigios: Filtro: lacre exato (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.00971..0.0144 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00293..0.00433 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0144..0.0163 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00335..0.00531 rows=1 loops=1)
```

#### vestigios: Filtro: coleta num intervalo de 6 dias (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=232 rows=20) (actual time=7.88..7.97 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (cost=232 rows=1143) (actual time=7.87..7.9 rows=20 loops=1)
        -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=232 rows=1143) (actual time=0.043..5.91 rows=1143 loops=1)
            -> Covering index range scan on v using ix_vestigio_coleta over ('2026-03-25 21:06:00.000000' <= data_hora_coleta <= '2026-03-31 21:06:00.000000')  (cost=232 rows=1143) (actual time=0.0324..2.11 rows=1143 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000'
```
```
-> Aggregate: count(0)  (cost=346 rows=1) (actual time=7.51..7.51 rows=1 loops=1)
    -> Filter: ((v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=232 rows=1143) (actual time=0.0448..5.68 rows=1143 loops=1)
        -> Covering index range scan on v using ix_vestigio_coleta over ('2026-03-25 21:06:00.000000' <= data_hora_coleta <= '2026-03-31 21:06:00.000000')  (cost=232 rows=1143) (actual time=0.037..2.04 rows=1143 loops=1)
```

#### vestigios: Filtro: destinação DETERMINADA (admin)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=27.1..27.2 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=27.1..27.2 rows=20 loops=1)
        -> Stream results  (cost=458 rows=1000) (actual time=0.104..25.5 rows=1000 loops=1)
            -> Nested loop inner join  (cost=458 rows=1000) (actual time=0.097..22.2 rows=1000 loops=1)
                -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=108 rows=1000) (actual time=0.0671..5.35 rows=1000 loops=1)
                    -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=108 rows=1000) (actual time=0.0576..2.02 rows=1000 loops=1)
                -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=250 rows=1) (actual time=0.00736..0.00893 rows=1 loops=1000)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=558 rows=1) (actual time=23..23 rows=1 loops=1)
    -> Nested loop inner join  (cost=458 rows=1000) (actual time=0.061..21.4 rows=1000 loops=1)
        -> Remove duplicates from input sorted on ix_descarte_situacao_vestigio  (cost=108 rows=1000) (actual time=0.0405..5.18 rows=1000 loops=1)
            -> Covering index lookup on dd using ix_descarte_situacao_vestigio (situacao='DETERMINADA')  (cost=108 rows=1000) (actual time=0.0337..1.89 rows=1000 loops=1)
        -> Single-row covering index lookup on v using PRIMARY (id=dd.vestigio_id)  (cost=250 rows=1) (actual time=0.00698..0.00851 rows=1 loops=1000)
```

#### vestigios: Filtro: com marca de não conformidade (admin)

```sql
SELECT v.id FROM vestigio v WHERE v.custodia_comprometida = 1 ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.89 rows=2) (actual time=0.049..1.14 rows=20 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=1.89 rows=2) (actual time=0.04..1.07 rows=20 loops=1)
        -> Index scan on v using PRIMARY  (cost=1.89 rows=20) (actual time=0.0185..0.618 rows=257 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=5640 rows=1) (actual time=189..189 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=5149 rows=4916) (actual time=0.0511..183 rows=3750 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0363..96.7 rows=50000 loops=1)
```

#### vestigios: Filtro: custodiante = eu (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.custodiante_atual_id = '2' ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=152 rows=20) (actual time=0.0462..0.193 rows=20 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=152 rows=1482) (actual time=0.0395..0.127 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=152 rows=1482) (actual time=0.0323..0.0623 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=300 rows=1) (actual time=9.24..9.24 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=152 rows=1482) (actual time=0.0305..6.95 rows=1482 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante (custodiante_atual_id=2)  (cost=152 rows=1482) (actual time=0.0233..2.43 rows=1482 loops=1)
```

#### vestigios: Filtro: em trânsito para mim (Central) (central)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE') ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=3.41..3.53 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=3.4..3.44 rows=20 loops=1)
        -> Stream results  (cost=85.8 rows=4.68) (actual time=0.123..3.24 rows=92 loops=1)
            -> Remove duplicate v rows using temporary table (weedout)  (cost=85.8 rows=4.68) (actual time=0.114..2.95 rows=92 loops=1)
                -> Nested loop inner join  (cost=85.8 rows=4.68) (actual time=0.105..2.64 rows=92 loops=1)
                    -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=53.6 rows=92) (actual time=0.0731..0.403 rows=92 loops=1)
                    -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0509) (actual time=0.0126..0.017 rows=1 loops=92)
                        -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00654..0.008 rows=1 loops=92)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=86.3 rows=1) (actual time=3.05..3.05 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=85.8 rows=4.68) (actual time=0.106..2.91 rows=92 loops=1)
        -> Nested loop inner join  (cost=85.8 rows=4.68) (actual time=0.096..2.61 rows=92 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=53.6 rows=92) (actual time=0.0616..0.377 rows=92 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0509) (actual time=0.0124..0.0169 rows=1 loops=92)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00644..0.00799 rows=1 loops=92)
```

#### vestigios: Combinação: Armazenado + procedimento + categoria + coleta, por coleta desc (admin)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.0978..0.125 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0175..0.0478 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'ARMA' AND v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000' ORDER BY v.data_hora_coleta DESC, v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=2.22..2.23 rows=1 loops=1)
    -> Sort: v.data_hora_coleta DESC, v.id DESC, limit input to 20 row(s) per chunk  (actual time=2.21..2.22 rows=1 loops=1)
        -> Stream results  (cost=519 rows=5.29) (actual time=1.07..2.2 rows=1 loops=1)
            -> Nested loop inner join  (cost=519 rows=5.29) (actual time=1.06..2.18 rows=1 loops=1)
                -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=1..1.93 rows=1 loops=1)
                    -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0222..0.935 rows=504 loops=1)
                -> Filter: ((v.tipo_vestigio_id = '13') and (v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=3.15 rows=0.05) (actual time=0.0443..0.242 rows=1 loops=1)
                    -> Index lookup on v using ix_vestigio_processo_estado (processo_id=pr.id, estado='Armazenado')  (cost=3.15 rows=12.6) (actual time=0.0277..0.17 rows=40 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v JOIN processo pr ON pr.id = v.processo_id JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE (pr.numero LIKE '%NF 000251/2026%' ESCAPE '|' OR pr.nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') AND v.estado IN ('Armazenado') AND t.categoria = 'ARMA' AND v.data_hora_coleta >= '2026-03-25 21:06:00.000000' AND v.data_hora_coleta <= '2026-03-31 21:06:00.000000'
```
```
-> Aggregate: count(0)  (cost=519 rows=1) (actual time=2.04..2.04 rows=1 loops=1)
    -> Nested loop inner join  (cost=519 rows=5.29) (actual time=0.974..2.03 rows=1 loops=1)
        -> Filter: ((pr.numero like '%NF 000251/2026%' escape '|') or (pr.nome_operacao like '%NF 000251/2026%' escape '|'))  (cost=51.9 rows=106) (actual time=0.924..1.78 rows=1 loops=1)
            -> Table scan on pr  (cost=51.9 rows=504) (actual time=0.0212..0.87 rows=504 loops=1)
        -> Filter: ((v.tipo_vestigio_id = '13') and (v.data_hora_coleta >= TIMESTAMP'2026-03-25 21:06:00') and (v.data_hora_coleta <= TIMESTAMP'2026-03-31 21:06:00'))  (cost=3.15 rows=0.05) (actual time=0.0367..0.226 rows=1 loops=1)
            -> Index lookup on v using ix_vestigio_processo_estado (processo_id=pr.id, estado='Armazenado')  (cost=3.15 rows=12.6) (actual time=0.0235..0.156 rows=40 loops=1)
```

#### vestigios: Combinação: três estados + responsável, por tipo, página 3 (admin)

```sql
SELECT v.id FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|' ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 40
```
```
-> Limit/Offset: 20/40 row(s)  (actual time=954..954 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 60 row(s) per chunk  (actual time=954..954 rows=60 loops=1)
        -> Stream results  (cost=18136 rows=2061) (actual time=0.194..919 rows=12035 loops=1)
            -> Nested loop inner join  (cost=18136 rows=2061) (actual time=0.182..854 rows=12035 loops=1)
                -> Nested loop inner join  (cost=11643 rows=18554) (actual time=0.143..461 rows=12500 loops=1)
                    -> Filter: (v.estado in ('Recebido','Periciado'))  (cost=5149 rows=18554) (actual time=0.119..246 rows=12500 loops=1)
                        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.059..118 rows=50000 loops=1)
                    -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.0046..0.00671 rows=1 loops=12500)
                -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.0142..0.0205 rows=0.963 loops=12500)
                    -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00498..0.00716 rows=1 loops=12500)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id) WHERE v.estado IN ('Recebido', 'Periciado') AND resp.nome LIKE '%Carga CUSTODIA%' ESCAPE '|'
```
```
-> Aggregate: count(0)  (cost=11849 rows=1) (actual time=581..581 rows=1 loops=1)
    -> Nested loop inner join  (cost=11643 rows=2061) (actual time=0.113..557 rows=12035 loops=1)
        -> Filter: (v.estado in ('Recebido','Periciado'))  (cost=5149 rows=18554) (actual time=0.0777..220 rows=12500 loops=1)
            -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0476..106 rows=50000 loops=1)
        -> Filter: ((resp.nome like '%Carga CUSTODIA%' escape '|') and (resp.id = coalesce(v.custodiante_atual_id,v.criador_id)))  (cost=0.25 rows=0.111) (actual time=0.013..0.0181 rows=0.963 loops=12500)
            -> Single-row index lookup on resp using PRIMARY (id=coalesce(v.custodiante_atual_id,v.criador_id))  (cost=0.25 rows=1) (actual time=0.00564..0.0074 rows=1 loops=12500)
```

#### vestigios: Ordenação: rotulo asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=0.0562..0.178 rows=20 loops=1)
    -> Covering index scan on v using PRIMARY  (cost=0.0955 rows=20) (actual time=0.0439..0.086 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=8.35..8.36 rows=1 loops=1)
```

#### vestigios: Ordenação: estado asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.estado ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=0.0267..0.138 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=0.0955 rows=20) (actual time=0.0191..0.0608 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=6.79..6.79 rows=1 loops=1)
```

#### vestigios: Ordenação: tipo asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id ORDER BY t.descricao ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=471..471 rows=20 loops=1)
    -> Sort: t.descricao, v.id, limit input to 20 row(s) per chunk  (actual time=471..471 rows=20 loops=1)
        -> Stream results  (cost=5245 rows=52231) (actual time=0.0912..389 rows=50000 loops=1)
            -> Nested loop inner join  (cost=5245 rows=52231) (actual time=0.0811..233 rows=50000 loops=1)
                -> Table scan on t  (cost=1.95 rows=17) (actual time=0.0173..0.0853 rows=17 loops=1)
                -> Covering index lookup on v using ix_vestigio_tipo (tipo_vestigio_id=t.id)  (cost=19.3 rows=3072) (actual time=0.0452..4.86 rows=2941 loops=17)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=6.32..6.32 rows=1 loops=1)
```

#### vestigios: Ordenação: procedimento asc (admin)

```sql
SELECT v.id FROM vestigio v JOIN processo pr ON pr.id = v.processo_id ORDER BY pr.numero ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=479..479 rows=20 loops=1)
    -> Sort: pr.numero, v.id, limit input to 20 row(s) per chunk  (actual time=479..479 rows=20 loops=1)
        -> Stream results  (cost=5269 rows=50667) (actual time=0.134..396 rows=50000 loops=1)
            -> Nested loop inner join  (cost=5269 rows=50667) (actual time=0.12..240 rows=50000 loops=1)
                -> Covering index scan on pr using uq_processo_numero  (cost=51.9 rows=504) (actual time=0.0446..0.995 rows=504 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=pr.id)  (cost=0.318 rows=101) (actual time=0.0175..0.171 rows=99.2 loops=504)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=4.96..4.96 rows=1 loops=1)
```

#### vestigios: Ordenação: coleta asc (admin)

```sql
SELECT v.id FROM vestigio v ORDER BY v.data_hora_coleta ASC, v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0.0955 rows=20) (actual time=0.0359..0.163 rows=20 loops=1)
    -> Covering index scan on v using ix_vestigio_coleta  (cost=0.0955 rows=20) (actual time=0.0235..0.0727 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v
```
```
-> Count rows in v  (actual time=6.93..6.93 rows=1 loops=1)
```

#### painel: Painel: admin (admin)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=10065 rows=7) (actual time=66.2..171 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=5149 rows=49159) (actual time=0.0461..86.1 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=5640 rows=1) (actual time=186..186 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=5149 rows=4916) (actual time=0.0715..180 rows=3750 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0498..95.2 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('CustodiaComprometida')
```
```
-> Aggregate: count(0)  (cost=542 rows=1) (actual time=8.4..8.41 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='CustodiaComprometida')  (cost=292 rows=2500) (actual time=0.06..4.62 rows=2500 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=56.9 rows=1) (actual time=3.07..3.07 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=51.9 rows=50.4) (actual time=0.0315..2.33 rows=504 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0244..0.844 rows=504 loops=1)
```

#### painel: Painel: central (central)

```sql
SELECT v.estado, COUNT(*) AS total FROM vestigio v GROUP BY v.estado
```
```
-> Group aggregate: count(0)  (cost=10065 rows=7) (actual time=80.3..182 rows=8 loops=1)
    -> Covering index scan on v using ix_vestigio_estado  (cost=5149 rows=49159) (actual time=0.0683..92.5 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.custodia_comprometida = 1
```
```
-> Aggregate: count(0)  (cost=5640 rows=1) (actual time=181..181 rows=1 loops=1)
    -> Filter: (v.custodia_comprometida = 1)  (cost=5149 rows=4916) (actual time=0.0514..176 rows=3750 loops=1)
        -> Table scan on v  (cost=5149 rows=49159) (actual time=0.0383..92.1 rows=50000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('EmTransporte') AND EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = '2' AND mt.situacao = 'PENDENTE')
```
```
-> Aggregate: count(0)  (cost=86.3 rows=1) (actual time=3.2..3.21 rows=1 loops=1)
    -> Remove duplicate v rows using temporary table (weedout)  (cost=85.8 rows=4.68) (actual time=0.116..3.05 rows=92 loops=1)
        -> Nested loop inner join  (cost=85.8 rows=4.68) (actual time=0.105..2.74 rows=92 loops=1)
            -> Index lookup on mt using ix_movimentacao_destino_situacao (destino_id=2, situacao='PENDENTE'), with index condition: (mt.destino_id = 2)  (cost=53.6 rows=92) (actual time=0.0702..0.388 rows=92 loops=1)
            -> Filter: (v.estado = 'EmTransporte')  (cost=0.25 rows=0.0509) (actual time=0.0129..0.0177 rows=1 loops=92)
                -> Single-row index lookup on v using PRIMARY (id=mt.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00644..0.00797 rows=1 loops=92)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Recebido', 'Periciado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=148 rows=1) (actual time=3.26..3.27 rows=1 loops=1)
    -> Filter: ((v.custodiante_atual_id = 2) and (v.estado in ('Recebido','Periciado')))  (cost=102 rows=465) (actual time=0.0515..2.54 rows=465 loops=1)
        -> Covering index range scan on v using ix_vestigio_custodiante_estado over (custodiante_atual_id = 2 AND estado = 'Periciado') OR (custodiante_atual_id = 2 AND estado = 'Recebido')  (cost=102 rows=465) (actual time=0.0429..0.949 rows=465 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.custodiante_atual_id = '2' AND EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')
```
```
-> Aggregate: count(0)  (cost=359 rows=1) (actual time=17.9..17.9 rows=1 loops=1)
    -> Nested loop semijoin  (cost=347 rows=124) (actual time=0.68..17.8 rows=36 loops=1)
        -> Filter: (v.custodiante_atual_id = 2)  (cost=87.5 rows=740) (actual time=0.0641..4.62 rows=740 loops=1)
            -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Armazenado')  (cost=87.5 rows=740) (actual time=0.056..1.73 rows=740 loops=1)
        -> Filter: (dd.situacao = 'DETERMINADA')  (cost=0.0419 rows=0.168) (actual time=0.0122..0.0122 rows=0.0486 loops=740)
            -> Index lookup on dd using ix_descarte_vestigio (vestigio_id=v.id)  (cost=0.0419 rows=1) (actual time=0.00464..0.00464 rows=0.0486 loops=740)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Coletado') AND v.custodiante_atual_id = '2'
```
```
-> Aggregate: count(0)  (cost=1.2 rows=1) (actual time=0.0263..0.0277 rows=1 loops=1)
    -> Filter: (v.custodiante_atual_id = 2)  (cost=1.1 rows=1) (actual time=0.0181..0.0181 rows=0 loops=1)
        -> Covering index lookup on v using ix_vestigio_custodiante_estado (custodiante_atual_id=2, estado='Coletado')  (cost=1.1 rows=1) (actual time=0.0124..0.0124 rows=0 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=56.9 rows=1) (actual time=3.63..3.63 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=51.9 rows=50.4) (actual time=0.0393..2.77 rows=504 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0287..1.04 rows=504 loops=1)
```

#### movimentacoes: Página 1 (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL ORDER BY rl.id DESC LIMIT 20 OFFSET 0) pagina JOIN registro_ledger rl ON rl.id = pagina.id JOIN vestigio v ON v.id = rl.vestigio_id JOIN tipo_ve …
```
```
-> Sort row IDs: rl.id DESC  (actual time=1.89..1.92 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=41.2..42.9 rows=3) (actual time=1.74..1.84 rows=20 loops=1)
        -> Temporary table  (cost=40.3..40.3 rows=3) (actual time=1.73..1.73 rows=20 loops=1)
            -> Nested loop inner join  (cost=40 rows=3) (actual time=0.451..1.66 rows=20 loops=1)
                -> Nested loop inner join  (cost=34.7 rows=3) (actual time=0.432..1.3 rows=20 loops=1)
                    -> Nested loop inner join  (cost=29.4 rows=3) (actual time=0.406..0.974 rows=20 loops=1)
                        -> Table scan on pagina  (cost=9.06..10.8 rows=3) (actual time=0.363..0.453 rows=20 loops=1)
                            -> Materialize  (cost=8.21..8.21 rows=3) (actual time=0.342..0.342 rows=20 loops=1)
                                -> Limit: 20 row(s)  (cost=7.91 rows=3) (actual time=0.0424..0.298 rows=20 loops=1)
                                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=7.91 rows=3) (actual time=0.0339..0.228 rows=20 loops=1)
                                        -> Covering index scan on rl using ix_registro_ledger_remessas (reverse)  (cost=7.91 rows=40) (actual time=0.0163..0.109 rows=44 loops=1)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.924 rows=1) (actual time=0.0129..0.0173 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.924 rows=1) (actual time=0.00657..0.00803 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.255 rows=1) (actual time=0.00517..0.00712 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00461..0.00725 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL
```
```
-> Aggregate: count(0)  (cost=34454 rows=1) (actual time=943..943 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=33240 rows=12141) (actual time=0.0467..807 rows=87500 loops=1)
        -> Covering index scan on rl using ix_registro_ledger_remessas  (cost=33240 rows=161883) (actual time=0.0296..317 rows=185000 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (129,35,128,34,127,33,126,32,125,31,124,30,123,27,122,26,117,23,116,22,115,21))  (cost=9.92 rows=22) (actual time=0.0281..0.223 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 21) OR (id = 22) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0186..0.0966 rows=22 loops=1)
```

#### movimentacoes: Última página (4375) (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL ORDER BY rl.id DESC LIMIT 20 OFFSET 87480) pagina JOIN registro_ledger rl ON rl.id = pagina.id JOIN vestigio v ON v.id = rl.vestigio_id JOIN tip …
```
```
-> Sort row IDs: rl.id DESC  (actual time=942..942 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=34900..34900 rows=0) (actual time=942..942 rows=20 loops=1)
        -> Temporary table  (cost=34897..34897 rows=0) (actual time=942..942 rows=20 loops=1)
            -> Nested loop inner join  (cost=34897 rows=0) (actual time=941..942 rows=20 loops=1)
                -> Nested loop inner join  (cost=31862 rows=0) (actual time=941..942 rows=20 loops=1)
                    -> Nested loop inner join  (cost=28827 rows=0) (actual time=941..941 rows=20 loops=1)
                        -> Table scan on pagina  (cost=17668..17668 rows=0) (actual time=941..941 rows=20 loops=1)
                            -> Materialize  (cost=17665..17665 rows=0) (actual time=941..941 rows=20 loops=1)
                                -> Limit/Offset: 20/87480 row(s)  (cost=17665 rows=0) (actual time=940..941 rows=20 loops=1)
                                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=17665 rows=6563) (actual time=0.0718..808 rows=87500 loops=1)
                                        -> Covering index scan on rl using ix_registro_ledger_remessas (reverse)  (cost=17665 rows=87500) (actual time=0.0521..326 rows=184999 loops=1)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.919 rows=1) (actual time=0.0141..0.0195 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.919 rows=1) (actual time=0.00711..0.00894 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.25 rows=1) (actual time=0.00498..0.00718 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.25 rows=1) (actual time=0.00365..0.0059 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM registro_ledger rl WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL
```
```
-> Aggregate: count(0)  (cost=34454 rows=1) (actual time=932..932 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA') and (rl.vestigio_id is not null))  (cost=33240 rows=12141) (actual time=0.0391..798 rows=87500 loops=1)
        -> Covering index scan on rl using ix_registro_ledger_remessas  (cost=33240 rows=161883) (actual time=0.0251..314 rows=185000 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (51,20,49,18,48,17,47,16,46,15,45,14,44,13,43,12,42,11,41,10))  (cost=9.02 rows=20) (actual time=0.0262..0.223 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 10) OR (id = 11) OR (18 more)  (cost=9.02 rows=20) (actual time=0.0195..0.0861 rows=20 loops=1)
```

#### movimentacoes: Filtro: rótulo exato (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND v.rotulo_evidencia = 'RE-2026-25002' ORDER BY rl.id DESC LIMIT 20 OFFSET 0) pagina JOIN re …
```
```
-> Sort row IDs: rl.id DESC  (actual time=0.318..0.321 rows=2 loops=1)
    -> Table scan on <temporary>  (cost=11.9..11.9 rows=0.6) (actual time=0.272..0.298 rows=2 loops=1)
        -> Temporary table  (cost=9.37..9.37 rows=0.6) (actual time=0.263..0.263 rows=2 loops=1)
            -> Nested loop inner join  (cost=9.31 rows=0.6) (actual time=0.158..0.243 rows=2 loops=1)
                -> Nested loop inner join  (cost=8.75 rows=0.6) (actual time=0.143..0.204 rows=2 loops=1)
                    -> Nested loop inner join  (cost=8.19 rows=0.6) (actual time=0.125..0.167 rows=2 loops=1)
                        -> Table scan on pagina  (cost=6.3..6.3 rows=0.6) (actual time=0.099..0.108 rows=2 loops=1)
                            -> Materialize  (cost=3.8..3.8 rows=0.6) (actual time=0.0895..0.0895 rows=2 loops=1)
                                -> Limit: 20 row(s)  (cost=3.74 rows=0.6) (actual time=0.0437..0.0756 rows=2 loops=1)
                                    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=3.74 rows=0.6) (actual time=0.0361..0.0593 rows=2 loops=1)
                                        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='25002') (reverse)  (cost=3.74 rows=4) (actual time=0.0215..0.0356 rows=4 loops=1)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.969 rows=1) (actual time=0.0137..0.0184 rows=1 loops=2)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.969 rows=1) (actual time=0.00716..0.0088 rows=1 loops=2)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.3 rows=1) (actual time=0.00664..0.0081 rows=1 loops=2)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.3 rows=1) (actual time=0.00464..0.00705 rows=1 loops=2)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND v.rotulo_evidencia = 'RE-2026-25002'
```
```
-> Aggregate: count(0)  (cost=3.8 rows=1) (actual time=0.0687..0.0701 rows=1 loops=1)
    -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=3.74 rows=0.6) (actual time=0.0342..0.0562 rows=2 loops=1)
        -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id='25002')  (cost=3.74 rows=4) (actual time=0.0195..0.0341 rows=4 loops=1)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN ('163', '2')
```
```
-> Filter: (interveniente.id in (163,2))  (cost=0.91 rows=2) (actual time=0.0201..0.0309 rows=2 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 2) OR (id = 163)  (cost=0.91 rows=2) (actual time=0.013..0.0182 rows=2 loops=1)
```

#### movimentacoes: Filtro: rótulo por trecho (admin)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%'  …
```
```
-> Sort row IDs: rl.id DESC  (actual time=194..194 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=33.4..33.4 rows=0) (actual time=194..194 rows=20 loops=1)
        -> Temporary table  (cost=30.9..30.9 rows=0) (actual time=194..194 rows=20 loops=1)
            -> Nested loop inner join  (cost=30.9 rows=0) (actual time=192..194 rows=20 loops=1)
                -> Nested loop inner join  (cost=25.9 rows=0) (actual time=192..194 rows=20 loops=1)
                    -> Nested loop inner join  (cost=20.9 rows=0) (actual time=192..193 rows=20 loops=1)
                        -> Table scan on pagina  (cost=2.5..2.5 rows=0) (actual time=192..192 rows=20 loops=1)
                            -> Materialize  (cost=0..0 rows=0) (actual time=192..192 rows=20 loops=1)
                                -> Limit: 20 row(s)  (actual time=192..192 rows=20 loops=1)
                                    -> Sort: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=192..192 rows=20 loops=1)
                                        -> Stream results  (cost=39093 rows=4996) (actual time=10.2..192 rows=22 loops=1)
                                            -> Nested loop inner join  (cost=39093 rows=4996) (actual time=10.2..192 rows=22 loops=1)
                                                -> Filter: ((v.id is not null) and ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|')))  (cost=5149 rows=10316) (actual time=10.1..191 rows=11 loops=1)
                                                    -> Table scan on v  (cost=5149 rows=49159) (actual time=0.125..95.2 rows=50000 loops=1)
                                                -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.97 rows=0.484) (actual time=0.0231..0.0389 rows=2 loops=11)
                                                    -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.97 rows=3.23) (actual time=0.0124..0.0218 rows=3.82 loops=11)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.924 rows=1) (actual time=0.0167..0.024 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.924 rows=1) (actual time=0.00788..0.0103 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.255 rows=1) (actual time=0.00483..0.0074 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00384..0.00638 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND (v.rotulo_evidencia LIKE '%2026-2500%' ESCAPE '|' OR v.rotulo_conjunto LIKE '%2026-2500%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=39593 rows=1) (actual time=187..187 rows=1 loops=1)
    -> Nested loop inner join  (cost=39093 rows=4996) (actual time=9.33..187 rows=22 loops=1)
        -> Filter: ((v.id is not null) and ((v.rotulo_evidencia like '%2026-2500%' escape '|') or (v.rotulo_conjunto like '%2026-2500%' escape '|')))  (cost=5149 rows=10316) (actual time=9.27..186 rows=11 loops=1)
            -> Table scan on v  (cost=5149 rows=49159) (actual time=0.111..92.1 rows=50000 loops=1)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.97 rows=0.484) (actual time=0.0226..0.0377 rows=2 loops=11)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.97 rows=3.23) (actual time=0.0115..0.0207 rows=3.82 loops=11)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (171,16,169,15,168,14,167,13,166,12,165,11,164,10,163,2,162,38,161,37))  (cost=9.02 rows=20) (actual time=0.0244..0.221 rows=20 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 2) OR (id = 10) OR (18 more)  (cost=9.02 rows=20) (actual time=0.0168..0.0898 rows=20 loops=1)
```

#### arquivo: Página 1 (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.118..0.148 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0186..0.0576 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2864 rows=20) (actual time=0.0948..0.189 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=2864 rows=24579) (actual time=0.0867..0.119 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=5322 rows=1) (actual time=64.4..64.4 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2864 rows=24579) (actual time=0.0478..34.6 rows=20000 loops=1)
```

#### arquivo: Última página (1000) (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.114..0.14 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0214..0.0572 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 19980
```
```
-> Limit/Offset: 20/19980 row(s)  (cost=2864 rows=20) (actual time=69.9..70 rows=20 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado') (reverse)  (cost=2864 rows=24579) (actual time=0.13..38.9 rows=20000 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=5322 rows=1) (actual time=64.6..64.6 rows=1 loops=1)
    -> Covering index lookup on v using ix_vestigio_estado (estado='Armazenado')  (cost=2864 rows=24579) (actual time=0.0916..34.8 rows=20000 loops=1)
```

#### arquivo: Filtro: rótulo exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.118..0.145 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0167..0.0596 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002' AND v.estado IN ('Armazenado') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0101..0.0205 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00391..0.00719 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.rotulo_evidencia = 'RE-2026-25002' AND v.estado IN ('Armazenado')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0132..0.0146 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00328..0.00468 rows=1 loops=1)
```

#### arquivo: Filtro: lacre exato (central)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.099..0.124 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0163..0.0483 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002') ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=0..0 rows=1) (actual time=0.0145..0.0202 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00377..0.00566 rows=1 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = 'LAC-025002')
```
```
-> Aggregate: count(0)  (cost=0.1..0.1 rows=1) (actual time=0.0129..0.0149 rows=1 loops=1)
    -> Rows fetched before execution  (cost=0..0 rows=1) (actual time=0.00293..0.00482 rows=1 loops=1)
```

#### usuarios: Página 1 (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=136 rows=20) (actual time=1.35..1.71 rows=20 loops=1)
    -> Nested loop inner join  (cost=136 rows=300) (actual time=1.35..1.65 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.32..1.36 rows=20 loops=1)
            -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0437..0.697 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.25 rows=1) (actual time=0.00352..0.00508 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id
```
```
-> Aggregate: count(0)  (cost=62.1 rows=1) (actual time=2.18..2.19 rows=1 loops=1)
    -> Nested loop inner join  (cost=32.1 rows=300) (actual time=0.0373..1.66 rows=300 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0124..0.0235 rows=5 loops=1)
        -> Covering index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=1.47 rows=60) (actual time=0.0101..0.12 rows=60 loops=5)
```

#### usuarios: Filtro: texto (nome ou login) (admin)

```sql
SELECT i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha, i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase, i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome, p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|') ORDER BY i.nome, i.id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=77 rows=20) (actual time=1.63..1.97 rows=20 loops=1)
    -> Nested loop inner join  (cost=77 rows=300) (actual time=1.62..1.9 rows=20 loops=1)
        -> Sort: i.nome, i.id  (cost=31.2 rows=300) (actual time=1.59..1.64 rows=20 loops=1)
            -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=31.2 rows=300) (actual time=1.05..1.44 rows=72 loops=1)
                -> Table scan on i  (cost=31.2 rows=300) (actual time=0.0433..0.711 rows=300 loops=1)
        -> Single-row index lookup on p using PRIMARY (id=i.perfil_id)  (cost=0.252 rows=1) (actual time=0.00339..0.00482 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id WHERE (i.nome LIKE '%externo 00%' ESCAPE '|' OR i.login LIKE '%externo 00%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=55.8 rows=1) (actual time=2.1..2.1 rows=1 loops=1)
    -> Nested loop inner join  (cost=49.5 rows=63) (actual time=1.03..1.97 rows=72 loops=1)
        -> Covering index scan on p using uq_perfil_codigo  (cost=0.75 rows=5) (actual time=0.0119..0.0214 rows=5 loops=1)
        -> Filter: ((i.nome like '%externo 00%' escape '|') or (i.login like '%externo 00%' escape '|'))  (cost=4 rows=12.6) (actual time=0.243..0.335 rows=14.4 loops=5)
            -> Index lookup on i using ix_interveniente_perfil (perfil_id=p.id)  (cost=4 rows=60) (actual time=0.0149..0.184 rows=60 loops=5)
```

#### processos: Página 1 (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=1.87 rows=2) (actual time=0.0371..0.254 rows=20 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=1.87 rows=2) (actual time=0.0305..0.168 rows=20 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=1.87 rows=20) (actual time=0.0232..0.0834 rows=20 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO'
```
```
-> Aggregate: count(0)  (cost=56.9 rows=1) (actual time=3.38..3.38 rows=1 loops=1)
    -> Filter: (processo.situacao = 'ATIVO')  (cost=51.9 rows=50.4) (actual time=0.0314..2.56 rows=504 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.0237..0.921 rows=504 loops=1)
```

#### processos: Filtro: texto (número) (admin)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000251/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|') ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (cost=2.02 rows=0.42) (actual time=1.7..2.68 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000251/2026%' escape '|') or (processo.nome_operacao like '%NF 000251/2026%' escape '|')))  (cost=2.02 rows=0.42) (actual time=1.69..2.67 rows=1 loops=1)
        -> Index scan on processo using uq_processo_numero  (cost=2.02 rows=20) (actual time=0.0214..1.54 rows=504 loops=1)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND (numero LIKE '%NF 000251/2026%' ESCAPE '|' OR nome_operacao LIKE '%NF 000251/2026%' ESCAPE '|')
```
```
-> Aggregate: count(0)  (cost=53 rows=1) (actual time=2.01..2.01 rows=1 loops=1)
    -> Filter: ((processo.situacao = 'ATIVO') and ((processo.numero like '%NF 000251/2026%' escape '|') or (processo.nome_operacao like '%NF 000251/2026%' escape '|')))  (cost=51.9 rows=10.6) (actual time=1.06..2 rows=1 loops=1)
        -> Table scan on processo  (cost=51.9 rows=504) (actual time=0.029..0.949 rows=504 loops=1)
```

#### detalhe: Detalhe do vestígio (admin)

```sql
SELECT l.id, l.numero, l.versao, l.conteudo, l.hash_laudo AS hashLaudo, l.hash_vestigios AS hashVestigios, l.assinado_em AS assinadoEm, ax.id AS arquivoId, ax.nome_arquivo AS arquivoNome, ax.tamanho_bytes AS arquivoTamanho, ax.hash_sha256 AS arquivoSha256 FROM laudo l JOIN pericia p ON p.id = l.pericia_id LEFT JOIN anexo ax ON ax.id = l.anexo_pdf_id WHERE p.vestigio_id = '25002' AND l.assinado_em IS NOT NULL ORDER BY l.versao DESC LIMIT 1
```
```
-> Limit: 1 row(s)  (cost=2.2 rows=1) (actual time=0.0569..0.0569 rows=0 loops=1)
    -> Nested loop left join  (cost=2.2 rows=1) (actual time=0.0497..0.0497 rows=0 loops=1)
        -> Nested loop inner join  (cost=1.45 rows=1) (actual time=0.0416..0.0416 rows=0 loops=1)
            -> Sort row IDs: l.versao DESC  (cost=0.35 rows=1) (actual time=0.033..0.033 rows=0 loops=1)
                -> Filter: (l.assinado_em is not null)  (cost=0.35 rows=1) (actual time=0.0182..0.0182 rows=0 loops=1)
                    -> Table scan on l  (cost=0.35 rows=1) (actual time=0.011..0.011 rows=0 loops=1)
            -> Filter: (p.vestigio_id = 25002)  (cost=1.1 rows=1) (never executed)
                -> Single-row index lookup on p using PRIMARY (id=l.pericia_id)  (cost=1.1 rows=1) (never executed)
        -> Single-row index lookup on ax using PRIMARY (id=l.anexo_pdf_id)  (cost=0.747 rows=1) (never executed)
```

#### detalhe: Linha do tempo do vestígio (admin)

```sql
SELECT id, operation_id AS operationId, tipo_envelope AS tipoEnvelope, envelope_json AS envelopeJson, hash_canonico AS hashCanonico, comando_json AS comandoJson, agregado_id AS agregadoId, solicitante_id AS solicitanteId, entidade_origem AS entidadeOrigem, registro_origem_id AS registroOrigemId, evento, vestigio_id AS vestigioId, estado, tentativas, lease_ate AS leaseAte, lease_token AS leaseToken, proxima_tentativa_em AS proximaTentativaEm, expires_at AS expiraEm, tx_hash AS txHash, bloco, erro, erro_codigo AS erroCodigo, criado_em AS criadoEm, ancorado_em AS ancoradoEm FROM registro_ledger W …
```
```
-> Index lookup on registro_ledger using ix_registro_ledger_vestigio (vestigio_id=25002), with index condition: (registro_ledger.vestigio_id = 25002)  (cost=4.08 rows=4) (actual time=0.0267..0.0454 rows=4 loops=1)
```

#### externo: Vestígios: página 1 (externo)

```sql
SELECT v.id FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:07.859000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=19..19.1 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=19..19 rows=20 loops=1)
        -> Stream results  (cost=12.6 rows=101) (actual time=0.0684..15.8 rows=2000 loops=1)
            -> Nested loop inner join  (cost=12.6 rows=101) (actual time=0.0613..9.68 rows=2000 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:07.859')))  (cost=2.25 rows=1) (actual time=0.0267..0.141 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0152..0.0614 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.4 rows=101) (actual time=0.0181..0.171 rows=100 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:07.859000'))
```
```
-> Aggregate: count(0)  (cost=22.7 rows=1) (actual time=12.4..12.4 rows=1 loops=1)
    -> Nested loop inner join  (cost=12.6 rows=101) (actual time=0.0519..9.45 rows=2000 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:07.859')))  (cost=2.25 rows=1) (actual time=0.0216..0.132 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0119..0.0529 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.4 rows=101) (actual time=0.0149..0.167 rows=100 loops=20)
```

#### externo: Vestígios: filtro de estado Armazenado (externo)

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:07.926000')) ORDER BY v.id ASC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.32..8.41 rows=20 loops=1)
    -> Sort: v.id, limit input to 20 row(s) per chunk  (actual time=8.31..8.34 rows=20 loops=1)
        -> Stream results  (cost=4.69 rows=12.6) (actual time=0.0604..7.01 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.69 rows=12.6) (actual time=0.0538..4.52 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:07.926')))  (cost=2.25 rows=1) (actual time=0.0249..0.146 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0148..0.0594 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.44 rows=12.6) (actual time=0.00877..0.0899 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:07.926000'))
```
```
-> Aggregate: count(0)  (cost=5.96 rows=1) (actual time=5.6..5.6 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.69 rows=12.6) (actual time=0.0439..4.4 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:07.926')))  (cost=2.25 rows=1) (actual time=0.02..0.125 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0129..0.0516 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.44 rows=12.6) (actual time=0.00843..0.0871 rows=40 loops=20)
```

#### externo: Arquivo: página 1 (externo)

```sql
SELECT categoria AS codigo, descricao AS rotulo FROM tipo_vestigio ORDER BY descricao
```
```
-> Sort: tipo_vestigio.descricao  (cost=1.95 rows=17) (actual time=0.0991..0.125 rows=17 loops=1)
    -> Table scan on tipo_vestigio  (cost=1.95 rows=17) (actual time=0.0162..0.0467 rows=17 loops=1)
```

```sql
SELECT v.id FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:07.977000')) ORDER BY v.id DESC LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=8.13..8.22 rows=20 loops=1)
    -> Sort: v.id DESC, limit input to 20 row(s) per chunk  (actual time=8.13..8.15 rows=20 loops=1)
        -> Stream results  (cost=4.69 rows=12.6) (actual time=0.0543..6.85 rows=800 loops=1)
            -> Nested loop inner join  (cost=4.69 rows=12.6) (actual time=0.0481..4.44 rows=800 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:07.977')))  (cost=2.25 rows=1) (actual time=0.0182..0.125 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.011..0.0526 rows=20 loops=1)
                -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.44 rows=12.6) (actual time=0.00986..0.0897 rows=40 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v WHERE v.estado IN ('Armazenado') AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:07.977000'))
```
```
-> Aggregate: count(0)  (cost=5.96 rows=1) (actual time=5.65..5.65 rows=1 loops=1)
    -> Nested loop inner join  (cost=4.69 rows=12.6) (actual time=0.0587..4.42 rows=800 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:07.977')))  (cost=2.25 rows=1) (actual time=0.0247..0.137 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0108..0.0467 rows=20 loops=1)
        -> Covering index lookup on v using ix_vestigio_processo_estado (processo_id=vp.processo_id, estado='Armazenado')  (cost=2.44 rows=12.6) (actual time=0.0084..0.0891 rows=40 loops=20)
```

#### externo: Movimentações: página 1 (externo)

```sql
SELECT rl.id, rl.evento, rl.estado, rl.comando_json AS comandoJson, rl.criado_em AS criadoEm, rl.ancorado_em AS ancoradoEm, rl.solicitante_id AS solicitanteId, rl.vestigio_id AS vestigioId, v.rotulo_evidencia AS rotuloRE, t.descricao AS tipoVestigio FROM (SELECT rl.id FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.inte …
```
```
-> Sort row IDs: rl.id DESC  (actual time=123..123 rows=20 loops=1)
    -> Table scan on <temporary>  (cost=33.4..33.4 rows=0) (actual time=123..123 rows=20 loops=1)
        -> Temporary table  (cost=30.9..30.9 rows=0) (actual time=123..123 rows=20 loops=1)
            -> Nested loop inner join  (cost=30.9 rows=0) (actual time=122..123 rows=20 loops=1)
                -> Nested loop inner join  (cost=25.9 rows=0) (actual time=122..123 rows=20 loops=1)
                    -> Nested loop inner join  (cost=20.9 rows=0) (actual time=122..123 rows=20 loops=1)
                        -> Table scan on pagina  (cost=2.5..2.5 rows=0) (actual time=122..122 rows=20 loops=1)
                            -> Materialize  (cost=0..0 rows=0) (actual time=122..122 rows=20 loops=1)
                                -> Limit: 20 row(s)  (actual time=122..122 rows=20 loops=1)
                                    -> Sort: rl.id DESC, limit input to 20 row(s) per chunk  (actual time=122..122 rows=20 loops=1)
                                        -> Stream results  (cost=343 rows=48.7) (actual time=0.127..116 rows=3500 loops=1)
                                            -> Nested loop inner join  (cost=343 rows=48.7) (actual time=0.118..105 rows=3500 loops=1)
                                                -> Nested loop inner join  (cost=12.6 rows=101) (actual time=0.0679..16.4 rows=2000 loops=1)
                                                    -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:08.026')))  (cost=2.25 rows=1) (actual time=0.0236..0.161 rows=20 loops=1)
                                                        -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0134..0.0717 rows=20 loops=1)
                                                    -> Filter: (v.id is not null)  (cost=10.4 rows=101) (actual time=0.0257..0.497 rows=100 loops=20)
                                                        -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.4 rows=101) (actual time=0.019..0.182 rows=100 loops=20)
                                                -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.97 rows=0.484) (actual time=0.0193..0.0341 rows=1.75 loops=2000)
                                                    -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.97 rows=3.23) (actual time=0.00903..0.018 rows=3.7 loops=2000)
                        -> Filter: (rl.vestigio_id is not null)  (cost=0.924 rows=1) (actual time=0.0147..0.0208 rows=1 loops=20)
                            -> Single-row index lookup on rl using PRIMARY (id=pagina.id)  (cost=0.924 rows=1) (actual time=0.00701..0.00903 rows=1 loops=20)
                    -> Single-row index lookup on v using PRIMARY (id=rl.vestigio_id)  (cost=0.255 rows=1) (actual time=0.00506..0.00727 rows=1 loops=20)
                -> Single-row index lookup on t using PRIMARY (id=v.tipo_vestigio_id)  (cost=0.255 rows=1) (actual time=0.00378..0.00604 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM vestigio v STRAIGHT_JOIN registro_ledger rl ON rl.vestigio_id = v.id WHERE rl.evento_nome IN ('VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR') AND rl.estado <> 'FALHA' AND rl.vestigio_id IS NOT NULL AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:08.026000'))
```
```
-> Aggregate: count(0)  (cost=348 rows=1) (actual time=108..108 rows=1 loops=1)
    -> Nested loop inner join  (cost=343 rows=48.7) (actual time=0.16..103 rows=3500 loops=1)
        -> Nested loop inner join  (cost=12.6 rows=101) (actual time=0.0901..16 rows=2000 loops=1)
            -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:08.026')))  (cost=2.25 rows=1) (actual time=0.0306..0.15 rows=20 loops=1)
                -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0173..0.069 rows=20 loops=1)
            -> Filter: (v.id is not null)  (cost=10.4 rows=101) (actual time=0.0232..0.488 rows=100 loops=20)
                -> Covering index lookup on v using ix_vestigio_processo (processo_id=vp.processo_id)  (cost=10.4 rows=101) (actual time=0.017..0.177 rows=100 loops=20)
        -> Filter: ((rl.evento_nome in ('VESTIGIO_REMESSA_CRIAR','VESTIGIO_REMESSA_RECEBER','VESTIGIO_REMESSA_RECUSAR')) and (rl.estado <> 'FALHA'))  (cost=2.97 rows=0.484) (actual time=0.019..0.0334 rows=1.75 loops=2000)
            -> Index lookup on rl using ix_registro_ledger_vestigio (vestigio_id=v.id)  (cost=2.97 rows=3.23) (actual time=0.00884..0.0176 rows=3.7 loops=2000)
```

```sql
SELECT id, nome FROM interveniente WHERE id IN (…lista de ids…)
```
```
-> Filter: (interveniente.id in (189,38,188,37,187,36,186,35,185,34,184,33,183,32,182,31,177,26,176,25,175,24))  (cost=9.92 rows=22) (actual time=0.0254..0.238 rows=22 loops=1)
    -> Index range scan on interveniente using PRIMARY over (id = 24) OR (id = 25) OR (20 more)  (cost=9.92 rows=22) (actual time=0.0177..0.11 rows=22 loops=1)
```

#### externo: Procedimentos: página 1 (externo)

```sql
SELECT id, numero, nome_operacao AS nomeOperacao, tipo FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:08.315000')) ORDER BY numero, id LIMIT 20 OFFSET 0
```
```
-> Limit: 20 row(s)  (actual time=0.783..0.868 rows=20 loops=1)
    -> Sort: processo.numero, processo.id, limit input to 20 row(s) per chunk  (actual time=0.777..0.804 rows=20 loops=1)
        -> Stream results  (cost=2.6 rows=0.1) (actual time=0.0601..0.719 rows=20 loops=1)
            -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0506..0.642 rows=20 loops=1)
                -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:08.315')))  (cost=2.25 rows=1) (actual time=0.0223..0.13 rows=20 loops=1)
                    -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0129..0.0608 rows=20 loops=1)
                -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0122..0.0174 rows=1 loops=20)
                    -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00613..0.00761 rows=1 loops=20)
```

```sql
SELECT COUNT(*) AS total FROM processo WHERE situacao = 'ATIVO' AND EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = processo.id AND vp.interveniente_id = '5' AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > '2026-12-09 23:57:08.315000'))
```
```
-> Aggregate: count(0)  (cost=2.61 rows=1) (actual time=0.716..0.718 rows=1 loops=1)
    -> Nested loop inner join  (cost=2.6 rows=0.1) (actual time=0.0559..0.675 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5) and ((vp.valida_ate is null) or (vp.valida_ate > TIMESTAMP'2026-12-09 23:57:08.315')))  (cost=2.25 rows=1) (actual time=0.0181..0.126 rows=20 loops=1)
            -> Table scan on vp  (cost=2.25 rows=20) (actual time=0.0105..0.0515 rows=20 loops=1)
        -> Filter: (processo.situacao = 'ATIVO')  (cost=0.26 rows=0.1) (actual time=0.0144..0.019 rows=1 loops=20)
            -> Single-row index lookup on processo using PRIMARY (id=vp.processo_id)  (cost=0.26 rows=1) (actual time=0.00747..0.00897 rows=1 loops=20)
```

#### externo: Meus vínculos (externo)

```sql
SELECT vp.id, vp.interveniente_id AS intervenienteId, vp.processo_id AS processoId, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo, vp.documento_tipo AS documentoTipo, vp.documento_numero AS documentoNumero, vp.documento_nome AS documentoNome, vp.documento_sha256 AS documentoSha256, vp.documento_tamanho AS documentoTamanho, vp.valida_ate AS validaAte, vp.concedido_em AS concedidoEm, cp.nome AS concedidoPorNome, vp.vigente, vp.revogado_em AS revogadoEm FROM vinculo_processo vp JOIN processo pr ON pr.id = vp.processo_id JOIN interveniente cp ON …
```
```
-> Nested loop inner join  (cost=3.65 rows=2) (actual time=0.0681..0.763 rows=20 loops=1)
    -> Nested loop inner join  (cost=2.95 rows=2) (actual time=0.0478..0.433 rows=20 loops=1)
        -> Filter: ((vp.vigente = 1) and (vp.interveniente_id = 5))  (cost=2.25 rows=2) (actual time=0.0234..0.143 rows=20 loops=1)
            -> Index scan on vp using PRIMARY  (cost=2.25 rows=20) (actual time=0.0153..0.0685 rows=20 loops=1)
        -> Single-row index lookup on cp using PRIMARY (id=vp.concedido_por_id)  (cost=0.3 rows=1) (actual time=0.0037..0.00534 rows=1 loops=20)
    -> Single-row index lookup on pr using PRIMARY (id=vp.processo_id)  (cost=0.3 rows=1) (actual time=0.00647..0.00811 rows=1 loops=20)
```

```sql
SELECT processo_id AS processoId, COUNT(*) AS total FROM vestigio WHERE processo_id IN (…lista de ids…) GROUP BY processo_id
```
```
-> Group aggregate: count(0)  (cost=601 rows=489) (actual time=0.687..12.3 rows=20 loops=1)
    -> Filter: (vestigio.processo_id in (5,30,55,80,105,130,155,180,205,230,255,280,305,330,355,380,405,430,455,480))  (cost=401 rows=2000) (actual time=0.0348..9.25 rows=2000 loops=1)
        -> Covering index range scan on vestigio using ix_vestigio_processo over (processo_id = 5) OR (processo_id = 30) OR (18 more)  (cost=401 rows=2000) (actual time=0.0271..3.34 rows=2000 loops=1)
```

