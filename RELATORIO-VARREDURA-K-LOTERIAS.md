# Relatório — varredura de `k` (apostas com mais dezenas) em todas as loterias

Gerado em 2026-12-15 · seed 7 · API `http://localhost:3003`

## Metodologia

- Para cada loteria com fechamento, varreu-se **k da aposta simples até o máximo jogável** (opções oficiais de dezenas), mantendo `t` padrão da configuração, mesma seed e universo reduzido por exclusões condicionais (para tornar o cálculo viável no request).
- **Bilhetes** = `totalApostas` (cada aposta de `k` dezenas). **Jogos simples equivalentes** = bilhetes × `C(k, base)`. **Custo total** = jogos simples × preço da aposta simples.
- **P(≥h)** = probabilidade de pelo menos um bilhete acertar ≥ h dezenas no universo reduzido (não é a probabilidade do universo cheio; serve para comparar k na mesma condição).
- `+Milionária`: varredura com `trevosAlvo=0` (1 par de trevos por bloco, fator 1×); no default `s=1` os bilhetes e custos são multiplicados por 3.
- **Loteca** e **Super Sete** não têm fechamento no sistema (não entram). **Lotomania** e **Timemania** têm k único na Caixa (50 e 10), sem curva de k.
- **Referência do caso citado pelo usuário** (Mega-Sena, 31 exclusões → v=29, t=4, seed 7): k=6 → 361 bilhetes (R$ 2.166,00; LB 167); k=7 → 161 bilhetes (R$ 6.762,00; LB 72); k=8 → 186 bilhetes (R$ 31.248,00; LB 30; ~29 s; o teste do usuário citou 188). A varredura completa da Mega-Sena abaixo usa v=20 para conseguir todos os k de 6 a 20 em tempo viável.

## Lotofácil

Cenário: **universo cheio v=25, 0 exclusões** · v'=25 dezenas · m=15 sorteadas · t=11 · base k=15 · prêmio simples R$ 3,50

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥11) | P(≥12) | P(≥13) | P(≥14) | P(≥15) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 15 | 53 | 3,50 | 53 | 185,50 | 11 | 4.82 | 11 | 0.17s | L(25,15,15,11) | 100% | 68.54% | 7.66% | 0.260% | 0.003% |
| 16 | 28 | 56,00 | 448 | 1.568,00 | 5 | 5.6 | 11 | 0.07s | L(25,16,15,11) | 100% | 84.77% | 17.44% | 0.949% | 0.011% |
| 17 | 10 | 476,00 | 1360 | 4.760,00 | 3 | 3.33 | 11 | 0.07s | L(25,17,15,11) | 100% | 80.93% | 20.54% | 1.72% | 0.040% |
| 18 | 4 | 2.856,00 | 3264 | 11.424,00 | 2 | 2 | 11 | 0.16s | L(25,18,15,11) | 100% | 79.59% | 24.11% | 2.76% | 0.103% |
| 19 | 4 | 13.566,00 | 15504 | 54.264,00 | 2 | 2 | 11 | 0.14s | L(25,19,15,11) | 100% | 97.50% | 52.10% | 8.94% | 0.474% |
| 20 | 4 | 54.264,00 | 62016 | 217.056,00 | 4 | 1 | 11 | 0.24s | L(25,20,15,11) | 100% | 99.71% | 79.86% | 23.86% | 1.86% |

- **Menor custo total:** k=15 (185,50; 53 jogos simples).
- **Menos bilhetes:** k=18 (4 bilhetes; 11.424,00; 3264 jogos simples).
- Bilhetes por k: 15:53 → 16:28 → 17:10 → 18:4 → 19:4 → 20:4.

## Mega-Sena

Cenário: **v=20, 40 exclusões** · v'=20 dezenas · m=6 sorteadas · t=4 · base k=6 · prêmio simples R$ 6,00

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥4) | P(≥5) | P(≥6) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 6 | 66 | 6,00 | 66 | 396,00 | 34 | 1.94 | 4 | 0.01s | L(20,6,6,4) | 100% | 13.61% | 0.170% |
| 7 | 37 | 42,00 | 259 | 1.554,00 | 15 | 2.47 | 4 | 0.00s | L(20,7,6,4) | 100% | 25.90% | 0.668% |
| 8 | 28 | 168,00 | 784 | 4.704,00 | 8 | 3.5 | 4 | 0.00s | L(20,8,6,4) | 100% | 43.97% | 2.02% |
| 9 | 11 | 504,00 | 924 | 5.544,00 | 7 | 1.57 | 4 | 0.00s | L(20,9,6,4) | 100% | 34.95% | 2.28% |
| 10 | 6 | 1.260,00 | 1260 | 7.560,00 | 6 | 1 | 4 | 0.00s | L(20,10,6,4) | 100% | 38.08% | 3.25% |
| 11 | 5 | 2.772,00 | 2310 | 13.860,00 | 5 | 1 | 4 | 0.00s | L(20,11,6,4) | 100% | 50.62% | 5.86% |
| 12 | 4 | 5.544,00 | 3696 | 22.176,00 | 4 | 1 | 4 | 0.00s | L(20,12,6,4) | 100% | 63.38% | 9.43% |
| 13 | 3 | 10.296,00 | 5148 | 30.888,00 | 2 | 1.5 | 4 | 0.20s | L(20,13,6,4) | 100% | 74.81% | 13.26% |
| 14 | 3 | 18.018,00 | 9009 | 54.054,00 | 2 | 1.5 | 4 | 0.17s | L(20,14,6,4) | 100% | 85.07% | 22.56% |
| 15 | 3 | 30.030,00 | 15015 | 90.090,00 | 2 | 1.5 | 4 | 0.15s | L(20,15,6,4) | 100% | 92.76% | 35.29% |
| 16 | 3 | 48.048,00 | 24024 | 144.144,00 | 2 | 1.5 | 4 | 0.12s | L(20,16,6,4) | 100% | 98.24% | 53.00% |
| 17 | 3 | 74.256,00 | 37128 | 222.768,00 | 2 | 1.5 | 4 | 0.11s | L(20,17,6,4) | 100% | 99.93% | 73.74% |
| 18 | 1 | 111.384,00 | 18564 | 111.384,00 | 1 | 1 | 4 | 0.00s | trivial_1_aposta | 100% | 92.11% | 47.89% |
| 19 | 1 | 162.792,00 | 27132 | 162.792,00 | 1 | 1 | 4 | 0.00s | trivial_1_aposta | 100% | 100% | 70.00% |
| 20 | 1 | 232.560,00 | 38760 | 232.560,00 | 1 | 1 | 4 | 0.00s | trivial_1_aposta | 100% | 100% | 100% |

- **Menor custo total:** k=6 (396,00; 66 jogos simples).
- **Menos bilhetes:** k=18 (1 bilhetes; 111.384,00; 18564 jogos simples).
- Bilhetes por k: 6:66 → 7:37 → 8:28 → 9:11 → 10:6 → 11:5 → 12:4 → 13:3 → 14:3 → 15:3 → 16:3 → 17:3 → 18:1 → 19:1 → 20:1.

## Quina

Cenário: **v=25, 55 exclusões** · v'=25 dezenas · m=5 sorteadas · t=3 · base k=5 · prêmio simples R$ 3,00

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥2) | P(≥3) | P(≥4) | P(≥5) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 5 | 119 | 3,00 | 119 | 357,00 | 27 | 4.41 | 3 | 2.71s | L(25,5,5,3) | 100% | 100% | 21.13% | 0.224% |
| 6 | 59 | 18,00 | 354 | 1.062,00 | 15 | 3.93 | 3 | 1.61s | L(25,6,5,3) | 100% | 100% | 29.78% | 0.666% |
| 7 | 39 | 63,00 | 819 | 2.457,00 | 9 | 4.33 | 3 | 1.12s | L(25,7,5,3) | 100% | 100% | 41.12% | 1.54% |
| 8 | 26 | 168,00 | 1456 | 4.368,00 | 6 | 4.33 | 3 | 0.84s | L(25,8,5,3) | 100% | 100% | 50.19% | 2.73% |
| 9 | 19 | 378,00 | 2394 | 7.182,00 | 5 | 3.8 | 3 | 0.66s | L(25,9,5,3) | 100% | 100% | 58.19% | 4.47% |
| 10 | 12 | 756,00 | 3024 | 9.072,00 | 4 | 3 | 3 | 0.53s | L(25,10,5,3) | 100% | 100% | 60.93% | 5.66% |
| 11 | 8 | 1.386,00 | 3696 | 11.088,00 | 3 | 2.67 | 3 | 0.41s | L(25,11,5,3) | 100% | 100% | 60.08% | 6.88% |
| 12 | 5 | 2.376,00 | 3960 | 11.880,00 | 3 | 1.67 | 3 | 0.37s | L(25,12,5,3) | 100% | 100% | 57.20% | 7.36% |
| 13 | 4 | 3.861,00 | 5148 | 15.444,00 | 2 | 2 | 3 | 0.33s | L(25,13,5,3) | 100% | 100% | 65.67% | 9.67% |
| 14 | 4 | 6.006,00 | 8008 | 24.024,00 | 2 | 2 | 3 | 0.28s | L(25,14,5,3) | 100% | 100% | 73.34% | 14.12% |
| 15 | 4 | 9.009,00 | 12012 | 36.036,00 | 2 | 2 | 3 | 0.27s | L(25,15,5,3) | 100% | 100% | 84.95% | 21.34% |

- **Menor custo total:** k=5 (357,00; 119 jogos simples).
- **Menos bilhetes:** k=13 (4 bilhetes; 15.444,00; 5148 jogos simples).
- Bilhetes por k: 5:119 → 6:59 → 7:39 → 8:26 → 9:19 → 10:12 → 11:8 → 12:5 → 13:4 → 14:4 → 15:4.

## Dupla Sena

Cenário: **v=20, 30 exclusões** · v'=20 dezenas · m=6 sorteadas · t=4 · base k=6 · prêmio simples R$ 3,00

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥3) | P(≥4) | P(≥5) | P(≥6) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 6 | 113 | 3,00 | 113 | 339,00 | 27 | 4.19 | 4 | 2.00s | L(20,6,6,4) | 100% | 100% | 23.17% | 0.292% |
| 7 | 52 | 21,00 | 364 | 1.092,00 | 13 | 4 | 4 | 1.14s | L(20,7,6,4) | 100% | 100% | 33.78% | 0.939% |
| 8 | 30 | 84,00 | 840 | 2.520,00 | 8 | 3.75 | 4 | 0.73s | L(20,8,6,4) | 100% | 100% | 46.67% | 2.17% |
| 9 | 19 | 252,00 | 1596 | 4.788,00 | 5 | 3.8 | 4 | 0.52s | L(20,9,6,4) | 100% | 100% | 56.62% | 4.10% |
| 10 | 11 | 630,00 | 2310 | 6.930,00 | 4 | 2.75 | 4 | 0.37s | L(20,10,6,4) | 100% | 100% | 60.00% | 5.90% |
| 11 | 6 | 1.386,00 | 2772 | 8.316,00 | 3 | 2 | 4 | 0.29s | L(20,11,6,4) | 100% | 100% | 58.18% | 7.07% |
| 12 | 4 | 2.772,00 | 3696 | 11.088,00 | 2 | 2 | 4 | 0.23s | L(20,12,6,4) | 100% | 100% | 63.82% | 9.43% |
| 13 | 3 | 5.148,00 | 5148 | 15.444,00 | 2 | 1.5 | 4 | 0.19s | L(20,13,6,4) | 100% | 100% | 74.81% | 13.26% |
| 14 | 3 | 9.009,00 | 9009 | 27.027,00 | 2 | 1.5 | 4 | 0.18s | L(20,14,6,4) | 100% | 100% | 85.07% | 22.56% |
| 15 | 3 | 15.015,00 | 15015 | 45.045,00 | 2 | 1.5 | 4 | 0.14s | L(20,15,6,4) | 100% | 100% | 92.76% | 35.29% |

- **Menor custo total:** k=6 (339,00; 113 jogos simples).
- **Menos bilhetes:** k=13 (3 bilhetes; 15.444,00; 5148 jogos simples).
- Bilhetes por k: 6:113 → 7:52 → 8:30 → 9:19 → 10:11 → 11:6 → 12:4 → 13:3 → 14:3 → 15:3.

## Dia de Sorte

Cenário: **v=20, 11 exclusões** · v'=20 dezenas · m=7 sorteadas · t=5 · base k=7 · prêmio simples R$ 2,50

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥4) | P(≥5) | P(≥6) | P(≥7) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 7 | 219 | 2,50 | 219 | 547,50 | 45 | 4.87 | 5 | 6.56s | L(20,7,7,5) | 100% | 100% | 23.98% | 0.283% |
| 8 | 90 | 20,00 | 720 | 1.800,00 | 20 | 4.5 | 5 | 3.08s | L(20,8,7,5) | 100% | 100% | 35.24% | 0.929% |
| 9 | 43 | 90,00 | 1548 | 3.870,00 | 10 | 4.3 | 5 | 1.81s | L(20,9,7,5) | 100% | 100% | 45.33% | 1.99% |
| 10 | 25 | 300,00 | 3000 | 7.500,00 | 6 | 4.17 | 5 | 1.19s | L(20,10,7,5) | 100% | 100% | 57.05% | 3.85% |
| 11 | 16 | 825,00 | 5280 | 13.200,00 | 4 | 4 | 5 | 0.82s | L(20,11,7,5) | 100% | 100% | 67.11% | 6.73% |
| 12 | 7 | 1.980,00 | 5544 | 13.860,00 | 3 | 2.33 | 5 | 0.59s | L(20,12,7,5) | 100% | 100% | 58.99% | 7.02% |
| 13 | 3 | 4.290,00 | 5148 | 12.870,00 | 2 | 1.5 | 5 | 0.45s | L(20,13,7,5) | 100% | 100% | 51.24% | 6.64% |
| 14 | 3 | 8.580,00 | 10296 | 25.740,00 | 2 | 1.5 | 5 | 0.38s | L(20,14,7,5) | 100% | 100% | 71.62% | 13.21% |
| 15 | 3 | 16.087,50 | 19305 | 48.262,50 | 2 | 1.5 | 5 | 0.34s | L(20,15,7,5) | 100% | 100% | 86.48% | 24.17% |

- **Menor custo total:** k=7 (547,50; 219 jogos simples).
- **Menos bilhetes:** k=13 (3 bilhetes; 12.870,00; 5148 jogos simples).
- Bilhetes por k: 7:219 → 8:90 → 9:43 → 10:25 → 11:16 → 12:7 → 13:3 → 14:3 → 15:3.

## Mais Milionária

Cenário: **v=20, 30 exclusões, trevos s=0 (1 par/bloco)** · v'=20 dezenas · m=6 sorteadas · t=3 · base k=6 · prêmio simples R$ 6,00

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥2) | P(≥3) | P(≥4) | P(≥5) | P(≥6) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 6 | 19 | 6,00 | 19 | 114,00 | 5 | 3.8 | 3 | 0.48s | L(20,6,6,3) | 100% | 100% | 56.08% | 4.14% | 0.049% |
| 7 | 8 | 42,00 | 56 | 336,00 | 3 | 2.67 | 3 | 0.33s | L(20,7,6,3) | 100% | 100% | 52.30% | 5.78% | 0.144% |
| 8 | 5 | 168,00 | 140 | 840,00 | 3 | 1.67 | 3 | 0.26s | L(20,8,6,3) | 100% | 100% | 57.01% | 8.83% | 0.361% |
| 9 | 4 | 504,00 | 336 | 2.016,00 | 2 | 2 | 3 | 0.23s | L(20,9,6,3) | 100% | 100% | 66.35% | 14.11% | 0.864% |
| 10 | 4 | 1.260,00 | 840 | 5.040,00 | 2 | 2 | 3 | 0.19s | L(20,10,6,3) | 100% | 100% | 83.81% | 24.60% | 2.09% |
| 11 | 2 | 2.772,00 | 924 | 5.544,00 | 2 | 1 | 3 | 0.18s | L(20,11,6,3) | 100% | 100% | 77.75% | 23.84% | 2.38% |
| 12 | 2 | 5.544,00 | 1848 | 11.088,00 | 2 | 1 | 3 | 0.14s | L(20,12,6,3) | 100% | 100% | 87.36% | 36.79% | 4.77% |

- **Menor custo total:** k=6 (114,00; 19 jogos simples).
- **Menos bilhetes:** k=11 (2 bilhetes; 5.544,00; 924 jogos simples).
- Bilhetes por k: 6:19 → 7:8 → 8:5 → 9:4 → 10:4 → 11:2 → 12:2.

## Timemania

Cenário: **v=20, 60 exclusões (k único=10)** · v'=20 dezenas · m=7 sorteadas · t=3 · base k=10 · prêmio simples R$ 3,50

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥3) | P(≥4) | P(≥5) | P(≥6) | P(≥7) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 10 | 2 | 3,50 | 2 | 7,00 | 2 | 1 | 3 | 0.30s | L(20,10,7,3) | 100% | 85.84% | 34.98% | 5.73% | 0.310% |

- **Menor custo total:** k=10 (7,00; 2 jogos simples).
- **Menos bilhetes:** k=10 (2 bilhetes; 7,00; 2 jogos simples).
- Bilhetes por k: 10:2.

## Lotomania

Cenário: **v=50, 50 exclusões (k único=50)** · v'=50 dezenas · m=20 sorteadas · t=15 · base k=50 · prêmio simples R$ 3,00

| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | P(≥15) | P(≥16) | P(≥17) | P(≥18) | P(≥19) | P(≥20) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|
| 50 | 1 | 3,00 | 1 | 3,00 | 1 | 1 | 15 | 0.00s | trivial_1_aposta | 100% | 100% | 100% | 100% | 100% | 100% |

- **Menor custo total:** k=50 (3,00; 1 jogos simples).
- **Menos bilhetes:** k=50 (1 bilhetes; 3,00; 1 jogos simples).
- Bilhetes por k: 50:1.

## Leitura geral / oportunidades

- Em geral **o custo total cresce com k** mesmo quando o número de bilhetes cai, porque o preço de um bilhete cresce como `C(k, base)`. A escolha de `k>base` precisa ser comparada em **jogos simples equivalentes/custo**, não só em quantidade de bilhetes.
- Onde o custo aumenta mas os bilhetes caem, `k>base` pode fazer sentido para quem quer **menos bilhetes para conferir/apostar** ou maior probabilidade por bilhete — decisão de produto, não de cobertura mínima.
- Os pontos de aumento de bilhetes ao subir k (ex.: Mega-Sena `v=29`, k=7→8: 161→186/188) indicam folga do heurístico/seed e baixo aproveitamento do LB; candidatos naturais a busca local/LNS/CP-SAT e a registro offline.
- Próximo passo sugerido: usar estes dados para definir a métrica oficial (custo total vs nº de bilhetes vs redundância de prêmios máximos) e então prototipar o otimizador multiobjetivo.
