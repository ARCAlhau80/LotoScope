# Bola 10 — verificação por modalidade

Contagem em concursos (cada concurso conta 1 se a dezena saiu). Esperado = concursos × m/v; z binomial; p bicaudal.

| Modalidade | Escopo | Concursos | Observado | Esperado | Taxa | z | p |
|---|---|---:|---:|---:|---:|---:|---:|
| Mega-Sena | todo_historico | 3099 | 365 | 309.9 | 11.78% | +3.30 | 0.0010 |
| Mega-Sena | desde_2010 | 1959 | 251 | 195.9 | 12.81% | +4.15 | 0.0000 |
| Lotofácil | todo_historico | 3863 | 2397 | 2317.8 | 62.05% | +2.60 | 0.0093 |
| Lotofácil | desde_2010 | 3371 | 2118 | 2022.6 | 62.83% | +3.35 | 0.0008 |
| Dia de Sorte | todo_historico | 1381 | 344 | 311.84 | 24.91% | +2.07 | 0.0385 |
| Dia de Sorte | desde_2010 | 1381 | 344 | 311.84 | 24.91% | +2.07 | 0.0385 |
| Quina | todo_historico | 7195 | 463 | 449.69 | 6.44% | +0.65 | 0.5167 |
| Quina | desde_2010 | 5010 | 321 | 313.12 | 6.41% | +0.46 | 0.6458 |
| Lotomania | todo_historico | 3015 | 595 | 603.0 | 19.73% | -0.36 | 0.7157 |
| Lotomania | desde_2010 | 2018 | 411 | 403.6 | 20.37% | +0.41 | 0.6805 |
| Dupla Sena | todo_historico | 3048 | 388 | 365.76 | 12.73% | +1.24 | 0.2151 |
| Dupla Sena | desde_2010 | 109 | 22 | 13.08 | 20.18% | +2.63 | 0.0086 |
| Timemania | todo_historico | 650 | 59 | 56.87 | 9.08% | +0.29 | 0.7680 |
| Timemania | desde_2010 | 554 | 53 | 48.47 | 9.57% | +0.68 | 0.4963 |
| Mais Milionária | todo_historico | 418 | 57 | 50.16 | 13.64% | +1.03 | 0.3032 |
| Mais Milionária | desde_2010 | 418 | 57 | 50.16 | 13.64% | +1.03 | 0.3032 |

> Sinal de z alto (aprox. +4) só teria valor prático se confirmado em concursos futuros; o ganho esperado é de centésimos de acerto por jogo. Regra pré-escrita: comparar z observado com o que a sorte produz entre muitas modalidades.
