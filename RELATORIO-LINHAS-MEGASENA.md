# Análise histórica das 6 LINHAS — Mega-Sena

**Fonte:** SQL Server local, tabela `Resultados_MegaSenaFechado` — **3.099 concursos** (nº 1, 11/03/1996, a nº 3.099, 15/12/2026).
**Linhas:** 1 = `01–10`; 2 = `11–20`; 3 = `21–30`; 4 = `31–40`; 5 = `41–50`; 6 = `51–60` (cada linha tem 10 dezenas).
**Script:** `analise_linhas_megasena.py` · **Saída completa:** `analise_linhas_megasena_saida.txt` · **JSON:** `dados/analise_linhas_megasena.json`

> Modelo de referência: sorteio justo de 6 dezenas em 60, sem reposição. Probabilidade de uma linha fixa ficar vazia em um concurso:
> `q = C(50,6)/C(60,6) = 31,74%`; probabilidade de ser sorteada: `p = 68,26%`; média de acertos por linha: `1,000`.

## 1) Quantas linhas ficam vazias por concurso

| Linhas vazias | Concursos | % observado | % teórico | Esperado |
|---:|---:|---:|---:|---:|
| 0 | 60 | 1,94% | 2,00% | 61,9 |
| 1 | 849 | 27,40% | 26,97% | 835,7 |
| 2 | 1.598 | 51,57% | 50,79% | 1.573,8 |
| 3 | 560 | 18,07% | 19,10% | 591,9 |
| 4 | 32 | 1,03% | 1,15% | 35,6 |
| 5 | 0 | 0,00% | 0,003% | ~0,1 |

- Média: **1,889** linhas vazias por concurso (teoria: 1,904). Mediana: 2.
- Acumulado observado: **≥1 vazia em 98,06%**; **≥2 em 70,67%**; **≥3 em 19,10%**; **≥4 em 1,03%**.
- Aderência à teoria: `p = 0,833` → compatível com sorteio aleatório.
- Acertos por linha: `[3134, 3057, 3030, 3179, 3121, 3073]` vs 3.099 esperados. Uniformidade: `chi2 = 4,94`, `gl = 5`, `p = 0,423`. Linha 4 lidera (+2,6%) e linha 3 fica em último (-2,2%) — dentro do ruído.

### Perfis de ocupação (quantas dezenas por linha ocupada)

| Perfil | Obs | % obs | % teórico | Desvio (z) |
|---|---:|---:|---:|---:|
| 2-2-1-1 | 1.116 | 36,01% | 36,40% | -0,45 |
| 2-1-1-1-1 | 849 | 27,40% | 26,97% | +0,54 |
| 3-1-1-1 | 482 | 15,55% | 14,38% | +1,86 |
| 3-2-1 | 379 | 12,23% | 12,94% | -1,18 |
| 2-2-2 | 110 | 3,55% | 3,64% | -0,27 |
| 4-1-1 | 71 | 2,29% | 2,52% | -0,80 |
| 1-1-1-1-1-1 | 60 | 1,94% | 2,00% | -0,24 |
| 4-2 | 19 | 0,61% | 0,57% | +0,35 |
| 3-3 | 10 | 0,32% | 0,43% | -0,92 |
| 5-1 | 3 | 0,10% | 0,15% | -0,78 |

GOF dos perfis: `p = 0,557`. Nenhum perfil fora do esperado.

- Ocupação máxima no concurso: 1 → 1,94%; 2 → 66,96%; 3 → 28,11%; 4 → 2,90%; 5 → 0,10%.
- Linha repetida (≥2 dezenas na mesma linha): **98,06%** dos concursos.
- 31,11% dos concursos têm alguma linha com ≥3 dezenas; 3,00% com ≥4; 3 concursos (0,10%) com ≥5.

## 2) Concursos com número final 0

São **309 concursos** (10, 20, …, 3090).

| Métrica | Final 0 | Demais | p (permutação) |
|---|---:|---:|---:|
| Média de linhas vazias | 1,919 | 1,885 | 0,466 |
| Média de acertos na linha 6 (51–60) | 0,948 | 0,996 | 0,371 |
| P(linha 6 sorteada) | 67,0% | 67,5% | 0,903 |
| P(linha 6 com ≥2 acertos) | 22,3% | 26,1% | 0,147 |
| P(alguma linha repetida ≥2) | 98,1% | 98,1% | 1,000 |
| Média da ocupação máxima | 2,320 | 2,323 | 0,955 |
| P(alguma linha com ≥3) | 31,4% | 31,1% | 0,948 |

- Distribuição de vazias no final 0: 0 → 1,94%; 1 → 26,54%; 2 → 50,49%; 3 → 19,74%; 4 → 1,29%; 5 → 0%. Homogeneidade vs demais: `p = 0,840`.
- Perfis no final 0: modal `2-2-1-1` = 36,57% (113/309; geral 36,01%), seguido de `2-1-1-1-1` 26,54%, `3-2-1` 14,56%, `3-1-1-1` 13,92%. Homogeneidade dos perfis: `p = 0,871`.
- Por linha nos concursos final 0 (esperado 309,0 acertos por linha): nenhuma diferença relevante; uniformidade entre as 6 linhas: `chi2 = 1,79`, `gl = 5`, `p = 0,877`. Maior desvio: linha 4 com 323 acertos (71,20% de presença vs 69,10% nos demais; `p` bruto = 0,449).
- **Conclusão:** não há composição dominante nos concursos cujo número termina em 0.

### Leitura alternativa: a linha 6 (dezenas 51–60)

- Acertos totais: 3.073 vs 3.099,0 esperados (`z = -0,53`, `p = 0,593`).
- Aparece em 2.091 concursos (67,47%) vs teoria 68,26%.
- Distribuição de ocupação da linha 6 (0 a 5 acertos): 32,53% / 41,72% / 20,36% / 4,87% / 0,48% / 0,03% — aderência à hipergeométrica `p = 0,867`.
- **Sem dominância da linha 6.**

## 3) Linha muito cheia em um concurso → o que acontece no seguinte

Transições `t → t+1` (3.098 concursos × 6 linhas). Teoria para qualquer `h`: média 1,000, `P(0) = 31,74%`, `P(≥2) = 25,94%`.

| h em t | N | Média t+1 | P(0) em t+1 | P(≥1) | P(≥2) | P(≥3) |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 5.851 | 1,011 | 30,87% | 69,13% | 25,86% | 5,49% |
| 1 | 7.956 | 1,000 | 31,40% | 68,60% | 25,70% | 5,17% |
| 2 | 3.807 | 0,988 | 32,57% | 67,43% | 25,87% | 5,20% |
| 3 | 881 | 0,990 | 31,44% | 68,56% | 25,43% | 4,65% |
| 4 | 90 | 0,856 | 34,44% | 65,56% | 16,67% | 3,33% |
| 5 | 3 | 1,000 | 0,00% | 100,00% | 0,00% | 0,00% |

- Homogeneidade das distribuições (0, 1, 2+) entre `h = 0..4`: `chi2 = 8,72`, `gl = 8`, `p = 0,366`.
- **Linha “muito cheia” (`h ≥ 3`)**: 974 transições; média no seguinte = 0,977 (-2,3% vs 1,000); `P(0) = 31,62%` (IC95% 28,78–34,61%); `P(≥2) = 24,54%`; `z = -0,83`; teste t vs `h ≤ 2`: `p = 0,392`; teste z para `P(0)`: `p = 0,923`. **Sem efeito.**
- `h = 4` (90 transições): média seguinte 0,856; `P(0) = 34,44%`. `h = 5` só 3 vezes.
- Linha mais cheia do concurso (empates juntos): `máx = 2` → N = 3.409, média t+1 = 0,979, P(0) = 33,15%; `máx = 3` → N = 881, 0,990, 31,44%; `máx = 4` → N = 90, 0,856, 34,44%; `máx = 5` → N = 3, 1,000, 0%.

**Conclusão:** não há tendência de repetição nem de esfriamento após linha cheia; tudo dentro do ruído.

## 4) Tempo de ausência (gaps) das linhas

Gap = número de concursos consecutivos em que a linha fica vazia entre dois acertos.

- Gaps completos: N = 12.735; média **0,459** (teoria `q/p = 0,465`); mediana 0; P90 = 1; P95 = 2; P99 = 3; **máximo = 7** (linha 4, entre os concursos 1786 e 1794).
- Distribuição do gap: 0 → 68,24%; 1 → 21,80%; 2 → 6,89%; 3 → 2,14%; 4 → 0,74%; 5 → 0,14%; 6 → 0,03%; 7 → 0,01%. Praticamente a geométrica `q^k·p`.
- Sobrevivência: `P(gap ≥ 5) = 0,18%` (teoria 0,32%); `P(gap ≥ 4) = 0,92%` (teoria 1,02%).
- Maior gap por linha: linha 1: 5 (201→207); linha 2: 5 (2153→2159); linha 3: 6 (636→643); linha 4: 7 (1786→1794); linha 5: 5 (89→95); linha 6: 6 (2615→2622).

### Risco de retorno conforme a ausência atual

| Ausência atual (concursos vazios) | N | P(sair no próximo) | IC95% Wilson | Teoria |
|---|---:|---:|---|---:|
| 0 (saiu em t) | 12.737 | 68,23% | 67,42–69,04% | 68,26% |
| 1 | 4.046 | 68,61% | 67,16–70,02% | 68,26% |
| 2 | 1.269 | 69,27% | 66,67–71,74% | 68,26% |
| 3 | 390 | 70,00% | 65,27–74,34% | 68,26% |
| 4 | 117 | 80,34% | 72,23–86,53% | 68,26% |
| 5 | 23 | 78,26% | 58,10–90,34% | 68,26% |
| 6 | 5 | 80,00% | 37,55–96,38% | 68,26% |
| 7+ | 1 | 100,00% | 20,65–100,00% | 68,26% |

Homogeneidade global: `p = 0,158`. **Em geral a chance de retorno é ~68,3% em qualquer ponto; não existe “linha atrasada”.**

> **Ressalva honesta:** o bucket `ausente há 4+` (146 transições) retornou em 80,1% dos casos (`p` binomial bruto = 0,002). É um achado pós-hoc, entre vários buckets/features testados, com IC largo, e não se confirma nos modelos (AUC < 0,5). Não deve ser tratado como padrão confiável; se algo, é uma curiosidade a monitorar, não uma regra.

- Expectativa: dado que uma linha está ausente agora, a expectativa é de **+0,47 concurso vazio** até voltar; contando o concurso em que volta, ~1,47 concursos.
- Situação em 15/12/2026 (após o concurso 3.099): linha 1 ausente há 2 concursos; linha 2 ausente há 1; linhas 3, 4, 5 e 6 saíram no último.

## 5) É possível prever 1, 2, 3 ou 4 linhas que não serão sorteadas?

### Limite estatístico (linhas fixas escolhidas antes do sorteio)

| k linhas | P(todas as k vazias) | P(pelo menos 1 vazia) | Média de vazias entre as k | Média de dezenas sorteadas nas k |
|---:|---:|---:|---:|---:|
| 1 | 31,74% | 31,74% | 0,317 | 1,00 |
| 2 | 7,67% | 55,81% | 0,635 | 2,00 |
| 3 | 1,19% | 73,41% | 0,952 | 3,00 |
| 4 | 0,08% | 85,63% | 1,270 | 4,00 |
| 5 | 0,0004% | — | 1,587 | 5,00 |

### Backtest walk-forward (3.068 concursos; prever t+1 usando só dados até t)

| Estratégia | k=1: % vazia | k=2: todas vazias | k=3: todas vazias | k=4: todas vazias | Média de acertos (k=4) |
|---|---:|---:|---:|---:|---:|
| maior_ausencia | 29,50% | 6,91% | 1,17% | 0,10% | 1,261 |
| menor_ausencia | 32,04% | 8,67% | 1,56% | 0,13% | 1,266 |
| mais_quente_ultimo | 32,43% | 8,15% | 1,43% | 0,10% | 1,267 |
| mais_frio_ultimo | 30,35% | 6,84% | 1,14% | 0,03% | 1,243 |
| mais_quente_10 | 30,74% | 6,91% | 1,24% | 0,00% | 1,264 |
| mais_frio_10 | 31,16% | 7,56% | 1,30% | 0,16% | 1,270 |
| mais_frequente_hist | 31,65% | 8,47% | 1,27% | 0,10% | 1,249 |
| mais_raro_hist | 31,94% | 7,46% | 1,08% | 0,10% | 1,269 |
| aleatorio | 32,27% | 8,44% | 1,21% | 0,00% | 1,266 |
| **Baseline teórico** | **31,74%** | **7,67%** | **1,19%** | **0,08%** | **1,270** |

- Nenhuma estratégia bate o baseline de forma significativa. Único `p < 0,05` expressivo: `maior_ausencia` k=1 com 29,50% (pior que o azar; `p = 0,006` bruto, dentro de ~32 comparações).
- Buckets de features (P(linha vazia em t+1)):
  - `streak` atual: 31,77% (streak 0), 31,39% (1), 30,73% (2), 30,00% (3), 19,66% (4, n=117), 21,43% (5–6, n=28);
  - acertos em t (`h`): 30,87% / 31,40% / 32,57% / 31,44% / 33,33% (4+);
  - acertos nos últimos 10 concursos (média teórica 10): 31,24% / 31,43% / 32,14% / 30,77% / 29,92%.
- Autocorrelação serial: `P(vazia t+1 | vazia t) = 30,87%` vs `P(vazia t+1 | ocupada t) = 31,77%`; `phi = -0,0090`, `p = 0,227`. Correlação dos acertos `t` vs `t+1`: `r = -0,0118` (`p = 0,109`). Número de vazias: `r = +0,0004` (`p = 0,982`).
- Modelos supervisionados walk-forward (4 blocos de 600 concursos; features causais: streak, acertos em t, últimos 3/5/10/30 concursos, frequência histórica, linha):
  - Regressão logística: **AUC médio 0,4932**; log-loss 0,6224–0,6291 (baseline `q`: 0,6249).
  - HistGradientBoosting: **AUC médio 0,4984**; log-loss ~0,625.
  - Coeficientes padronizados da logística praticamente zero (|coef| ≤ 0,039).

## Resposta direta

1. **Distribuição de linhas vazias:** 0 → 1,94%; 1 → 27,40%; 2 → 51,57%; 3 → 18,07%; 4 → 1,03%; 5 → 0%. Média 1,89; tudo dentro do sorteio aleatório (`p = 0,833`).
2. **Concursos final 0:** nenhuma composição dominante (perfis p = 0,871; distribuição de vazias p = 0,840; linha 6 sem desvio, p = 0,593).
3. **Linha muito cheia:** no concurso seguinte a linha cheia tem média 0,977 (vs 1,000) e 31,62% de chance de ficar vazia (vs 31,74%); sem efeito (`p = 0,39`). `h = 4` ocorreu 90 vezes; `h = 5` só 3.
4. **Ausência:** gap médio 0,459; mediana 0; P95 = 2; P99 = 3; máximo 7. A chance de retorno é ~68,3% em qualquer ponto; único desvio aparente (4+ ausências, 80,1% de retorno, n=146) é pós-hoc e não confirmado pelos modelos.
5. **Prever linhas vazias:** **não é possível prever quais** com vantagem sobre o acaso. Cada linha tem apenas 31,74% de chance de ficar vazia; 2 fixas 7,67%; 3 fixas 1,19%; 4 fixas 0,08%. Nenhuma estratégia histórica ou modelo de ML superou esses valores. Excluir 4 linhas (40 das 60 dezenas) deixa, em média, 4 das 6 dezenas sorteadas de fora — só em 0,08% dos sorteios as 6 estariam nas 2 linhas restantes.

## Comparação rápida colunas × linhas

| | Colunas (6 dezenas cada) | Linhas (10 dezenas cada) |
|---|---:|---:|
| P(grupo fixo vazio) | 51,59% | 31,74% |
| Média de grupos vazios por concurso | 5,18 (de 10) | 1,89 (de 6) |
| P(≥5 vazios) | 80,90% | 0,00% |
| P(≥6 vazios) | 32,20% | — |
| P(≥3 vazios) | 100% (mínimo 4) | 19,10% |
| P(≥4 vazios) | 100% | 1,03% |
| P(k=4 fixos todos vazios) | 3,89% | 0,08% |
| Gap médio (concursos vazios) | 1,07 | 0,46 |
| Gap máximo observado | 14 | 7 |
| Previsibilidade (AUC ML) | 0,4998 / 0,4980 | 0,4932 / 0,4984 |
