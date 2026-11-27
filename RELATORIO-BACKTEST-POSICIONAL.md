# Backtest — fechamento posicional vs. Lotto Design atual

**Data:** 23/11/2026  
**Base:** SQL Server `Lotofacil.Resultados_INT` — 3.835 concursos (1 a 3835, até 22/11/2026)  
**Configuração:** Lotofácil, 25 dezenas, 15 sorteadas. 5 fixos + 10 variáveis, alvo total 11
(`t' = 6` no universo livre). Fixos do teste: `{2, 6, 10, 16, 22}`.  
**Divisão:** treino ≤ 2500, teste 2501–3835 (1.335 concursos).  
**Scripts:** `backtest_fechamento_posicional.py`, `backtest_posicional_loo.py`,
`backtest_posicional_verify.py`, `backtest_posicional_lns.py`.

---

## TL;DR

1. **A exclusão posicional não bate.** Restringir os sorteios-alvo por posição
   reduz a probabilidade da garantia (`q`) muito mais do que reduz o número de
   apostas. O design trava em **10–11 blocos** mesmo quando 60–76% dos alvos são
   removidos.
2. **O ganho real está em otimizar o design, não em filtrar posição.**
   Foi encontrado e **verificado por força bruta** um design de **10 blocos**
   cobrindo **100% dos 184.756 alvos** com piso 6. O design atual tem 11 blocos.
   Isso é **9,1% menos custo com a mesma garantia**.
3. **ROI não muda.** Na Lotofácil justa, o valor esperado é proporcional ao
   número de apostas. O único lever econômico é comprar menos apostas mantendo
   o piso — exatamente o que o design de 10 faz.
4. Recomendação: **não construir o botão posicional como redutor de custo**.
   Adotar o design de 10 blocos (ou integrar a busca ao construtor) e, se ainda
   quiser o filtro posicional, tratá-lo como preferência de “forma”, sem
   prometer economia.

---

## 1. Método

Foram testadas duas semânticas diferentes:

- **Target-side (condicional ao sorteio):** o design só precisa cobrir os
  sorteios cujas posições ordenadas respeitam domínios `allowed[j]`. A garantia
  passa a valer com probabilidade `q = |alvos| / C(25,15)`.
- **Block-side (restrição nas apostas):** os blocos precisam respeitar os
  mesmos domínios, mas todos os alvos continuam exigidos. Por monotonia, o
  número de apostas só pode ficar igual ou maior.

Domínios aprendidos nos 128 concursos de treino em que os 5 fixos saíram.
Para cada posição `j` (j-ésimo menor número livre), foram testadas políticas:

- `topK`: só os K números mais frequentes naquela posição;
- `seenM`: números que apareceram ≥ M vezes naquela posição;
- `all`: sem restrição.

O construtor é guloso multi-restart com pool de 6.000 candidatos + reparo
dirigido dos alvos descobertos. Cada resultado foi verificado por força bruta
independente sobre os 184.756 alvos.

---

## 2. Resultado principal — target-side

| Cenário | Alvos | q | Apostas (5 seeds) | Custo/concurso | p11+ | Retorno* | R$/1%q |
|---|---:|---:|---|---:|---:|---:|---:|
| **BRIEF atual** | 184.756 | 5,65% | **11** (fixo) | R$ 38,50 | 60,4% | 25,9% | 6,81 |
| `all` (sem filtro) | 184.756 | 5,65% | 11,11,12,12,12 | R$ 38,50 | 61,2% | 29,5% | 6,81 |
| `seen1` (nunca visto) | 172.517 | 5,28% | 10,11,11,11,12 | R$ 35,00 | 59,3% | 25,3% | **6,63** |
| `top8` | 151.476 | 4,63% | 10,11,12,12,12 | R$ 35,00 | 59,5% | 25,1% | 7,55 |
| `top6` | 112.254 | 3,43% | 10,11,11,11,12 | R$ 35,00 | 58,2% | 25,8% | 10,19 |
| `top5` | 74.094 | 2,27% | 10,10,10,11,12 | R$ 35,00 | 59,1% | 30,2% | 15,44 |

\* Retorno sem o jackpot de 15 (raro demais para aparecer em 1.335 concursos;
o EV teórico com jackpot é 48,5% por aposta).

**Leitura:** o design cai no máximo de 11 para 10 apostas, mesmo removendo ~60%
dos alvos (`top5`; o `top4`, com 76% removidos, também ficou em 10 apostas numa
rodada anterior). A garantia `q` cai de 5,65% para 2,27% — perda de 60% — para
economizar 9% de custo. Só o `seen1`, que quase não restringe, empata tecnicamente
(6,63 vs 6,81, −2,6%), mas o design de 10 não é estável (sai 10 em 1 de 5 seeds).

**Custo por 1% de garantia** (`R$/1%q`) é a métrica correta: quanto menor, melhor.
Todos os filtros posicionais relevantes ficam **piores** que a linha de base,
exceto o `seen1` por uma margem dentro do ruído.

---

## 3. Controle decisivo — remover 1 bloco do design atual

Se o ganho fosse da posição, um subconjunto de 10 blocos do próprio BRIEF não
deveria competir. Mas compete:

| Remove bloco | Alvos descobertos | % dos alvos | p11+ no teste |
|---:|---:|---:|---:|
| 5 ou 11 | 30 | 0,02% | 58,5–58,7% |
| 10 | 126 | 0,07% | 57,8% |
| 8 | 139 | 0,08% | **59,2%** |
| 6 | 1.469 | 0,80% | 56,9% |

O melhor 10-subconjunto do BRIEF (remove o bloco 8) dá **p11 = 59,2%**,
**custo R$ 35,00** e **piso empírico 100%** no teste — praticamente idêntico ao
`seen1` posicional (59,3%). Ou seja: **o “ganho” de 10 apostas não vem da
posição; vem de comprar uma aposta a menos.** A diferença é que o 10-subconjunto
do BRIEF deixa 30–1.469 alvos descobertos (piso 5 nesses casos), enquanto o
design novo abaixo fecha 100%.

---

## 4. Block-side — o achado que importa

A política `seen1` aplicada aos **blocos** (cada número do bloco precisa ter
aparecido ao menos uma vez naquela posição no treino) guiou a busca para um
design de **10 blocos com cobertura total**:

| Cenário | Alvos | q | Apostas (3 seeds) | Custo | p11+ | R$/1%q |
|---|---:|---:|---|---:|---:|---:|
| BRIEF atual | 184.756 | 5,65% | 11 | R$ 38,50 | 60,4% | 6,81 |
| `seen1` target | 172.517 | 5,28% | 10,11,12 | R$ 35,00 | 59,3% | 6,63 |
| **`seen1` block** | **184.756** | **5,65%** | **10,10,12** | **R$ 35,00** | **60,9%** | **6,19** |
| `seen1` both | 172.517 | 5,28% | 11,11,12 | R$ 38,50 | 60,2% | 7,29 |

**Verificação independente (força bruta, sem confiar no guloso):**

```
blocos=10 alvos=184.756 falhas=0 pior_caso=6
todos os blocos respeitam o domínio seen1? True
```

**Design de 10 blocos (índices livres 0..19; mapear para o universo restante
ordenado):**

```
[0,1,2,3,5,6,7,11,13,17]
[0,4,8,9,10,14,15,16,18,19]
[1,2,3,4,5,6,10,12,15,18]
[3,7,8,9,11,12,13,14,16,19]
[4,7,8,10,11,12,14,15,17,18]
[1,2,4,5,6,9,12,16,17,19]
[0,2,9,10,13,15,16,17,18,19]
[0,1,4,5,6,8,12,13,14,15]
[1,3,5,6,7,9,10,11,16,18]
[0,2,3,4,8,10,13,14,17,18]
```

Para os fixos `{2,6,10,16,22}`, o universo livre é
`[1,3,4,5,7,8,9,11,12,13,14,15,17,18,19,20,21,23,24,25]`; o primeiro bloco vira
`{1,3,4,5,8,9,11,15,18,23}` e a aposta completa é
`{1,2,3,4,5,6,8,9,10,11,15,16,18,22,23}`.

No formato do registro do produto (`dashboard/src/data/lotto-lotofacil.json`,
chave `20,10,10,6`, pontos **1..20**):

```json
[
  [1,2,3,4,6,7,8,12,14,18],
  [1,5,9,10,11,15,16,17,19,20],
  [2,3,4,5,6,7,11,13,16,19],
  [4,8,9,10,12,13,14,15,17,20],
  [5,8,9,11,12,13,15,16,18,19],
  [2,3,5,6,7,10,13,17,18,20],
  [1,3,10,11,14,16,17,18,19,20],
  [1,2,5,6,7,9,13,14,15,16],
  [2,4,6,7,8,10,11,12,17,19],
  [1,3,4,5,9,11,14,15,18,19]
]
```

**9 blocos?** Um teste local exato “remove 2, adiciona 1” nos 10 blocos não
achou candidato: o melhor bloco ainda deixa 45+ alvos descobertos. Pode existir
um design de 9 com reestruturação maior, mas não foi provado. O piso teórico
continua 4.

---

## 5. Por que a posição não reduz o design

A cobertura máxima de um bloco sobre o conjunto de alvos fica praticamente
constante:

| Cenário | Alvos | Cobertura máx. de 1 bloco | Fração |
|---|---:|---:|---:|
| `all` | 184.756 | 60.626 | 32,8% |
| `top8` | 151.476 | 53.585 | 35,4% |
| `top6` | 112.254 | 41.418 | 36,9% |
| `top5` | 74.094 | 27.973 | 37,8% |

Restringir por posição remove alvos, mas **não concentra** a cobertura: o bloco
continua cobrindo ~33–38% do alvo restante. O número de blocos é dominado pela
sobreposição entre blocos, não pelo tamanho do conjunto de alvos. Por isso a
curva `q × apostas` é quase plana e desfavorável.

---

## 6. ROI — por que não existe ganho de retorno

Numa loteria justa, cada aposta de 15 dezenas tem a mesma distribuição
hipergeométrica de acertos, independente dos números. Logo:

```
EV_total = n_apostas × EV_aposta
ROI      = (n × EV) / (n × R$ 3,50) = EV / R$ 3,50
```

O ROI esperado é **idêntico** para qualquer design. O backtest confirma:
retornos sem jackpot entre 25,1% e 30,4%, com intervalos de confiança
bootstrap amplamente sobrepostos (ex.: `top8` −76,6% a −73,2%; `seen1_block`
−76,0% a −58,0%). As diferenças são ruído de poucos prêmios de 13/14 pontos.

O que muda é **custo, variância e distribuição de prêmios**. O design de 10
blocos reduz o custo em 9,1% e reduz o prêmio esperado absoluto na mesma
proporção; mantém o piso e a mesma probabilidade de a garantia valer.

---

## 7. Complexidade e recomendação

| Caminho | Esforço | Ganho | Veredito |
|---|---|---|---|
| Botão “excluir por posição” no fechamento | 2–4 dias (UI + API + `aceitarBloco` no Lotto) | Nenhum ganho de custo; perde `q` | **Não fazer como redutor** |
| Design de 10 blocos verificado | 0,5–1 dia (trocar o registro/seed + teste) | **−9,1% custo, mesmo piso** | **Fazer** |
| Busca de 9 blocos (CP-SAT/LNS) | 2–4 dias | Até −18% se existir | Avaliar depois |
| Filtro posicional como “forma” | 1–2 dias | Nenhum financeiro | Opcional, sem promessa |

**Decisão sugerida:**

1. **Adotar o design de 10 blocos** (ou integrar a busca com a política `seen1`
   block-side ao construtor) e rodar a verificação exaustiva no CI. É o ganho
   real, imediato e mensurável.
2. **Não prometer** “Lotto Design + exclusão posicional = menos apostas”. O
   backtest mostra que não.
3. Se o usuário quiser o filtro posicional por aderência histórica, implementar
   como **preferência de forma** (blocos que respeitam posições), mantendo a
   garantia e sem alegar economia. Nesse caso, o caminho técnico é passar
   `aceitarBloco` ao `construirLottoDesign` (já suportado) e verificar; o
   construtor por complementos precisaria do mesmo parâmetro.

---

## 8. Ressalvas

- Um único conjunto de fixos (`2,6,10,16,22`). O resultado combinatório do
  design de 10 é invariante ao rótulo (mapeia-se o universo livre ordenado),
  mas `q` e ROI empíricos podem variar com outro conjunto. Recomenda-se rodar
  a sensibilidade com 20–50 conjuntos de fixos antes de publicar números de ROI.
- Domínios aprendidos com 128 eventos de treino (5,65% de 2.500). Amostra
  pequena; as estimativas de `q` têm ruído. A conclusão sobre o tamanho do
  design é combinatória e verificada, não estatística.
- Prêmios de referência fixos (11=7, 12=14, 13=35, 14=2.400, 15=2.250.000), não
  valores reais de rateio.
- Retorno reportado sem o jackpot; o EV teórico com jackpot é 48,5% por aposta.
- O design de 10 foi encontrado por busca heurística guiada; a verificação
  exaustiva garante a cobertura, mas não prova que 10 é o mínimo global.
