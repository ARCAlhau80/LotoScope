#!/usr/bin/env python3
"""Quantas dezenas do sorteio seguinte repetem dos DOIS últimos sorteios?

Para cada concurso i (a partir do 3), compara o sorteio i com a união dos
sorteios i-1 e i-2 e conta quantas dezenas se repetem. Também separa:
  - repetidas do último sorteio (i-1);
  - repetidas do penúltimo (i-2);
  - repetidas dos dois ao mesmo tempo;
  - tamanho da união dos dois últimos.

Gera um CSV com todas as linhas e imprime a distribuição geral, a comparação
com a hypergeometrica e exemplos.

Uso:
  python tools/analise_repeticoes_dois_ultimos.py
  python tools/analise_repeticoes_dois_ultimos.py --csv dados/repeticoes_dois_ultimos.csv
"""
from __future__ import annotations

import argparse
import csv
import math
from collections import Counter
from pathlib import Path

import numpy as np
import pyodbc

CONN = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=localhost;DATABASE=Lotofacil;Trusted_Connection=yes;"
)
RAIZ = Path(__file__).resolve().parents[1]


def carregar() -> tuple[np.ndarray, list[np.ndarray]]:
    conn = pyodbc.connect(CONN)
    cur = conn.cursor()
    cur.execute(
        "SELECT Concurso,N1,N2,N3,N4,N5,N6 FROM Resultados_MegaSenaFechado ORDER BY Concurso"
    )
    rows = cur.fetchall()
    conn.close()
    concursos = np.array([int(r[0]) for r in rows], dtype=int)
    dezenas = [np.array(sorted(int(x) for x in r[1:7]), dtype=np.int16) for r in rows]
    return concursos, dezenas


def hypergeom(k: int, u: int) -> float:
    return math.comb(u, k) * math.comb(60 - u, 6 - k) / math.comb(60, 6)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default=str(RAIZ / "dados" / "repeticoes_dois_ultimos.csv"))
    args = ap.parse_args()

    concursos, dezenas = carregar()
    n = len(dezenas)
    print(f"Base: {n} concursos ({concursos[0]}..{concursos[-1]})")
    print(f"Analisando concursos 3..{concursos[-1]} (cada um contra os dois anteriores)\n")

    linhas = []
    dist_union = Counter()
    dist_last = Counter()
    dist_prev = Counter()
    dist_both = Counter()
    dist_u = Counter()
    exp_union = np.zeros(7)
    exp_last = np.zeros(7)
    exp_prev = np.zeros(7)
    soma_obs = 0
    soma_exp = 0.0
    difs = []
    por_u = {u: [0, 0.0, 0] for u in range(6, 13)}  # obs, exp, n

    for i in range(2, n):
        alvo = dezenas[i]
        ultimo = dezenas[i - 1]
        penultimo = dezenas[i - 2]
        uniao = np.union1d(ultimo, penultimo)
        inter = np.intersect1d(ultimo, penultimo)

        rep_last = np.intersect1d(alvo, ultimo)
        rep_prev = np.intersect1d(alvo, penultimo)
        rep_union = np.intersect1d(alvo, uniao)
        rep_both = np.intersect1d(alvo, inter)

        k = len(rep_union)
        u = len(uniao)
        dist_union[k] += 1
        dist_last[len(rep_last)] += 1
        dist_prev[len(rep_prev)] += 1
        dist_both[len(rep_both)] += 1
        dist_u[u] += 1
        for kk in range(7):
            exp_union[kk] += hypergeom(kk, u)
            exp_last[kk] += hypergeom(kk, 6)
            exp_prev[kk] += hypergeom(kk, 6)
        soma_obs += k
        soma_exp += 6 * u / 60
        difs.append(k - 6 * u / 60)
        por_u[u][0] += k
        por_u[u][1] += 6 * u / 60
        por_u[u][2] += 1

        linhas.append({
            "concurso": int(concursos[i]),
            "ultimo": int(concursos[i - 1]),
            "penultimo": int(concursos[i - 2]),
            "uniao_tamanho": u,
            "inter_tamanho": len(inter),
            "repetidas_ultimo": len(rep_last),
            "repetidas_penultimo": len(rep_prev),
            "repetidas_dos_dois": len(rep_both),
            "repetidas_uniao": k,
            "quais_repetidas": " ".join(f"{x:02d}" for x in rep_union),
            "dezenas_sorteadas": " ".join(f"{x:02d}" for x in alvo),
            "ultimo_dezenas": " ".join(f"{x:02d}" for x in ultimo),
            "penultimo_dezenas": " ".join(f"{x:02d}" for x in penultimo),
        })

    total = len(linhas)
    difs = np.array(difs)
    se = difs.std(ddof=1) / math.sqrt(len(difs))
    t = difs.mean() / se if se > 0 else 0.0

    print("DISTRIBUIÇÃO — repetidas da UNIÃO dos dois últimos")
    print(f"{'k':>2} {'freq':>7} {'%':>8} {'esperado%':>10} {'dif':>8}")
    for k in range(7):
        f = dist_union[k]
        obs = 100 * f / total
        exp = 100 * exp_union[k] / total
        print(f"{k:>2} {f:>7} {obs:>7.2f}% {exp:>9.2f}% {obs-exp:>+7.2f} p.p.")
    print(f"\nMédia observada: {soma_obs/total:.4f} dezenas repetidas por sorteio")
    print(f"Média esperada (hypergeometrica por u): {soma_exp/total:.4f}")
    print(f"Diferença: {soma_obs/total - soma_exp/total:+.4f} ± {se:.4f} (t={t:+.2f})")

    print("\nTAMANHO DA UNIÃO DOS DOIS SORTEIOS ANTERIORES")
    for u in sorted(dist_u):
        f = dist_u[u]
        print(f"  união {u:>2}: {f:>5} ({100*f/total:5.2f}%)")

    print("\nPOR TAMANHO DE UNIÃO — média de repetidas (obs vs esperado)")
    print(f"{'união':>6} {'n':>6} {'obs':>8} {'esp':>8} {'dif':>8}")
    for u in sorted(por_u):
        obs, exp, cnt = por_u[u]
        if cnt:
            print(f"{u:>6} {cnt:>6} {obs/cnt:>8.4f} {exp/cnt:>8.4f} {obs/cnt-exp/cnt:>+8.4f}")

    print("\nREPETIDAS DO ÚLTIMO (i-1) — distribuição")
    for k in range(7):
        print(f"  {k}: {dist_last[k]:>5} ({100*dist_last[k]/total:5.2f}%) | esperado {100*exp_last[k]/total:5.2f}%")
    print("REPETIDAS DO PENÚLTIMO (i-2) — distribuição")
    for k in range(7):
        print(f"  {k}: {dist_prev[k]:>5} ({100*dist_prev[k]/total:5.2f}%) | esperado {100*exp_prev[k]/total:5.2f}%")

    print("\nEXEMPLOS (requisitados e alguns marcos)")
    marcos = {3, 4, 5, 10, 100, 500, 1000, 1500, 2000, 2500, 3000, int(concursos[-1])}
    for row in linhas:
        if row["concurso"] in marcos:
            print(
                f"  concurso {row['concurso']}: repetiu dos dois últimos "
                f"({row['penultimo']} e {row['ultimo']}) = {row['repetidas_uniao']} "
                f"[{row['quais_repetidas'] or 'nenhuma'}] "
                f"(do último {row['repetidas_ultimo']}, do penúltimo {row['repetidas_penultimo']})"
            )

    print("\nÚLTIMOS 15 CONCURSOS")
    for row in linhas[-15:]:
        print(
            f"  {row['concurso']}: {row['repetidas_uniao']} "
            f"[{row['quais_repetidas'] or '-'}] "
            f"(último {row['repetidas_ultimo']}, penúltimo {row['repetidas_penultimo']})"
        )

    csv_path = Path(args.csv)
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(linhas[0].keys()), delimiter=";")
        writer.writeheader()
        writer.writerows(linhas)
    print(f"\nCSV completo: {csv_path} ({len(linhas)} linhas)")
    if int(concursos[-1]) < 3262:
        print(f"Obs.: a base vai até o concurso {concursos[-1]}; o exemplo 3262 não está nela.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
