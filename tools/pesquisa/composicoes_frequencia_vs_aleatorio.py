"""Composicoes de frequencia entre os 10 nao sorteados vs aleatorio.

Ideia testada: dos 10 que nao sairam, escolher 6 misturando faixas de
frequencia (2 frequentes + 2 medias + 2 raras, 3+3, 4+2, 2+4, ...) e medir
quantos dos escolhidos realmente voltam no concurso seguinte.

Null correto: para cada concurso, o conjunto que volta R = N ∩ D(t+1) tem
tamanho r; escolher 6 das 10 arbitrariamente captura, em media, 6*r/10.
A media agregada e 6*0,6 = 3,60. A probabilidade de capturar >= 4 tambem e
calculada exatamente por Hypergeom(10, r, 6) e agregada por concurso.

As faixas sao posicoes no ranking de frequencia (ultimos 10 concursos):
  F = ranks 1-4, M = ranks 5-6, R = ranks 7-10.
Empates sao quebrados por um RNG semeado por concurso, para nao favorecer
dezenas baixas.

Resultado medido (03/12/2026, 3.834 concursos)

  baseline aleatorio: 3,617 acertos | P(>=4) = 55,34%

  composicao       acertos    dif      P(>=4)
  6 frequentes      3,604   -0,013    54,83%
  5F + 1R           3,615   -0,002    56,21%
  4F + 2R           3,619   +0,003    55,92%
  4F + 1M + 1R      3,615   -0,002    56,21%
  3F + 3R           3,626   +0,009    55,61%
  3F + 1M + 2R      3,623   +0,006    56,16%
  2F + 2M + 2R      3,635   +0,019    56,52%
  2F + 4R           3,630   +0,013    56,36%
  1F + 5R           3,630   +0,013    56,18%
  6 raras           3,631   +0,014    56,23%

  erro-padrao da media ~0,018; de P(>=4) ~0,8 p.p. A maior diferenca
  (2F+2M+2R) fica em ~1,1 sigma, com 10 composicoes testadas: ruido de
  comparacao multipla.

Conclusao: a composicao por faixa de frequencia nao muda a captura. Os dois
extremos (6 frequentes e 6 raras) empatam, como a permutabilidade preve.
"""
from __future__ import annotations

import math
import os
import random
from collections import Counter

import pyodbc

# (rotulo, quantos frequentes, quantos medios, quantas raras)
# F = ranks 0..f-1 | M = ranks 4..4+m-1 | R = ranks 10-r..9
COMPOSICOES = [
    ("6 frequentes", 6, 0, 0),
    ("5F + 1R", 5, 0, 1),
    ("4F + 2R", 4, 0, 2),
    ("4F + 1M + 1R", 4, 1, 1),
    ("3F + 3R", 3, 0, 3),
    ("3F + 1M + 2R", 3, 1, 2),
    ("2F + 2M + 2R", 2, 2, 2),
    ("2F + 4R", 2, 0, 4),
    ("1F + 5R", 1, 0, 5),
    ("6 raras", 0, 0, 6),
]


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


def p_ge_4(r: int) -> float:
    """P(capturar >= 4 escolhendo 6 de 10 quando r voltam) = Hypergeom(10, r, 6)."""
    total = math.comb(10, 6)
    return sum(math.comb(r, j) * math.comb(10 - r, 6 - j) for j in range(4, 7) if 0 <= 6 - j <= 10 - r) / total


def main():
    sorteios = carregar()
    U = set(range(1, 26))
    JANELA = 10
    print(f"Lotofacil: {len(sorteios)} concursos | ranking por frequencia nos ultimos {JANELA}")

    acumulado = {rotulo: {"soma": 0, "ge4": 0, "casos": 0} for rotulo, *_ in COMPOSICOES}
    base_soma = 0.0
    base_ge4 = 0.0
    casos = 0

    for i in range(JANELA, len(sorteios)):
        N = sorted(U - sorteios[i - 1])
        if len(N) != 10:
            continue
        # frequencia dentro de N na janela
        cont = Counter()
        for j in range(i - JANELA, i):
            cont.update(sorteios[j] & set(N))
        rng = random.Random(1000 + i)
        ranking = sorted(N, key=lambda n: (-cont[n], rng.random()))
        r = len(set(N) & sorteios[i])
        casos += 1
        base_soma += 6 * r / 10
        base_ge4 += p_ge_4(r)

        for rotulo, nf, nm, nr in COMPOSICOES:
            ranks = list(range(0, nf)) + list(range(4, 4 + nm)) + list(range(10 - nr, 10))
            escolhidos = {ranking[idx] for idx in ranks}
            capturados = len(escolhidos & sorteios[i])
            acumulado[rotulo]["soma"] += capturados
            acumulado[rotulo]["casos"] += 1
            if capturados >= 4:
                acumulado[rotulo]["ge4"] += 1

    base_media = base_soma / casos
    base_p4 = base_ge4 / casos * 100
    print(f"\ncasos: {casos:,}")
    print(f"baseline aleatorio: {base_media:.3f} acertos | P(>=4) = {base_p4:.2f}%")
    print(f"\n{'composicao':18} {'acertos':>9} {'dif':>7} {'P(>=4)':>8} {'dif p.p.':>9}")
    for rotulo, *_ in COMPOSICOES:
        d = acumulado[rotulo]
        media = d["soma"] / d["casos"]
        p4 = d["ge4"] / d["casos"] * 100
        print(f"{rotulo:18} {media:>9.3f} {media-base_media:>+7.3f} {p4:>7.2f}% {p4-base_p4:>+8.2f}")

    # erro-padrao aproximado da media (sd do numero capturado / sqrt(n))
    print(f"\nobs: erro-padrao da media ~{1.1/math.sqrt(casos):.3f}; "
          f"diferencas abaixo disso sao ruido.")


if __name__ == "__main__":
    main()
