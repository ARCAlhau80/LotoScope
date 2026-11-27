# BRIEF — Motor de otimização de fechamentos (covering + lotto design)

> Documento autocontido, escrito para ser entregue a um modelo caro **sem acesso
> ao repositório e sem ferramentas**. Tudo que ele precisa está aqui.
> Se você é o modelo: responda **apenas o que a seção 6 pede (D1…D6)**, no
> formato da seção 7, em ≤ 2.500 palavras, sem escrever código de produção
> (pseudocódigo é permitido), sem pedir arquivos.

---

## 1. Objetivo

O produto vende **fechamentos**: conjuntos de apostas que garantem um piso de
acertos `t` em **todo** sorteio possível, gastando o **menor número de apostas**
(equivalentemente, o menor dinheiro).

Escopo pedido pelo dono do produto:

| Loteria | v | sorteadas (m) | k (dezenas por aposta) | t (piso) | preço da aposta |
|---|---:|---:|---|---|---|
| Lotofácil | 25 | 15 | 15, 16, 17, 18, 19, 20 | 5 … 15 | C(k,15) × R$ 3,50 |
| Mega-Sena | 60 | 6 | 6 … 20 | 3 … 6 | C(k,6) × R$ 6,00 |

`t > m` é matematicamente impossível (não há como garantir mais acertos que
dezenas sorteadas); para a Mega-Sena o teto real é `t = 6`.

**Custo por aposta cresce muito com `k`** (Lotofácil): 15→R$ 3,50; 16→56,00;
17→476,00; 18→2.856,00; 19→13.566,00; 20→54.264,00. Mega-Sena: 6→R$ 6,00;
8→168,00; 12→5.544,00; 20→232.560,00. Ou seja: **uma aposta a menos em k=20 vale
R$ 54 mil por concurso**.

Além do universo cheio, o fechamento aceita:

- `F` dezenas **fixas** (entram em todas as apostas);
- `X` dezenas **excluídas** (não entram em nenhuma aposta);
- nesse caso a garantia é **condicional**: vale se todas as `F` saírem e
  nenhuma `X` sair. Matematicamente o problema reduz para
  `v' = v − |F| − |X|`, `k' = k − |F|`, `m' = m − |F|`, `t' = t − |F|`
  (se `t' ≤ 0`, qualquer aposta serve).

O objetivo é um **motor** que produza, para cada célula do escopo, o melhor
design conhecido (ou a prova de que o atual é ótimo), de forma reproduzível,
com **verificação de 100% dos alvos** e sem prometer garantia que não existe.

---

## 2. Modelo formal (fatos que encurtam a busca)

Duas famílias de objetos:

- **Covering design `C(v,k,t)`**: conjunto de blocos de `k` dezenas tal que
  **todo** `t`-subconjunto de `[v]` está contido em algum bloco. Nº de alvos:
  `C(v,t)`. Cada bloco cobre `C(k,t)` alvos.
- **Lotto design `L(v,k,m,t)`**: conjunto de blocos de `k` tal que **todo**
  `m`-subconjunto `D` (o sorteio) satisfaz `|B ∩ D| ≥ t` para algum bloco `B`.
  Nº de alvos: `C(v,m)`. Cada bloco cobre
  `Σ_{i=t..min(k,m)} C(k,i)·C(v−k,m−i)` alvos.

Relações úteis:

1. `L(v,k,m,m) = C(v,k,m)`; e `C(v,k,t) = L(v,k,t,t)`. Lotto só é mais fraco
   (e portanto menor) quando `m > t`.
2. **Dualidade dos complementos** (para `k ≥ m`): com `A = Bᶜ` (tamanho `v−k`)
   e `S = Dᶜ` (tamanho `v−m`),
   `|B ∩ D| = k + m − v + |A ∩ S|`, logo
   `L(v,k,m,t) ≡ L(v, v−k, v−m, t − (k + m − v))`.
   Para Lotofácil `k=16..20` isso transforma blocos grandes em blocos de 5..9.
3. **Piso trivial**: se `t ≤ k + m − v`, **um único bloco** garante `t`
   (pigeonhole). Na Lotofácil (`m=15`, `v=25`): `k=16→t≤6`, `17→7`, `18→8`,
   `19→9`, `20→10`. Nesses casos 1 aposta é ótimo e o LB é 1.
4. **Caso `t = k`**: a garantia vira um **sistema de Turán** — todo `m`-subconjunto
   precisa **conter** algum bloco (não o contrário). Hoje o app resolve
   enumerando `C(v',k')` apostas ("cobertura completa"), o que é válido mas
   longe do mínimo.
5. **Vitória por posição não existe**: um backtest de 3.835 concursos mostrou
   que filtrar sorteios-alvo por domínios posicionais reduz a probabilidade `q`
   da garantia mais rápido do que reduz apostas. **Não incluir filtro
   posicional no motor.**

### 2.1 Fixos e exclusões sem explodir o registro

Não é preciso um design para cada combinação de `F` e `X`. A base canônica é o
design do universo cheio; para `F` fixos e `X` excluídos:

- remova `F ∪ X` de cada bloco e complete com dezenas de `R` até `k' = k − |F|`.
  Isso **preserva o piso**: `|D ∩ B| = |F| + |D' ∩ B'|` e o preenchimento só
  aumenta a interseção (implementado em `derivarLottoDesignComFixos`).
- a garantia é condicional (vale quando os fixos saem e os excluídos não saem).
  Isso deve aparecer na UI e no cálculo do multicenário.
- se `|F| ≥ t`, qualquer aposta já garante `t` (piso dado pelos próprios fixos).
- a derivação é o **fallback garantido**, mas costuma ser muito pior que o
  ótimo no universo reduzido. Por isso o registro deve ser indexado pelo
  **universo reduzido canônico** `(v′,k′,m′,t′)` — um design serve para
  qualquer `F/X` que produza a mesma tupla — e gerar designs próprios para as
  tuplas pequenas mais usadas (ex.: v′=15..20).
- **nunca** enumerar `F/X` no pipeline; enumerar apenas tuplas canônicas.

Limites inferiores (para medir qualidade):

- Covering: Schönheim `LB(v,k,t) ≥ ⌈(v/k)·LB(v−1,k−1,t−1)⌉`, `LB(v,k,1)=⌈v/k⌉`.
- Lotto: volume `LB = ⌈C(v,m) / (alvos cobertos por bloco)⌉`.
- Os registros atuais já trazem LBs melhores para alguns casos; use o maior.

Verificação: cobrir 100% dos alvos é obrigatório. Lotofácil `C(25,15)=3.268.760`
alvos (viável em segundos); Mega-Sena `C(60,6)=50.063.860` alvos (viável
**offline** com bitset de ~6,25 MB; inviável no request).

---

## 3. O que o sistema faz hoje

### 3.1 Fluxo do request

`POST /api/fechamento` (Next.js, `maxDuration=180 s`) executa, nesta ordem:

1. cache em memória (chave `loteria_v,k,t,maxApostas,seed,otimizado,fixos,excluidos`);
2. **wheel** pré-computado (só k=15, t=2);
3. **cover** do registro (`covers-lotofacil.json` / `covers-megasena.json`);
4. **lotto design** do registro (`lotto-lotofacil.json` / `lotto-megasena.json`)
   — **somente se `usarLottoDesign=true`; o default é `false`**;
5. construtor de lotto design em tempo real (direto ou por complementos);
6. guloso + busca local (`gerarFechamentoComRestricoes`);
7. CP-SAT/SCIP/CBC via `spawn` de Python (só `t ≤ 5` e `C(v,t) ≤ 200.000`);
8. remoção de redundantes, filtros de tela, reparo de cobertura;
9. verificação de cobertura e relatório de custo.

### 3.2 Inventário de código (para a IA implementadora)

| Arquivo | Papel |
|---|---|
| `dashboard/src/lib/fechamento-combinatorio.ts` (~96 KB) | Todos os algoritmos: guloso amostrado, busca local, SA, remoção de redundantes, completar cobertura, verificação exaustiva, lotto direto/complemento, registros embutidos (`COVERS_CONHECIDOS`, `WHEELS_LOTOFACIL`), custo, cache |
| `dashboard/src/lib/fechamento/config.ts` | Limites por loteria (`kMin/kMax/tMax`, `maxApostasMax`) e preços |
| `dashboard/src/lib/fechamento/covers.ts` | `buscarCover(loteria,v,k,t)` → JSON + embutidos |
| `dashboard/src/lib/fechamento/lotto.ts` | `buscarLottoDesign(loteria,v,k,m,t)`; reusa design com `t' > t` |
| `dashboard/src/lib/cp-sat.ts` | Executa `scripts/cp_sat_fechamento.py` / `mip_fechamento.py` (stdin JSON/stdout JSON) |
| `dashboard/app/api/fechamento/route.ts` (~79 KB) | Orquestração, parâmetros, guardas de tempo/memória, respostas |
| `dashboard/src/components/JogosDiversosSection.tsx` (~200 KB) | UI do fechamento (lotto design é um checkbox, default off) |
| `dashboard/scripts/cp_sat_fechamento.py` | CP-SAT (OR-Tools 9.15 instalado): set cover sobre pool de candidatos + `extras` |
| `dashboard/scripts/mip_fechamento.py` | MIP (SCIP/CBC) com a mesma interface |
| `tools/covergen/Program.cs` (C#/.NET 10) | Covering offline: greedy exato + CSR reverso + buckets por ganho, `--warm`, `--improve` (LNS), verificação final |
| `tools/lotto-design/lotto_gen_fast.py` | Lotto design direto com guloso incremental (numpy) |
| `tools/lotto-design/lotto_gen_big.py` | Guloso incremental CSR para ~1,1 M alvos |
| `tools/lotto-design/lotto_multi.py` | Multi-restart com desempate aleatório + poda |
| `tools/lotto-design/verifica_lotto.py` | Força bruta independente |
| `tools/covering/matriz_cenarios.py` | Gera a matriz de lacunas (seção 4) |
| `tests/test_covers_lotofacil.py`, `tests/test_fechamento_combinatorio.py`, `tests/test_lotto_*.py`, `tests/test_cp_sat_fechamento.py` | Testes (pytest; exaustivos sob `LOTOSCOPE_SLOW=1`) |

### 3.3 Registros atuais

| Arquivo | Chaves | Verificados | Conteúdo |
|---|---:|---:|---|
| `covers-lotofacil.json` | 567 | 4 | `C(v,k,t)` para v≤25, k 4..15, t 3..12 (La Jolla + gerados) |
| `lotto-lotofacil.json` | 30 | 30 | 25,15,15,5..14; 19..25,15,15,11; 20,10,10,6..9; 24,14,14,10; 23,13,13,9; 22,12,12,8; 21,11,11,7; 19,10,9,6; 18,10,8,6 |
| `covers-megasena.json` | 35 | 0 | v 15..25, k=6, t=3..5; **v=60 só 60,6,3 (1.950 blocos) e 60,6,4 (37.995)** |
| `lotto-megasena.json` | **0** | 0 | vazio |

### 3.4 Tetos e travas (números reais)

| Trava | Valor | Efeito |
|---|---:|---|
| `maxDuration` do request | 180 s | acima disso a Vercel/Node corta |
| `LIMITE_APOSTAS_PRATICO` | 50.000 | recusa gerar se o LB passar disso |
| `LIMITE_VERIFICACAO_PRATICA` | 2×10⁸ | recusa verificar acima disso |
| `LIMITE_ALVOS_LOTTO` | 800.000 | construtor direto só até esse nº de alvos |
| `LIMITE_ALVOS_LOTTO_COMPLEMENTO` | 4.000.000 | idem no dual |
| `LIMITE_ALVOS_SOLVER` | 200.000 | CP-SAT só abaixo disso (e `t ≤ 5`) |
| `LIMITE_COBERTURA_COMPLETA` | 200.000 | enumeração completa |
| `covergen`: `v ≤ 25`; `pool × C(k,t) ≤ 4×10⁸` | — | não cobre v=60 |
| Máscaras do TS | **30 bits** | v=60 é impossível no processo Node |
| `maxApostas` default | 200 | **descarta** design de registro com mais blocos |
| `usarLottoDesign` default | **false** | o registry de lotto quase nunca é usado |

### 3.5 Medições (API real, seed 7, `maxApostas=0`)

| Cenário | Default (sem lotto) | Com lotto | LB | Tempo |
|---|---:|---:|---:|---:|
| LF 15, t=5 | cover 42 | **1** | 1 | 1,3 s / 0,0 s |
| LF 15, t=11 | cover 13.924 | **53** | 11 | 6,5 s / 0,1 s |
| LF 16, t=5 | guloso 60 | 28 (reusa t=11) | **1 (trivial)** | 1,3 s / 0,1 s |
| LF 20, t=5 | guloso 15 | 4 (reusa t=11) | **1 (trivial)** | 1,5 s / 0,1 s |
| LF 20, t=11 | guloso 198 | **4** | 4 | **109,4 s** / 0,6 s |
| LF 20, t=12 | — | 4 | 2 | 3,2 s |
| MS 6, t=4 | cover 37.995 | bloqueado | 32.570 | 2,2 s |
| MS 8, t=4 | guloso 19.498 — **94,46 %**, `coberta=false` | bloqueado | 7.335 | 21,6 s |

Offline (referência): `covergen` gerou `C(25,15,9..12)` = 1.962 / 5.154 / 13.924 /
40.504 em 39–64 s cada; LNS de 90–120 s **não** reduziu nesses casos (o ganho veio
de pool maior + poda de redundantes). Lotto design `20,10,10,6` = **10 blocos**
(LB 4) com busca block-side; `25,15,15,11` = 53 (LB 11); `25,15,15,12` = 275
(LB 55, publicado); `25,15,15,13` = 3.154 (meta 2.838, de fonte que saiu do ar —
**não verificável**);
`25,15,15,14` = 50.783 (LB 22.382, publicado).

---

## 4. Diagnóstico: onde o dinheiro está sendo perdido

| # | Lacuna | Evidência | Impacto |
|---|---|---|---|
| **L1** | Lotto design é opt-in (default off) | LF 15,11: 13.924 → 53 | **263×** mais apostas no default; em R$ 3,50, R$ 48,5 mil por concurso |
| **L2** | Reuso de `t' > t` não minimiza | k=16..20: devolve 28/10/4/4/4 blocos quando **1** é ótimo (t≤k−10) | k=20: 4×54.264 = **R$ 217 mil** onde 1 aposta (R$ 54 mil) é ótima; desperdício de R$ 162 mil/concurso |
| **L3** | Falta design para k=16..20, t=12..15 | só existe t=11; demais caem no construtor por complementos | sem prova de qualidade; nenhum verificado |
| **L4** | k=15, t=10..14 longe do LB | 12/4, 53/11, 275/55, 3.154/671, 50.783/22.382 | 3× a 4,8× acima do LB |
| **L5** | Mega-Sena quase vazia e **entrega parcial silenciosa** | MS 8,4 devolve 19.498 blocos com 94,46 % e `sucesso:true` | garantia quebrada sem erro; MS t≥5 é economicamente inviável em k=6 (LB 910 mil) |
| **L6** | Métrica errada no lotto | `cobertura.garantiaPercentual=5,65 %` e `coberta=false` para um design válido de piso 5 | UI mostra "falha" onde há garantia; decisão de compra errada |
| **L7** | Otimalidade não é provada/rastreada | só 4 covers têm selo `verificado`; LB fraco; sem certificado por alvo | impossível saber se "já é o melhor" ou se vale gastar CPU |
| **L8** | A guarda de "limite prático" usa LB de **cobertura**, mesmo quando o pedido é lotto design | `minimoGuard = limiteInferiorCobertura(v,k,t)` antes de tentar o design | bloqueia casos viáveis e libera casos de custo proibitivo (ex.: MS k=20,t=5: LB cover 429 → R$ 100 M) |
| **L9** | Venda de design **não verificado** e de custo proibitivo | LF k=20,t=15 devolve 1.293 apostas (R$ 70,2 M) e k=20,t=14 devolve 655 (R$ 35,5 M), ambos com `sucesso:true` e `piso:null` | mais caro que o caso MS 8,4 e sem garantia declarada; exige 422 ou `permitirParcial` explícito |

Observações adicionais: `maxApostas=200` (default) descarta designs de t≥12;
`25,15,15,14` (50.783) só é servido com `maxApostas=0`; o caminho default em
k=20,t=11 gasta **109 s** para devolver 198 apostas — **49×** o ótimo de 4
(≈ R$ 10,5 milhões a mais por concurso).

---

## 5. Restrições de projeto (não negociáveis)

1. **Registry-first**: em tempo de request, no máximo ~2 s e zero risco de
   estouro de memória. Designs grandes (LF t≥12, toda a Mega-Sena) são
   produzidos **offline** e versionados.
2. **64 bits**: qualquer coisa com v>30 (Mega-Sena) sai do TS/30 bits e vai para
   Python/C#/C++ com `uint64`/bitsets (50 M bits = 6,25 MB).
3. **Verificação obrigatória**: nenhum design entra no registro sem cobertura
   exaustiva de 100 % dos alvos **ou** certificado verificável (testemunha por
   alvo / prova). Store: `verificado`, `metodo`, `fonte`, `limiteInferior`.
4. **Determinismo**: mesma seed → mesmo design; ordem de busca documentada.
5. **Compatibilidade**: não quebrar o contrato de `/api/fechamento`
   (`sucesso`, `totalApostas`, `apostas`, `cobertura`, `custo`, `modo`,
   `lottoDesign`, `limiteInferior`, `eficiencia`). Campos novos são aditivos.
6. **Semântica de fixos/exclusões**: gerar no universo reduzido e remapear
   pontos 1..v′ para as dezenas reais; a garantia é condicional e a UI deve
   dizer isso. Multicenário valida `f + piso(m−f)` para `f` fixos sorteados.
7. **Honestidade**: se não há garantia (ex.: 94 %), a resposta deve ser erro
   explícito, nunca `sucesso:true`.
8. **Não** reintroduzir filtros posicionais como redutor de custo.

---

## 6. O que você (modelo) deve entregar

### D1 — Taxonomia de decisão
Para **cada região** do grid `(v,k,m,t)` (Lotofácil k=15..20 × t=5..15;
Mega-Sena k=6..20 × t=3..6), diga qual método resolve, com **prova curta** e
complexidade: trivial (1 bloco), cobertura completa, registro/consulta,
construtor direto, dual de complementos, ILP/CP-SAT, construção combinatória
(famílias de diferenças), busca local. Entregue como tabela.

### D2 — Algoritmos (o coração)
Detalhe, com pseudocódigo ≤ 30 linhas por bloco:
1. representação (bitset 64, índice reverso alvo→blocos, ganhos incrementais);
2. greedy com desempate, **poda de redundantes** e critério de parada;
3. LNS/SA/tabu: vizinhanças no lado dos **blocos** (remover k blocos que cobrem
   um alvo, re-cobertura dirigida), avaliação de delta O(1) por alvo/bloco,
   aceitação, temperatura, reinícios; por que o LNS atual (90–120 s) não
   reduziu `t=9..12`;
4. formulação ILP/CP-SAT (variáveis, restrições de cobertura, função objetivo,
   `upper_bound`, symmetry breaking, column generation quando o pool é grande);
5. dual de complementos e quando ele é obrigatório;
6. construções para v=60 (diferença/grupo cíclico, blocos base + órbitas);
7. **limites inferiores e certificados** (como provar otimalidade ou declarar
   gap honesto);
8. verificação exaustiva/por certificado, e o que armazenar;
9. **métrica correta por família** (piso para lotto design, % de cobertura para
   covering) e como a API/UI devem decidir sem confundir as duas.

### D3 — Pipeline offline
Estágios, artefatos, orçamento de CPU (horas), paralelismo, cadeia de
warm-start (t → t+1, k → k+1), determinismo, versionamento de registros,
política de falha (o que publicar e o que descartar).

### D4 — Especificação de implementação para outra IA
Formato obrigatório, arquivo por arquivo: objetivo, assinaturas, estruturas de
dados, schema JSON do registro, CLI, migração/compatibilidade, testes
(unitários, propriedades, exaustivos), critérios de aceite mensuráveis,
observabilidade e rollback.

### D5 — Priorização econômica
Ordene por **R$ economizado ÷ esforço**, com metas numéricas por item. Os três
primeiros itens devem caber em ≤ 2 dias de implementação cada. Explique o que
fazer primeiro para capturar L1, L2 e L5.

### D6 — Riscos e limites
O que **não** prometer; onde a garantia é condicional; quando recusar; que
casos são research-grade (Mega-Sena t≥5) e devem ficar fora do escopo.

---

## 7. Formato e orçamento da resposta

- Português; títulos exatamente `D1` … `D6`; ≤ 2.500 palavras.
- Sem código de produção; pseudocódigo curto é bem-vindo.
- Tabelas para a taxonomia e a priorização; marque `DESCONHECIDO` em vez de
  inventar números.
- Declare suas suposições em uma lista curta no início.
- Não repita este brief; não peça arquivos.

## 8. Critérios de aceite da sua entrega

- [ ] D1 cobre 100 % das células do grid (inclusive as triviais e as inviáveis).
- [ ] D2 explica por que cada método é o certo naquela região e qual o LB usado.
- [ ] D3 permite gerar todos os registros sem intervenção manual.
- [ ] D4 é executável por uma IA sem acesso ao autor (nomes, tipos, testes).
- [ ] D5 tem metas verificáveis (blocos, R$, tempo) e ordem de execução.
- [ ] D6 separa "impossível", "não vale o custo" e "não provado".

---

## Apêndice A — Matriz resumida (estado atual)

`*` = design de `t` maior reutilizado (não é o ótimo para o `t` pedido).
`LB` = limite inferior declarado no registro (quando existe); `(vol)` = limite
de volume do lotto design calculado para a célula.

### Lotofácil (v=25, m=15)

`*` = design de `t` maior reutilizado. `vol` = limite de volume do lotto design
(o LB de Schönheim, usado para covers, é **outro** número — p.ex. k=20,t=5: 8).

| k | t | melhor hoje | LB | 1 bloco? | situação |
|---:|---:|---:|---:|:---:|---|
| 15 | 5..9 | 1, 2, 2, 2, 3 | 1, 2, 2, 2, 3 | t=5 | **ótimos exatos** |
| 15 | 10 | 12 | 4 (vol) | | 3× do LB |
| 15 | 11 | 53 | 11 | | 4,8× do LB |
| 15 | 12 | 275 | 55 | | publicado (Marino) |
| 15 | 13 | 3.154 | 671 | | meta 2.838 (fonte fora do ar, não verificável) |
| 15 | 14 | 50.783 | 22.382 | | publicado (BigMax/Weber) |
| 15 | 15 | 3.268.760 | = | | cobertura completa |
| 16 | 5..6 | 28* | **1** | sim | trivial: 1 |
| 16 | 7..10 | 28* | 2 (vol) | | ≥14× do LB |
| 16 | 11 | 28 | 5 | | sem design próprio |
| 16 | 12..15 | complemento | 19 / 154 / 2.983 / 204.298 (vol) | | sem verificado |
| 17 | 5..7 | 10* | **1** | sim | trivial: 1 |
| 17 | 8..10 | 10* | 2 (vol) | | ≥5× do LB |
| 17 | 11 | 10 | 3 | | sem design próprio |
| 17 | 12..15 | complemento | 8 / 46 / 587 / 24.035 (vol) | | sem verificado |
| 18 | 5..8 | 4* | **1** | sim | trivial: 1 |
| 18 | 9..10 | 4* | 2 (vol) | | 2× do LB |
| 18 | 11 | 4 | 2 | | 2× do LB |
| 18 | 12..15 | complemento | 4 / 17 / 148 / 4.006 (vol) | | sem verificado |
| 19 | 5..9 | 4* | **1** | sim | trivial: 1 |
| 19 | 10..11 | 4* / 4 | 2 (vol) | | 2× do LB |
| 19 | 12..15 | complemento | 3 / 7 / 45 / 844 (vol) | | sem verificado |
| 20 | 5..10 | 4* | **1** | sim | trivial: 1 |
| 20 | 11 | 4 | 4 | | **ótimo** |
| 20 | 12..15 | complemento | 2 / 4 / 16 / 211 (vol) | | sem verificado |

### Mega-Sena (v=60, m=6)

LBs de cover (Schönheim), que é o regime da maioria dos casos abaixo.

| k | t | melhor hoje | LB | situação |
|---:|---:|---:|---:|---|
| 6 | 3 | 1.950 | 1.770 | cover do repositório |
| 6 | 4 | 37.995 | 32.570 | cover do repositório |
| 6 | 5 | — | 910.260 | economicamente inviável (R$ 5,4 M) |
| 6 | 6 | — | 50.063.860 | cobertura completa |
| 7..20 | 3 | CP-SAT (tenta) | 39..1.012 | sem registro |
| 7..20 | 4 | guloso parcial | 123..14.666 (k=20..7) | **entrega incompleta** (k=8 → 94,46 %) |
| 7..20 | 5..6 | guloso/bloqueado | 429..7.286.923 | sem registro; custo proibitivo |

> A Mega-Sena com `k ≥ 7` **não** é um caso de "só rodar o guloso": `m=6` e
> `v=60` deixam ~50 M alvos; é preciso pipeline offline com bitsets de 64 bits
> e, provavelmente, construções (não busca cega). Decida em D6 se `t ≥ 5` é
> escopo ou recusa explícita.

## Apêndice B — Números de referência

- Combinações: `C(25,5)=53.130`; `C(25,11)=4.457.400`; `C(25,12)=5.200.300`;
  `C(25,13)=5.200.300`; `C(25,14)=4.457.400`; `C(25,15)=3.268.760`.
- Mega-Sena: `C(60,3)=34.220`; `C(60,4)=487.635`; `C(60,5)=5.461.512`;
  `C(60,6)=50.063.860`.
- Préço de uma aposta de `k` dezenas: `C(k, dezenasSorteadas) × preçoBase`
  (Lotofácil: base 15, R$ 3,50; Mega-Sena: base 6, R$ 6,00).
- Âncoras de qualidade: LF 15,t=11 = 53 blocos (LB 11); LF 15,t=12 = 275
  (LB 55); LF 15,t=13 = 3.154 nosso (2.838 é meta de fonte offline, **não
  verificável** — não citar como publicado); `20,10,10,6` = 10
  (LB 4); `25,15,15,14` = 50.783 (LB 22.382).
- Custo de verificação: `nº_blocos × C(k,t) + C(v,t)` marcações; LF t=11:
  ~24 M operações; MS t=4: ~1 M.

## Apêndice C — Contratos (para a IA implementadora)

**Request** (`POST /api/fechamento`): `loteria`, `universo?`, `fixos[]`,
`excluidos[]`, `k`, `t`, `maxApostas` (0 = ilimitado), `seed`,
`usarLottoDesign`, `garantiaCondicional`, `multicenario`, `otimizado`,
`usarCpSat`, `solver`, `cpSatTimeLimit`, `incluirBacktest`, `ordenacaoApostas`.

**Resposta**: `sucesso`, `universo`, `fixos`, `excluidos`, `k`, `t`,
`dezenasSorteadas`, `garantiaCondicional`, `tEfetivo`, `modo`, `totalApostas`,
`apostas[][]`, `cobertura{coberta,garantiaPercentual,...}`, `pisoCondicional`,
`multicenario[]`, `lottoDesign{v,k,m,t,blocos,piso,alvos,limiteInferior,fonte,verificado, tempoMs}`,
`limiteInferior`, `eficiencia`, `custo`, `aviso`.

**Registro lotto** (`lotto-<loteria>.json`): chave `"v,k,m,t"` →
`{v,k,m,t,blocos:[[1..v]...],fonte,limiteInferior,verificado,metodo?,certificado?}`.
**Registro cover** (`covers-<loteria>.json`): chave `"v,k,t"` →
`{v,k,t,blocos,fonte,limiteInferior,verificado}`.
Pontos são `1..v`; o runtime remapeia para as dezenas reais.

**Regra de escolha no runtime** (proposta): entre todos os candidatos, prefira
`piso ≥ t`; empate → menor nº de apostas; empate → menor preço; nunca prefira
um design `t' > t` com **mais** blocos que o design exato (hoje isso acontece).
