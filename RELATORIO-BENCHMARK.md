# Relatório do benchmark — 3 modalidades

Gerado em 2026-12-28T00:58:06+00:00 · seed 7 · 2000 simulações de nulo

Protocolo: previsão walk-forward (só histórico anterior), acertos médios por concurso, z contra o acaso (hipergeométrico), metades, correção de Holm-Bonferroni e simulação do nulo correlacionado. Nenhum número aqui prova vantagem futura.


## Mega-Sena

Concursos previstos: **2099** (1001 a 3099) · esperado pelo acaso: **0.6** acertos por concurso · ordem de sorteio disponível em 3099 de 3099 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 0.616 | +1.00 | 1.000 | 0.621 | 0.611 | — |
| 2 | `quentes_tudo` | Frequência: quentes e frias | 0.615 | +0.95 | 1.000 | 0.613 | 0.616 | — |
| 3 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 0.614 | +0.89 | 1.000 | 0.646 | 0.581 | — |
| 4 | `nota_de_pares` | Estatística formal | 0.613 | +1.26 | 1.000 | 0.595 | 0.631 | — |
| 5 | `familia_atrasada_raiz` | Atraso | 0.613 | +0.85 | 1.000 | 0.628 | 0.598 | — |
| 6 | `acaso` | Acaso (referência) | 0.601 | +0.05 | 1.000 | 0.603 | 0.599 | — |
| 7 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 0.599 | -0.07 | 1.000 | 0.586 | 0.611 | — |
| 8 | `repetidas` | Ligação com os sorteios anteriores | 0.588 | -0.80 | 1.000 | 0.595 | 0.581 | — |
| 9 | `atrasadas` | Atraso | 0.572 | -1.88 | 0.537 | 0.568 | 0.575 | — |
| 10 | `frias_50` | Frequência: quentes e frias | 0.554 | -3.09 | 0.020 | 0.541 | 0.568 | — |

- Maior z: `nota_de_pares` (z = 1.256). p simulado do melhor entre 10: 0.6417.
- Persistência (topo da 1ª metade na 2ª): acertos 0.601 (z = 0.09, p = 0.9283739882263956).

## Lotofácil

Concursos previstos: **2863** (1001 a 3863) · esperado pelo acaso: **9.0** acertos por concurso · ordem de sorteio disponível em 3863 de 3863 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 9.055 | +2.40 | 0.148 | 9.043 | 9.066 | — |
| 2 | `nota_de_pares` | Estatística formal | 9.053 | +2.62 | 0.087 | 9.040 | 9.066 | — |
| 3 | `familia_atrasada_raiz` | Atraso | 9.047 | +2.07 | 0.305 | 9.050 | 9.045 | — |
| 4 | `acaso` | Acaso (referência) | 9.044 | +1.95 | 0.356 | 9.055 | 9.034 | — |
| 5 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 9.038 | +1.69 | 0.550 | 9.042 | 9.034 | — |
| 6 | `quentes_tudo` | Frequência: quentes e frias | 9.035 | +1.54 | 0.613 | 9.011 | 9.059 | — |
| 7 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 9.029 | +1.29 | 0.785 | 9.011 | 9.047 | — |
| 8 | `repetidas` | Ligação com os sorteios anteriores | 8.985 | -0.64 | 1.000 | 8.980 | 8.991 | — |
| 9 | `frias_50` | Frequência: quentes e frias | 8.984 | -0.68 | 1.000 | 8.995 | 8.973 | — |
| 10 | `atrasadas` | Atraso | 8.984 | -0.70 | 1.000 | 8.964 | 9.004 | — |

- Maior z: `nota_de_pares` (z = 2.622). p simulado do melhor entre 10: 0.0415.
- Persistência (topo da 1ª metade na 2ª): acertos 9.0489 (z = 2.867, p = 0.004140766274022214).

## Dia de Sorte

Concursos previstos: **881** (501 a 1381) · esperado pelo acaso: **1.5806** acertos por concurso · ordem de sorteio disponível em 1381 de 1381 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `familia_atrasada_raiz` | Atraso | 1.658 | +2.32 | 0.205 | 1.661 | 1.655 | — |
| 2 | `frias_50` | Frequência: quentes e frias | 1.653 | +2.19 | 0.259 | 1.577 | 1.728 | — |
| 3 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 1.609 | +0.88 | 1.000 | 1.629 | 1.590 | — |
| 4 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 1.609 | +0.85 | 1.000 | 1.557 | 1.662 | — |
| 5 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 1.594 | +0.40 | 1.000 | 1.625 | 1.562 | — |
| 6 | `atrasadas` | Atraso | 1.594 | +0.39 | 1.000 | 1.564 | 1.624 | — |
| 7 | `quentes_tudo` | Frequência: quentes e frias | 1.588 | +0.22 | 1.000 | 1.573 | 1.603 | — |
| 8 | `nota_de_pares` | Estatística formal | 1.575 | -0.28 | 1.000 | 1.594 | 1.555 | — |
| 9 | `acaso` | Acaso (referência) | 1.565 | -0.47 | 1.000 | 1.541 | 1.590 | — |
| 10 | `repetidas` | Ligação com os sorteios anteriores | 1.535 | -1.42 | 1.000 | 1.568 | 1.501 | — |

- Maior z: `familia_atrasada_raiz` (z = 2.317). p simulado do melhor entre 10: 0.0955.
- Persistência (topo da 1ª metade na 2ª): acertos 1.618 (z = 1.648, p = 0.09930537739964983).

### Mês da Sorte (881 concursos · acaso 8.3%)


| Lugar | Método | Acertos | Taxa | z | p Holm |
|---:|---|---:|---:|---:|---:|
| 1 | `mes_markov_1` | 84 | 9.53% | +1.21 | 1.000 |
| 2 | `mes_acaso` | 79 | 8.97% | +0.66 | 1.000 |
| 3 | `mes_frias_100` | 79 | 8.97% | +0.66 | 1.000 |
| 4 | `mes_quentes_tudo` | 76 | 8.63% | +0.31 | 1.000 |
| 5 | `mes_repetir_o_ultimo` | 74 | 8.40% | +0.07 | 1.000 |

## Quina

Concursos previstos: **6195** (1001 a 7195) · esperado pelo acaso: **0.3125** acertos por concurso · ordem de sorteio disponível em 7195 de 7195 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `acaso` | Acaso (referência) | 0.325 | +1.89 | 0.586 | 0.328 | 0.323 | — |
| 2 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 0.322 | +1.43 | 1.000 | 0.323 | 0.322 | — |
| 3 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 0.321 | +1.22 | 1.000 | 0.330 | 0.312 | — |
| 4 | `quentes_tudo` | Frequência: quentes e frias | 0.320 | +1.18 | 1.000 | 0.321 | 0.320 | — |
| 5 | `familia_atrasada_raiz` | Atraso | 0.317 | +0.63 | 1.000 | 0.311 | 0.323 | — |
| 6 | `nota_de_pares` | Estatística formal | 0.316 | +0.88 | 1.000 | 0.314 | 0.318 | — |
| 7 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 0.313 | +0.07 | 1.000 | 0.307 | 0.319 | — |
| 8 | `repetidas` | Ligação com os sorteios anteriores | 0.310 | -0.34 | 1.000 | 0.310 | 0.310 | — |
| 9 | `atrasadas` | Atraso | 0.306 | -0.97 | 1.000 | 0.302 | 0.310 | — |
| 10 | `frias_50` | Frequência: quentes e frias | 0.301 | -1.76 | 0.704 | 0.301 | 0.300 | — |

- Maior z: `acaso` (z = 1.891). p simulado do melhor entre 10: 0.2409.
- Persistência (topo da 1ª metade na 2ª): acertos 0.3187 (z = 1.338, p = 0.18101639829523672).

## Lotomania

Concursos previstos: **2015** (1001 a 3015) · esperado pelo acaso: **4.0** acertos por concurso · ordem de sorteio disponível em 3015 de 3015 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 4.038 | +1.04 | 1.000 | 4.069 | 4.006 | — |
| 2 | `atrasadas` | Atraso | 4.034 | +0.93 | 1.000 | 4.052 | 4.016 | — |
| 3 | `acaso` | Acaso (referência) | 4.032 | +0.92 | 1.000 | 4.015 | 4.050 | — |
| 4 | `repetidas` | Ligação com os sorteios anteriores | 4.015 | +0.42 | 1.000 | 3.975 | 4.056 | — |
| 5 | `familia_atrasada_raiz` | Atraso | 4.011 | +0.32 | 1.000 | 3.997 | 4.026 | — |
| 6 | `nota_de_pares` | Estatística formal | 4.010 | +0.31 | 1.000 | 4.015 | 4.005 | — |
| 7 | `quentes_tudo` | Frequência: quentes e frias | 4.004 | +0.11 | 1.000 | 3.996 | 4.012 | — |
| 8 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 4.002 | +0.04 | 1.000 | 3.990 | 4.013 | — |
| 9 | `frias_50` | Frequência: quentes e frias | 3.983 | -0.47 | 1.000 | 4.031 | 3.936 | — |
| 10 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 3.983 | -0.47 | 1.000 | 3.975 | 3.991 | — |

- Maior z: `modelo_plackett_luce` (z = 1.036). p simulado do melhor entre 10: 0.7471.
- Persistência (topo da 1ª metade na 2ª): acertos 4.0023 (z = 0.089, p = 0.9294073597722379).

## Dupla Sena

Concursos previstos: **2548** (501 a 3048) · esperado pelo acaso: **0.72** acertos por concurso · ordem de sorteio disponível em 3048 de 3048 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `familia_atrasada_raiz` | Atraso | 0.739 | +1.27 | 1.000 | 0.766 | 0.712 | — |
| 2 | `atrasadas` | Atraso | 0.732 | +0.83 | 1.000 | 0.705 | 0.760 | — |
| 3 | `frias_50` | Frequência: quentes e frias | 0.732 | +0.78 | 1.000 | 0.728 | 0.736 | — |
| 4 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 0.726 | +0.42 | 1.000 | 0.716 | 0.736 | — |
| 5 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 0.725 | +0.29 | 1.000 | 0.721 | 0.728 | — |
| 6 | `repetidas` | Ligação com os sorteios anteriores | 0.720 | -0.01 | 1.000 | 0.717 | 0.722 | — |
| 7 | `nota_de_pares` | Estatística formal | 0.720 | -0.02 | 1.000 | 0.719 | 0.721 | — |
| 8 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 0.719 | -0.04 | 1.000 | 0.718 | 0.721 | — |
| 9 | `quentes_tudo` | Frequência: quentes e frias | 0.717 | -0.17 | 1.000 | 0.716 | 0.719 | — |
| 10 | `acaso` | Acaso (referência) | 0.686 | -2.33 | 0.198 | 0.711 | 0.661 | — |

- Maior z: `familia_atrasada_raiz` (z = 1.266). p simulado do melhor entre 10: 0.6247.
- Persistência (topo da 1ª metade na 2ª): acertos 0.7234 (z = 0.34, p = 0.7336351266739226).

## Timemania

Concursos previstos: **350** (831 a 2485) · esperado pelo acaso: **0.6125** acertos por concurso · ordem de sorteio disponível em 650 de 650 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `repetidas` | Ligação com os sorteios anteriores | 0.657 | +1.17 | 1.000 | 0.634 | 0.680 | — |
| 2 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 0.629 | +0.41 | 1.000 | 0.577 | 0.680 | — |
| 3 | `familia_atrasada_raiz` | Atraso | 0.623 | +0.27 | 1.000 | 0.531 | 0.714 | — |
| 4 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 0.620 | +0.19 | 1.000 | 0.589 | 0.651 | — |
| 5 | `acaso` | Acaso (referência) | 0.603 | -0.26 | 1.000 | 0.611 | 0.594 | — |
| 6 | `nota_de_pares` | Estatística formal | 0.603 | -0.38 | 1.000 | 0.567 | 0.639 | — |
| 7 | `quentes_tudo` | Frequência: quentes e frias | 0.594 | -0.49 | 1.000 | 0.537 | 0.651 | — |
| 8 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 0.586 | -0.71 | 1.000 | 0.520 | 0.651 | — |
| 9 | `atrasadas` | Atraso | 0.580 | -0.87 | 1.000 | 0.594 | 0.566 | — |
| 10 | `frias_50` | Frequência: quentes e frias | 0.531 | -2.25 | 0.247 | 0.520 | 0.543 | — |

- Maior z: `repetidas` (z = 1.167). p simulado do melhor entre 10: 0.6732.
- Persistência (topo da 1ª metade na 2ª): acertos 0.6343 (z = 1.003, p = 0.31566727757091084).

## Mais Milionária

Concursos previstos: **268** (151 a 418) · esperado pelo acaso: **0.72** acertos por concurso · ordem de sorteio disponível em 418 de 418 concursos.


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `acaso` | Acaso (referência) | 0.795 | +1.66 | 0.975 | 0.813 | 0.776 | — |
| 2 | `modelo_plackett_luce` | Modelos que aprendem com o histórico | 0.784 | +1.31 | 1.000 | 0.858 | 0.709 | — |
| 3 | `quentes_tudo` | Frequência: quentes e frias | 0.780 | +1.25 | 1.000 | 0.798 | 0.761 | — |
| 4 | `casos_parecidos_3` | Ligação com os sorteios anteriores | 0.772 | +1.08 | 1.000 | 0.746 | 0.798 | — |
| 5 | `nota_de_pares` | Estatística formal | 0.763 | +1.34 | 1.000 | 0.768 | 0.759 | — |
| 6 | `atrasadas` | Atraso | 0.746 | +0.58 | 1.000 | 0.731 | 0.761 | — |
| 7 | `casos_parecidos_2` | Ligação com os sorteios anteriores | 0.739 | +0.43 | 1.000 | 0.739 | 0.739 | — |
| 8 | `frias_50` | Frequência: quentes e frias | 0.702 | -0.40 | 1.000 | 0.687 | 0.716 | — |
| 9 | `familia_atrasada_raiz` | Atraso | 0.702 | -0.42 | 1.000 | 0.597 | 0.806 | — |
| 10 | `repetidas` | Ligação com os sorteios anteriores | 0.683 | -0.83 | 1.000 | 0.702 | 0.664 | — |

- Maior z: `acaso` (z = 1.657). p simulado do melhor entre 10: 0.3653.
- Persistência (topo da 1ª metade na 2ª): acertos 0.7607 (z = 0.956, p = 0.3390132791516357).

## Super Sete

Concursos previstos: **710** (201 a 910) · esperado pelo acaso: **0.7** acertos por concurso · loteria posicional (colunas independentes de dígitos 0-9).


| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |
|---:|---|---|---:|---:|---:|---:|---:|---|
| 1 | `repetir_ultimo` | Ligação com os anteriores | 0.731 | +1.00 | 0.958 | 0.690 | 0.772 | — |
| 2 | `acaso` | Acaso (referência) | 0.710 | +0.33 | 0.958 | 0.682 | 0.738 | — |
| 3 | `quentes_50` | Frequência | 0.679 | -0.73 | 0.958 | 0.690 | 0.668 | — |
| 4 | `atrasadas` | Atraso | 0.663 | -1.30 | 0.768 | 0.701 | 0.625 | — |
| 5 | `quentes_tudo` | Frequência | 0.646 | -1.86 | 0.314 | 0.606 | 0.687 | — |

- Maior z: `repetir_ultimo` (z = 0.996). p simulado do melhor entre 5: 0.5902.
- Persistência (topo da 1ª metade na 2ª): acertos 0.6986 (z = -0.051, p = 0.9589827026835429).

## Regularidade nas três modalidades

Soma dos z dividida por √3 para os algoritmos em comum.


| Lugar | Método | z megasena | z lotofacil | z diadesorte | z somado |
|---:|---|---:|---:|---:|---:|
| 1 | `familia_atrasada_raiz` | +0.85 | +2.07 | +2.32 | +3.03 |
| 2 | `nota_de_pares` | +1.26 | +2.62 | -0.28 | +2.08 |
| 3 | `casos_parecidos_3` | +0.89 | +1.69 | +0.85 | +1.98 |
| 4 | `casos_parecidos_2` | +1.00 | +1.29 | +0.88 | +1.83 |
| 5 | `modelo_plackett_luce` | -0.07 | +2.40 | +0.40 | +1.57 |
| 6 | `quentes_tudo` | +0.95 | +1.54 | +0.22 | +1.57 |
| 7 | `acaso` | +0.05 | +1.95 | -0.47 | +0.88 |
| 8 | `frias_50` | -3.09 | -0.68 | +2.19 | -0.92 |
| 9 | `atrasadas` | -1.88 | -0.70 | +0.39 | -1.27 |
| 10 | `repetidas` | -0.80 | -0.64 | -1.42 | -1.66 |

p simulado do melhor entre os 10 comuns: **0.013**.


## Leitura

- **Nenhum método supera o acaso após a correção de Holm-Bonferroni** nas três modalidades. É o esperado em sorteios honestos e confirma as auditorias já existentes no LotoScope.
- Em **Lotofácil**, o p simulado do melhor entre 10 foi 0.0415 para `nota_de_pares` (z=2.622); após Holm na modalidade o p fica acima de 5%. Trate como sinal fraco a acompanhar em concursos futuros.
- A regularidade entre as três modalidades teve p simulado 0.013 para `familia_atrasada_raiz`. Como o algoritmo foi destacado depois de ver os placares, isso é uma hipótese a acompanhar nos próximos concursos — não uma prova de vantagem.
- As diferenças de centésimos observadas no placar são compatíveis com ruído de amostragem; o que muda o resultado de verdade está fora da escolha de dezenas: evitar jogos populares, escolher concursos acumulados, espalhar dezenas entre bilhetes e usar fechamento com garantia.

## Notas e limitações

- Os números valem para o histórico disponível; só concursos futuros confirmam qualquer vantagem.
- Plackett–Luce usa a ordem de saída quando Ordem_Sorteio está preenchida; caso contrário cai na frequência longa.
- nota_de_pares e casos_parecidos são versões simplificadas; ver campo observacao de cada método.
- Retorno por real não é calculado porque o banco local não guarda os valores de prêmio por faixa.
- Dupla Sena: avaliado o 1º sorteio (N1..N6) por concurso; o 2º sorteio não entra neste ranking.
- Mais Milionária: avaliadas apenas as 6 dezenas; os 2 trevos não entram neste ranking.
- Super Sete: avaliador posicional próprio (7 colunas de dígitos 0-9; acaso = 0,7 acertos por jogo).
- Quina/Lotomania/Timemania: dezenas e prêmios seguem as regras da Caixa; Timemania ignora o time do coração.

## Fora do escopo do harness

- **federal**: Sem tabela de resultados no banco local (Resultados_Federal ausente).
- **loteca**: Loteria esportiva (1/X/2) com módulo e backtest próprios em dashboard/src/lib/loteca; não usa o harness de dezenas.

## Como reproduzir

```powershell
.venv\Scripts\python -m tools.benchmark.run --simulacoes 2000
```
