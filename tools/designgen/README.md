# designgen — designs L(v,k,m,t) offline

Dois caminhos, por tamanho do universo:

| universo | motor | motivo |
|---|---|---|
| `v ≤ 30` | TypeScript (`dashboard/scripts/*.ts`) | máscaras de 30 bits, integra com o registro do app |
| `v ≤ 64` | `engine.py` (Python + numpy) | uma palavra `uint64`, chunked |
| `v ≤ 128` | `engine.py` (Python + numpy) | duas palavras `uint64` (Quina, Timemania, Lotomania) |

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

| design | apostas | LB | gap | tempo |
|---|---:|---:|---:|---:|
| `L(60,6,6,3)` | **856** | 97 | 8,8× | ~8 min |
| `L(31,10,7,4)` | 53 | 8 | 6,6× | ~9 s |
| `L(31,15,7,3)` | 3 | 2 | 1,5× | ~10 s |
| `L(31,8,7,3)` | 25 | 5 | 5,0× | ~12 s |
| `L(80,15,5,3)` | 214 | 24 | 8,9× | ~4 min |
| `L(80,10,5,3)` | 1.317 | 79 | 16,7× | ~10 min |
| `L(80,5,5,3)` | **5.999** | 855 | 7,0× | ~20 min |

O `L(80,5,5,3)` caiu de 6.233 para 5.999 com CSR + LNS + ILP (−3,8%).

O `L(60,6,6,3)` reduziu o custo de R$ 11.700 para R$ 5.136 por concurso.

### Camadas

1. **CSR com orçamento** — pool grande (até ~14 mil em universos pequenos),
   limitado por `LIMITE_ARESTAS` (400M int32 ≈ 1,6 GB) para não estourar a RAM;
2. **LNS block-side** — remove 3–8 blocos e reconstrói a partir dos alvos
   órfãos, com contadores incrementais e aceitação por não-piora;
3. **ILP de repolimento** — remove r blocos e resolve set-cover apenas nos
   alvos órfãos com CP-SAT; rejeita a jogada se algum órfão não tiver candidato.

Consistência: `sol` e `cont` andam juntos (o LNS devolve o estado atual, não um
snapshot), e o ILP recusa soluções incompletas. A verificação usa exaustão para
universos ≤ 5M e, acima disso, contador exato + amostra independente de 500 mil
alvos (o método fica gravado no campo `metodo`).

Qualidade: o ganho das camadas 2 e 3 é de poucos por cento em `k` pequeno. Em
`L(80,5,5,3)` (LB 855) o aleatório satura perto de 6 mil; para chegar à casa dos
milhares seria preciso geração de colunas/construções algébricas, não mais LNS.

## Designs publicados (fechar gaps com o melhor conhecido)

O limite inferior volumétrico do motor (`C(v,m) / cobertura média`) é fraco em
`k` pequeno: em `L(20,6,6,3)` ele dá 5, mas o valor exato é 10. Para os casos
mais úteis da Mega-Sena (k=6, v′=20..30), o registro passou a usar os designs e
os limites inferiores publicados, sempre com verificação exaustiva própria.

```powershell
# arquivo Lotto Designs: tabela + design, verifica e publica o menor
python tools/designgen/importar_lottodesigns.py --loteria megasena --m 6 \
  --vmin 20 --vmax 30 --kmin 6 --kmax 12 --tmin 3 --tmax 4

# sistemas WeEf (t=4, v=20..24) que o arquivo não hospeda
python tools/designgen/importar_weef.py

# corrigir só a atribuição (sem reverificar)
python tools/designgen/importar_lottodesigns.py ... --metadados
```

- `lottodesigns.altervista.org` (arquivo Lotto Designs / LDDr) fornece o design
  e o limite inferior publicado (J.A. Bate, 1978; Schönheim; volume).
- `L(19,6,6,3)=9` e `L(20,6,6,3)=10` são exatos: Heseleva, Zelenskiy,
  Dumanska e Hudyma (2026), Zenodo 23500002. O script grava o valor exato e o
  `gap` fecha em 1,00.
- `sportloto4all.pro` hospeda os sistemas WeEf 6/v/B usados em t=4 para
  v=20..24, que o arquivo referencia mas não baixa.
- Só publica se o design for menor que o atual; nunca rebaixa um limite
  inferior já mais forte. O campo `limiteFonte` registra a origem do limite.

Resultado em `k=6` (Mega-Sena), antes → depois:

| v′ | t=3 | t=4 |
|---:|---|---|
| 20 | 16 → **10** (exato, gap 1,00) | 106 → **66** |
| 21 | — → 13 | — → 80 |
| 22 | 24 → 15 | 175 → 101 |
| 23 | — → 17 | — → 121 |
| 24 | 32 → 20 | 272 → 143 |
| 25 | — → 22 | — → 166 |
| 26 | 43 → 25 | 409 → 202 |
| 27 | — → 27 | — → 222 |
| 28 | 54 → 31 | 554 → 278 |
| 29 | — → 35 | — → **361** (derivado) |
| 30 | 71 → 39 | 763 → **391** |
| 31 | — → 45 | — → **493** (extensão) |

Os gaps que restam em `k=6` ficam entre 1,55 e 2,23 (o maior é o 493/221 do
v′=31 em t=4). Eles são a distância entre o melhor design conhecido e o melhor
limite inferior provado — não um defeito da busca. Fechá-los exigiria um limite
inferior novo, não mais LNS/ILP.

### Mega-Sena com 30 excluídos: t=4 vs t=3

Para 0 fixos e 30 excluídos, o `L(30,6,6,4)=391` é o recorde mundial (LDDr e
LottoExpert, LB 193). Nenhum bloco é redundante e não existe troca 2→1. O
caminho para reduzir apostas é baixar o alvo:

| alvo | design | apostas | custo | observação |
|---|---:|---:|---:|---|
| t=4 | `L(30,6,6,4)` | 391 | R$ 2.346 | 4 acertos garantidos (paga quadra) |
| t=3 | `L(30,6,6,3)` | **39** | R$ 234 | 3 acertos garantidos (não paga prêmio) |

O `L(30,6,6,3)=39` também é o melhor conhecido (LB 24) e está verificado nos
593.775 sorteios. Baixar um acerto corta ~90% das apostas; a contrapartida é
que a Mega-Sena só paga a partir de 4 acertos.

### Fechamentos do pool (modo Cruzamento)

O modo **Cruzamento** usa um fechamento `L(v,5,5,t)` sobre o pool da janela e
cruza com cada dezena ausente: `|ausentes| × blocos` apostas. O registro fica em
`dashboard/src/data/lotto-pool.json`, com `v = 5..36` e `t = 3,4`, todos
verificados exaustivamente em `C(v,5)`.

```powershell
# importa o que está publicado no LDDr
python tools/designgen/importar_pool_covers.py --vmin 5 --vmax 36 --ts 3,4 --gravar

# deriva os tamanhos que o LDDr aponta para o WeEf (fora do ar)
python tools/designgen/derivar_pool_covers.py --vmax 36 --ts 3,4 --gravar
```

Onde o LDDr tem o design, ele é usado direto. Onde só aponta para o WeEf, o
script deriva de um `v` maior (remove dezenas) e repara com o guloso; o design
resultante é válido, mas pode ser maior que o recorde publicado. Para `v=30,
t=4`, por exemplo, o derivado tem 2.570 blocos (o publicado é 2.036).

Garantia do cruzamento: se 5 das 6 dezenas sorteadas estiverem no pool, algum
bloco do fechamento tem `t` acertos; como o bloco é repetido em todas as
apostas de ausentes, pelo menos uma aposta garante `t` acertos do pool (a
ausente sorteada pode somar +1). Na Mega-Sena, `t=4` atinge a quadra; `t=3`
não paga prêmio.

### v′=29, 30 e 31 (t=4)

O arquivo aponta para o site do WeEf, que está fora do ar; o Wayback só
preservou a página de estacionamento de 2018. O wheel **30/391** foi extraído
do array `const wheel` da página do LottoExpert e verificado exaustivamente.
O de **29** foi derivado dele removendo a dezena 30 e reparando os sorteios
descobertos com um guloso sobre os blocos que continham essa dezena.

| design | blocos | LB | gap | origem |
|---|---:|---:|---:|---|
| `L(30,6,6,4)` | **391** | 193 | 2,03 | wheel inline do LottoExpert, verificado |
| `L(29,6,6,4)` | **361** | 167 | 2,16 | derivado do 30/391 + reparo + LNS/ILP, verificado |
| `L(31,6,6,4)` | **493** | 221 | 2,23 | 30/391 + `L(30,5,5,3)=102` com a dezena 31, verificado |

O valor publicado para 29 é **328**, mas o design não está disponível
publicamente (o site do WeEf saiu do ar e o Wayback não guardou o conteúdo).
361 é o melhor que conseguimos derivar e verificar; o gap fica explícito.

Para 31, o publicado é **436** e também não está disponível. O 493 é uma
construção demonstrável: os 391 blocos cobrem todo sorteio sem a dezena 31; os
102 blocos `{31} ∪ C`, com `C` de `L(30,5,5,3)`, garantem 4 acertos quando 31
sai (3 em `C` + a própria 31). É pior que 436, mas é válido e verificado.

```powershell
# o site responde 403 direto; o script usa o Jina Reader para ler o HTML
python tools/designgen/importar_lottoexpert.py
# ou, com uma copia local da pagina:
python tools/designgen/importar_lottoexpert.py --html pagina.html
```

O script baixa, extrai, verifica os 593.775 sorteios do 30, deriva o 29,
verifica os 475.020 sorteios, constrói o 31 (391 + 102) e verifica os 736.281
sorteios. Só publica o que for menor que o atual.

## Quina — 0 fixos, excluindo 30/32/38/40 dezenas

Para Quina (`k=5`, `m=5`, sem fixos), excluir `x` dezenas reduz o universo para
`v′ = 80 − x`. Designs publicados/verificados para os casos pedidos:

| excluídos | `v′` | `L(v′,5,5,3)` | LB | `L(v′,5,5,4)` | LB |
|---:|---:|---:|---:|---:|---:|
| 30 | 50 | **491** | 375 | **18.766** | 11.997 |
| 32 | 48 | **432** | 331 | **16.013** | 10.136 |
| 38 | 42 | **295** | 220 | **9.466*** | 5.830 |
| 40 | 40 | **255** | 189 | **7.100** | 4.760 |

Os designs de `t=3` e os de `t=4` para 40, 48 e 50 são os melhores conhecidos
no LDDr e foram verificados exaustivamente. Para `42,5,5,4`, o publicado é
**8.885** (WeEf, fora do ar e sem cópia pública); o registro usa uma construção
verificada de **9.466** (extensão de `L(40,5,5,4)` com `L(40,4,4,3)` e
`L(41,4,4,3)` derivado + LNS/ILP). O gap é explícito.

```powershell
python tools/designgen/importar_lottodesigns.py --loteria quina --m 5 \
  --vmin 40 --vmax 50 --kmin 5 --kmax 5 --tmin 3 --tmax 4
```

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
