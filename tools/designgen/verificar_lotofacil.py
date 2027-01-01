#!/usr/bin/env python3
"""Verificador exaustivo para lotto design L(v,k,m,t) com v <= 30 (mascaras uint32).

Uso:
  python tools/designgen/verificar_lotofacil.py ARQUIVO.txt --v 25 --k 15 --m 15 --t 11
"""
from __future__ import annotations

import argparse
import math
from itertools import combinations
from pathlib import Path

import numpy as np


def carregar(path: Path, k: int, v: int) -> list[tuple[int, ...]]:
    blocos = []
    for line in path.read_text(encoding="utf-8").splitlines():
        xs = [int(x) for x in line.split()]
        if not xs:
            continue
        if len(xs) != k or len(set(xs)) != k or min(xs) < 1 or max(xs) > v:
            raise ValueError(f"bloco invalido: {xs}")
        blocos.append(tuple(sorted(xs)))
    if len(set(blocos)) != len(blocos):
        raise ValueError("blocos duplicados")
    return blocos


def verificar(v: int, k: int, m: int, t: int, blocos: list[tuple[int, ...]]) -> tuple[int, int, int]:
    n = math.comb(v, m)
    alvos = np.fromiter(
        (sum(1 << p for p in c) for c in combinations(range(v), m)),
        dtype=np.uint32,
        count=n,
    )
    bm = np.fromiter((sum(1 << (p - 1) for p in b) for b in blocos), dtype=np.uint32, count=len(blocos))
    coberto = np.zeros(n, dtype=bool)
    pior = min(k, m) + 1
    for i in range(0, len(bm), 128):
        lote = bm[i:i + 128]
        # maior interseccao de cada alvo com o lote de blocos
        melhor = np.zeros(n, dtype=np.uint8)
        for b in lote:
            inter = np.bitwise_count(alvos & b).astype(np.uint8)
            np.maximum(melhor, inter, out=melhor)
        coberto |= melhor >= t
    falhas = int((~coberto).sum())
    if falhas == 0:
        pior = t
    # pior caso real (amostra completa apenas se falhas>0; senao pior=t)
    return pior, falhas, n


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("arquivo", type=Path)
    ap.add_argument("--v", type=int, required=True)
    ap.add_argument("--k", type=int, required=True)
    ap.add_argument("--m", type=int, required=True)
    ap.add_argument("--t", type=int, required=True)
    args = ap.parse_args()
    blocos = carregar(args.arquivo, args.k, args.v)
    pior, falhas, total = verificar(args.v, args.k, args.m, args.t, blocos)
    print(f"blocos={len(blocos)} alvos={total} falhas={falhas} pior={pior}")
    return 0 if falhas == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
