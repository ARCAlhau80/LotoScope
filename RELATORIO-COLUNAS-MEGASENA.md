# Análise histórica das 10 colunas (terminações) — Mega-Sena

**Fonte:** SQL Server local, tabela `Resultados_MegaSenaFechado` — **3.099 concursos** (nº 1, 11/03/1996, a nº 3.099, 15/12/2026).
**Colunas:** 1 = `01,11,21,31,41,51`; 2 = `02,12,...,52`; ...; 10 = `10,20,30,40,50,60` (cada coluna tem 6 dezenas).
**Script:** `analise_colunas_megasena.py` · **Saída completa:** `analise_colunas_megasena_saida.txt` · **JSON:** `dados/analise_colunas_megasena.json`

> Modelo de referência: sorteio justo de 6 dezenas em 60, sem reposição. Probabilidade de uma coluna fixa ficar vazia em um concurso:
> `q = C(54,6)/C(60,6) = 51,59%`; probabilidade de ser sorteada: `p = 48,41%`; média de acertos por coluna: `0,600`.

## 1) Quantas colunas ficam vazias por concurso

| Colunas vazias | Concursos | % observado | % teórico | Esperado |
|---:|---:|---:|---:|---:|
| 4 | 592 | 19,10% | 19,57% | 606,5 |
| 5 | 1.509 | 48,69% | 48,93% | 1.516,2 |
| 6 | 855 | 27,59% | 27,63% | 856,4 |
| 7 | 142 | 4,58% | 3,79% | 117,3 |
| 8 | 1 | 0,03% | 0,08% | 2,6 |
| 9 | 0 | 0,00% | ~0,00% | ~0 |

- Média: **5,177** colunas vazias por concurso (teoria: 5,159). Mediana: 5.
- Nunca há menos de 4 vazias (6 dezenas ocupam no máximo 6 colunas).
- Acumulado observado: **≥5 vazias em 80,90%**; **≥6 em 32,20%**; **≥7 em 4,61%**; **≥8 em 0,03%**.
- Aderência à teoria: `chi2 = 4,84`, `gl = 3`, `p = 0,184` → compatível com sorteio aleatório.

### Perfis de ocupação (quantas dezenas por coluna ocupada)

| Perfil | Obs | % obs | % teórico | Desvio (z) |
|---|---:|---:|---:|---:|
| 2-1-1-1-1 | 1.509 | 48,69% | 48,93% | -0,26 |
| 2-2-1-1 | 646 | 20,85% | 20,39% | +0,63 |
| 1-1-1-1-1-1 | 592 | 19,10% | 19,57% | -0,66 |
| 3-1-1-1 | 209 | 6,74% | 7,25% | -1,08 |
| 3-2-1 | 102 | 3,29% | 2,59% | +2,46 |
| 2-2-2 | 28 | 0,90% | 0,81% | +0,59 |
| 4-1-1 | 12 | 0,39% | 0,39% | -0,01 |
| 4-2 | 1 | 0,03% | 0,04% | -0,23 |
| 3-3 | 0 | 0,00% | 0,04% | -1,06 |

GOF dos perfis: `p = 0,225`. O perfil `3-2-1` aparece +2,46 desvios-padrão acima do esperado, mas não resiste a múltiplas comparações nem ao teste global.

- Ocupação máxima no concurso: 1 → 19,10%; 2 → 70,44%; 3 → 10,04%; 4 → 0,42%.
- Coluna repetida (≥2 dezenas na mesma terminação): **80,90%** (teoria 80,43%).
- Acertos totais por coluna: `[1805, 1839, 1941, 1917, 1811, 1848, 1882, 1846, 1811, 1894]`; uniformidade `chi2 = 10,79`, `gl = 9`, `p = 0,291`. A coluna 3 lidera (+4,4%) e a coluna 1 fica em último (-2,9%) — dentro do ruído.

## 2) Concursos com número final 0

São **309 concursos** (nº 10, 20, ..., 3090).

| Métrica | Final 0 | Demais | p (permutação) |
|---|---:|---:|---:|
| Média de colunas vazias | 5,139 | 5,182 | 0,386 |
| Média de acertos na coluna 10 | 0,576 | 0,615 | 0,384 |
| P(coluna 10 sorteada) | 47,90% | 48,60% | 0,851 |
| P(coluna 10 com ≥2 acertos) | 8,7% | 11,5% | 0,159 |
| P(alguma coluna repetida ≥2) | 80,9% | 80,9% | 1,000 |
| Média da ocupação máxima | 1,900 | 1,920 | 0,540 |
| P(alguma coluna com ≥3) | 8,7% | 10,6% | 0,328 |

- Distribuição de vazias no final 0: 4 → 19,09%; 5 → 50,81%; 6 → 27,18%; 7 → 2,91%; 8 → 0%. Homogeneidade vs demais: `p = 0,477`.
- Perfis no final 0: `2-1-1-1-1` = 50,81% (157/309); homogeneidade dos perfis vs demais: `p = 0,765`.
- Por coluna nos concursos final 0 (esperado 185,4 acertos): coluna 8 = 215 acertos (aparece em 53,72% vs 46,88% dos demais; p bruto = 0,022); coluna 2 = 166 acertos (42,39% vs 48,24%; p bruto = 0,051). Com 10 testes, Bonferroni exige `p < 0,005`; e a uniformidade entre as 10 colunas no final 0 dá `p = 0,541`. **Nada significativo.**
- **Conclusão:** não há composição dominante nos concursos cujo número termina em 0. O modal continua sendo `2-1-1-1-1`, com a mesma frequência histórica.

### Leitura alternativa: a coluna 10 (dezenas terminadas em 0)

- Acertos totais: 1.894 vs 1.859,4 esperados (`z = +0,85`, `p = 0,398`).
- Aparece em 1.504 concursos (48,53%) vs teoria 48,41%.
- Distribuição de ocupação da coluna 10 (0 a 4 acertos): 51,47% / 37,30% / 9,94% / 1,23% / 0,06% — aderência à hipergeométrica `p = 0,396`.
- **Sem dominância da coluna 10.**

## 3) Coluna muito cheia em um concurso → o que acontece no seguinte

Transições `t → t+1` (3.098 concursos × 10 colunas). Teoria para qualquer `h`: média 0,600, `P(0) = 51,59%`, `P(≥2) = 10,76%`.

| h em t | N | Média t+1 | P(0) em t+1 | P(≥1) | P(≥2) |
|---:|---:|---:|---:|---:|---:|
| 0 | 16.040 | 0,598 | 51,84% | 48,16% | 10,64% |
| 1 | 11.629 | 0,598 | 51,96% | 48,04% | 10,68% |
| 2 | 2.987 | 0,610 | 50,89% | 49,11% | 10,78% |
| 3 | 311 | 0,646 | 50,48% | 49,52% | 12,86% |
| 4 | 13 | 0,769 | 46,15% | 53,85% | 15,38% |

- Homogeneidade das distribuições (0, 1, 2+) entre `h = 0..4`: `chi2 = 3,11`, `gl = 8`, `p = 0,927`.
- **Coluna “muito cheia” (`h ≥ 3`)**: 324 transições; média no seguinte = 0,651 (+8,5% vs 0,600); `P(0) = 50,31%` (IC95% 44,89–55,72%); `P(≥2) = 12,96%`; `z = +1,19`; teste t vs `h ≤ 2`: `p = 0,232`. **Sem efeito significativo; amostra pequena.**
- `h = 4` ocorreu só 13 vezes (média seguinte 0,769, `P(0) = 46,15%`): insuficiente para afirmar qualquer tendência.
- Coluna mais cheia do concurso (empates juntos): `máx = 2` → N = 2.884, média t+1 = 0,613, P(0) = 50,62%; `máx = 3` → N = 311, 0,646, 50,48%; `máx = 4` → N = 13, 0,769, 46,15%.
- 10,45% dos concursos têm alguma coluna com ≥3; apenas 0,42% com ≥4.

**Conclusão:** há um leve “repique” médio da coluna cheia, mas ele é estatisticamente indistinguível de zero e some quando se olha a distribuição completa. Não há memória útil.

## 4) Tempo de ausência (gaps) das colunas

Gap = número de concursos consecutivos em que a coluna fica vazia entre dois acertos.

- Gaps completos: N = 14.935; média **1,073** (teoria `q/p = 1,066`); mediana 1; P90 = 3; P95 = 4; P99 = 7; **máximo = 14** (coluna 5, entre os concursos 1716 e 1731).
- Distribuição do gap: 0 → 48,30%; 1 → 24,67%; 2 → 13,16%; 3 → 6,82%; 4 → 3,54%; 5 → 1,60%; 6 → 0,84%; 7 → 0,53%; 8 → 0,25%; 9 → 0,13%; 10 → 0,09%; ≥11 → 0,07%. Praticamente idêntica à geométrica `q^k·p`.
- Sobrevivência: `P(gap ≥ 5) = 3,52%` (teoria 3,65%); `P(gap ≥ 10) = 0,17%` (teoria 0,13%).
- Maior gap por coluna: col1 12; col2 10; col3 13; col4 13; col5 14; col6 10; col7 13; col8 11; col9 12; col10 11.

### Risco de retorno conforme a ausência atual

| Ausência atual (concursos vazios) | N | P(sair no próximo) | IC95% Wilson | Teoria |
|---|---:|---:|---|---:|
| 0 (saiu em t) | 14.940 | 48,29% | 47,49–49,09% | 48,41% |
| 1 | 7.727 | 47,70% | 46,59–48,82% | 48,41% |
| 2 | 4.039 | 48,68% | 47,14–50,22% | 48,41% |
| 3 | 2.073 | 49,11% | 46,96–51,26% | 48,41% |
| 4 | 1.055 | 50,14% | 47,13–53,15% | 48,41% |
| 5 | 526 | 45,44% | 41,23–49,71% | 48,41% |
| 6–9 | 572 | 45,80% | 41,76–49,90% | 48,41% |
| 10+ | 48 | 52,08% | 38,33–65,53% | 48,41% |

Homogeneidade: `p = 0,465`. **A chance de retorno não aumenta com o tempo de ausência** (sem “compensação” / efeito “devida”).

- Dado que uma coluna está ausente agora, a expectativa é de **+1,07 concursos vazios** (≈1,07) até voltar; contando o concurso em que volta, ~2,07 concursos.
- Situação em 15/12/2026 (após o concurso 3.099): colunas 2 e 9 estão ausentes há 2 concursos; 4, 5 e 6 há 1; 1, 3, 7, 8 e 10 saíram no último. Todas continuam com 51,59% de chance de ficar vazias no próximo.

## 5) É possível prever 1, 2, 3 ou 4 colunas que não serão sorteadas?

### Limite estatístico (colunas fixas escolhidas antes do sorteio)

| k colunas | P(todas as k vazias) | P(pelo menos 1 vazia) | Média de vazias entre as k | Média de dezenas sorteadas nas k |
|---:|---:|---:|---:|---:|
| 1 | 51,59% | 51,59% | 0,516 | 0,60 |
| 2 | 24,51% | 78,67% | 1,032 | 1,20 |
| 3 | 10,48% | 91,71% | 1,548 | 1,80 |
| 4 | 3,89% | 97,31% | 2,064 | 2,40 |

### Backtest walk-forward (3.068 concursos; prever t+1 usando só dados até t)

Estratégias testadas: maior ausência, menor ausência, mais/menos quente no último concurso, mais/menos quente nos últimos 10, mais/menos frequente no histórico, além de escolha aleatória.

| Estratégia | k=1: % de acerto (vazia) | k=2: todas vazias | k=3: todas vazias | k=4: todas vazias | Média de acertos (k=4) |
|---|---:|---:|---:|---:|---:|
| maior_ausencia | 51,96% | 24,19% | 10,43% | 3,75% | 2,064 |
| menor_ausencia | 51,86% | 24,48% | 10,66% | 4,53% | 2,071 |
| mais_quente_ultimo | 51,21% | 23,92% | 10,37% | 4,30% | 2,059 |
| mais_frio_ultimo | 50,85% | 25,00% | 11,57% | 4,27% | 2,068 |
| mais_quente_10 | 50,55% | 26,04% | 10,95% | 3,91% | 2,070 |
| mais_frio_10 | 50,07% | 24,02% | 9,94% | 3,81% | 2,057 |
| mais_frequente_hist | 50,88% | 23,92% | 10,17% | 3,29% | 2,066 |
| mais_raro_hist | 52,05% | 26,11% | 10,63% | 4,37% | 2,072 |
| aleatorio | 50,65% | 23,92% | 10,37% | 4,14% | 2,059 |
| **Baseline teórico** | **51,59%** | **24,51%** | **10,48%** | **3,89%** | **2,064** |

- Nenhuma estratégia apresenta ganho significativo: para todos os k, os testes contra `k·q` têm `p` entre 0,09 e 0,97; com ~32 comparações, era esperado ~1–2 `p < 0,05` só por azar.
- Buckets de features (P(coluna vazia em t+1)):
  - por `streak` atual (0 a 7+): 49,9%–55,0%, todos os IC95% cobrindo ~51,6%;
  - por acertos em t (0, 1, 2, 3+): 51,84% / 51,96% / 50,89% / 50,31%;
  - por acertos nos últimos 10 concursos (0–2 até 9+): 50,47%–52,61%.
- Autocorrelação serial: `P(vazia t+1 | vazia t) = 51,84%` vs `P(vazia t+1 | ocupada t) = 51,71%`; `phi = +0,0013`, `p = 0,834`. Correlação dos acertos `t` vs `t+1`: `r = +0,0058` (`p = 0,309`). Correlação do número de vazias: `r = -0,0316` (`p = 0,079`), ruído.
- Modelos supervisionados walk-forward (4 blocos de 600 concursos, features causais: streak, acertos em t, últimos 3/5/10/30 concursos, frequência histórica, coluna):
  - Regressão logística: **AUC médio 0,4998**; log-loss ~0,693 (baseline `q`: 0,6926).
  - HistGradientBoosting: **AUC médio 0,4980**; log-loss ~0,693.
  - Coeficientes padronizados da logística praticamente zero (|coef| ≤ 0,027).

## Resposta direta

1. **Distribuição de vazias:** 4 → 19,10%; 5 → 48,69%; 6 → 27,59%; 7 → 4,58%; 8 → 0,03%. Média 5,18; tudo dentro do esperado para sorteio aleatório (p = 0,184).
2. **Concursos final 0:** nenhuma composição dominante (perfis e distribuição de vazias iguais aos demais; p = 0,48–0,77). A coluna 10 também não é dominante (p = 0,40).
3. **Coluna muito cheia:** no concurso seguinte ela volta a ter, em média, 0,65 acerto (vs 0,60), mas o efeito não é significativo (p = 0,23; distribuição p = 0,93). `h = 4` só ocorreu 13 vezes.
4. **Ausência:** gap médio 1,07; mediana 1; P95 = 4; P99 = 7; máximo 14. A chance de voltar é ~48,4% em qualquer ponto da ausência — não existe “coluna atrasada”.
5. **Prever colunas vazias:** **não é possível prever quais** com vantagem sobre o acaso. Qualquer coluna tem 51,59% de chance de ficar vazia; 2 fixas 24,51%; 3 fixas 10,48%; 4 fixas 3,89%. Nenhuma estratégia histórica ou modelo de ML superou esses valores. O que se pode prever é **quantas**: ≥4 vazias sempre, ≥5 em 80,9%, ≥6 em 32,2%, ≥7 em 4,6%.
