# tools/covering — matriz e sonda do subsistema de fechamento

Ferramentas de diagnóstico usadas para escrever o brief do motor de covering /
lotto design (`BRIEF-FABLE-motor-covering.md`). Não fazem parte do runtime.

## `matriz_cenarios.py`

Lê os registros (`dashboard/src/data/covers-*.json`, `lotto-*.json`) e, para
cada `(loteria, k, t)` do escopo, reporta: blocos no cover, blocos no lotto
design (exato ou `t' > t` reutilizado), limite inferior, se o piso trivial de
1 bloco se aplica, preço de uma aposta e o caminho que o request usa hoje
(default e com `usarLottoDesign`).

```powershell
python tools/covering/matriz_cenarios.py          # tabela markdown
python tools/covering/matriz_cenarios.py --json   # dados/matriz-covering.json
```

## `publicar_medidos.py`

Gera/coleta os designs já medidos e **verifica 100 % dos `C(25,15)` alvos por
força bruta antes de gravar** no registro (regra D3 do
`RESPOSTA-FABLE-motor-covering.md`). Nunca piora uma chave existente: só grava
se o design novo tiver menos blocos.

- `t* = 1` → fórmula fechada `r = ⌊m/(v−k)⌋ + 1` (ótimo provado);
- demais → API `/api/fechamento` com `usarLottoDesign=true` (precisa do dev
  server na 3003).

```powershell
python tools/covering/publicar_medidos.py            # dry-run, mostra falhas
python tools/covering/publicar_medidos.py --gravar   # escreve o JSON
```

## `probe_api.py`

Sonda `POST /api/fechamento` com os cenários-chave e mede apostas, limite
inferior, garantia e tempo. Precisa do dev server rodando e do SQL Server
(para o histórico, quando o cenário pedir backtest).

```powershell
cd dashboard; npm run dev          # porta 3003
python tools/covering/probe_api.py http://localhost:3003
```

Saída típica (seed 7, `maxApostas=0`):

```
lotofacil   15  11 False ok       13924     3370    100    6.5  cover_conhecido + remocao_redundantes
lotofacil   15  11 True  ok          53       11  1.619    0.1  lotto_design
```

## Observações

- O `--json` grava um retrato versionável do estado dos registros; use-o antes
  e depois de gerar novos designs para medir o ganho.
- Os números do brief foram medidos com esta ferramenta em 27/11/2026.
