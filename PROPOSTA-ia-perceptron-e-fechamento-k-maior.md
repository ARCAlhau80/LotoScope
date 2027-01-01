# Propostas anotadas — IA (perceptron) e fechamento com apostas de mais dezenas

> Status: **anotado, não implementado** · Data: 2026-12-15
> Origem: ideia do dono do produto no chat do LotoScope.

---

## 1. IA para análise de padrões (perceptron / rede neural)

### Ideia
Usar um modelo do tipo **perceptron** (neurônio artificial: `y = f(Σ wᵢxᵢ + b)`)
para processar informações do histórico e **pontuar padrões** (dezenas,
combinações, janelas, repetições, atrasos etc.), possivelmente como camada de
apoio à geração/ranking de apostas.

### Escopo sugerido (quando for priorizar)
- **Features candidatas**: frequência/atraso na janela, repetição do último
  concurso, faixa (baixa/média/alta), paridade, primos, soma, dezenas
  quentes/frias, indicadores posicionais, etc.
- **Saída**: score calibrável (probabilidade de "sair" / de "acertar ≥ h" /
  ranking de combinações), **não** uma garantia — o fechamento continua sendo
  matemático (covering/lotto design).
- **Validação obrigatória**: walk-forward temporal, holdout final, comparação
  contra baselines (frequência simples, aleatório, cobertura atual). Evitar
  vazamento de dados (nunca treinar com concursos posteriores ao alvo).
- **Integração possível**: usar o score como filtro pós-design ou critério de
  desempate entre seeds/candidatos; manter opção de desligar e o relatório de
  cobertura/garantia inalterado.

### Riscos / cuidados
- Loterias são aproximadamente uniformes; ganho real precisa ser medido em
  holdout, não em backtest no próprio treino.
- Um perceptron simples só separa padrões linearmente separáveis; começar por
  regressão logística/perceptron e só evoluir para MLP se houver ganho
  comprovado e reprodutível.

---

## 2. Fechamento com apostas de mais dezenas (`k` acima do padrão da loteria)

### Ideia
Hoje o fechamento já aceita `k` maior que a aposta simples (Mega-Sena: 6 a 20
dezenas; Lotofácil: 15 a 20), com preço por aposta `C(k, dezenasBase) ×
preçoBase`. A ideia é **estudar/otimizar esse espaço**, porque nem sempre o
menor número de bilhetes é a melhor escolha e o comportamento ao subir `k`
não é monotônico.

### Caso observado (Mega-Sena, 31 excluídas → `v = 29`, `t = 4`)

| k | Design | Apostas (bilhetes) | LB | Jogos simples equivalentes | Custo estimado |
|---:|---|---:|---:|---:|---:|
| 6 | L(29,6,6,4) | 361 | 167 | 361 | R$ 2.166,00 (× R$ 6,00) |
| 7 | L(29,7,6,4) | 161 | 72 | **1.127** (161 × 7) | R$ 6.762,00 (× R$ 42,00) |
| 8 | L(29,8,6,4) | 186* | 30 | **5.208** (186 × 28) | R$ 31.248,00 (× R$ 168,00) |

\* O teste do usuário citou 188; a API atual (seed 7, request de ~29 s)
devolveu 186. A variação mostra dependência do heurístico/seed — mais um
motivo para registrar o caso e estudar o motor.

### Leitura importante
- **Menos bilhetes ≠ menos custo**: 161 apostas de 7 dezenas custam 1.127 jogos
  simples; 361 apostas de 6 dezenas custam 361 jogos simples. Em custo, o
  `k=6` ainda ganha neste caso, mas `k=7` pode ser interessante se o objetivo
  for **menos bilhetes físicos/mais prêmios por aposta** ou outro critério.
- **Não monotonicidade em `k=8`**: o LB cai (72 → 30) mas a solução heurística
  sobe (161 → 186); o guloso/limite de tempo atual não acompanha o ganho
  teórico. Espaço claro para busca local/LNS/CP-SAT/pool maior e para o
  registry absorver os casos `k>base`.
- **"Não é interessante ter múltiplos acertos de 6 (Mega) ou 15 (Lotofácil)"**
  — hipótese anotada: com `k` maior, o design pode **duplicar cobertura de
  prêmio máximo** (o mesmo 6-subconjunto/15-subconjunto contemplado por mais
  de um bilhete, ou vários bilhetes premiados ao mesmo tempo), desperdiçando
  orçamento. Proposta: medir **redundância por faixa de prêmio** (quantas
  vezes cada alvo de topo é coberto) e testar uma função objetivo que penalize
  essa duplicidade, garantindo o piso `t` com o menor custo/maior prêmio
  distinto. *Confirmar com o dono se "múltiplos acertos" significa isso ou
  dois bilhetes premiados simultaneamente.*

### Próximos passos sugeridos
1. Definir a métrica oficial do "melhor fechamento com `k>base`": custo total
   em jogos simples, nº de bilhetes, prêmios distintos garantidos ou
   redundância de cobertura.
2. Comparar `k` de 6 a 20 (Mega) e 15 a 20 (Lotofácil) com a mesma tupla
   `(v,m,t)` e a mesma semente, registrando apostas, custo, LB, tempo e
   cobertura por faixa.
3. Levar os melhores casos para o registry (hoje `k>base` fora de
   `lotto-lotofacil.json`/`covers-megasena.json` costuma ser construído no
   request; casos como `MS v=29,k=8,t=4` levam ~29 s).
4. Prototipar busca local/CP-SAT com pool de blocos de tamanhos variados
   (ou escolher o melhor `k` fixo) e comparar com o guloso atual.
5. Em paralelo, anotar o experimento de perceptron como scorer de padrões
   (seção 1) e validar em walk-forward antes de qualquer integração.

---

## 3. Esclarecimento sobre "múltiplos acertos" em jogos múltiplos

Um jogo múltiplo de `k` dezenas equivale a `C(k, base)` jogos simples (base =
15 na Lotofácil, 6 na Mega-Sena).

### Dentro de UM bilhete
Se as `base` dezenas sorteadas estiverem todas dentro das `k` escolhidas, há
**exatamente 1** jogo simples com acerto máximo (`base`), não vários. Ex.:
Lotofácil `k=17` com as 15 sorteadas dentro: `C(17,15)=136` jogos simples =
**1×15 acertos + 30×14 + 105×13**. Mega-Sena `k=8` com as 6 dentro:
`C(8,6)=28` = **1 sena + 12 quinas + 15 quadras**.
Em geral, com `h` sorteadas dentro do bilhete de `k`, o nº de jogos simples
com `j` acertos é `C(h,j) × C(k−h, base−j)`.

### Entre VÁRIOS bilhetes (onde há redundância real)
Se o mesmo subconjunto de `base` dezenas estiver contido em mais de um
bilhete de `k`, você comprou o mesmo jogo simples mais de uma vez (dois
bilhetes podem acertar o prêmio máximo no mesmo sorteio). Os algoritmos atuais
de covering/lotto design garantem `t`, mas **não controlam essa duplicidade**.

Auditoria rápida dos designs atuais (subconjuntos de `base` repetidos):

| Loteria / design | k | Bilhetes | Jogos simples | Distintos | Repetidos | Redundância |
|---|---:|---:|---:|---:|---:|---:|
| Lotofácil L(25,k,15,11) | 15–18 | — | — | = total | 0 | 0% |
| Lotofácil L(25,19,15,11) | 19 | 4 | 15.504 | 15.503 | 1 | 0,01% |
| Lotofácil L(25,20,15,11) | 20 | 4 | 62.016 | 61.845 | 171 | 0,28% |
| Mega-Sena L(20,8,6,4) | 8 | 28 | 784 | 782 | 2 | 0,26% |
| Mega-Sena L(20,9,6,4) | 9 | 11 | 924 | 882 | 42 | 4,55% |
| Mega-Sena L(20,11,6,4) | 11 | 5 | 2.310 | 2.273 | 37 | 1,60% |
| Mega-Sena L(20,12,6,4) | 12 | 4 | 3.696 | 3.654 | 42 | 1,14% (máx. 3×) |

### Melhoria proposta
- Adicionar métrica de **redundância dos subconjuntos de prêmio máximo**
  (`jogos simples repetidos / total`) ao relatório e ao otimizador.
- Objetivo multiobjetivo para `k>base`: garantir `t`, **maximizar jogos simples
  distintos** (ou minimizar custo por jogo simples distinto) e opcionalmente
  maximizar o **piso de prêmio** por sorteio (distribuição `C(h,j)·C(k−h,base−j)`).
- Busca local/LNS sobre os blocos (trocar/rotacionar blocos) preservando a
  verificação de cobertura `t` e penalizando subconjuntos de `base` repetidos.
- Observação: acertos múltiplos em faixas inferiores (ex.: 12 quinas e 15
  quadras num `k=8` da Mega) são inerentes ao jogo múltiplo e já estão
  precificados em `C(k,base)`; o desperdício evitável é a **duplicidade entre
  bilhetes** e a baixa diversidade de cobertura.

---

## 4. Protótipo anti-redundância implementado

Implementado em `dashboard/src/lib/fechamento/redundancia.ts` e exposto na API
(`otimizarRedundancia: true` no `POST /api/fechamento`) e na UI do fechamento
(checkbox **“Otimizar anti-redundância (k > base)”** para Lotofácil/Mega-Sena).
Escopo inicial: `v <= 30`, sem fixos, apenas desenhos L(v,k,m,t) (lotto
designs). A busca local troca uma dezena de um bloco que contém um subconjunto
duplicado, confere a garantia `t` incrementalmente e só aceita trocas que
reduzam o total exato de jogos simples repetidos.

Resultados medidos (seed 7):

| Loteria / design | k | Antes (repetidos) | Depois | Distintos | Trocas | Tempo motor | Garantia |
|---|---:|---:|---:|---:|---:|---:|---|
| Lotofácil L(25,19,15,11) | 19 | 1 | **0** | 15.503 → 15.504 | 1 | 0,4 s | preservada |
| Lotofácil L(25,20,15,11) | 20 | 171 | **6** | 61.845 → 62.010 | 4 | 2,3 s | preservada |
| Mega-Sena L(20,8,6,4) | 8 | 2 | **1** | 782 → 783 | 1 | 0,03 s | preservada |
| Mega-Sena L(20,11,6,4) | 11 | 37 | **31** | 2.273 → 2.279 | 1 | 0,07 s | preservada |
| Mega-Sena L(20,12,6,4) | 12 | 42 | **41** | 3.654 → 3.655 | 1 | 0,09 s | preservada |
| Mega-Sena L(20,9,6,4) | 9 | 42 | 42 | 882 | 0 | 0,03 s | mínimo local |

O caso Lotofácil `k=20` converge para 6 repetidos (4 blocos de 20 em 25: cada
par de blocos tem interseção mínima 15 → 1 jogo repetido por par; 6 pares),
partindo de 171. A resposta traz `redundancia: { antes, depois, movimentos,
verificado, tempoMs }` e um aviso no campo `aviso`.

Limitações do protótipo: universos `v > 30` (ex.: Mega-Sena cheia), fixos e
outros tipos de garantia ainda não entram; Mega `k=9` ficou em mínimo local
(só trocas de uma dezena). Próximos passos: ampliar vizinhança (troca de pares
/ rotação de blocos), incluir `v > 30` com bitsets de 64 bits e integrar ao
pipeline offline/registry.

---

## 5. Perceptron implementado (escolher/excluir dezenas por loteria)

Implementação do neurônio da imagem (`y = f(Σwᵢxᵢ + b)`, ativação sigmoide)
em `dashboard/src/lib/perceptron.ts`, exposto em `GET /api/perceptron?loteria=...`
e na seção **Perceptron — escolher/excluir dezenas** da página de cada loteria
(com botões *Fixar top N*, *Excluir bottom N* e ranking clicável integrado à
seleção de fixos/excluídos).

- **Features por dezena** (calculadas só com o histórico anterior ao concurso):
  `freq5`, `freq10`, `freq30`, `freq100`, tendência (freq5 − freq30), atraso,
  saiu no último, presença nos últimos 2, frequência histórica e posição.
- **Alvo**: 1 se a dezena saiu no concurso; treino com 12 épocas no passado e
  avaliação walk-forward online nos últimos ~25% (até 500 concursos), seguida
  de atualização com o resultado real; modelo final treinado em todo o histórico.
- **Métricas**: acertos no TopD (D = tamanho da aposta simples), exclusão dos
  piores X (~20%), taxa de exclusão correta, AUC e Brier, comparados com
  aleatório e baseline de frequência dos últimos 30 concursos.
- **Relatório de todas as loterias**: `RELATORIO-PERCEPTRON-LOTERIAS.md` e
  `dados/perceptron-loterias.json`; script reprodutível:
  `dashboard/scripts/treinar_perceptron_loterias.mjs`.

Resultado honesto (teste temporal, seed 7): em todas as loterias numéricas o
perceptron ficou próximo do aleatório (AUC ≈ 0,49–0,51; lift do TopD ≈
0,88–1,10), sem ganho preditivo relevante e consistente — ex.: Lotofácil
AUC 0,4989 vs freq30 0,5022; Mega-Sena AUC 0,4962 vs 0,4985; Lotomania AUC
0,5066 vs 0,5126. O modelo fica como apoio exploratório (ranking/sugestão),
nunca como garantia; a seção da UI exibe essa conclusão e os pesos aprendidos.
