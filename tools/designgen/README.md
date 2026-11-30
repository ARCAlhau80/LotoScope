# designgen — designs L(v,k,m,t) offline

Dois caminhos, por tamanho do universo:

| universo | motor | motivo |
|---|---|---|
| `v ≤ 30` | TypeScript (`dashboard/scripts/*.ts`) | máscaras de 30 bits, integra com o registro do app |
| `v ≤ 63` | `engine.py` (Python + numpy) | `uint64`, chunked, cobre Mega-Sena, Dia de Sorte, Quina, Dupla Sena, Timemania, Lotomania |

## Pipeline 64 bits (`engine.py`)

Guloso lazy com CSR de cobertura, reparo por alvo descoberto, poda de blocos
redundantes, verificação exaustiva em chunks e publicação por loteria.

```powershell
# um caso
python tools/designgen/engine.py --loteria megasena --v 60 --m 6 --k 6 --t 3 --pool 800 --gravar

# grade k=8..15, t=3..4
python tools/designgen/engine.py --loteria diadesorte --v 31 --m 7 --grade 8:15,3:4 --gravar
```

- Escreve em `dashboard/src/data/lotto-<loteria>.json`, chave `"v,k,m,t"`.
- Nunca piora uma chave existente.
- Só publica depois de verificar 100% dos `C(v,m)` alvos.
- `--tempo` limita o guloso por design; `--pool` controla o número de candidatos.

Resultados medidos:

| design | apostas | LB | tempo | comparação |
|---|---:|---:|---:|---|
| `L(60,6,6,3)` | **856** | 97 | ~8 min | cover anterior: 1.950 → **−56%** |
| `L(31,10,7,4)` | 53 | 8 | ~9 s | antes: sem design |
| `L(31,15,7,3)` | 3 | 2 | ~10 s | antes: sem design |
| `L(31,8,7,3)` | 25 | 5 | ~12 s | antes: sem design |

O `L(60,6,6,3)` reduziu o custo de R$ 11.700 para R$ 5.136 por concurso.

## Duais da Lotofácil (TypeScript)

O gerador valida os casos `v = 25` usando a implementação de complementos que
já existe em `dashboard/src/lib/fechamento-combinatorio.ts`.

```powershell
cd dashboard
npx tsx scripts/gen_buracos_fronteira.ts --casos 24,14,14,11 --derivar-de 25,15,15,12 --gravar
npx tsx scripts/gen_buracos_fronteira.ts --casos 21,11,11,8 22,12,12,9 --tempo 120 --gravar
```

O script verifica exaustivamente todos os `C(25,15) = 3.268.760` sorteios antes
de publicar e preserva as entradas existentes. `--derivar-de v,k,m,t` deriva o
design fixando dezenas (prova: remover o fixo reduz a interseção em no máximo 1).

Casos adicionados e verificados:

| `L(v,k,m,t)` | Apostas | LB | origem |
|---|---:|---:|---|
| `L(25,16,15,8)` | 2 | 2 | complementos |
| `L(25,16,15,9)` | 3 | 2 | complementos |
| `L(25,16,15,10)` | 5 | 2 | complementos |
| `L(25,17,15,9)` | 3 | 2 | complementos |
| `L(25,17,15,10)` | 3 | 2 | complementos |
| `L(25,18,15,10)` | 3 | 2 | complementos |
| `L(21,11,11,8)` | 86 | 16 | complementos |
| `L(22,12,12,9)` | 141 | 22 | complementos |
| `L(23,13,13,10)` | 192 | 31 | complementos |
| `L(24,14,14,11)` | 275 | 41 | derivado de `25,15,15,12` |
| `L(24,15,15,11)` | 34 | 7 | complementos (1 excluído) |
| `L(23,14,14,10)` | 28 | 6 | complementos (1 fixo + 1 excluído) |

`L(25,16,15,7)`, `L(25,17,15,8)`, `L(25,18,15,9)` e
`L(25,19,15,10)` são cobertos pela fórmula fechada `dual_t1` no runtime e não
precisam de registro.

## Verificação

```powershell
python -m pytest tests/test_lotto_lotofacil_registry.py -q
cd dashboard; npx tsx --test src/lib/fechamento/fronteira.test.ts
```

O registro é consumido por `dashboard/src/lib/fechamento/lotto.ts`; a cobertura
por loteria é medida com `dashboard/scripts/mapa_fronteira.ts`.
