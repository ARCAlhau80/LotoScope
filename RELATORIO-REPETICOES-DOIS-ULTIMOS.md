# Repetições dos dois últimos sorteios — Mega-Sena

Para cada concurso `i` (a partir do 3), compara o sorteio `i` com a **união**
dos sorteios `i-1` e `i-2` e conta quantas dezenas se repetem.

Base: **3.094 concursos** (1..3094), **3.092 alvos** analisados.
Script: `tools/analise_repeticoes_dois_ultimos.py`
CSV completo: `dados/repeticoes_dois_ultimos.csv` (3.092 linhas).

## Distribuição geral

| repetidas dos 2 últimos | frequência | % | esperado hypergeométrico |
|---:|---:|---:|---:|
| 0 | 815 | 26,36% | 26,54% |
| 1 | 1.332 | **43,08%** | 41,49% |
| 2 | 739 | 23,90% | 24,25% |
| 3 | 171 | 5,53% | 6,73% |
| 4 | 33 | 1,07% | 0,93% |
| 5 | 2 | 0,06% | 0,06% |
| 6 | 0 | 0,00% | 0,00% |

**Média observada: 1,1206** dezenas repetidas por sorteio.
**Média esperada: 1,1419** (hypergeométrica, considerando o tamanho da união).
Diferença: −0,0213 ± 0,0162 (t = −1,32). Ou seja, o histórico é compatível com
o aleatório; não há um viés forte de repetição.

## Repetidas de cada sorteio isoladamente

| repetidas | do último (i−1) | do penúltimo (i−2) |
|---:|---:|---:|
| 0 | 51,97% | 52,17% |
| 1 | 38,97% | 37,65% |
| 2 | 8,18% | 9,25% |
| 3 | 0,81% | 0,84% |
| 4 | 0,03% | 0,10% |
| 5 | 0,03% | 0,00% |

A união dos dois últimos tem quase sempre **11 ou 12 dezenas**:

| tamanho da união | concursos | % |
|---:|---:|---:|
| 10 | 253 | 8,18% |
| 11 | 1.205 | 38,97% |
| 12 | 1.607 | 51,97% |

## Exemplos

| concurso | dois anteriores | sorteio | repetidas dos dois | quais |
|---:|---|---|---:|---|
| 3 | 1 e 2 | 10 11 29 30 36 47 | 1 | 30 |
| 4 | 2 e 3 | 01 05 06 27 42 59 | 0 | — |
| 5 | 3 e 4 | 01 02 06 16 19 46 | 2 | 01 06 |
| 6 | 4 e 5 | 07 13 19 22 40 47 | 1 | 19 |
| 7 | 5 e 6 | 03 05 20 21 38 56 | 0 | — |
| 8 | 6 e 7 | 04 17 37 38 47 53 | 2 | 38 47 |
| 100 | 98 e 99 | — | 3 | 14 30 46 |
| 500 | 498 e 499 | — | 0 | — |
| 1000 | 998 e 999 | — | 1 | 58 |
| 1500 | 1498 e 1499 | — | 0 | — |
| 2000 | 1998 e 1999 | — | 1 | 37 |
| 2500 | 2498 e 2499 | — | 0 | — |
| 3000 | 2998 e 2999 | — | 1 | 52 |
| 3092 | 3090 e 3091 | 03 29 30 39 44 51 | 0 | — |
| 3093 | 3091 e 3092 | 09 11 20 32 40 49 | 0 | — |
| 3094 | 3092 e 3093 | 01 09 17 22 28 53 | 1 | 09 |

> O concurso **3262** não está nesta base; o `Resultados_MegaSenaFechado` vai até
> o **3094**. Se houver uma base mais nova, é só rodar o script nela.

## Últimos 1.000 concursos

| repetidas | % |
|---:|---:|
| 0 | 25,5% |
| 1 | 44,5% |
| 2 | 23,5% |
| 3 | 5,2% |
| 4 | 1,3% |

Média: 1,123. O padrão é estável ao longo do histórico.

## Distribuição condicional (para o próximo sorteio)

Se os dois últimos sorteios têm união de 11 dezenas (como 3093 ∪ 3094), o
histórico mostra:

| repetidas | % |
|---:|---:|
| 0 | 28,38% |
| 1 | **42,66%** |
| 2 | 22,07% |
| 3 | 5,81% |
| 4 | 1,00% |
| 5 | 0,08% |

Média: 1,0863. É uma distribuição, não uma previsão: o sorteio seguinte é
independente dos anteriores.

## Conclusão

- O número mais provável de repetidas dos dois últimos é **1** (43,08%).
- Em seguida vêm **0** (26,36%) e **2** (23,90%).
- A média é **1,12**, praticamente igual à esperada por acaso (1,14).
- Não há evidência de viés explorável: repetir ou não repetir dos dois últimos
  é compatível com a hypergeométrica.
