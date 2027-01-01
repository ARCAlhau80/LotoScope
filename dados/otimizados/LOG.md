# Log de otimização — L(60,6,6,4)

Base: 60 dezenas, blocos de 6, garantia ≥4 em todos os C(60,6) = 50.063.860 sorteios.
Aceite: `verificar_lotto_m6(60, 6, blocos, 4) == (4, 0, 50063860)`.
Custo: R$ 6,00 por bloco (Mega-Sena).

| Data | Fase | Origem/config | Blocos | Custo | Verificação | Observação |
|---|---|---|---:|---:|---|---|
| — | original | LDDr 2017 (`lotto-megasena.json`) | 8.327 | R$ 49.962 | (4, 0, 50063860) | base importada |
| 01/01/2027 | otimização inicial | WLS `wlsm2big`, seeds 1/12, ~2 min | 8.324 | R$ 49.944 | (4, 0, 50063860) | 3 blocos a menos |
| 01/01/2027 | Fase 0 | `diagnostico_v60_t4.py` no 8324 | 8.324 | — | counts: 0 zeros, 19.468.164 ones, max 44; únicos/bloco min 3 / mediana 2406 / max 3556 | baseline instrumentado |
| 01/01/2027 | Fase 1 rodada 1 | A seed 21 (`POOL=2000 NORESET=1 BUMP_GROWTH=30 LEVEL_BUDGET=3000 GROWTH=50 REVERT_SECS=120 STALL=180`, 600 s) | 8.324 | — | — | não melhorou; best 1 uncovered |
| 01/01/2027 | Fase 1 rodada 1 | B seed 31 (`LEVEL_BUDGET=8000 GROWTH=80 REVERT_SECS=300`, 600 s) | 8.324 | — | — | não melhorou; best 1 uncovered |
| 01/01/2027 | Fase 1 rodada 1 | C seed 41 (`BUMP_GROWTH=10 cands=2000 tenure=10`, ~382 s) | **8.322** | R$ 49.932 | (4, 0, 50063860) | **novo melhor**; best 3 uncovered |
| 01/01/2027 | Fase 1 rodada 1 | D seed 51 (`LAZY=1`, ~338 s) | 8.323 | — | — | melhorou 1 |
| 01/01/2027 | Fase 2 | dumps de near-miss (`wlsm2big_dump.exe`) + `fechar_nearmiss_v60.py` | em andamento | — | — | buscar troca 1→1 nos estados quase fechados |
| 01/01/2027 | Fase 2 | 13 dumps `U=23..48` + 13 dumps `U=4..10`; fechamento 1→1 exaustivo (U=4, todos os 8321 blocos) e 2→2 nos 26 blocos de baixa cobertura | 8.322 | — | — | nenhum fechamento viável |
| 01/01/2027 | Fase 3 rodada 2 | M seed 141 | 8.322 | — | — | best 5 uncovered |
| 01/01/2027 | Fase 3 rodada 2 | N seed 151 (config C, 600 s, 4 threads) | **8.318** | R$ 49.908 | (4, 0, 50063860) | **novo melhor**; best 6 uncovered |
| 01/01/2027 | Fase 3 rodada 2 | O seed 161 | 8.322 | — | — | best 4 uncovered |
| 01/01/2027 | Fase 3 rodada 2 | P seed 171 (`LAZY=1`) | 8.322 | — | — | best 4 uncovered |
| 01/01/2027 | Fase 4 | Q seed 181 (config C, 600 s) | **8.315** | R$ 49.890 | (4, 0, 50063860) | verificado |
| 01/01/2027 | Fase 4 | R seed 191 (config A, 600 s) | **8.314** | R$ 49.884 | (4, 0, 50063860) | **novo melhor**; best 5 uncovered |
| 01/01/2027 | Fase 4 | S seed 201 | 8.318 | — | — | sem melhora |
| 01/01/2027 | Fase 4 | T seed 211 (`LAZY=1`) | 8.318 | — | — | sem melhora |
| 01/01/2027 | Fase 5 | U/V/W/X seeds 221/231/241/251 (600 s, 4 configs) | 8.314 | — | — | sem melhora; dump U=1 (best 1 uncovered), 1→1 exaustivo nos 45 blocos de baixa cobertura: inviável |
| 01/01/2027 | Fase 6 | Y seed 261 (config A/R, 600 s) | **8.312** | R$ 49.872 | (4, 0, 50063860) | **novo melhor**; best 4 uncovered |
| 01/01/2027 | Fase 6 | Z/AA/AB seeds 271/281/291 | 8.314 | — | — | sem melhora (AB chegou a best 1 uncovered) |
| 01/01/2027 | Fase 7 | AC/AD/AE/AF seeds 301/311/321/331 (600 s) | 8.312 | — | — | sem melhora (best 4–6 uncovered) |
| 01/01/2027 | Fase 8 | R0..R3/C0..C3, 8 processos × 2 threads, seeds 341..411 (300 s) | 8.312 | — | — | sem melhora (best 4–8 uncovered); critério de parada atingido |
| 01/01/2027 | Fase 9 | AG/AH/AI/AJ seeds 421/431/441/451 (900 s, 4 threads) | 8.312 | — | — | sem melhora; best 2–4 uncovered; fechamento 1→1 em 4 dumps (U=3..5) inviável |
| 01/01/2027 | Fase 10 | AK seed 461 | 8.312 | — | — | best 3 uncovered |
| 01/01/2027 | Fase 10 | AL seed 471 (BUMP_GROWTH=50, LEVEL_BUDGET=4000, GROWTH=70, tenure=8, 900 s) | **8.311** | R$ 49.866 | (4, 0, 50063860) | **novo melhor**; best 6 uncovered |
| 01/01/2027 | Fase 10 | AM/AN seeds 481/491 | 8.312 | — | — | sem melhora |
| 01/01/2027 | Fase 11 | AO/AP/AQ/AR seeds 501/511/521/531 (900 s) | 8.311 | — | — | sem melhora (best 3–5 uncovered) |
| 01/01/2027 | Fase 12 | AS/AT/AU/AV seeds 541/551/561/571 (900 s) | 8.311 | — | — | sem melhora (AU chegou a best 1 uncovered; fechamento 1→1 inviável nos 73 blocos de baixa cobertura) |

Recorde público conhecido: **8.305** blocos. Limite inferior provado: **3.427**.
Melhor local atual: **8.322** blocos (`dados/otimizados/60-6-6-4_8322.txt`).
