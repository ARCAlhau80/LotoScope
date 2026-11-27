# Designs duais da Lotofácil

O gerador validado desta etapa usa a implementação de complementos que já
existe em `dashboard/src/lib/fechamento-combinatorio.ts`; não use o protótipo
Python de força bruta removido nesta revisão.

## Executar

Na raiz do repositório:

```powershell
cd dashboard
npx tsx scripts/gen_duais_faltantes.ts
```

O script gera designs para tuplas reduzidas sem chave no registro, verifica
exaustivamente todos os `C(25,15) = 3.268.760` sorteios antes de publicar e
preserva as entradas existentes. O registro é mantido compacto.

Para tentar também os quatro casos difíceis de `t=14` (podem não fechar no
orçamento atual):

```powershell
npx tsx scripts/gen_duais_faltantes.ts --pesquisar-t14
```

Casos adicionados e verificados:

| `L(v,k,m,t)` | Apostas | LB de volume | Verificação |
|---|---:|---:|---|
| `L(25,16,15,8)` | 2 | 2 | 100% |
| `L(25,16,15,9)` | 3 | 2 | 100% |
| `L(25,16,15,10)` | 5 | 2 | 100% |
| `L(25,17,15,9)` | 3 | 2 | 100% |
| `L(25,17,15,10)` | 3 | 2 | 100% |
| `L(25,18,15,10)` | 3 | 2 | 100% |

`L(25,16,15,7)`, `L(25,17,15,8)`, `L(25,18,15,9)` e
`L(25,19,15,10)` são cobertos pela fórmula fechada `dual_t1` no runtime e não
precisam de registro.
