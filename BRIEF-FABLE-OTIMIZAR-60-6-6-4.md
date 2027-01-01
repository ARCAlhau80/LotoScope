# BRIEF — Otimizar o lotto design L(60,6,6,4) sem perder a garantia

> Handoff autocontido para um agente com ferramentas (Python + C++/OpenMP) na
> mesma máquina/repositório `C:\Users\AR CALHAU\source\repos\LotoScope`.
> Objetivo: reduzir o número de blocos do design `60,6,6,4` partindo do
> melhor design já verificado (8.324 blocos) e tentar superar o recorde
> público conhecido (8.305 blocos).

## Missão

Reduzir o número de blocos de um **L(60,6,6,4)**:

- 60 dezenas (1..60);
- cada bloco tem 6 dezenas distintas;
- **garantia inviolável**: todo sorteio de 6 dezenas (todos os `C(60,6) =
  50.063.860` subconjuntos) precisa ter interseção **≥ 4** com pelo menos um
  bloco (quadra garantida em 100% dos sorteios).

Meta principal: **menos blocos**. Meta aspiracional: **< 8.305** (recorde
público conhecido no Covering Repository). Primeiro marco: **≤ 8.323**
(melhorar o 8.324 atual).

## Estado atual (já medido e verificado)

| Design | Blocos | Custo (R$ 6/bloco) | Status |
|---|---:|---:|---|
| Original LDDr 2017 (`lotto-megasena.json`) | 8.327 | R$ 49.962,00 | verificado |
| **Otimizado atual** | **8.324** | **R$ 49.944,00** | **verificado exaustivamente** |
| Recorde público conhecido | 8.305 | R$ 49.830,00 | não temos arquivo livre |
| Limite inferior provado | 3.427 | — | gap 2,43× |

Arquivos:
- Design atual otimizado (8324 blocos, um bloco por linha, dezenas 1..60):
  `dados/otimizados/60-6-6-4_8324.txt`
- Metadados do design atual: `dados/otimizados/60-6-6-4_8324.json`
- Design original 8327 no registro: `dashboard/src/data/lotto-megasena.json`
  (chave `"60,6,6,4"`) — **não sobrescrever sem autorização**.
- Verificador exaustivo: `tools/designgen/verificar_m6.py`
  (`verificar_lotto_m6(60, 6, blocos, 4)` → esperado `(4, 0, 50063860)`).
- Solver WLS externo (MIT): `WynandVStaden/covering-design-records`
  (`vktm/wlsm2big.cpp`), copiado em `tools/designgen/wlsm2big/wlsm2big.cpp`.
  Executável já compilado nesta máquina:
  `C:\Users\AR CALHAU\AppData\Local\Temp\opencode\wlsm2big_omp.exe`
  (se não existir, recompilar; ver README em `tools/designgen/wlsm2big/`).

O design de 8.324 foi obtido com `wlsm2big` em ~2 min a partir do 8.325
(que veio do 8.327 em 45 s). É um ótimo ponto de partida.

## Como rodar o otimizador (exemplo que encontrou o 8324)

```bat
cd /d C:\Users\AR CALHAU\AppData\Local\Temp\opencode\wlsm_run
set OMP_NUM_THREADS=4
set POOL=2000
set POOL_REFRESH=500
set NORESET=1
set BUMP_GROWTH=30
set LEVEL_BUDGET=3000
set GROWTH=50
set REVERT_SECS=120
set STALL=90
"C:\Users\AR CALHAU\AppData\Local\Temp\opencode\wlsm2big_omp.exe" 60 6 4 6 8325 180 12 init8325.txt 1000 5 8300
```

- Argumentos: `v k t m b segundos seed init cands tenure targetB`.
- `init.txt`: um bloco de 6 inteiros (1..60) por linha; para partir do 8.324
  use o arquivo `dados/otimizados/60-6-6-4_8324.txt` (com `b = 8324`).
- Saída: `mcover_60_6_4_6_<blocos>_<seed>.txt` no diretório de execução.
- Estratégia sugerida: 4 processos em paralelo × 4 threads (`OMP_NUM_THREADS=4`),
  seeds diferentes, 3–10 min por rodada; a cada novo melhor, reiniciar do
  melhor arquivo. Ajustar `POOL`, `POOL_REFRESH`, `BUMP_GROWTH`,
  `LEVEL_BUDGET`, `GROWTH`, `REVERT_SECS`, `STALL` conforme o README do solver.
- Alternativa: `PAIRX` (troca 2→1), `LAZY`, `POOL`; testar com moderação.

## Regras invioláveis

1. **Não perder a garantia**: só aceitar design que cubra **100%** dos
   50.063.860 sorteios com interseção ≥ 4.
2. **Verificação exaustiva obrigatória antes de comemorar**:

```powershell
.\.venv\Scripts\python.exe -c "
import sys; sys.path.insert(0, r'tools\designgen')
from verificar_m6 import verificar_lotto_m6
blocos=[[int(x) for x in l.split()] for l in open(r'dados\otimizados\60-6-6-4_8324.txt') if l.split()]
print(len(blocos), verificar_lotto_m6(60, 6, blocos, 4))
"
```

Resultado aceito só se for exatamente `(4, 0, 50063860)`, com 8.324 (ou menos)
blocos únicos, cada um com 6 dezenas distintas em 1..60.

3. **Sem atalhos**: não usar fixos/excluídos, não reduzir `t`, não aceitar
   verificação por amostragem, não duplicar blocos, não alterar o universo.
4. Salvar cada novo melhor verificado em `dados/otimizados/` com o número de
   blocos no nome (ex.: `60-6-6-4_8323.txt`) e atualizar o JSON de metadados.
5. Só integrar ao registro/dashboard (`lotto-megasena.json`) e ao teste
   `tests/test_lotto_v60_registry.py` se o usuário autorizar; manter o
   design antigo e registrar fonte/método/seed/tempo.
6. Reportar honestamente: blocos, custo, economia em R$, comparação com 8.305,
   seed/configuração, tempo, log da verificação. Se não melhorar, dizer.

## O que já foi testado (não repetir do zero)

- Busca local com trocas 2→1 e 3→2 via CP-SAT nos blocos de baixa cobertura
  exclusiva: nenhuma redução encontrada (inviável nos testes).
- O WLS `wlsm2big` é o caminho que está funcionando: 8.327 → 8.325 → 8.324.
- A redução é lenta e incremental (cada bloco economiza R$ 6). O recorde
  público 8.305 economizaria só R$ 132 vs o original; mesmo superá-lo é um
  ganho de custo pequeno. O foco é o desafio combinatório/verificação.
- Não é necessário/esperado chegar ao limite inferior 3.427; ele é folgado.

## Entregáveis esperados do agente

1. Novo(s) arquivo(s) em `dados/otimizados/` com o melhor design verificado.
2. Breve relatório: blocos antes/depois, custo, tempo, seeds/configurações,
   comando de verificação e resultado `(4, 0, 50063860)`.
3. Se encontrar < 8.305, destacar como novo recorde local (e comparar com o
   recorde público citado).
4. Se não encontrar melhoria, relatar o melhor alcançado e o gargalo.
