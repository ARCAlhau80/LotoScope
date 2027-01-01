# BRIEF — Fable: entregar PLANO (sem executar) para otimizar L(60,6,6,4)

> Objetivo: o Fable **não executa nada**. Ele entrega um plano acionável,
> passo a passo, que o executor (outro agente com ferramentas nesta máquina)
> vai rodar depois. O Fable não precisa de repositório nem ferramentas.
> Resposta esperada: plano em português, objetivo, sem código longo além de
> comandos/pseudocódigo, ≤ 900 palavras (ou até 1.500 se incluir tabelas).

## Pedido para o Fable

Você está ajudando a planejar a otimização de um **lotto design L(60,6,6,4)**:

- Universo: 60 dezenas (1..60);
- Blocos: 6 dezenas distintas;
- Garantia obrigatória: **todo** subconjunto de 6 dezenas (todos os
  `C(60,6) = 50.063.860` sorteios) precisa ter interseção **≥ 4** com pelo
  menos um bloco (quadra garantida em 100% dos sorteios);
- Objetivo: **minimizar o número de blocos**;
- Recorde público conhecido: **8.305 blocos** (não temos o arquivo livre);
- Limite inferior provado: **3.427 blocos** (folgado; gap ~2,43×);
- Custo: cada bloco = R$ 6 na Mega-Sena.

### Estado atual (já verificado exaustivamente)

- Design original importado do LDDr (2017): **8.327 blocos**.
- Design já otimizado localmente e verificado (50.063.860 sorteios, 0 falhas,
  pior caso = 4): **8.324 blocos** (`dados/otimizados/60-6-6-4_8324.txt`).
- Como chegamos ao 8.324: solver WLS externo `wlsm2big`
  (github.com/WynandVStaden/covering-design-records, `vktm/wlsm2big.cpp`,
  shrink mode a partir de cobertura completa):
  - 8.327 → 8.325 em ~45 s (seed 1);
  - 8.325 → 8.324 em ~2 min (seed 12, 180 s, 4 threads);
  - ~400 steps/s em 4 threads; máquina tem 16 threads e 64 GB RAM.
  - Parâmetros usados: `POOL=2000 POOL_REFRESH=500 NORESET=1 BUMP_GROWTH=30
    LEVEL_BUDGET=3000 GROWTH=50 REVERT_SECS=120 STALL=90`;
    comando: `wlsm2big_omp.exe 60 6 4 6 8324 300 <seed> <init.txt> 1000 5 8300`.
- Estatísticas do design original de 8.327: dos 50,06M de sorteios,
  19,44M eram cobertos exatamente 1 vez, 2,11M duas vezes, e o máximo era 44
  vezes; blocos tinham de 1 a ~3.556 alvos únicos (mediana ~2.406). Alguns
  blocos tinham pouquíssimos alvos exclusivos (ex.: 1, 12, 13, 16...).
- Trocas locais 2→1 e 3→2 via CP-SAT nos blocos de baixa cobertura exclusiva
  foram testadas e não acharam redução.
- Verificação exaustiva local: `verificar_lotto_m6(60, 6, blocos, 4)` →
  precisa retornar `(4, 0, 50063860)`. Leva ~22 s.

### Restrições para o plano

1. A garantia de 100% dos sorteios com ≥4 acertos é **inviolável**.
   Não considerar fixos/excluídos, baixar `t`, amostragem, duplicar blocos ou
   mudar o universo.
2. O executor só tem ferramentas locais (Python/numpy/scipy, OR-Tools CP-SAT,
   `wlsm2big` já compilado, 16 threads, 64 GB RAM). Nada de clusters/GPU.
3. Primeiro marco: **≤ 8.323** blocos. Meta aspiracional: **< 8.305**.
4. Cada experimento deve terminar com verificação exaustiva e, se melhorar,
   salvar o arquivo com o número de blocos no nome em `dados/otimizados/`.
5. Não sobrescrever o registro/dashboard sem autorização.
6. Ser realista: ganho por bloco é R$ 6; mesmo o recorde 8.305 economizaria só
   R$ 132 vs o original. O desafio é combinatório.

### O que o Fable deve entregar (somente o plano)

Responda com estas seções, sem executar nada:

1. **Diagnóstico**: o que os números acima sugerem sobre onde está o espaço de
   melhoria e por que o WLS desacelerou em 8.324.
2. **Plano em fases** (Fase 0..N), cada uma com objetivo, método, parâmetros
   concretos (seeds, threads, tempos, env vars), comando/pseudocódigo e
   critério de sucesso/parada.
   Priorize o que tem melhor relação ganho/custo:
   - continuar WLS (como variar seeds, pool, tenure, cands, PAIRX, LAZY,
     reinícios, perturbações, multi-start);
   - busca local/LNS em bloco (destruir k blocos, reparar com CP-SAT/set-cover
     apenas nos alvos órfãos; janelas de alvos; ILP);
   - trocas estruturais (2→1, 3→2, permutações/relabelamentos, derivar de
     designs menores, construções);
   - critérios para abandonar uma linha e mudar de estratégia.
3. **Loop operacional recomendado** para o executor: o que rodar em paralelo,
   quanto tempo por rodada, quando salvar, quando parar, como registrar.
4. **Checklist de verificação e entrega** (comando exato de verificação,
   validações de formato, onde salvar, o que reportar).
5. **Riscos e expectativa realista**: chance de chegar a 8.323 / 8.305 / abaixo,
   principais gargalos e o que NÃO vale a pena tentar.

Não escreva código longo; comandos/pseudocódigo curtos são suficientes.
