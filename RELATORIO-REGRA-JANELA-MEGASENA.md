# Regra da janela — Mega-Sena

**Regra analisada**

Para cada concurso alvo:

1. janela de `y` concursos anteriores (exemplo `y=7`);
2. `A` = dezenas que **não saíram** na janela;
3. remove da janela as dezenas dos **2 últimos sorteios** (o anterior e o
   ante-anterior ao alvo) → `L2`;
4. `P` = união da janela **sem** `L2`;
5. cada aposta fixa **1 dezena de `A`** e completa com **5 dezenas de `P`**.

Essa regra foi incorporada ao **Otimizado 2** e ao **Cruzamento** do app: ambos
removem os dois últimos sorteios, e o Cruzamento usa fillers independentes
(uma permutação do pool por ausente).

O teste histórico está em `tools/backtest_regra_janela_megasena.py` (Otimizado 2)
e `tools/backtest_cruzamento_megasena.py` (Cruzamento).

## 1. Quantas combinações?

Para `y=7`, sobre os 3.087 alvos com histórico suficiente:

| métrica | mediana | faixa |
|---|---:|---:|
| ausentes `x = |A|` | 29 | 21..36 |
| pool `p = |P|` | 20 | 12..27 |
| `C(p,5)` (1 fixo, todas as combinações de 5) | 15.504 | 792..80.730 |
| `x * C(p,5)` (todos os ausentes × todas as combinações) | 434.112 | 28.512..1.695.330 |
| apostas se gerar **1 por ausente** | 29 | 21..36 |

Ou seja:

- **1 aposta por ausente** (uma combinação de 5 por fixo): ~29 apostas.
- **1 fixo, enumerando todas as 5 do pool**: ~15,5 mil apostas.
- **todos os ausentes, enumerando todas as 5 do pool**: ~434 mil apostas
  (mediana), podendo passar de 1,6 milhão.

Variação com a janela:

| `y` | `x` mediana | `p` mediana | `C(p,5)` mediana | `x*C(p,5)` mediana |
|---:|---:|---:|---:|---:|
| 3 | 43 | 5 | 1 | 44 |
| 5 | 35 | 13 | 1.287 | 46.332 |
| 6 | 32 | 17 | 6.188 | 191.828 |
| **7** | **29** | **20** | **15.504** | **434.112** |
| 8 | 26 | 23 | 33.649 | 841.225 |
| 10 | 21 | 28 | 98.280 | 1.965.600 |

## 2. Teste histórico

Para cada um dos 3.087 alvos, o conjunto da regra foi comparado com a
**mesma quantidade** de apostas aleatórias de 6 dezenas (1..60). Foram
rodadas 200 seeds para os fillers independentes e 50 seeds para os
compartilhados.

### 2.1 Fillers independentes (cada ausente recebe suas próprias 5 dezenas)

Resultado com 200 seeds:

| métrica | regra | aleatório | diferença |
|---|---:|---:|---:|
| `P(4+ no melhor jogo)` | 1,314% | 1,232% | +0,082 p.p. |
| `#4 por alvo` | 0,01347 | 0,01218 | +0,00129 |
| `#5 por alvo` | 0,00021 | 0,00019 | +0,00002 |
| `#6 por alvo` | 0,00000 | 0,00000 | 0 |
| prêmio médio/alvo* | R$ 17,04 | R$ 15,58 | +R$ 1,47 |

\* prêmios aproximados: 4=R$800, 5=R$30.000, 6=R$50.000.000.

A regra fica **muito ligeiramente acima** do aleatório em acertos de 4
(~+9,7% no total de quadras por aposta). O efeito aparece nas duas metades
do histórico:

| período | `#4` regra | `#4` aleatório | diferença |
|---|---:|---:|---:|
| 1ª metade | 0,01340 | 0,01168 | +0,00172 |
| 2ª metade | 0,01348 | 0,01212 | +0,00136 |

### 2.2 Fillers compartilhados (as mesmas 5 dezenas para todos os fixos)

Resultado com 50 seeds:

| métrica | regra | aleatório | diferença |
|---|---:|---:|---:|
| `P(4+ no melhor jogo)` | **0,497%** | **1,224%** | **−0,727 p.p.** |
| `#4 por alvo` | 0,01361 | 0,01204 | +0,00157 |
| prêmio médio/alvo | R$ 18,28 | R$ 16,83 | +R$ 1,45 |

Aqui aparece o efeito mais importante: usar **as mesmas 5 dezenas** em todas
as apostas de ausentes **piora** a chance de ter pelo menos uma quadra
(0,50% contra 1,22%). O total de quadras é parecido, mas elas ficam
concentradas: quando o bloco de 5 acerta, várias apostas acertam juntas;
quando não acerta, nenhuma acerta. As apostas ficam correlacionadas.

### 2.3 De onde vem a pequena vantagem?

A distribuição das 6 dezenas do alvo entre as categorias da janela mostra um
desvio pequeno, mas persistente, no histórico:

| categoria | observado/alvo | esperado | diferença | t |
|---|---:|---:|---:|---:|
| `A` (ausentes) | 2,8416 | 2,8666 | −0,0250 | −1,19 |
| `P` (pool) | **2,0373** | **1,9914** | **+0,0458** | **+2,29** |
| `L2` (2 últimos) | 1,1212 | 1,1420 | −0,0208 | −1,28 |

O sorteio seguinte tem, no histórico, ~0,046 dezena a mais do pool do que o
esperado por acaso. Como a regra usa 5 dezenas do pool em cada aposta, ela
captura uma fração desse desvio. É pequeno, histórico e não garantido fora
da amostra.

## 3. Conclusões

1. **Por aposta, a regra tem a mesma probabilidade teórica de qualquer aposta
   fixa de 6 dezenas** (`4 hits = 0,042875%`, `5 = 0,000647%`,
   `6 = 0,000002%`). A escolha baseada no passado não muda a expectativa
   porque o sorteio futuro é independente da janela.
2. O que muda é a **correlação entre as apostas**. Compartilhar as mesmas 5
   dezenas em todos os fixos **reduz** a chance de pelo menos uma quadra
   (0,50% vs 1,22%). Usar fillers independentes por ausente fica
   estatisticamente próximo do aleatório (1,31% vs 1,22%).
3. A pequena vantagem histórica (~+0,0013 quadra por alvo) vem do fato de o
   alvo ter um pouco mais de dezenas do pool do que o esperado. É um efeito
   de **~2,3σ** em uma categoria, não uma lei. Não há garantia de que se
   repita.
4. Em dinheiro, a regra continua **muito negativa**: ~29 apostas/alvo custam
   ~R$ 172; o retorno médio observado foi ~R$ 17 (regra) e ~R$ 15,6
   (aleatório). A casa (loteria) fica com a diferença.
5. A enumeração completa (`x * C(p,5)`, mediana ~434 mil apostas/alvo) tem o
   mesmo retorno esperado por aposta; só compra muito mais bilhetes e
   multiplica o custo. Não é uma vantagem, é escala.

## 4. Recomendação prática

- Se o objetivo é **pelo menos uma quadra por concurso**, use **fillers
  independentes por ausente** (não repita o mesmo bloco de 5 em todas as
  apostas). A versão compartilhada é pior por causa da correlação.
- Se o objetivo é **reduzir custo**, a versão de 1 aposta por ausente (~29
  apostas) é a única viável; a enumeração completa custa milhões de reais por
  concurso (mediana ~434 mil apostas × R$ 6).
- Não existe, nessa regra, uma vantagem que torne a Mega-Sena lucrativa. O
  máximo que o histórico mostra é um desvio pequeno e específico da amostra.

## 5. Cruzamento no app (fillers independentes)

O app agora usa a mesma base (remove os **dois últimos** sorteios) no Otimizado 2
e no Cruzamento. No Cruzamento, cada ausente recebe uma **permutação própria do
pool** sobre o fechamento `L(p,5,5,t)`, então os grupos não compartilham os
mesmos blocos.

Backtest do Cruzamento **t=3** (histórico completo, 3 seeds, ~1.030 apostas/alvo):

| métrica | independente | compartilhado | aleatório |
|---|---:|---:|---:|
| `P(pelo menos uma quadra)` | **19,0%** | 11,9% | **35,7%** |
| `#4 por alvo` | 0,469 | 0,443 | 0,434 |
| `#5 por alvo` | 0,008 | 0,009 | 0,007 |
| gatilho 5 no pool | 1,72% | 1,72% | — |

- A independência melhora o `P(4+)` sobre a versão compartilhada (19,0% vs
  11,9%), mas **ainda fica bem abaixo do aleatório com a mesma quantidade de
  apostas (35,7%)**.
- O total de quadras é parecido; a diferença é a **concentração**: o Cruzamento
  só pode acertar 1 ausente + 5 do pool, então as quadras se concentram nos
  poucos sorteios em que o pool tem muitas dezenas do alvo. O aleatório espalha
  mais.
- O gatilho da garantia (5 das 6 no pool) ocorre em **1,72%** dos concursos; nos
  outros 98,28% o fechamento não promete nada. A verificação nos 159 gatilhos
  (3 seeds × 53) passou 100%, mas o gatilho é raro.

Cruzamento **t=4** (últimos 100 concursos, 2 seeds, ~14.775 apostas/alvo):

| métrica | regra | aleatório |
|---|---:|---:|
| `P(pelo menos uma quadra)` | 35,0% | 96,5% |
| `#4 por alvo` | 5,82 | 5,97 |
| `#5 por alvo` | 0,075 | 0,100 |
| gatilho 5 no pool | 1,0% | — |

Com muitas apostas, o aleatório quase sempre tem uma quadra; o Cruzamento,
preso ao pool, fica muito atrás em `P(4+)`, apesar do total de quadras
semelhante.

**Conclusão do Cruzamento:** fillers independentes são melhores que
compartilhados, mas o Cruzamento não é uma boa ferramenta para "pelo menos uma
quadra por concurso" — ele é pior que o aleatório de mesmo custo nessa métrica.
O Otimizado 2 (1 aposta por ausente) é o modo que fica mais próximo do aleatório
e tem o custo baixo.

## 6. Reproduzir

```powershell
# uma aposta por ausente, fillers independentes (Otimizado 2)
python tools/backtest_regra_janela_megasena.py --janela 7 --seeds 200 --amostras 1 --fixo todos --fillers independentes

# as mesmas 5 dezenas para todos os fixos (mede a correlação)
python tools/backtest_regra_janela_megasena.py --janela 7 --seeds 50 --amostras 1 --fixo todos --fillers compartilhados

# Cruzamento t=3, fillers independentes (histórico completo)
python tools/backtest_cruzamento_megasena.py --janela 7 --t 3 --seeds 3 --modo independente

# Cruzamento t=3, blocos compartilhados (para comparar a correlação)
python tools/backtest_cruzamento_megasena.py --janela 7 --t 3 --seeds 3 --modo compartilhado

# Cruzamento t=4 nos últimos 100 concursos
python tools/backtest_cruzamento_megasena.py --janela 7 --t 4 --seeds 2 --modo independente --limite 100
```

Os scripts leem `Resultados_MegaSenaFechado` no SQL Server local
(`Lotofacil`), então rodam no ambiente do projeto.
