# BRIEF — Redução de apostas no fechamento (Lotofácil, 5 fixos)

> Documento autocontido. Foi escrito para ser entregue a um modelo caro **sem**
> acesso ao repositório e **sem** ferramentas. Tudo que ele precisa está aqui.
> Se você é o modelo: responda apenas a seção 7, em ≤ 800 palavras, sem pedir
> arquivos e sem escrever código além de pseudocódigo.

---

## 1. Contexto

Lotofácil: 25 dezenas, sorteio de 15. Uma aposta custa R$ 3,50 e marca 15 dezenas.

O sistema do usuário gera **fechamentos** (covering designs / wheeling): um
conjunto de apostas construído para garantir um piso de acertos.

Configuração ótima declarada pelo usuário: **5 dezenas fixas** (presentes em
todas as apostas) + as outras 10 dezenas de cada aposta escolhidas entre as 20
restantes. Total por aposta: 5 + 10 = 15.

## 2. O que o sistema faz hoje

Com `f` fixos, o fechamento é construído sobre o universo restante com
`k' = k − f = 10`, e a garantia é **condicional**: `tEfetivo = t − f`.

Para "11 acertos se os 5 fixos saírem", resolve-se `t' = 6` e o sistema busca
um **covering design C(20, 10, 6)** no catálogo La Jolla / Zenodo:

| Alvo (se os 5 fixos saírem) | t' | Cover atual C(20,10,t') | Custo |
|---|---|---|---|
| 11 acertos | 6 | **343 apostas** | R$ 1.200,50 |
| 12 acertos | 7 | **1 249 apostas** | R$ 4.371,50 |
| 13 acertos | 8 | **4 502 apostas** | R$ 15.757,00 |

## 3. A observação central

O covering design é **mais forte do que o problema exige**.

- `C(20,10,6)` exige que **todo** 6-subconjunto das 20 dezenas esteja contido
  em alguma aposta. São C(20,6) = 38 760 exigências.
- O que o problema realmente precisa: para todo 10-subconjunto `D` (as dezenas
  sorteadas que caíram nas 20), existir uma aposta `B` com `|B ∩ D| ≥ 6`.
  São apenas C(20,10) = 184 756 alvos, e cada alvo é satisfeito por **muitos**
  blocos, não por um específico.

Isso é a definição de **lotto design** `L(v, k, m, t)` com `m = 10` (m = tamanho
do subconjunto sorteado), não de covering design (onde `m = t`).

Como `m = 10 > t = 6`, o lotto design é muito mais fraco → muito menos blocos.

## 4. Resultado medido

Busca gulosa multi-restart (30 restarts, pool de ~3 000 candidatos, poda de
redundantes), sobre os 184 756 10-subconjuntos:

| t' | Cover atual | Lotto design | Redução | Custo lotto | Apostas |
|---|---|---|---|---|---|
| 6 | 343 | **11** | **31×** | R$ 38,50 | 11 |
| 7 | 1 249 | **51** | **24×** | R$ 178,50 | 51 |
| 8 | 4 502 | ~435 (guloso sem poda; preliminar) | ~10× | — | ~435 |

Verificação independente (força bruta pura, sem numpy, sobre todos os 184 756
subconjuntos):

```
t=6 blocos=11 subconjuntos=184756 falhas=0 pior_caso=6
t=7 blocos=51 subconjuntos=184756 falhas=0 pior_caso=7
```

Ou seja: **piso idêntico de 11 acertos com 11 apostas em vez de 343.**

Os 11 blocos (dezenas 1..20 = universo restante após os 5 fixos):

```
[1,2,3,5,6,8,9,10,12,13]   [4,6,7,11,14,15,16,17,18,19]
[1,3,4,7,8,10,11,12,14,20] [2,3,5,9,13,16,17,18,19,20]
[1,2,5,8,9,10,13,15,19,20] [5,6,9,12,13,15,16,17,18,20]
[2,4,7,11,12,14,15,16,17,19] [1,2,4,5,8,9,10,13,14,18]
[1,2,3,6,7,8,10,11,19,20]  [1,3,7,8,10,11,15,17,18,19]
[1,2,3,4,8,9,10,13,14,15]
```

## 5. Limite inferior conhecido

Contagem simples: um bloco `B` de tamanho 10 satisfaz
`Σ_{i=6..10} C(10,i)·C(10,10−i) = 60 626` dos 184 756 alvos.
Logo `⌈184 756 / 60 626⌉ = 4` blocos é o piso teórico (ignorando sobreposição).

O greedy encontrou 11. Entre 4 e 11 há espaço — mas sobreposição entre blocos
torna 4 quase certamente impossível.

## 6. Ressalvas honestas

1. **A garantia é condicional.** Ela só vale nos sorteios em que as 5 dezenas
   fixas saem todas. Probabilidade: C(20,10)/C(25,15) = 184 756/3 268 760 =
   **5,65%** (~1 em 18 sorteios). Fora disso não há piso nenhum.
2. **Piso ≠ média.** O covering de 343 blocos é muito mais denso e distribui
   mais prêmios secundários (12/13 pontos) na média. O lotto design de 11
   blocos garante o mesmo piso, mas com média pior *por rodada*. A vantagem
   aparece **por real gasto**: 31× menos custo permite 31× mais diversificação.
3. Os números de t'=8 ainda não têm poda nem verificação independente.
4. Nenhum backtest histórico foi rodado nesta análise — só a garantia
   combinatória foi provada.

## 7. Perguntas para o modelo

Responda só isto:

1. A redução de C(20,10,6) para L(20,10,10,6) preserva o piso de 11 acertos
   sob a condição de que os 5 fixos saiam? Onde o raciocínio pode estar errado?
2. 11 blocos é razoável, ou deveria ser possível chegar a 6–8 com busca local
   (simulated annealing / LNS)? Qual seria o método mais barato para tentar?
3. Dado que a condição só ocorre em 5,65% dos sorteios, qual é a métrica
   correta para decidir entre 343 apostas e 11 apostas? (piso, média, ROI por
   real, ou outra?) Justifique em uma frase.
4. Existe algum erro estrutural em tratar isso como lotto design em vez de
   covering design para o caso "5 fixos + 10 variáveis"?
5. Se o orçamento é fixo em R$ 1.200 (≈343 apostas), o que rende mais:
   (a) 1 covering de 343 blocos, (b) 31 lotto designs de 11 blocos com fixos
   diferentes, ou (c) 1 lotto design com piso mais alto (~435 blocos → 13
   acertos)? Uma recomendação, sem enrolação.

## 8. Anexos (não precisam ser lidos para responder)

- `tools/lotto-design/verifica_lotto.py` — verificador força bruta (recebe `t` e a lista de blocos).
- `tools/lotto-design/lotto_multi.py` — greedy multi-restart que gerou os blocos.
