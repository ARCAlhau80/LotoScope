# Relatório — Perceptron (neurônio único) por loteria

Gerado em 2026-12-16 · API `http://localhost:3003` · seed 7

## Modelo

Neurônio único `y = f(Σ wᵢxᵢ + b)` com ativação sigmoide (perceptron logístico). Para cada concurso e cada dezena, as features são calculadas **somente com o histórico anterior** e o alvo é 1 se a dezena saiu no concurso. A avaliação é temporal walk-forward: treina no passado, prevê o próximo concurso (até 500 recentes, ~25% do histórico) e só depois atualiza com o resultado real.

- **TopD**: dezenas escolhidas = tamanho da aposta simples (15 Lotofácil, 6 Mega-Sena etc.).
- **Exclusão X**: pior ~20% do ranking excluído; mede quantos números sorteados caíram no excluído (menor é melhor; aleatório = X·m/v).
- Baseline **freq30**: ordena pela frequência nos últimos 30 concursos. **Aleatório**: esperado matemático (AUC 0,5).
- **Sem ganho preditivo relevante** significa que o histórico analisado se comporta como sorteio uniforme para estas features; o modelo fica como apoio exploratório e nunca substitui a garantia do fechamento.

## Lotofácil (lotofacil)

v=25 · m=15 · aposta simples=15 · 3854 concursos · treino 3304 · teste 500 (3355–3854)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top15 por concurso | 9.000 | 9.006 | 9.000 |
| Lift sobre o aleatório (Top15) | 1.0000 | 1.0007 | 1,0000 |
| Sorteados dentro dos 5 excluídos | 3.022 | 3.004 | 3.000 |
| Taxa de exclusão correta | 39.56% | 39.92% | 40.00% |
| AUC | 0.4989 | 0.5022 | 0,5000 |
| Brier | 0.2403 | — | — |

**Conclusão:** Sem ganho preditivo relevante no teste temporal (AUC ≈ 0,5 e lift ≈ 1): o histórico se comporta como sorteio uniforme para estas features. Use como apoio exploratório, não como garantia.

Próximo concurso (3855): fixos sugeridos (top 5) **5, 11, 16, 17, 20** · excluídos sugeridos (bottom 5) **3, 6, 10, 22, 25**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.0284 |
| freq10 — Frequência nos últimos 10 concursos | 0.0910 |
| freq30 — Frequência nos últimos 30 concursos | -0.0016 |
| freq100 — Frequência nos últimos 100 concursos | 0.2243 |
| tendencia — Tendência (freq5 − freq30) | 0.0300 |
| atraso — Atraso normalizado (0 = saiu no último) | 0.3416 |
| ultimo — Saiu no último concurso (0/1) | -0.1782 |
| recentes2 — Presença nos últimos 2 concursos | 0.1161 |
| freqGeral — Frequência histórica normalizada | 0.3831 |
| posicao — Posição da dezena no intervalo (0..1) | 0.0871 |
| bias | -0.0220 |

Ranking completo: 1º 16 (63.6%) · 2º 20 (63.5%) · 3º 17 (63.2%) · 4º 05 (63.1%) · 5º 11 (63.0%) · 6º 23 (61.8%) · 7º 09 (61.8%) · 8º 15 (61.6%) · 9º 24 (61.4%) · 10º 07 (61.3%) · 11º 14 (61.0%) · 12º 12 (60.7%) · 13º 02 (60.3%) · 14º 21 (60.2%) · 15º 18 (60.1%) · 16º 13 (59.1%) · 17º 19 (59.1%) · 18º 01 (59.1%) · 19º 08 (58.9%) · 20º 04 (58.8%) · 21º 22 (58.5%) · 22º 25 (58.4%) · 23º 10 (58.0%) · 24º 06 (57.1%) · 25º 03 (56.5%)

## Mega-Sena (megasena)

v=60 · m=6 · aposta simples=6 · 3098 concursos · treino 2548 · teste 500 (2599–3098)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top6 por concurso | 0.588 | 0.596 | 0.600 |
| Lift sobre o aleatório (Top6) | 0.9800 | 0.9933 | 1,0000 |
| Sorteados dentro dos 12 excluídos | 1.248 | 1.246 | 1.200 |
| Taxa de exclusão correta | 89.60% | 89.62% | 90.00% |
| AUC | 0.4962 | 0.4985 | 0,5000 |
| Brier | 0.0900 | — | — |

**Conclusão:** Sem ganho preditivo relevante no teste temporal (AUC ≈ 0,5 e lift ≈ 1): o histórico se comporta como sorteio uniforme para estas features. Use como apoio exploratório, não como garantia.

Próximo concurso (3099): fixos sugeridos (top 5) **1, 8, 12, 33, 39** · excluídos sugeridos (bottom 5) **52, 55, 56, 57, 59**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.0314 |
| freq10 — Frequência nos últimos 10 concursos | -0.1017 |
| freq30 — Frequência nos últimos 30 concursos | -0.1187 |
| freq100 — Frequência nos últimos 100 concursos | 0.2822 |
| tendencia — Tendência (freq5 − freq30) | 0.1501 |
| atraso — Atraso normalizado (0 = saiu no último) | -0.1042 |
| ultimo — Saiu no último concurso (0/1) | -0.1390 |
| recentes2 — Presença nos últimos 2 concursos | 0.2718 |
| freqGeral — Frequência histórica normalizada | 0.0833 |
| posicao — Posição da dezena no intervalo (0..1) | -0.1882 |
| bias | -2.1956 |

Ranking completo: 1º 08 (11.5%) · 2º 33 (11.2%) · 3º 12 (11.2%) · 4º 01 (10.4%) · 5º 39 (10.3%) · 6º 37 (10.3%) · 7º 60 (10.1%) · 8º 16 (9.9%) · 9º 11 (9.9%) · 10º 04 (9.8%) · 11º 09 (9.8%) · 12º 06 (9.8%) · 13º 17 (9.8%) · 14º 14 (9.8%) · 15º 03 (9.7%) · 16º 02 (9.7%) · 17º 05 (9.7%) · 18º 25 (9.6%) · 19º 07 (9.6%) · 20º 21 (9.5%) · 21º 30 (9.5%) · 22º 13 (9.4%) · 23º 10 (9.4%) · 24º 22 (9.4%) · 25º 35 (9.4%) · 26º 24 (9.4%) · 27º 18 (9.4%) · 28º 36 (9.4%) · 29º 28 (9.3%) · 30º 20 (9.3%) · 31º 19 (9.3%) · 32º 34 (9.3%) · 33º 23 (9.2%) · 34º 53 (9.2%) · 35º 15 (9.1%) · 36º 32 (9.1%) · 37º 44 (9.1%) · 38º 27 (9.0%) · 39º 31 (9.0%) · 40º 47 (8.9%) · 41º 46 (8.9%) · 42º 38 (8.9%) · 43º 29 (8.9%) · 44º 40 (8.9%) · 45º 48 (8.8%) · 46º 43 (8.8%) · 47º 42 (8.8%) · 48º 50 (8.7%) · 49º 49 (8.6%) · 50º 26 (8.6%) · 51º 41 (8.6%) · 52º 51 (8.6%) · 53º 45 (8.5%) · 54º 54 (8.5%) · 55º 58 (8.5%) · 56º 59 (8.4%) · 57º 55 (8.4%) · 58º 52 (8.3%) · 59º 57 (8.2%) · 60º 56 (8.1%)

## Quina (quina)

v=80 · m=5 · aposta simples=5 · 7186 concursos · treino 6636 · teste 500 (6687–7186)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top5 por concurso | 0.276 | 0.296 | 0.313 |
| Lift sobre o aleatório (Top5) | 0.8832 | 0.9472 | 1,0000 |
| Sorteados dentro dos 16 excluídos | 0.980 | 0.972 | 1.000 |
| Taxa de exclusão correta | 93.88% | 93.92% | 93.75% |
| AUC | 0.4970 | 0.4999 | 0,5000 |
| Brier | 0.0586 | — | — |

**Conclusão:** Ganho pequeno ou misto no teste temporal; o modelo é exploratório e não substitui a garantia matemática do fechamento.

Próximo concurso (7187): fixos sugeridos (top 5) **38, 56, 70, 73, 76** · excluídos sugeridos (bottom 5) **22, 23, 39, 41, 72**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.0171 |
| freq10 — Frequência nos últimos 10 concursos | 0.0911 |
| freq30 — Frequência nos últimos 30 concursos | 0.0610 |
| freq100 — Frequência nos últimos 100 concursos | 0.0519 |
| tendencia — Tendência (freq5 − freq30) | -0.0439 |
| atraso — Atraso normalizado (0 = saiu no último) | 0.1144 |
| ultimo — Saiu no último concurso (0/1) | -0.1730 |
| recentes2 — Presença nos últimos 2 concursos | 0.1504 |
| freqGeral — Frequência histórica normalizada | 0.0005 |
| posicao — Posição da dezena no intervalo (0..1) | 0.0132 |
| bias | -2.7586 |

Ranking completo: 1º 73 (6.7%) · 2º 38 (6.7%) · 3º 76 (6.7%) · 4º 56 (6.6%) · 5º 70 (6.6%) · 6º 78 (6.6%) · 7º 66 (6.6%) · 8º 32 (6.6%) · 9º 18 (6.6%) · 10º 10 (6.6%) · 11º 75 (6.5%) · 12º 21 (6.5%) · 13º 13 (6.5%) · 14º 52 (6.5%) · 15º 64 (6.5%) · 16º 60 (6.4%) · 17º 51 (6.4%) · 18º 43 (6.4%) · 19º 08 (6.4%) · 20º 12 (6.4%) · 21º 62 (6.4%) · 22º 46 (6.4%) · 23º 58 (6.4%) · 24º 55 (6.3%) · 25º 47 (6.3%) · 26º 65 (6.3%) · 27º 77 (6.3%) · 28º 67 (6.3%) · 29º 57 (6.3%) · 30º 80 (6.3%) · 31º 61 (6.3%) · 32º 20 (6.3%) · 33º 09 (6.3%) · 34º 53 (6.3%) · 35º 44 (6.3%) · 36º 69 (6.3%) · 37º 59 (6.3%) · 38º 48 (6.3%) · 39º 25 (6.3%) · 40º 19 (6.3%) · 41º 17 (6.2%) · 42º 68 (6.2%) · 43º 49 (6.2%) · 44º 30 (6.2%) · 45º 26 (6.2%) · 46º 54 (6.2%) · 47º 71 (6.2%) · 48º 50 (6.2%) · 49º 33 (6.2%) · 50º 74 (6.2%) · 51º 63 (6.2%) · 52º 45 (6.2%) · 53º 29 (6.2%) · 54º 79 (6.2%) · 55º 11 (6.2%) · 56º 28 (6.2%) · 57º 07 (6.2%) · 58º 35 (6.2%) · 59º 34 (6.2%) · 60º 31 (6.2%) · 61º 16 (6.2%) · 62º 05 (6.2%) · 63º 04 (6.2%) · 64º 01 (6.2%) · 65º 37 (6.2%) · 66º 14 (6.2%) · 67º 15 (6.1%) · 68º 40 (6.1%) · 69º 27 (6.1%) · 70º 36 (6.1%) · 71º 02 (6.1%) · 72º 42 (6.1%) · 73º 24 (6.1%) · 74º 06 (6.1%) · 75º 03 (6.1%) · 76º 23 (5.7%) · 77º 72 (5.6%) · 78º 41 (5.5%) · 79º 39 (5.5%) · 80º 22 (5.5%)

## Dupla Sena (duplasena)

v=50 · m=6 · aposta simples=6 · 3053 concursos · treino 2503 · teste 500 (2545–3044)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top6 por concurso | 0.700 | 0.752 | 0.720 |
| Lift sobre o aleatório (Top6) | 0.9722 | 1.0444 | 1,0000 |
| Sorteados dentro dos 10 excluídos | 1.208 | 1.192 | 1.200 |
| Taxa de exclusão correta | 87.92% | 88.08% | 88.00% |
| AUC | 0.4964 | 0.5013 | 0,5000 |
| Brier | 0.1056 | — | — |

**Conclusão:** Sem ganho preditivo relevante no teste temporal (AUC ≈ 0,5 e lift ≈ 1): o histórico se comporta como sorteio uniforme para estas features. Use como apoio exploratório, não como garantia.

Próximo concurso (3045): fixos sugeridos (top 5) **35, 47, 48, 49, 50** · excluídos sugeridos (bottom 5) **1, 3, 4, 5, 10**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.0062 |
| freq10 — Frequência nos últimos 10 concursos | -0.2876 |
| freq30 — Frequência nos últimos 30 concursos | -0.0622 |
| freq100 — Frequência nos últimos 100 concursos | 0.0570 |
| tendencia — Tendência (freq5 − freq30) | 0.0683 |
| atraso — Atraso normalizado (0 = saiu no último) | 0.0010 |
| ultimo — Saiu no último concurso (0/1) | 0.0434 |
| recentes2 — Presença nos últimos 2 concursos | 0.0101 |
| freqGeral — Frequência histórica normalizada | 0.0186 |
| posicao — Posição da dezena no intervalo (0..1) | 0.1245 |
| bias | -1.9965 |

Ranking completo: 1º 48 (13.5%) · 2º 50 (13.3%) · 3º 47 (13.2%) · 4º 35 (13.2%) · 5º 49 (13.1%) · 6º 46 (13.0%) · 7º 41 (13.0%) · 8º 38 (13.0%) · 9º 39 (12.9%) · 10º 37 (12.9%) · 11º 36 (12.8%) · 12º 30 (12.8%) · 13º 44 (12.7%) · 14º 45 (12.7%) · 15º 31 (12.7%) · 16º 19 (12.6%) · 17º 32 (12.6%) · 18º 34 (12.6%) · 19º 42 (12.5%) · 20º 33 (12.5%) · 21º 24 (12.4%) · 22º 17 (12.4%) · 23º 22 (12.4%) · 24º 14 (12.4%) · 25º 25 (12.3%) · 26º 27 (12.3%) · 27º 29 (12.3%) · 28º 26 (12.3%) · 29º 21 (12.3%) · 30º 09 (12.2%) · 31º 11 (12.2%) · 32º 23 (12.2%) · 33º 12 (12.2%) · 34º 06 (12.2%) · 35º 02 (12.1%) · 36º 43 (12.1%) · 37º 20 (12.1%) · 38º 40 (12.1%) · 39º 13 (12.0%) · 40º 18 (12.0%) · 41º 07 (11.9%) · 42º 16 (11.9%) · 43º 15 (11.9%) · 44º 08 (11.8%) · 45º 28 (11.7%) · 46º 01 (11.5%) · 47º 04 (11.5%) · 48º 03 (11.4%) · 49º 10 (11.2%) · 50º 05 (11.2%)

## Lotomania (lotomania)

v=100 · m=20 · aposta simples=50 · 3011 concursos · treino 2461 · teste 500 (2512–3011)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top50 por concurso | 10.050 | 10.112 | 10.000 |
| Lift sobre o aleatório (Top50) | 1.0050 | 1.0112 | 1,0000 |
| Sorteados dentro dos 20 excluídos | 3.746 | 3.636 | 4.000 |
| Taxa de exclusão correta | 81.27% | 81.82% | 80.00% |
| AUC | 0.5066 | 0.5126 | 0,5000 |
| Brier | 0.1587 | — | — |

**Conclusão:** Sem ganho preditivo relevante no teste temporal (AUC ≈ 0,5 e lift ≈ 1): o histórico se comporta como sorteio uniforme para estas features. Use como apoio exploratório, não como garantia.

Próximo concurso (3012): fixos sugeridos (top 5) **4, 6, 11, 26, 85** · excluídos sugeridos (bottom 5) **27, 33, 47, 63, 100**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | -0.1000 |
| freq10 — Frequência nos últimos 10 concursos | -0.0032 |
| freq30 — Frequência nos últimos 30 concursos | 0.0069 |
| freq100 — Frequência nos últimos 100 concursos | 0.3830 |
| tendencia — Tendência (freq5 − freq30) | -0.1069 |
| atraso — Atraso normalizado (0 = saiu no último) | -1.0931 |
| ultimo — Saiu no último concurso (0/1) | -0.1447 |
| recentes2 — Presença nos últimos 2 concursos | 0.0125 |
| freqGeral — Frequência histórica normalizada | 1.0972 |
| posicao — Posição da dezena no intervalo (0..1) | -0.0897 |
| bias | -1.4910 |

Ranking completo: 1º 26 (22.7%) · 2º 06 (22.5%) · 3º 85 (22.3%) · 4º 04 (22.3%) · 5º 11 (22.2%) · 6º 08 (22.1%) · 7º 74 (22.1%) · 8º 91 (22.0%) · 9º 12 (22.0%) · 10º 10 (22.0%) · 11º 20 (21.9%) · 12º 28 (21.9%) · 13º 51 (21.7%) · 14º 19 (21.7%) · 15º 09 (21.6%) · 16º 37 (21.6%) · 17º 29 (21.6%) · 18º 21 (21.5%) · 19º 05 (21.5%) · 20º 84 (21.5%) · 21º 50 (21.5%) · 22º 30 (21.5%) · 23º 32 (21.3%) · 24º 16 (21.3%) · 25º 02 (21.3%) · 26º 01 (21.2%) · 27º 72 (21.1%) · 28º 38 (21.1%) · 29º 79 (21.0%) · 30º 65 (21.0%) · 31º 66 (21.0%) · 32º 15 (21.0%) · 33º 39 (20.9%) · 34º 22 (20.9%) · 35º 17 (20.8%) · 36º 13 (20.8%) · 37º 35 (20.7%) · 38º 70 (20.7%) · 39º 89 (20.7%) · 40º 69 (20.7%) · 41º 40 (20.6%) · 42º 03 (20.6%) · 43º 56 (20.5%) · 44º 68 (20.5%) · 45º 46 (20.5%) · 46º 45 (20.4%) · 47º 61 (20.4%) · 48º 49 (20.4%) · 49º 78 (20.4%) · 50º 90 (20.4%) · 51º 58 (20.3%) · 52º 99 (20.3%) · 53º 43 (20.3%) · 54º 81 (20.2%) · 55º 59 (20.2%) · 56º 80 (20.2%) · 57º 62 (20.1%) · 58º 83 (20.1%) · 59º 75 (20.0%) · 60º 07 (20.0%) · 61º 86 (20.0%) · 62º 67 (20.0%) · 63º 48 (20.0%) · 64º 92 (19.9%) · 65º 82 (19.9%) · 66º 36 (19.9%) · 67º 18 (19.9%) · 68º 52 (19.9%) · 69º 25 (19.9%) · 70º 23 (19.8%) · 71º 77 (19.7%) · 72º 41 (19.6%) · 73º 44 (19.6%) · 74º 42 (19.6%) · 75º 14 (19.6%) · 76º 88 (19.5%) · 77º 97 (19.5%) · 78º 98 (19.2%) · 79º 71 (19.2%) · 80º 64 (19.1%) · 81º 53 (19.1%) · 82º 73 (19.1%) · 83º 87 (19.0%) · 84º 24 (19.0%) · 85º 60 (19.0%) · 86º 34 (19.0%) · 87º 54 (18.9%) · 88º 93 (18.8%) · 89º 94 (18.6%) · 90º 57 (18.5%) · 91º 95 (18.5%) · 92º 76 (18.4%) · 93º 96 (17.8%) · 94º 55 (17.8%) · 95º 31 (17.4%) · 96º 63 (17.4%) · 97º 33 (17.1%) · 98º 47 (16.5%) · 99º 27 (15.7%) · 100º 100 (6.5%)

## Dia de Sorte (diadesorte)

v=31 · m=7 · aposta simples=7 · 1372 concursos · treino 979 · teste 343 (1030–1372)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top7 por concurso | 1.574 | 1.536 | 1.581 |
| Lift sobre o aleatório (Top7) | 0.9960 | 0.9720 | 1,0000 |
| Sorteados dentro dos 6 excluídos | 1.222 | 1.426 | 1.355 |
| Taxa de exclusão correta | 79.64% | 76.24% | 77.42% |
| AUC | 0.5112 | 0.4882 | 0,5000 |
| Brier | 0.1748 | — | — |

**Conclusão:** Sem ganho preditivo relevante no teste temporal (AUC ≈ 0,5 e lift ≈ 1): o histórico se comporta como sorteio uniforme para estas features. Use como apoio exploratório, não como garantia.

Próximo concurso (1373): fixos sugeridos (top 5) **4, 5, 6, 11, 16** · excluídos sugeridos (bottom 5) **8, 12, 20, 22, 28**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.1373 |
| freq10 — Frequência nos últimos 10 concursos | 0.1560 |
| freq30 — Frequência nos últimos 30 concursos | 0.0881 |
| freq100 — Frequência nos últimos 100 concursos | 0.0416 |
| tendencia — Tendência (freq5 − freq30) | 0.0493 |
| atraso — Atraso normalizado (0 = saiu no último) | -0.1020 |
| ultimo — Saiu no último concurso (0/1) | 0.0174 |
| recentes2 — Presença nos últimos 2 concursos | 0.0635 |
| freqGeral — Frequência histórica normalizada | 0.1016 |
| posicao — Posição da dezena no intervalo (0..1) | -0.0281 |
| bias | -1.3329 |

Ranking completo: 1º 04 (26.7%) · 2º 06 (24.9%) · 3º 16 (24.6%) · 4º 05 (24.5%) · 5º 11 (24.2%) · 6º 01 (24.2%) · 7º 10 (24.1%) · 8º 29 (24.1%) · 9º 23 (24.0%) · 10º 09 (23.4%) · 11º 13 (23.0%) · 12º 30 (23.0%) · 13º 25 (23.0%) · 14º 15 (23.0%) · 15º 02 (22.9%) · 16º 24 (22.9%) · 17º 07 (22.4%) · 18º 14 (22.4%) · 19º 17 (22.3%) · 20º 27 (22.2%) · 21º 18 (22.0%) · 22º 19 (21.9%) · 23º 26 (21.8%) · 24º 21 (21.8%) · 25º 31 (21.8%) · 26º 03 (21.7%) · 27º 20 (21.5%) · 28º 08 (21.4%) · 29º 12 (21.4%) · 30º 22 (21.3%) · 31º 28 (21.2%)

## Timemania (timemania)

v=80 · m=7 · aposta simples=10 · 645 concursos · treino 434 · teste 161 (2320–2480)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top10 por concurso | 0.963 | 0.882 | 0.875 |
| Lift sobre o aleatório (Top10) | 1.1003 | 1.0080 | 1,0000 |
| Sorteados dentro dos 16 excluídos | 1.534 | 1.211 | 1.400 |
| Taxa de exclusão correta | 90.41% | 92.43% | 91.25% |
| AUC | 0.4866 | 0.5131 | 0,5000 |
| Brier | 0.0799 | — | — |

**Conclusão:** Ganho pequeno ou misto no teste temporal; o modelo é exploratório e não substitui a garantia matemática do fechamento.

Próximo concurso (2481): fixos sugeridos (top 5) **3, 24, 30, 49, 59** · excluídos sugeridos (bottom 5) **63, 66, 72, 74, 78**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.1012 |
| freq10 — Frequência nos últimos 10 concursos | -0.0134 |
| freq30 — Frequência nos últimos 30 concursos | 0.0050 |
| freq100 — Frequência nos últimos 100 concursos | 0.3129 |
| tendencia — Tendência (freq5 − freq30) | 0.0963 |
| atraso — Atraso normalizado (0 = saiu no último) | -0.2401 |
| ultimo — Saiu no último concurso (0/1) | 0.3950 |
| recentes2 — Presença nos últimos 2 concursos | 0.0368 |
| freqGeral — Frequência histórica normalizada | 0.1373 |
| posicao — Posição da dezena no intervalo (0..1) | -0.2682 |
| bias | -2.2539 |

Ranking completo: 1º 03 (14.4%) · 2º 49 (13.7%) · 3º 24 (13.5%) · 4º 30 (13.4%) · 5º 59 (13.1%) · 6º 67 (12.0%) · 7º 75 (11.7%) · 8º 01 (10.3%) · 9º 08 (10.1%) · 10º 09 (10.0%) · 11º 05 (9.9%) · 12º 14 (9.9%) · 13º 06 (9.7%) · 14º 16 (9.5%) · 15º 20 (9.5%) · 16º 29 (9.4%) · 17º 23 (9.4%) · 18º 07 (9.4%) · 19º 04 (9.3%) · 20º 25 (9.2%) · 21º 02 (9.2%) · 22º 11 (9.2%) · 23º 35 (9.2%) · 24º 13 (9.1%) · 25º 28 (9.1%) · 26º 17 (9.1%) · 27º 21 (9.0%) · 28º 18 (9.0%) · 29º 12 (9.0%) · 30º 15 (9.0%) · 31º 34 (9.0%) · 32º 42 (8.9%) · 33º 19 (8.9%) · 34º 22 (8.8%) · 35º 27 (8.8%) · 36º 39 (8.8%) · 37º 46 (8.6%) · 38º 32 (8.5%) · 39º 31 (8.5%) · 40º 53 (8.4%) · 41º 65 (8.4%) · 42º 33 (8.4%) · 43º 64 (8.3%) · 44º 10 (8.3%) · 45º 62 (8.3%) · 46º 38 (8.3%) · 47º 41 (8.3%) · 48º 44 (8.2%) · 49º 50 (8.2%) · 50º 43 (8.2%) · 51º 47 (8.1%) · 52º 71 (8.1%) · 53º 37 (8.1%) · 54º 51 (8.1%) · 55º 69 (8.0%) · 56º 48 (7.9%) · 57º 45 (7.8%) · 58º 55 (7.8%) · 59º 56 (7.8%) · 60º 57 (7.8%) · 61º 61 (7.8%) · 62º 26 (7.8%) · 63º 68 (7.7%) · 64º 52 (7.7%) · 65º 40 (7.6%) · 66º 70 (7.6%) · 67º 54 (7.5%) · 68º 79 (7.4%) · 69º 36 (7.4%) · 70º 60 (7.3%) · 71º 73 (7.3%) · 72º 80 (7.3%) · 73º 58 (7.2%) · 74º 77 (7.2%) · 75º 76 (7.0%) · 76º 72 (6.9%) · 77º 66 (6.6%) · 78º 74 (6.6%) · 79º 63 (6.5%) · 80º 78 (6.3%)

## Mais Milionária (maismilionaria)

v=50 · m=6 · aposta simples=6 · 415 concursos · treino 271 · teste 103 (313–415)

| Métrica | Perceptron | Freq30 | Aleatório |
|---|---:|---:|---:|
| Acertos no Top6 por concurso | 0.641 | 0.816 | 0.720 |
| Lift sobre o aleatório (Top6) | 0.8900 | 1.1327 | 1,0000 |
| Sorteados dentro dos 10 excluídos | 1.252 | 1.223 | 1.200 |
| Taxa de exclusão correta | 87.48% | 87.77% | 88.00% |
| AUC | 0.5015 | 0.5097 | 0,5000 |
| Brier | 0.1057 | — | — |

**Conclusão:** Ganho pequeno ou misto no teste temporal; o modelo é exploratório e não substitui a garantia matemática do fechamento.

Próximo concurso (416): fixos sugeridos (top 5) **6, 14, 20, 22, 28** · excluídos sugeridos (bottom 5) **7, 30, 31, 38, 46**

| Feature | Peso |
|---|---:|
| freq5 — Frequência nos últimos 5 concursos | 0.0174 |
| freq10 — Frequência nos últimos 10 concursos | 0.3012 |
| freq30 — Frequência nos últimos 30 concursos | 0.0680 |
| freq100 — Frequência nos últimos 100 concursos | 0.7619 |
| tendencia — Tendência (freq5 − freq30) | -0.0507 |
| atraso — Atraso normalizado (0 = saiu no último) | 0.2061 |
| ultimo — Saiu no último concurso (0/1) | 0.1886 |
| recentes2 — Presença nos últimos 2 concursos | -0.2863 |
| freqGeral — Frequência histórica normalizada | 0.1480 |
| posicao — Posição da dezena no intervalo (0..1) | -0.0508 |
| bias | -2.1344 |

Ranking completo: 1º 20 (13.1%) · 2º 14 (12.8%) · 3º 06 (12.8%) · 4º 22 (12.7%) · 5º 28 (12.7%) · 6º 17 (12.7%) · 7º 09 (12.6%) · 8º 03 (12.6%) · 9º 01 (12.6%) · 10º 04 (12.6%) · 11º 42 (12.5%) · 12º 41 (12.5%) · 13º 19 (12.4%) · 14º 26 (12.4%) · 15º 12 (12.4%) · 16º 10 (12.4%) · 17º 29 (12.4%) · 18º 35 (12.4%) · 19º 21 (12.3%) · 20º 25 (12.3%) · 21º 18 (12.3%) · 22º 23 (12.2%) · 23º 15 (12.2%) · 24º 08 (12.2%) · 25º 40 (12.2%) · 26º 49 (12.2%) · 27º 24 (12.1%) · 28º 27 (12.1%) · 29º 16 (12.1%) · 30º 50 (12.0%) · 31º 36 (12.0%) · 32º 05 (12.0%) · 33º 45 (11.9%) · 34º 13 (11.9%) · 35º 32 (11.9%) · 36º 02 (11.8%) · 37º 37 (11.8%) · 38º 47 (11.8%) · 39º 44 (11.8%) · 40º 33 (11.7%) · 41º 11 (11.7%) · 42º 48 (11.6%) · 43º 43 (11.5%) · 44º 34 (11.5%) · 45º 39 (11.5%) · 46º 38 (11.3%) · 47º 07 (10.9%) · 48º 46 (10.7%) · 49º 30 (10.5%) · 50º 31 (10.0%)

## Limitações

- Features são simples e univariadas por dezena; o perceptron é linear (não captura interações entre dezenas).
- Em loterias reguladas por sorteio aleatório sem memória, o esperado é AUC ≈ 0,5 e lift ≈ 1; ganhos pequenos podem ser ruído da amostra de teste.
- O modelo não altera a garantia do fechamento; pode ser usado apenas como sugestão/filtro auxiliar, sempre com validação em holdout e opção de desligar.
