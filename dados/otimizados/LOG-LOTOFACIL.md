# Log de otimização — L(25,15,15,11) Lotofácil

Base: 25 dezenas, blocos de 15, garantia ≥11 acertos em todos os C(25,15) = 3.268.760 sorteios.
Custo: R$ 3,50 por aposta de 15 dezenas.

| Data | Origem/config | Blocos | Custo | Verificação | Observação |
|---|---|---:|---:|---|---|
| — | registro anterior (guloso + bloco da cauda) | 53 | R$ 185,50 | (11, 0, 3268760) | design original no registry |
| 01/01/2027 | WLS `wlsm2big16` (witness uint16) + fechamento CP-SAT de near-miss U=1 (remove 1 bloco, adiciona 1 novo) | **52** | **R$ 182,00** | (11, 0, 3268760) | superou o 53 do registro |
| 01/01/2027 | Reconstrução da construção cíclica de 42 cartelas (BigMax & Sphgf, 21/11/2026): núcleo {1,2,3,4} + 21 deslocamentos de Base A e 21 de Base B em Z_21 sobre 5..25 | **42** | **R$ 147,00** | (11, 0, 3268760) | **iguala o recorde público de 42** |
| 01/01/2027 | Tentativa de bater o recorde: WLS `wlsm2big16` 42→41 (4 configs × 300 s) | 42 | — | — | melhor parcial: 381 sorteios descobertos (não fecha 41) |
| 01/01/2027 | Tentativa cíclica: famílias de 2 órbitas com núcleo c=5 (b=20, 40 blocos) e c=6 (b=19, 38 blocos), busca local/SA (8 seeds × 180 s cada) | 42 | — | — | melhor: 9 e 13 órbitas-alvo descobertas; não encontrou cobertura 100% |
| 01/01/2027 | 1 fixo (linha 1/0 da fronteira): L(24,14,14,10) importado do LDDr (QLatino 21-dez-2023, Invers(24,10,06,10)) e verificado | **24** | **R$ 84,00** | (10, 0, 1961256) | substitui o design próprio de 51 blocos; recorde/registro LDDr |
| 01/01/2027 | 1 fixo, t=12 (L(24,14,14,11)): importado do LDDr (Rosario Marino 01-jan-2021) e verificado | **185** | **R$ 647,50** | (11, 0, 1961256) | substitui 275 blocos derivados; LB 41 |
| 01/01/2027 | 2 fixos (L(23,13,13,9)): LDDr QLatino 21-dez-2023 | **23** | **R$ 80,50** | (9, 0, 1144066) | substitui 33 blocos; LB 7 |
| 01/01/2027 | 3 fixos (L(22,12,12,8)): LDDr Alessandro Jurcovich 23-mag-2018 | **15** | **R$ 52,50** | (8, 0, 646646) | substitui 26 blocos; LB 5 |
| 01/01/2027 | 5 fixos (L(20,10,10,6)): LDDr known design rebuilt 16-mag-2018 | **6** | **R$ 21,00** | (6, 0, 184756) | substitui 10 blocos; LB 4 |
| 01/01/2027 | 4 fixos (L(21,11,11,7)): WLS wlsm2big16 (20→16→15→14→13→12→**11**; F4Q seed 51, 377 s) | **11** | **R$ 38,50** | (7, 0, 352716) | substitui 20 blocos; **iguala o recorde LDDr/WeEf** |
| 01/01/2027 | Excluídos x=1 (L(24,15,15,11)): LDDr 24 blocos | **24** | **R$ 84,00** | (11, 0, 1307504) | substitui 34 blocos; p=40% |
| 01/01/2027 | Excluídos x=2 (L(23,15,15,11)): LDDr 10 blocos (Jurcovich) | **10** | **R$ 35,00** | (11, 0, 490314) | substitui 21 blocos; p=15% |
| 01/01/2027 | Excluídos x=3..6 (L(22,15,15,11)=6, 21=4, 20=4, 19=1): LDDr | **6/4/4/1** | — | verificados | x=3 e x=4 ótimos (LB=blocos) |
| 01/01/2027 | Excluídos x=7..9 (v=18,17,16): 1 bloco trivial | **1/1/1** | R$ 3,50 | verificados | pigeonhole |

- `C(15,11)=1365` excedia o witness byte de 8 bits do `wlsm2big`; compilei `wlsm2big16.cpp` com witness `uint16`.
- Rodada de 300 s (4 processos × 4 threads) chegou a 52 blocos parciais com **1 único sorteio descoberto** em 3 seeds.
- Fechamento exato: removido o bloco #30 (7 alvos únicos) e adicionado o bloco `[2,4,5,6,7,8,9,11,12,13,15,16,19,24,25]`, cobrindo o sorteio órfão + alvos únicos.
- Verificação exaustiva própria: `(11, 0, 3268760)` — 0 falhas em todos os 3.268.760 sorteios.
- Registro atualizado: `dashboard/src/data/lotto-lotofacil.json` chave `25,15,15,11` (52 blocos).
- Teste da fronteira atualizado: `dashboard/src/lib/fechamento/fronteira.test.ts` (53 → 52).
- Cópia do design: `dados/otimizados/25-15-15-11_52.txt` / `.json`.


## Garantias 12, 13, 14 e 15 (todos fixos/exclusões)

- Importação em lote do LDDr para garantia 12, 13 e 14, todos os f=0..T-1 e x=0..9 (com verificação exaustiva própria por complemento via erificar_kigualm.cpp):
  - T=12: 72 chaves atualizadas
  - T=13: 70 chaves atualizadas
  - T=14: 80 chaves atualizadas
  - Total: 208 chaves novas + 14 melhoradas; 143.599 blocos adicionados; 1 ajuste manual (20,11,11,9, arquivo 265 blocos, verificado; tabela diz 264) → 223 chaves atualizadas.
  - 61 chaves sem URL livre no LDDr (apontam para WeEf/sem arquivo) seguem sem design importado; 24 sem dado na tabela.
- T=15: cobertura completa por enumeração C(v',k') (t'=m'=k'); é o ótimo matemático e a fronteira já calcula por fórmula, sem armazenar no registro.
- Script: 	ools/designgen/importar_lotofacil_t12_15.py; verificador C++: 	ools/designgen/verificar_kigualm.cpp.
