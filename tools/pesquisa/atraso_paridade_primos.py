"""Atraso (gap), paridade e primos: alguma categoria prevê o proximo sorteio?

Testes, todos sobre os 3.844 concursos da Lotofacil:

  1. P(a dezena sair | esta ausente ha g concursos), g = 0..10+.
     Sob sorteio uniforme e sem memoria, vale 60% para todo g.
     (E o teste direto da falacia do jogador / "encalhado".)

  2. Entre as 10 ausentes, a taxa de retorno das PARES vs IMPARES e das
     PRIMAS vs NAO PRIMAS. Esperado: 60% em todas.

  3. Correlacao entre a composicao dos 10 ausentes e a do sorteio seguinte
     (numero de pares, numero de primos). Esperado: ~0.

  4. Regra "encalhado": fixar as dezenas ausentes ha >= 3 concursos.
     Compara a taxa de retorno com a das ausentes ha 1-2.

Lotofacil: 13 impares / 12 pares; 9 primos (2,3,5,7,11,13,17,19,23).

Resultado medido (03/12/2026, 3.844 concursos)

  P(sair | ausente ha g):
     g=0 59,83% | 1 60,05% | 2 59,82% | 3 61,46% (IC 1,56)
     4 63,24% (IC 2,50) | 5 63,05% | 6 55,67% | 7+ ~60% (n pequeno)
  A contagem de gaps e geometrica (P(g) ~ 0,4^g x 0,6), assinatura de um
  processo sem memoria. O desvio do gap 4 (+3,2 p.p., 2,5 sigma ingenuo)
  nao sobrevive a comparacao multipla (11 gaps) nem a correlacao entre
  dezenas do mesmo sorteio.

  retorno das 10 ausentes:
     pares 60,34% (IC 0,71) | impares 60,19% (IC 0,68)
     primos 60,15% (IC 0,81) | nao primos 60,32% (IC 0,61)
     ausentes ha >=3: 61,74% | ha 1-2: 59,99%  (+1,75 p.p., ~1,3 sigma)

  correlacao composicao dos ausentes x sorteio seguinte:
     pares r = +0,014 | primos r = +0,004

Conclusao: atraso, paridade e primalidade nao carregam informacao. "Encalhado"
nao e um estado do numero; e apenas o tamanho do gap, e o processo e sem
memoria. A unica coisa estrutural previsivel continua sendo a QUANTIDADE de
repetidas (7 a 10), nunca quais.
"""
from __future__ import annotations

import math
import os

import pyodbc

PRIMOS = {2, 3, 5, 7, 11, 13, 17, 19, 23}


def conectar():
    driver = os.environ.get("DB_DRIVER", "ODBC Driver 17 for SQL Server")
    server = os.environ.get("DB_SERVER", "localhost")
    database = os.environ.get("DB_NAME", "Lotofacil")
    user = os.environ.get("DB_USER", "sa")
    senha = os.environ.get("DB_PASSWORD", "LotoScope@2024")
    return pyodbc.connect(
        f"DRIVER={{{driver}}};SERVER={server};DATABASE={database};"
        f"UID={user};PWD={senha};TrustServerCertificate=yes;",
        timeout=20,
    )


def carregar():
    cn = conectar()
    try:
        cur = cn.cursor()
        cur.execute(
            "SELECT concurso, n1,n2,n3,n4,n5,n6,n7,n8,n9,n10,n11,n12,n13,n14,n15 "
            "FROM RESULTADOS_INT ORDER BY concurso"
        )
        linhas = cur.fetchall()
    finally:
        cn.close()
    return [set(int(x) for x in l[1:16]) for l in linhas]


def ic95(p, n):
    if n <= 0:
        return 0.0
    return 1.96 * math.sqrt(p * (1 - p) / n)


def main():
    sorteios = carregar()
    U = set(range(1, 26))
    print(f"Lotofacil: {len(sorteios)} concursos")

    # ---- 1) taxa de retorno por gap ----
    gap_atual = {n: 0 for n in U}
    stats = {}  # g -> [saiu, total]
    for i, D in enumerate(sorteios):
        if i > 0:
            for n in U:
                g = min(gap_atual[n], 10)
                stats.setdefault(g, [0, 0])
                stats[g][1] += 1
                if n in D:
                    stats[g][0] += 1
        for n in U:
            gap_atual[n] = 0 if n in D else gap_atual[n] + 1

    print("\n== P(sair | ausente ha g concursos) ==")
    print(f"  {'gap':>4} {'obs':>7} {'taxa':>7} {'IC95':>6}")
    for g in sorted(stats):
        saiu, total = stats[g]
        p = saiu / total
        print(f"  {g:>4} {total:>7,} {p*100:>6.2f}% {ic95(p, total)*100:>5.2f}")

    # ---- 2) pares e primos entre as ausentes ----
    pares_ret = [0, 0]
    impares_ret = [0, 0]
    primos_ret = [0, 0]
    naoprimos_ret = [0, 0]
    gap3_ret = [0, 0]
    gap12_ret = [0, 0]
    # correlacao entre composicao dos ausentes e do proximo
    pares_aus, pares_prox = [], []
    primos_aus, primos_prox = [], []

    for i in range(1, len(sorteios)):
        N = U - sorteios[i - 1]
        D = sorteios[i]
        for n in N:
            alvo = n in D
            if n % 2 == 0:
                pares_ret[1] += 1
                pares_ret[0] += alvo
            else:
                impares_ret[1] += 1
                impares_ret[0] += alvo
            if n in PRIMOS:
                primos_ret[1] += 1
                primos_ret[0] += alvo
            else:
                naoprimos_ret[1] += 1
                naoprimos_ret[0] += alvo
            g = gap_atual_hist(sorteios, i, n)
            if g >= 3:
                gap3_ret[1] += 1
                gap3_ret[0] += alvo
            else:
                gap12_ret[1] += 1
                gap12_ret[0] += alvo
        pares_aus.append(sum(1 for n in N if n % 2 == 0))
        pares_prox.append(sum(1 for n in D if n % 2 == 0))
        primos_aus.append(sum(1 for n in N if n in PRIMOS))
        primos_prox.append(sum(1 for n in D if n in PRIMOS))

    def linha(nome, par):
        saiu, total = par
        p = saiu / total
        print(f"  {nome:22} {total:>7,} {p*100:>6.2f}% {ic95(p, total)*100:>5.2f}")

    print("\n== retorno das ausentes por categoria (esperado 60%) ==")
    print(f"  {'categoria':22} {'obs':>7} {'taxa':>7} {'IC95':>6}")
    linha("pares", pares_ret)
    linha("impares", impares_ret)
    linha("primos", primos_ret)
    linha("nao primos", naoprimos_ret)
    linha("ausentes ha >=3", gap3_ret)
    linha("ausentes ha 1-2", gap12_ret)

    def corr(a, b):
        n = len(a)
        ma, mb = sum(a) / n, sum(b) / n
        cov = sum((x - ma) * (y - mb) for x, y in zip(a, b)) / n
        sa = math.sqrt(sum((x - ma) ** 2 for x in a) / n)
        sb = math.sqrt(sum((y - mb) ** 2 for y in b) / n)
        return cov / (sa * sb) if sa and sb else 0.0

    print("\n== correlacao composicao dos ausentes x proximo sorteio ==")
    print(f"  pares:  r = {corr(pares_aus, pares_prox):+.4f}")
    print(f"  primos: r = {corr(primos_aus, primos_prox):+.4f}")


def gap_atual_hist(sorteios, i, n):
    """Ha quantos concursos n esta ausente imediatamente antes do indice i."""
    g = 0
    j = i - 1
    while j >= 0 and n not in sorteios[j]:
        g += 1
        j -= 1
    return g


if __name__ == "__main__":
    main()
