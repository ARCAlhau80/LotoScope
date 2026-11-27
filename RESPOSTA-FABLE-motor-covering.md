# RESPOSTA — Motor de fechamentos ótimos (covering + lotto design)

Resposta ao `BRIEF-FABLE-motor-covering.md` (e ao `BRIEF-FABLE-fechamento.md`).
Destinatário final: a IA que vai implementar. Tudo abaixo é acionável.

**Suposições**
1. "Garantir t" = piso de acertos em **todo** sorteio possível do universo canônico; prêmios/EV não entram (loteria justa: EV ∝ nº de apostas).
2. Fixos/excluídos reduzem o problema à tupla canônica `(v′,k′,m′,t′)`; a garantia é condicional a eles.
3. Request ≤ 2 s; tudo pesado é offline e versionado.
4. Mega-Sena com `k ≥ 7` e `t ≥ 5` é fora de escopo econômico (ver D6).
5. Medições abaixo foram feitas na API real em 27/11/2026 (seed 7, `maxApostas=0`).

---

## D1 — Taxonomia de decisão

Antes de qualquer tabela, **toda** requisição passa por uma normalização única:

```
v′ = v − |F| − |X|      k′ = k − |F|      m′ = m − |F|      t′ = t − |F|
```

e cai em exatamente um regime (teste nesta ordem):

| # | Regime | Condição | Resposta | Prova (1 linha) |
|---|---|---|---|---|
| R0 | **Impossível** | `t′ > min(k′, m′)` ou `k′ > v′` ou `m′ > v′` | erro 400 | não há como acertar mais que o sorteado/apostado |
| R1 | **Fixos bastam** | `t′ ≤ 0` | 1 aposta qualquer (fixos + k′ dezenas) | os próprios fixos dão `t` |
| R2 | **Trivial** | `t′ ≤ k′ + m′ − v′` | **1 aposta** | pigeonhole: `|B∩D| ≥ k′+m′−v′` para todo `D` |
| R3 | **Turán / cobertura** | `t′ = m′` (com `k′ ≥ m′`) | `T(v′, k′… )` — hoje enumeração `C(v′,k′)` | `|B∩D| ≥ m′ ⇔ D ⊆ B`; é um sistema de Turán, não lotto |
| R4 | **Cover clássico** | `t′ = k′` (com `k′ ≤ m′`) | `C(v′,k′,t′)` = cover | `|B∩D| ≥ k′ ⇔ B ⊆ D` |
| R5 | **Lotto, forma direta** | `k′ ≤ v′/2` ou `C(v′,m′) ≤ 4·10⁶` | `L(v′,k′,m′,t′)` | definição |
| R6 | **Lotto, forma dual** | `k′ > v′/2` (blocos grandes) | `L(v′, v′−k′, v′−m′, t′ − (k′+m′−v′))` | `|B∩D| = k′+m′−v′ + |Bᶜ∩Dᶜ|` |
| R7 | **64 bits / offline** | `v′ > 30` | só registro; nunca construir no request | máscaras TS são 30 bits |

Aplicação ao grid pedido:

**Lotofácil (v=25, m=15)**

| k | t | Regime | Método | Melhor hoje → meta | Status |
|---:|---|---|---|---|---|
| 15 | 5..9 | R5 | registro | 1,2,2,2,3 | **ótimo provado** (LB=blocos) |
| 15 | 10 | R5 | LNS block-side + ILP sobre pool | 12 (LB 4) → ≤ 9 | aberto |
| 15 | 11 | R5 | idem | 53 (LB 11) → ≤ 45 | aberto |
| 15 | 12 | R5 | publicado | 275 (LB 55) | aceitar |
| 15 | 13 | R5 | gerar (meta 2.838, não importável) | 3.154 (LB 671) | aberto |
| 15 | 14 | R5 | publicado | 50.783 | aceitar |
| 15 | 15 | R3 | enumeração | 3.268.760 | sem redução possível |
| 16..20 | ≤ k−10 | **R2** | 1 aposta | **28/10/4/4/4 → 1** | **bug de seleção** |
| 16 | 7 | R6 | **fórmula fechada (4.8)** | 28* → **2** (ótimo) | publicar |
| 16 | 8..10 | R6 | dual `L(25,9,10,t−6)` | 28* → ≤ 6 (LB 2) | gerar |
| 17 | 8 | R6 | **fórmula fechada (4.8)** | 10* → **2** (ótimo) | publicar |
| 17 | 9..10 | R6 | dual `L(25,8,10,t−7)` | 10* → ≤ 4 (LB 2) | gerar |
| 18 | 9 | R6 | **fórmula fechada (4.8)** | 4* → **3** (ótimo) | publicar |
| 18 | 10 | R6 | dual `L(25,7,10,2)` | 4* → ≤ 3 (LB 2) | gerar |
| 19 | 10 | R6 | **fórmula fechada (4.8)** | 4* → **3** (ótimo) | publicar |
| 16..20 | 11 | R6 | registro | 28/10/4/4/4 | k=20 ótimo; demais: LB 5/3/2/2 |
| 20 | 12 | R6 | medido | **4** (LB 2) | verificado, publicar |
| 20 | 13 | R6 | medido | **16** (LB 4) | verificado, publicar |
| 19 | 12 / 13 | R6 | medido | **6** / **44** (LB 3 / 7) | publicar |
| 18 | 12 | R6 | medido | **22** (LB 4) | publicar |
| 17 | 12 | R6 | medido | **56** (LB 8) | publicar |
| 20 | 14 | R6 | dual `L(25,5,10,4)` | não fechou em 19 s (vol 16) | offline |
| 20 | 15 | **R3** | Turán `T(25,10,5)` | hoje 1.293 (guloso); LB 211 | offline |
| 16 | 12 | R6 | dual `L(25,9,10,6)` | hoje 16.791 (guloso) | offline |
| 18 | 13 | R6 | dual `L(25,7,10,5)` | hoje 3.763 (guloso) | offline |
| 16..19 | 14..15 | R6/R3 | — | sem design | offline (ver D3) |

`*` = design de `t` maior reutilizado.

**Mega-Sena (v=60, m=6)** — tudo R7.

| k | t | Regime | Método | Situação → ação |
|---:|---|---|---|---|
| 6 | 3 / 4 | R4 (cover) | registro | 1.950 / 37.995 — aceitar; marcar `verificado` offline |
| 6 | 5 / 6 | R4/R3 | — | LB 910.260 (R$ 5,4 M) — **recusar explicitamente** |
| 7..20 | 3 | R5 | lotto offline (bitset 64) | sem registro → gerar; LBs 58..4 |
| 7..20 | 4 | R5 | lotto offline | **hoje entrega 94 % como sucesso** → gerar + recusar parcial |
| 7..20 | 5..6 | R5/R3 | — | R$ milhões; recusar com mensagem de custo mínimo |

---

## D2 — Algoritmos

### 2.1 Representação (comum a tudo)

```
alvo    = m′-subconjunto do universo canônico, indexado por rank combinatório (0..C(v′,m′)−1)
bloco   = máscara uint64 (v′ ≤ 60) ; k′ bits
coberto = bitset de C(v′,m′) bits  (LF: 3,27 M bits = 400 KB ; MS: 50 M bits = 6,25 MB)
cobre(B, D) = popcount(B & D) ≥ t′
```

Dois índices opcionais, só quando cabem na memória:
- `cob[j]` = lista dos alvos cobertos pelo candidato `j` (CSR). Tamanho `Σ_i C(k′,i)C(v′−k′,m′−i)` por bloco.
- `rev[a]` = candidatos que cobrem o alvo `a`. É o que permite ganho incremental O(1).

Regra: se `pool × alvos_por_bloco ≤ 4·10⁸`, use CSR+rev (como o covergen); senão use **lazy greedy** (seção 2.2).

### 2.2 Greedy com poda e parada

```
G(pool, alvos):
  ganho[j] = |cob[j]|                       # ou estimado por amostra
  heap por ganho (lazy: reavalia só o topo)
  enquanto existir alvo descoberto:
     j = pop(heap); recalc ganho[j] sobre descobertos; se ganho[j] < topo → push, continue
     adiciona j; marca cob[j]; para cada a∈cob[j] recém-coberto: ganho[i]-- ∀ i∈rev[a]
  PODA: para cada bloco B da solução (ordem decrescente de redundância):
     se todo alvo de B tem contador ≥ 2 → remove B, decrementa contadores
  retorna solução
```

Desempate: aleatório entre os `topK=3` melhores (multi-restart). Parada: `descobertos = 0`.

A poda é barata mas **rende pouco**: nos casos medidos removeu 6, 13, 25 e 144
blocos em `t=9..12`, isto é 0,2–0,4 % do total. O ganho real vem de pool maior,
não da poda — não dimensione o orçamento esperando 3–10 %.

### 2.3 LNS no lado dos blocos — por que o atual não reduziu e o que muda

O LNS do covergen (90–120 s em `C(25,15,9..12)`) falhou por três causas: (a) **pool de 1–2,5 %** dos `C(25,15)` blocos — o reparo só podia escolher entre candidatos pré-amostrados; (b) destruição por alvo único (vizinhança pequena); (c) reparo guloso idêntico ao construtor, logo recria a mesma solução.

Correções:

```
LNS_blocos(S):
  repetir até tempo:
     escolhe alvo a aleatório; R = {B ∈ S : cobre(B,a)} ∪ {r blocos aleatórios}, |R| ∈ [3, 8]
     S' = S \ R ; U = alvos agora descobertos (contadores → 0)
     # reparo SEM pool: constrói blocos a partir de U
     enquanto U ≠ ∅:
        B = bloco que maximiza |{d∈U : popcount(B & d) ≥ t′}| via
            (i) semente = um d∈U; (ii) troca 1-por-1 de dezenas (hill-climb, 2–3 passes)
        S' += B ; U -= cobertos(B)
     Δ = |S'| − |S| ; aceita se Δ < 0, ou Δ = 0 (platô), ou exp(−Δ/T) ; tabu nos removidos por 10 it.
  retorna melhor S
```

Complemento obrigatório: **ILP de repolimento** — fixa 80 % da solução, libera 20 % + 2.000 candidatos gerados pelos alvos frágeis (contador = 1), resolve set-cover com CP-SAT 30 s, aceita se menor. Isso fecha os 1–2 blocos que o LNS não acha. Essa combinação (LNS sem pool + ILP local) é o que levou `20,10,10,6` de 11 para 10.

### 2.4 Formulação ILP/CP-SAT

```
x_j ∈ {0,1}  para cada candidato j
min Σ x_j
s.a. Σ_{j ∈ rev[a]} x_j ≥ 1   ∀ alvo a
     Σ x_j ≤ UB − 1             (UB = melhor conhecido; força melhoria)
quebra de simetria: fixa o primeiro bloco = {1..k′}; ordena blocos lexicograficamente via x_j ≤ x_{j−1} dentro de órbitas quando o pool é fechado por um grupo
```

Viável diretamente quando `alvos ≤ 2·10⁵` e `pool ≤ 5·10⁴` (dual da Lotofácil cabe). Acima disso: **column generation** — LP relaxado com dual `y_a`, pricing = achar bloco maximizando `Σ_{a coberto} y_a` (mesmo hill-climb de 2.3), adicionar colunas até preço ≤ 1, depois branch no ILP restrito.

### 2.5 Dual de complementos — quando é obrigatório

Sempre que `k′ > v′/2`. Efeitos na Lotofácil: blocos de 16..20 viram 9..5; `t′` vira `t′ − (k′+m′−v′)`, frequentemente 1–4.

Com `t_dual = 1` o problema é: blocos `A` de tamanho `k_d = v′−k′` que precisam
**tocar** todo `m_d = v′−m′`-subconjunto. O mínimo é **exato e fechado**:

```
r = ⌊m′ / (v′ − k′)⌋ + 1          # = ⌊(v′ − m_d)/k_d⌋ + 1
```

Prova: com `A₁..A_r` de união `min(v′, r·k_d)` (disjuntos quando `r·k_d ≤ v′`),
a interseção dos complementos tem `max(0, v′ − r·k_d)` elementos. Se
`r·k_d ≤ v′ − m_d`, essa interseção tem ≥ `m_d` elementos e existe um
`m_d`-subconjunto que foge de todos os blocos → falha. Se `r·k_d > v′ − m_d`,
a interseção tem < `m_d` elementos → todo alvo toca algum bloco. É por isso que
`25,20,15,11 = 4` é ótimo (`⌊15/5⌋+1`), e o mesmo argumento resolve de graça
`16,7`, `17,8`, `18,9` e `19,10` (ver 4.8).

### 2.6 Construções para v = 60

Não use busca cega. Ordem:
1. **Importar**: La Jolla (`C(60,6,3)`, `C(60,6,4)`) e lottodesigns.org para `L(60,k,6,t)`; verificar e selar.
2. **Cíclicas**: tome `Z₅₉ ∪ {∞}` ou `Z₆₀`; blocos-base `B₁..B_r`, design = órbitas `{B_i + g}`. Avaliar cobertura só das órbitas de alvos (redução ~60×). Buscar `B_i` por SA sobre blocos-base.
3. **Produto/partição**: particione 60 em grupos de 10/12/15 e use designs pequenos já ótimos dentro dos grupos — dá UB rápido e honesto para `t ≤ 3`.
4. Greedy lazy + LNS 64 bits só para fechar o gap.

### 2.7 Limites inferiores e certificados

- **Schönheim** (cover) e **volume** (lotto). Guardar o **maior**.
- **LB para lotto** — use só estes três:
  (i) **volume** `⌈C(v′,m′) / Σ_{i≥t′} C(k′,i)·C(v′−k′, m′−i)⌉`;
  (ii) **volume real** `⌈C(v′,m′) / max_B cobertura(B)⌉`, com a contagem exata do
  melhor bloco (não a fórmula);
  (iii) **dual do set-cover** (relaxação de empacotamento:
  `max Σ y_a` s.a. `Σ_{a∈cob(B)} y_a ≤ 1` para todo bloco `B`).
- **Não use** a recursão de Schönheim `⌈v/k · L(v−1,k−1,m−1,t−1)⌉` para lotto.
  Ela só é válida quando `t = m` (aí o objeto é um covering). Contraexemplo
  verificado: `L(8,4,5,2) = 2` (duas metades de 8; pigeonhole dá ≥3 acertos em
  uma delas), mas a recursão exige `⌈8/4⌉·L(7,3,4,1) = 2·2 = 4`. Usá-la produz
  LB acima do ótimo e, pior, "ótimo provado" falso.
- **Otimalidade provada**: CP-SAT com `UB−1` devolve `INFEASIBLE` sobre pool **completo** (`C(v′,k′)` colunas) → ótimo. Viável para `C(v′,k′) ≤ 5·10⁵` (duais LF: `C(25,5..9)` ok).
- **Certificado barato**: o bitset de cobertura é a prova; armazene `sha256(blocos)` + `verificadoEm` + `metodo`; o teste recalcula.

### 2.8 Verificação

Exaustiva sempre que `alvos ≤ 6·10⁷` (inclui MS). Custo: `Σ_B alvos_por_bloco` marcações (LF k=15,t=11: 53 × ~1 M; MS k=10,t=4: ~2,7·10⁵ por bloco). Complexidade dual (LF `k ≥ 16`): marque a "bola" de cada complemento com 0..(v′−k′−t_dual) trocas, como já feito no verificador atual.

### 2.9 Métrica por família (corrige L6)

| Família | Métrica única | O que a UI mostra |
|---|---|---|
| cover | `tSubsetsCobertos / tSubsetsTotal` | "100 % dos t-subconjuntos" |
| lotto | `piso ≥ t′` e `falhas = 0` | "piso 11 garantido em 3.268.760 sorteios" |

Proibido reportar `garantiaPercentual` de cover para um lotto design. Campo novo `garantia: {tipo:'cover'|'lotto'|'trivial'|'completa', ok:boolean, piso, alvos, falhas}`.

---

## D3 — Pipeline offline

```
designgen matrix  → lista tuplas canônicas faltantes/gap > 1,5×LB   (dados/matriz-covering.json)
designgen lb      → LB (Schönheim/volume/refinado) por tupla
designgen build   → greedy + poda + LNS(sem pool) + ILP local ; --warm de (t−1) e de (k−1) via remoção de ponto
designgen verify  → exaustivo / bola ; grava sha256 + metodo + tempo
designgen prove   → CP-SAT UB−1 em pool completo quando C(v′,k′) ≤ 5·10⁵
designgen publish → merge no JSON do registro se (verificado ∧ blocos < atual) ; nunca sobrescreve chave sem reduzir
```

- Linguagem: **Python + numpy** para orquestração/verificação; núcleo greedy/LNS em **C#** (estender `covergen` para 64 bits e para lotto) **ou** numba — escolha um; não os dois.
- Orçamento: LF duais (k=16..20): ≤ 5 min cada; LF `k=15,t=10..11`: 2 h com LNS+ILP; MS `k=7..20,t=3..4`: 30 min cada (construções) + 1 h LNS. Total < 1 dia de CPU em 8 threads.
- Determinismo: seed na CLI; registro grava `seed`, `versaoAlgoritmo`.
- Warm-start (direção correta): um design válido para `t+1` **também** vale para
  `t` (piso mais fraco) → gere de `t` alto para baixo e use o design anterior
  como ponto de partida, podando depois. Na direção `k−1 → k`, acrescentar uma
  dezena a cada bloco só aumenta as interseções: o resultado já é válido e serve
  de ponto de partida para o LNS. O contrário (usar um design de `t` como base
  para `t+1`) é inválido e não deve ser feito.
- Política de falha: publicar somente verificado; parcial vai para `dados/parciais/` com `falhas` e nunca entra no app.
- Versionamento: `registro.versao`, arquivo por loteria, teste de regressão compara com snapshot anterior (nunca aumenta blocos para a mesma chave).

---

## D4 — Especificação para a IA implementadora

### 4.1 `dashboard/src/lib/fechamento/canonico.ts` (novo)

```ts
export interface TuplaCanonica { v: number; k: number; m: number; t: number; universo: number[]; fixos: number[]; excluidos: number[] }
export type Regime = 'impossivel'|'fixos_bastam'|'trivial'|'turan'|'cover'|'lotto_direto'|'lotto_dual'|'offline_only';
export function canonizar(v: number, m: number, universo: number[], fixos: number[], excluidos: number[], k: number, t: number, garantiaCondicional: boolean): TuplaCanonica;
export function classificar(tc: TuplaCanonica): Regime;      // ordem R0..R7 de D1
export function apostaTrivial(tc: TuplaCanonica, seed: number): number[]; // fixos + k′ dezenas ordenadas
export function limiteInferior(tc: TuplaCanonica, regime: Regime): number; // max(Schönheim, volume, refinado)
```
Testes: tabela de D1 (cada linha é um caso); propriedade `|F|+|X| ≤ v` ⇒ tupla válida; `t′ ≤ k′+m′−v′` ⇒ 1 aposta passa em `verificarLottoDesign`.
Só subtrair `|F|` de `m` e `t` quando `garantiaCondicional=true`; sem a condição,
o pior caso é o sorteio não conter nenhum fixo. Não passar `tEfetivo` já reduzido
e subtrair os fixos uma segunda vez.

### 4.2 `dashboard/src/lib/fechamento/selecao.ts` (novo) — substitui a lógica espalhada em `route.ts` (linhas ~837–1089)

```ts
export interface Candidato { origem: 'trivial'|'dual_t1'|'cover'|'lotto_exato'|'lotto_t_maior'|'lotto_derivado'|'wheel'|'completa'; apostas: number[][]; piso: number; verificado: boolean; fonte: string; limiteInferior: number }
export function coletarCandidatos(tc: TuplaCanonica, regime: Regime, loteria: string): Candidato[];
export function escolher(cands: Candidato[], t: number, maxApostas: number, precoAposta: number): Candidato | null;
```
Regra de `escolher`: filtra `piso ≥ t′` → menor `apostas.length` → menor preço → preferir `verificado`. **Nunca** devolver `lotto_t_maior` se `trivial` ou `lotto_exato` tem menos blocos (corrige L2). Testes: LF k=20,t=5 → 1; LF k=15,t=11 → 53; LF k=16,t=11 → 28.

### 4.3 `dashboard/app/api/fechamento/route.ts` (alterar)

1. `usarLottoDesign` default → **true**; aceitar `estrategia: 'auto'|'cover'|'lotto'` (`auto` = `escolher`).
2. Guarda de limite prático usa `limiteInferior(tc, regime)` do regime real (corrige L8).
3. Se a cobertura final `< 100 %` e `!permitirParcial` → **422** com erro,
   métrica e apostas parciais (`{sucesso:false, parcial:true, apostas, cobertura,
   custo, ...}`). A UI exibe as combinações com o rótulo **“garantia não
   confirmada”**; não descarta o payload, nem o apresenta como design garantido
   (corrige L5).
4. Resposta ganha `garantia: {...}` (D2.9) e `regime`; `cobertura` antigo mantido só para covers.
5. `maxApostas` default `0` na API e na UI; estratégia `cover` pode manter um
   limite explícito escolhido pelo usuário.

### 4.4 Registro — schema v2 (aditivo)

```json
{ "v":25,"k":5,"m":10,"t":2,"blocos":[[...]],"fonte":"...","limiteInferior":2,
  "verificado":true,"metodo":"dual+lns+ilp","seed":7,"sha256":"...","verificadoEm":"2026-11-27",
  "otimo":false,"gap":2.0 }
```
Chaves lotto `"v,k,m,t"`, cover `"v,k,t"`. `tools/designgen/publish.py` valida o schema e recusa aumento de blocos.

### 4.5 `tools/designgen/` (novo, Python + numpy; núcleo opcional em C#)

CLI: `designgen build --loteria lotofacil --v 25 --k 5 --m 10 --t 2 --seed 7 --time 300 --warm c.json --out d.json`; `verify d.json`; `prove d.json --time 600`; `matrix`; `publish d.json`.
Módulos: `bitset.py` (uint64, rank combinatório), `greedy.py` (lazy + CSR quando cabe), `lns.py` (D2.3), `ilp.py` (CP-SAT, column generation), `dual.py`, `lb.py`, `verify.py`, `cyclic.py` (v=60).
Testes: `L(20,10,10,6)` reencontra ≤ 10 em ≤ 120 s; dual `L(25,5,10,1)` = 4 exato; verificação detecta design com 1 bloco removido.

### 4.6 Importações imediatas (sem algoritmo)

- **Nada a importar em t=12 e t=14**: `275` (Rosario Marino) e `50.783` (BigMax
  e Weber Azevedo) já estão no registro e vêm de
  [LottoDesigns.org](https://lottodesigns.altervista.org) — ver
  `tools/lotto-design/README.md`.
- `25,15,15,13 = 2.838` **não é importável**: a fonte (WeEf) saiu do ar e o valor
  não é verificável. Trate como **meta** do `designgen` (−11 % sobre os 3.154
  atuais), nunca como fonte. Só publique depois de verificar 100 % dos alvos.
- Duais medidos hoje e já verificados pela API: `20,12→4`, `20,13→16`, `19,12→6`, `19,13→44`, `18,12→22`, `17,12→56` — gravar no registro com `fonte: 'LotoScope complementos'`.

### 4.7 Testes de aceite (pytest + tsc)

- `test_canonico.py`: 100 % das células de D1 classificadas corretamente.
- `canonico.ts`/`selecao.ts` são TS e o projeto **não** tem vitest/jest: use o
  runner nativo (`node --test src/lib/fechamento/*.test.ts`, verificado no Node
  24.14 deste repo, sem dependência nova) e mantenha o código *erasable* (sem
  `enum`/`namespace`/parameter properties). Os testes `.py` cobrem registros,
  fórmulas e a API.
- `test_selecao.py`: os 3 casos de 4.2 + "nenhum `t_maior` com mais blocos que trivial".
- `test_api_garantia.py`: MS k=8,t=4 devolve 422; LF k=15,t=11 default devolve 53 com `garantia.ok=true`.
- `test_registry_v2.py`: sha256 bate; nenhum `verificado:true` falha na reverificação (`LOTOSCOPE_SLOW=1`).
- Observabilidade: log estruturado `{regime, origem, blocos, LB, ms}`; rollback = `estrategia:'cover'` restaura o comportamento antigo.

### 4.8 Casos resolvidos por fórmula fechada (sem busca)

Quando `t_dual = 1` — isto é, `t′ = k′ + m′ − v′ + 1` — o dual é
`L(v′, k_d, m_d, 1)` com `k_d = v′−k′` e `m_d = v′−m′`. O mínimo é exato
(prova em D2.5):

```
r = ⌊m′ / (v′ − k′)⌋ + 1
```

Construção em O(v), válida também quando `r·k_d > v′`: `A_i` = janela cíclica
`{j mod v′ : i·k_d ≤ j < (i+1)·k_d}` (as janelas ladrilham o ciclo, então
`|∪A_i| = min(v′, r·k_d)`) e `B_i = universo \ A_i`; cada aposta é um `B_i`.
Nada de guloso, nada de LNS.

| célula (LF) | `k_d` | `r` | hoje | custo hoje | custo ótimo | economia/concurso |
|---|---:|---:|---:|---:|---:|---:|
| 16, t=7 | 9 | **2** | 28* | R$ 1.568 | R$ 112 | R$ 1.456 |
| 17, t=8 | 8 | **2** | 10* | R$ 4.760 | R$ 952 | R$ 3.808 |
| 18, t=9 | 7 | **3** | 4* | R$ 11.424 | R$ 8.568 | R$ 2.856 |
| 19, t=10 | 6 | **3** | 4* | R$ 54.264 | R$ 40.698 | R$ 13.566 |
| 20, t=11 | 5 | **4** | 4 | R$ 217.056 | R$ 217.056 | já ótimo |

`*` = design de `t` maior reutilizado. Atenção: `18, t=9` e `19, t=10` são **3**,
não 2 — com 2 blocos a união dos complementos deixa ≥ 10 dezenas de fora e existe
alvo que foge de ambos. Não arredonde a fórmula para baixo.

Assinatura (em `canonico.ts`, sem solver):

```ts
/** r mínimo de L(v,k,m,t) quando t_dual = 1; null caso contrário. */
export function blocosDualT1(v: number, k: number, m: number, t: number): number | null;
/** Design ótimo (blocos de tamanho k, pontos 1..v) quando t_dual = 1. */
export function designDualT1(v: number, k: number, m: number): number[][];
```

Aceite (`dashboard/src/lib/fechamento/canonico.test.ts`):

- `blocosDualT1(25,16,15,7) === 2`, `(25,17,15,8) === 2`, `(25,18,15,9) === 3`,
  `(25,19,15,10) === 3`, `(25,20,15,11) === 4`; `(25,16,15,8) === null`.
- `designDualT1` devolve `k`-blocos distintos e `verificarLottoDesign` aprova os
  5 casos.
- `probe_api`: LF 19,t=10 devolve **3** apostas com `modo:'dual_t1'` e
  `otimo:true`; LF 18,t=9 devolve **3** (não 2); tempo < 50 ms em ambos.
- Nenhuma célula desta seção pode cair no construtor por complementos.

---

## D5 — Priorização econômica

| # | Item | Esforço | Economia por concurso (medida) | Meta verificável |
|---|---|---|---|---|
| 1 | **Seleção correta + default lotto** (4.1, 4.2, 4.3-1) — captura L1, L2 | 1–2 dias | LF 15,11: 13.924→53 (**R$ 48,5 mil**); k=20,t≤10: 4→1 (**R$ 162 mil**); k=20,t=11 default: 198→4 (**R$ 10,5 M**) | testes 4.7; `probe_api` mostra ≤ LB×5 em todas as células com registro |
| 2 | **Honestidade** (4.3-3, 2.9, L5, L6, L8, L9) | 1 dia | evita venda de 19.498 apostas (R$ 3,3 M) e de 1.293 apostas de k=20 (R$ 70,2 M) sem garantia | MS 8,4 → 422; LF 20,15 → 422; nenhum `sucesso:true` com `< 100 %` |
| 3 | **Publicar o que já existe** (4.6) + **fórmula fechada** (4.8) | 0,5 dia | k=20,t=12/13 e k=17..19,t=12/13 passam a ser instantâneos e verificados; 4.8: 16,7→**2**, 17,8→**2**, 18,9→**3**, 19,10→**3** (**R$ 21,7 mil**) | chaves novas no registro; `otimo:true` nas 4 células de 4.8; tempo < 1 s |
| 4 | **Duais faltantes LF** (k=16 t=8..10; k=17 t=9..10; k=18 t=10; k=19 t=13; k=16..19 t=14) via `designgen build` | 2–3 dias | 28*→≤6 em k=16; 10*→≤4 em k=17 (R$ 2,9 mil) | cada chave `verificado:true`, gap ≤ 3× |
| 5 | **Mega-Sena offline** (k=7..20, t=3..4; 64 bits + cíclicas) | 4–6 dias | de "parcial" para garantido; k=10,t=4: LB 186 → meta ≤ 400 (R$ 504 mil vs. inviável hoje) | registro MS ≥ 28 chaves verificadas |
| 6 | **LNS sem pool + ILP local** em LF k=15, t=10..11 | 3–5 dias | 12→≤9 (R$ 10,50); 53→≤45 (R$ 28) — baixo R$, alto valor de marca | gap ≤ 2,5× |
| 7 | Turán `T(25,10,5)` (k=20,t=15) e `k=20,t=14` | research | 1.293→? (LB 211; R$ 54 mil/aposta) | só se houver tempo |

Ordem: 1 → 2 → 3 (uma semana, sem pesquisa) e só depois 4 → 5 → 6.

### Estado da execução (27/11/2026)

- Publicadas e exaustivamente verificadas mais 6 chaves: `25,16,15,8→2`,
  `25,16,15,9→3`, `25,16,15,10→5`, `25,17,15,9→3`,
  `25,17,15,10→3`, `25,18,15,10→3`.
- Os casos `t=14` para `k=16..19` não fecharam no orçamento de ~100 s por caso;
  permanecem pesquisa, não foram publicados.
- Corrigida a normalização condicional: para um fixo e LF `k=15,t=12`,
  a tupla é `(24,14,14,11)`, não `(24,14,14,10)`. Um fixo só reduz `m,t`
  uma vez, e somente quando a garantia é explicitamente condicional.
- Se nenhum design Lotto completo for encontrado, a API ainda devolve HTTP 422
  por padrão, mas inclui as apostas parciais no payload. A UI agora as mostra
  como **garantia não confirmada**. A percentagem de t-subconjuntos é métrica
  de covering e, sozinha, não prova falha nem sucesso do piso Lotto.

---

## D6 — Riscos e limites

**Impossível** (recusar com 400): `t′ > min(k′,m′)`; Mega-Sena `t > 6`; Lotofácil `t > 15`.

**Não vale o custo** (recusar com mensagem de custo mínimo = LB × preço): MS `k=6, t=5` (≥ 910 mil apostas, R$ 5,4 M); MS `k ≥ 7, t ≥ 5`; LF `k ≥ 16, t = 15` acima de ~300 apostas de k=20 (≥ R$ 16 M). Em modo "forçar", gerar só offline.

**Entrega sem garantia hoje (L9)** — os dois piores casos do app, mais caros que o
MS 8,4: `LF k=20, t=15` devolve **1.293 apostas (R$ 70,2 M)** e `k=20, t=14`
devolve **655 (R$ 35,5 M)**, ambos com `sucesso:true` e `piso:null`. Até o item 2
do D5 entrar, esses casos precisam de aviso explícito; depois, 422 sem
`permitirParcial`. Nenhum dos dois pode exibir `otimo:true`: os LBs são 211 e 16
e não há prova.

**Não provado** (declarar `gap`): LF `k=15, t=10..14`; todos os duais com `gap > 1`; toda a Mega-Sena. Nunca escrever "mínimo" na UI sem `otimo:true`.

**Garantia condicional**: com fixos/excluídos, vale apenas se os fixos saírem e os excluídos não; probabilidade `C(v′,m′)/C(v,m)` (5 fixos na LF: 5,65 %). A UI deve mostrar essa probabilidade e o piso para `f−1, f−2` fixos (multicenário já existe).

**Filtros de tela**: categorias/repetidas/posições **quebram** a garantia de um design verificado. Ou se aplica design e se ignora filtro (com aviso), ou se roda reparo e se declara "não verificado". Nunca os dois silenciosamente.

**Riscos de implementação**: (i) `maxApostas=200` continua descartando designs grandes se a mudança 4.3-5 não for feita; (ii) o registro é importado no bundle do Next — acima de ~10 MB por arquivo, mover para leitura em runtime (`fs`) no servidor; (iii) `removerApostasRedundantes` com semântica de cover **destrói** lotto designs — manter o bypass; (iv) OR-Tools no servidor é opcional; a seleção (item 1) não pode depender dele.
