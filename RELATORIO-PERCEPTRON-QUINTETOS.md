# Relatorio - Perceptron de Quintetos (Quinas) - Lotofacil

Gerado em 2026-12-21 06:22:13 (seed 7) - POC `poc_perceptron_quintetos.py`

## Hipotese testada

Cada sorteio da Lotofacil (15 numeros) pode ser escrito como **3 quinas disjuntas de 5 numeros**;
o complemento (10 numeros nao sorteados) como **2 quinas disjuntas**. A hipotese era ordenar as
quinas com um **perceptron** (em vez de dezenas individuais) e montar o jogo com as 3 quinas mais
indicadas, usando como insumo a view `[LOTOFACIL].[dbo].[CONTA_QUINTETOS_LOTO]` (quantidade de
sorteios em que cada uma das C(25,5) quinas apareceu completa).

## Metodologia

- Base: `Resultados_INT` - **3859 concursos** (1..3859).
- Universo: **53,130 quinas**; cada sorteio contem C(15,5) = **3,003** quinas completas.
- Probabilidade base de uma quina qualquer estar completa num sorteio: 3003/53130 = **5.6522%**.
- Perceptron logistico (`y = sigmoide(w.x + b)`), 22 features por quina calculadas **somente com o passado**:
  frequencias/atraso dos 5 numeros (janelas 5/10/30/100), frequencia historica da quina
  (equivalente a `quantidade` da view), contagens recentes de quina completa, atraso da quina,
  coocorrencia media dos 10 pares e estrutura (soma, impares, primos, multiplos de 3, consecutivos, amplitude, fibonacci).
- Walk-forward online: 3159 concursos de atualizacao + **500 concursos de teste** (ultimos 500);
  o modelo prediz antes de ver o resultado e so entao atualiza (sem vazamento).
- Baselines: `q_count` = ranking pela contagem historica da quina (a propria view);
  `freq30` = soma das frequencias dos numeros nos ultimos 30 concursos; `random` = aleatorio.

## 1. A view CONTA_QUINTETOS_LOTO

- Soma das contagens: **11,588,577** = 3859 x 3003 (confere).
- Media por quina: **218.12** | Binomial teorica: media 218.12, sd 14.35.
- Minimo 158 / maximo 284 | sd observado **16.25** (um pouco acima do binomial 14.35).
- Persistencia split-half das contagens de quina: **r = +0.1617**;
  frequencias dos numeros individuais entre metades: **r = +0.4812**;
  correlacao contagem da quina x soma das frequencias dos seus 5 numeros: **r = +0.6543**.
  Numeros mais frequentes no historico: 20 (62.3%), 25 (62.1%), 10 (62.0%), 11 (61.5%), 13 (61.0%) | menos: 16 (57.3%), 8 (58.1%), 17 (58.7%), 6 (58.8%), 23 (58.9%).
  Ou seja, a leve persistencia e explicada em boa parte pela **composicao de numeros**
  (as top quinas repetem 10, 11, 20, 25), e nao por um efeito de quina independente;
  o excesso de dispersao tambem vem dai.
- Validacao da contagem em memoria contra SQL direto:

| Quina | Memoria | SQL | OK |
|---|---:|---:|---|
| (10, 11, 12, 20, 25) | 284 | 284 | sim |
| (10, 11, 13, 20, 25) | 282 | 282 | sim |
| (8, 9, 15, 16, 24) | 158 | 158 | sim |
| (1, 2, 3, 4, 5) | 216 | 216 | sim |
| (11, 12, 14, 15, 25) | 248 | 248 | sim |

Top 10 quinas por `quantidade` historica (a view):

| # | Quina | Quantidade | Ultimo concurso |
|---:|---|---:|---:|
| 1 | (10, 11, 12, 20, 25) | 284 | 3838 |
| 2 | (10, 11, 13, 20, 25) | 282 | 3838 |
| 3 | (3, 11, 15, 22, 24) | 277 | 3856 |
| 4 | (2, 10, 11, 20, 25) | 277 | 3856 |
| 5 | (5, 8, 11, 20, 25) | 277 | 3856 |
| 6 | (5, 11, 14, 20, 25) | 276 | 3845 |
| 7 | (3, 14, 15, 22, 25) | 275 | 3828 |
| 8 | (10, 12, 20, 24, 25) | 275 | 3822 |
| 9 | (10, 11, 13, 18, 20) | 275 | 3851 |
| 10 | (4, 9, 10, 11, 20) | 275 | 3798 |

Observacao pratica: consultar a view diretamente no SQL Server ficou >120 s (ela faz cross join de
53.130 combinacoes com `Resultados_INT` e 15 clausulas `IN` por linha). A mesma contagem e reproduzida
em memoria pelo script em poucos segundos; para uso em producao vale materializar a view numa tabela.

## 2. A view como ranking tem poder preditivo?

Walk-forward: em cada um dos 500 concursos de teste, ordena as quinas pela contagem historica
disponivel ate o concurso anterior e mede onde caem as 3003 quinas que de fato sairam.

| Faixa de `quantidade` | Quinas analisadas | Vezes que saiu | Taxa |
|---|---:|---:|---:|
| 0-180 | 2,460,465 | 139,070 | 5.652% |
| 181-200 | 9,018,563 | 508,912 | 5.643% |
| 201-215 | 8,234,042 | 467,352 | 5.676% |
| 216-230 | 4,937,186 | 278,857 | 5.648% |
| 231-250 | 1,769,783 | 99,528 | 5.624% |
| 251-+ | 144,961 | 7,781 | 5.368% |

Taxa base esperada para qualquer quina: **5.652%**. A taxa por faixa e plana
(a faixa >250 chega a ficar levemente abaixo, sem relacao monotona positiva): a contagem historica
da view nao indica que a quina saira mais no proximo sorteio.

| Modelo | AUC | Precisao Top-3003 | Lift Top-3003 |
|---|---:|---:|---:|
| perceptron | 0.4952 | 5.598% | 0.9904 |
| q_count | 0.4998 | 5.613% | 0.9931 |
| freq30 | 0.4998 | 5.583% | 0.9878 |
| freq_hist | 0.5010 | 5.544% | 0.9808 |
| random | 0.5000 | 5.620% | 0.9943 |

## 3. Perceptron por quina: resultado honesto

- AUC media no teste: **0.4952** (sd 0.1128; aleatorio = 0,5000).
- Precisao Top-3003: **5.598%** (lift 0.9904 sobre 5.652%).
- Jogo montado com as **3 quinas mais bem pontuadas e disjuntas**: media de **8.980 acertos**
  vs esperado hipergeometrico 9.000 (sd 1.183; erro padrao da media ~ 0.053).

Distribuicao de acertos do jogo de 3 quinas (comparada com a hipergeometrica de um jogo de 15 numeros):

| Acertos | Perceptron | Esperado aleatorio |
|---:|---:|---:|
| 5 | 0 | 0.46 |
| 6 | 2 | 7.66 |
| 7 | 56 | 44.29 |
| 8 | 112 | 118.12 |
| 9 | 165 | 160.77 |
| 10 | 117 | 115.76 |
| 11 | 42 | 43.85 |
| 12 | 5 | 8.35 |
| 13 | 1 | 0.72 |
| 14 | 0 | 0.02 |
| 15 | 0 | 0.00 |

Pesos finais do perceptron (features padronizadas):

| Feature | Peso |
|---|---:|
| num_freq5 | +0.0053 |
| num_freq10 | -0.0032 |
| num_freq30 | -0.0316 |
| num_freq100 | -0.1128 |
| num_atraso | -0.0202 |
| num_saiu_ultimo | -0.0696 |
| num_recentes2 | +0.0267 |
| num_freq_geral | -0.0019 |
| quina_freq_hist_x10 | -0.0167 |
| quina_log_contagem | +0.0064 |
| quina_win10 | +0.0093 |
| quina_win30 | -0.0054 |
| quina_log_win100 | -0.0280 |
| quina_atraso_norm | +0.0031 |
| quina_pares_freq_x10 | -0.0187 |
| est_soma | +0.5169 |
| est_impares | +0.1366 |
| est_primos | -0.0855 |
| est_mult3 | -0.0180 |
| est_consecutivos | -0.0123 |
| est_amplitude | -0.4717 |
| est_fibonacci | +0.0034 |
| bias | +0.2190 |

## 4. A regra "3 quinas in / 2 quinas out"

Ha duas leituras diferentes - uma e tautologica, a outra e quase impossivel:

1. **Tautologia (verdadeira, mas sem vantagem):** qualquer jogo de 15 numeros pode ser escrito como
   3 quinas disjuntas e seu complemento (10 numeros) como 2 quinas disjuntas. Isso vale para
   qualquer jogo de 15 numeros, com ou sem perceptron; nao altera a probabilidade de 15 acertos,
   que continua 1/C(25,15) = 1/3.268.760 para um jogo especifico.
2. **Particao fixa de 25 numeros em 5 quinas:** para um sorteio ter 3 quinas cheias e 2 vazias,
   os 15 numeros sorteados precisam ser exatamente a uniao de 3 blocos da particao. Probabilidade:
   C(5,3)/C(25,15) = 10/3.268.760 = **3.059e-06** (0.000306% por sorteio).
   Em 3859 sorteios a expectativa e 0.0118 caso - ou seja, ~0.

- Total de particoes de 25 numeros em 5 quinas nao rotuladas: **5,194,672,859,376**.
- Particoes que dao 3-in/2-out para um sorteio especifico: **15,891,876**
  (fracao aleatoria = 3.059e-06, identica a probabilidade acima).
- Particao natural (1-5, 6-10, 11-15, 16-20, 21-25), blocos cheios por sorteio em 3859 concursos:
  `{'0': 2842, '1': 978, '2': 39}` (casos 3 cheias / 2 vazias = 0).

Distribuicao de quinas cheias/vazias na particao formada pelas **top 5 quinas disjuntas** em cada
concurso de teste (a particao que o metodo selecionaria na hora da aposta):

| Modelo | Quinas cheias (0..5) | Quinas vazias (0..5) | Casos exatos 3-in/2-out |
|---|---|---|---:|
| perceptron | {'0': 369, '1': 123, '2': 8, '3': 0, '4': 0, '5': 0} | {'0': 491, '1': 9, '2': 0, '3': 0, '4': 0, '5': 0} | 0 |
| q_count | {'0': 385, '1': 112, '2': 3, '3': 0, '4': 0, '5': 0} | {'0': 489, '1': 11, '2': 0, '3': 0, '4': 0, '5': 0} | 0 |
| freq30 | {'0': 361, '1': 133, '2': 6, '3': 0, '4': 0, '5': 0} | {'0': 491, '1': 9, '2': 0, '3': 0, '4': 0, '5': 0} | 0 |
| freq_hist | {'0': 360, '1': 136, '2': 4, '3': 0, '4': 0, '5': 0} | {'0': 488, '1': 12, '2': 0, '3': 0, '4': 0, '5': 0} | 0 |
| random | {'0': 368, '1': 129, '2': 3, '3': 0, '4': 0, '5': 0} | {'0': 492, '1': 8, '2': 0, '3': 0, '4': 0, '5': 0} | 0 |

Em resumo: o "3 in / 2 out" e uma forma valida de *decompor* um jogo de 15 numeros, mas nao e um
padrao que se repete de forma previsivel numa particao escolhida antes do sorteio. O ganho so
existiria se o ranking de quinas fosse melhor que o acaso - e os testes acima nao mostram isso.

## 5. Conclusao

**Veredito: SEM GANHO PREDITIVO RELEVANTE (AUC ~0.5 e lift ~1.0).**

- A view `CONTA_QUINTETOS_LOTO` e util como **descricao historica** (frequencia/ultimo concurso de
  cada quina). A leve persistencia estrutural (r=0,16 nas quinas; 0,48 nos numeros individuais) e
  explicada em boa parte pela composicao de numeros (10, 11, 20 e 25 puxam as top quinas), mas no
  walk-forward nao se converte em ranking preditivo: a taxa condicional por faixa de `quantidade`
  fica plana em ~5,65% e o proprio q_count tem AUC 0.4998 e lift 0.9931.
- O perceptron por quina, mesmo com 22 features e treino walk-forward online, fica em AUC ~0,50 e
  lift ~1,0; o jogo montado com as 3 quinas mais indicadas tem media de acertos indistinguivel de 9,0
  (nenhum caso de 3-in/2-out na particao top-5 em 500 concursos; o mesmo vale para os baselines).
- Recomendacao: **nao** usar esse ranking como garantia nem substituir o fechamento combinatorio.
  Se quiser expor no produto, que seja como camada exploratoria/visual (com o aviso de que nao ha
  ganho preditivo comprovado), mantendo o fechamento/covering como unica garantia matematica.

## Anexo - proximo concurso (uso exploratorio)

Concurso 3860: jogo de exemplo com as 3 quinas disjuntas mais bem pontuadas pelo perceptron:
`[11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]`

Top 10 quinas pontuadas:

| # | Quina | Score |
|---:|---|---:|
| 1 | (21, 22, 23, 24, 25) | +3.3636 |
| 2 | (20, 21, 22, 24, 25) | +3.2406 |
| 3 | (20, 21, 22, 23, 25) | +3.1992 |
| 4 | (20, 21, 23, 24, 25) | +3.1483 |
| 5 | (20, 22, 23, 24, 25) | +3.1468 |
| 6 | (19, 21, 22, 24, 25) | +3.0809 |
| 7 | (20, 21, 22, 23, 24) | +3.0687 |
| 8 | (19, 21, 22, 23, 25) | +3.0615 |
| 9 | (19, 20, 21, 22, 25) | +3.0102 |
| 10 | (19, 21, 23, 24, 25) | +3.0093 |
