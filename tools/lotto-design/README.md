# lotto-design — designs L(v,k,m,t) e verificação

Um **lotto design** `L(v,k,m,t)` é um conjunto de blocos de `k` dezenas tal que
**todo** subconjunto de `m` dezenas (o sorteio) tem interseção `>= t` com algum
bloco. Na Lotofácil `v=25`, `k=m=15`: em vez de exigir que todo `t`-subconjunto
esteja *dentro* de um bloco (covering design), basta garantir o piso de acertos
para todo sorteio possível — o que reduz muito o número de apostas.

O registro fica em `dashboard/src/data/lotto-lotofacil.json` e é consumido por
`dashboard/src/lib/fechamento/lotto.ts` (somente no servidor).

## Família 25,15,15,t

| t | apostas | limite inferior | fonte | verificação |
|---:|---:|---:|---|---|
| 5 | 1 | 1 | trivial | força bruta |
| 6 | 2 | 2 | mínimo exato | força bruta |
| 7 | 2 | 2 | mínimo exato | força bruta |
| 8 | 2 | 2 | mínimo exato | força bruta |
| 9 | 3 | 3 | mínimo exato | força bruta |
| 10 | 12 | 4 | LotoScope (guloso + cauda) | força bruta |
| 11 | 53 | 11 | LotoScope (guloso por bitset) | força bruta |
| 12 | 275 | 55 | LottoDesigns.org (Rosario Marino) | exaustiva (complemento/bola) |
| 13 | 3154 | 671 | LotoScope (guloso por complemento, pool 200k) | exaustiva (complemento/bola) |
| 14 | 50783 | 22382 | LottoDesigns.org (BigMax e Weber Azevedo) | exaustiva (complemento/bola) |
| 15 | 3.268.760 | 3.268.760 | todas as C(25,15) | cobertura completa |

`t=15` **não** entra no bundle: a rota detecta `t >= m` e trata como cobertura
completa (todas as combinações). Embutir 3,27 milhões de apostas inflaria o JSON
em ~150 MB.

### Identidade dos complementos

Para `k=m=15`, sejam `A` o complemento (10 dezenas) de um bloco e `E` o
complemento de um sorteio. Vale

```
|D ∩ B| = 5 + |E ∩ A|
```

logo `|D ∩ B| >= t` ⇔ `|E ∩ A| >= t-5`. A verificação marca a bola de cada `A`
(0..(10-(t-5)) trocas) num `bytearray` indexado pela máscara de 25 bits e
confere que os 3.268.760 10-subconjuntos estão cobertos. Isso é ordens de
magnitude mais rápido que a força bruta direta quando há milhares de blocos.

## Dezenas fixas (garantia condicional)

Com `f` dezenas fixas a garantia é condicional: vale se todas as fixas forem
sorteadas. O sorteio livre tem `m-f` dezenas e cada aposta livre tem `k-f`, então
o design reduzido necessário é `L(v-f, k-f, m-f, t-f)`.

Quando esse design não está no registro, a rota o **deriva** do design do
universo cheio (`dashboard/src/lib/fechamento/lotto.ts`,
`derivarLottoDesignComFixos`): cada bloco de `L(v,k,m,t)` é projetado no universo
sem as fixas, perdendo no máximo `f` interseções. Assim
`L(25,15,15,t) -> L(24,14,14,t-1)` e o total garantido continua `t`:

| fixos | t pedido | design usado | apostas |
|---:|---:|---|---:|
| 1 | 11 | L(24,14,14,10) do registro | 51 |
| 1 | 12 | derivado de L(25,15,15,12) | 275 |
| 1 | 13 | derivado de L(25,15,15,13) | 3.154 |
| 1 | 14 | derivado de L(25,15,15,14) | 45.474 (após deduplicar) |
| 2 | 12 | derivado de L(25,15,15,12) | 275 |

O design derivado não passa por poda de redundantes (a semântica de
`t`-subconjuntos do cover destruiria o piso do lotto design). A verificação da
projeção está em `tests/test_lotto_fixo_derivacao.py` (amostra sempre, exaustiva
com `LOTOSCOPE_SLOW=1`, e integração com a API via `LOTOSCOPE_API_URL`).

## Verificação

```powershell
# todos os t=5..14 (escolhe força bruta ou complemento/bola pelo custo)
python tools/lotto-design/verifica_registro_lotofacil.py

# apenas alguns
python tools/lotto-design/verifica_registro_lotofacil.py 12 13 14
```

O teste `tests/test_lotto_lotofacil_registry.py` valida a estrutura e uma
amostra de sorteios sempre; a verificação exaustiva dos `t=12..14` roda com:

```powershell
$env:LOTOSCOPE_SLOW="1"; python -m pytest tests/test_lotto_lotofacil_registry.py -q
```

## Geração

Os `t=12` e `t=14` vieram de designs publicados em
[LottoDesigns.org](https://lottodesigns.altervista.org) (o `t=13` não está
disponível lá — o site do WeEf saiu do ar). O `t=13` foi gerado pelo LotoScope
com um guloso no espaço dos complementos:

- enumera os C(25,10)=3.268.760 alvos e indexa `máscara -> posto`;
- gera um pool de 200.000 blocos aleatórios e calcula a bola de cada um
  analiticamente (0..2 trocas para `need=8`);
- set-cover guloso com índice reverso alvo→candidatos e buckets por ganho;
- completa a cauda com alvos descobertos e poda blocos redundantes;
- confere a união das bolas e uma amostra por força bruta.

O guloso estabiliza em ~3.154 blocos (o melhor publicado é 2.838, ~11% menor).
