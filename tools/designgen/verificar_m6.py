"""Verificador exaustivo de lotto designs L(v,k,6,t) por rank colex.

Generaliza `verificar_t5.py` para qualquer tamanho de bloco k e alvo t
(universo de sorteios de tamanho m=6: Mega-Sena). Para cada bloco B de k
dezenas, enumera todos os 6-subsets D com |D ∩ B| >= t escolhendo i de B e
6-i fora de B (i = t..6), marca o rank colex de D num vetor booleano de
tamanho C(v,6) e, ao final, exige zero sorteios descobertos.

Isso evita o custo ingênuo C(v,6) × nº_blocos, que inviabilizaria designs
como L(45,10,6,5) com 4.436 blocos (8,1 milhões de sorteios).
"""
from __future__ import annotations

import math
from itertools import combinations
from typing import Sequence

import numpy as np


def _comb_table(v: int) -> np.ndarray:
    tab = np.zeros((v, 7), dtype=np.int64)
    for n in range(v):
        for i in range(1, 7):
            tab[n, i] = math.comb(n, i)
    return tab


def _comb_indices(n: int, r: int) -> np.ndarray:
    if r < 0 or r > n:
        return np.empty((0, 0), dtype=np.int32)
    if r == 0:
        return np.zeros((1, 0), dtype=np.int32)
    arr = np.fromiter(
        (x for c in combinations(range(n), r) for x in c),
        dtype=np.int32,
        count=math.comb(n, r) * r,
    )
    return arr.reshape(-1, r)


def verificar_lotto_m6(
    v: int,
    k: int,
    blocos_1based: Sequence[Sequence[int]],
    t: int,
) -> tuple[int, int, int]:
    """Verifica exaustivamente L(v,k,6,t). Retorna (pior, falhas, total).

    `blocos_1based`: blocos com k inteiros distintos em 1..v.
    """
    if v < 6 or k < 1 or k > v or t < 0 or t > min(k, 6):
        raise ValueError("parâmetros inválidos para L(v,k,6,t)")
    total = math.comb(v, 6)
    blocos = sorted({tuple(sorted(int(x) for x in b)) for b in blocos_1based})
    for b in blocos:
        if len(b) != k or len(set(b)) != k or b[0] < 1 or b[-1] > v:
            raise ValueError(f"bloco inválido: {b}")
    if t == 0:
        return 6, 0, total
    if not blocos:
        return 0, total, total

    comb = _comb_table(v)
    coberto = np.zeros(total, dtype=bool)

    # pré-computa índices combinatórios para cada i = |D ∩ B|
    planos = []
    for i in range(max(t, 1), min(6, k) + 1):
        n_out = 6 - i
        if n_out < 0 or n_out > v - k:
            continue
        inside = _comb_indices(k, i)
        outside = _comb_indices(v - k, n_out)
        if inside.shape[0] == 0 or outside.shape[0] == 0:
            continue
        planos.append((i, inside, outside))
    if not planos:
        return 0, total, total

    todos = np.arange(v, dtype=np.int32)
    for b1 in blocos:
        B = np.array([x - 1 for x in b1], dtype=np.int32)
        mask = np.zeros(v, dtype=bool)
        mask[B] = True
        outside_vals = todos[~mask]
        for i, inside, outside in planos:
            ni, i_dim = inside.shape
            no, o_dim = outside.shape
            if ni == 0 or no == 0:
                continue
            # limita memória: ~2M elementos por lote
            rows_por_lote = max(1, 1_500_000 // max(1, no * 6))
            for ini in range(0, ni, rows_por_lote):
                fin = min(ni, ini + rows_por_lote)
                c = fin - ini
                inv = B[inside[ini:fin]]          # (c, i)
                outv = outside_vals[outside]      # (no, 6-i)
                D = np.empty((c, no, 6), dtype=np.int32)
                if i_dim:
                    D[:, :, :i_dim] = inv[:, None, :]
                if o_dim:
                    D[:, :, i_dim:] = outv[None, :, :]
                D = D.reshape(-1, 6)
                D.sort(axis=1)
                rank = (
                    comb[D[:, 0], 1]
                    + comb[D[:, 1], 2]
                    + comb[D[:, 2], 3]
                    + comb[D[:, 3], 4]
                    + comb[D[:, 4], 5]
                    + comb[D[:, 5], 6]
                )
                coberto[rank] = True

    falhas = int((~coberto).sum())
    return (t if falhas == 0 else 0), falhas, total
