# Hipótese 80/20 — 6 concursos anteriores

**Hipótese:** 80% das dezenas sorteadas em um concurso saíram nos **6 concursos
anteriores**, e os 20% restantes vieram das dezenas que **não saíram** nesses 6.

**Método:** para cada concurso `i` (a partir do 7), calcula a união das dezenas
dos 6 concursos `i-6..i-1` e conta quantas das 6 dezenas do sorteio `i` estão
nessa união. Base: `Resultados_MegaSenaFechado`, **3.094 concursos**,
**3.088 alvos**.

Script: `analise_janela_megasena.py` (seção 1, linha `N=6`).

## Resultado

| dezenas do alvo que estavam nos 6 anteriores | frequência | % | % do jogo |
|---:|---:|---:|---:|
| 0 | 55 | 1,78% | 0% |
| 1 | 341 | 11,04% | 16,7% |
| 2 | 844 | 27,33% | 33,3% |
| **3** | **961** | **31,12%** | **50,0%** |
| 4 | 655 | 21,21% | 66,7% |
| 5 | 207 | 6,70% | 83,3% |
| 6 | 25 | 0,81% | 100% |

- **Média observada: 2,8229 dezenas = 47,05%** do jogo.
- **Média esperada: 2,8157 = 46,93%** (hypergeométrica, dado o tamanho da união).
- A diferença é **+0,0072 dezena** (z = +0,34; `p(chi2) = 0,889`): o histórico é
  indistinguível do aleatório.

Ou seja, o split real é aproximadamente **47% dos 6 anteriores / 53% dos não
sorteados**, e **não 80/20**.

## Casos de “80% ou mais”

- 5 ou 6 dezenas dos 6 anteriores (≥ 83,3%): **232 concursos = 7,51%**.
- 4, 5 ou 6 dezenas (≥ 66,7%): **887 concursos = 28,72%**.
- Exatamente 3 dezenas (50%): **961 concursos = 31,12%** (o caso mais comum).

## Por que 80% é impossível com 6 sorteios

A união de 6 sorteios tem no máximo **36 dezenas** (6 × 6), ou **60%** do
universo de 60. No histórico, a união fica entre 22 e 34 dezenas, com média
**~28,2** (47%).

Para 80% em média, a união precisaria ter **~48 dezenas**, o que exigiria pelo
menos 8 sorteios sem repetição — e, mesmo assim, com as repetições naturais,
seria bem mais.

Distribuição do tamanho da união dos 6 anteriores:

| união | concursos | % |
|---:|---:|---:|
| 22 | 5 | 0,16% |
| 23 | 24 | 0,78% |
| 24 | 67 | 2,17% |
| 25 | 173 | 5,60% |
| 26 | 320 | 10,36% |
| 27 | 489 | 15,84% |
| 28 | 641 | 20,76% |
| 29 | 621 | 20,11% |
| 30 | 450 | 14,57% |
| 31 | 197 | 6,38% |
| 32 | 70 | 2,27% |
| 33 | 26 | 0,84% |
| 34 | 5 | 0,16% |

## E com 8 concursos? E com 16?

O raciocínio “8 × 6 = 48 dezenas = 80% de 60” ignora a **sobreposição** entre os
sorteios. Em 8 concursos há 48 posições, mas a **união distinta** fica em ~34
dezenas (57%), não 48.

| N (concursos anteriores) | união média | média de acertos no alvo | % do jogo | P(5+) | P(4+) |
|---:|---:|---:|---:|---:|---:|
| 6 | 28,16 | 2,8229 | 47,05% | 7,51% | 28,72% |
| **8** | **34,17** | **3,4449** | **57,42%** | **18,99%** | **48,90%** |
| 10 | 39,03 | 3,9358 | 65,60% | 32,72% | 66,05% |
| 12 | 42,95 | 4,3241 | 72,07% | 46,76% | 78,65% |
| 15 | 47,50 | 4,7743 | 79,57% | 64,18% | 90,35% |
| **16** | **48,72** | **4,8931** | **81,55%** | **69,30%** | **92,66%** |
| 20 | 52,55 | 5,2690 | 87,82% | 84,65% | 97,50% |

- Com **8** anteriores, o alvo tem em média **3,44 de 6 = 57,4%** vindos da
  união — não 80%.
- O primeiro N em que a média chega a **80%** é **N=16** (81,55%). Com **15** fica
  em 79,57%.
- Isso não é um padrão preditivo: é só o tamanho da união. Se a janela cobre
  ~48 de 60 dezenas (80%), o sorteio aleatório tem ~4,8 de 6 (80%) dentro dela.
  O complemento (~12 dezenas) contribui com ~1,2 (20%).

Distribuição com N=8 (3.086 alvos):

| dezenas do alvo na união | frequência | % |
|---:|---:|---:|
| 0 | 12 | 0,39% |
| 1 | 142 | 4,60% |
| 2 | 501 | 16,23% |
| 3 | 922 | 29,88% |
| 4 | 923 | 29,91% |
| 5 | 487 | 15,78% |
| 6 | 99 | 3,21% |

Distribuição com N=16 (3.078 alvos):

| dezenas do alvo na união | frequência | % |
|---:|---:|---:|
| 0 | 0 | 0,00% |
| 1 | 1 | 0,03% |
| 2 | 19 | 0,62% |
| 3 | 206 | 6,69% |
| 4 | 719 | 23,36% |
| 5 | 1.270 | 41,26% |
| 6 | 863 | 28,04% |

## Conclusão

A hipótese **não se confirma** com 8 concursos; o split é ~57/43, não 80/20.
Para chegar a ~80/20 é preciso uma janela de **~16 concursos** — e, mesmo assim,
o split é apenas a proporção de dezenas cobertas pela janela, não uma vantagem
preditiva.

Com 6 concursos anteriores:

- o mais comum é **3 dezenas** do alvo virem da união (31,12%);
- a média é **2,82 de 6 (47%)**, praticamente a esperada por acaso;
- **53%** das dezenas do próximo sorteio vêm do complemento (não sorteadas nos
  6 anteriores), não 20%;
- apenas **7,51%** dos concursos têm 5 ou 6 dezenas vindas dos 6 anteriores.

Não há, nesse recorte, um viés que permita dizer que “80% vêm dos 6 anteriores”.
