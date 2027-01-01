"""Verificação exata e rápida de L(v,6,6,5) por rank colex.

Para k=m=6, t=5, um sorteio D (6-subconjunto) é coberto por um bloco B se
|D ∩ B| >= 5. Cada bloco cobre 1 + 6*(v-6) sorteios: o próprio B e os obtidos
removendo uma dezena de B e inserindo uma dezena fora de B.

O universo C(v,6) (8.145.060 para v=45) é indexado pelo rank colex
    rank(c1<...<c6) = Σ C(ci, i), i=1..6
e marcado em um vetor booleano numpy. A construção é vetorizada por posição
removida e por dezena inserida, permitindo verificar os 92 mil blocos de
L(45,6,6,5) em segundos — inviável pelo método ingênuo bloco × alvo.
"""
from __future__ import annotations

import math
from typing import Sequence

import numpy as np


def _comb_table(v: int) -> np.ndarray:
    tab = np.zeros((v, 7), dtype=np.int64)
    for n in range(v):
        for i in range(1, 7):
            tab[n, i] = math.comb(n, i)
    return tab


def verificar_lotto_k6_t5(v: int, blocos_1based: Sequence[Sequence[int]]) -> tuple[int, int, int]:
    """Devolve (pior, falhas, total) como engine.verificar.

    `blocos_1based`: lista de blocos com 6 inteiros no intervalo 1..v.
    """
    if v < 6:
        raise ValueError("v deve ser >= 6")
    total = math.comb(v, 6)
    blocos = sorted({tuple(sorted(int(x) for x in b)) for b in blocos_1based})
    for b in blocos:
        if len(b) != 6 or b[0] < 1 or b[-1] > v or len(set(b)) != 6:
            raise ValueError(f"bloco inválido: {b}")
    if not blocos:
        return 0, total, total

    B = np.array([[x - 1 for x in b] for b in blocos], dtype=np.int64)
    nb = B.shape[0]
    comb = _comb_table(v)
    coberto = np.zeros(total, dtype=bool)

    # presença: presence[j, x] = True se a dezena x está no bloco j
    presence = np.zeros((nb, v), dtype=bool)
    rows = np.repeat(np.arange(nb), 6)
    presence[rows, B.reshape(-1)] = True

    # 1) o próprio bloco
    rank_b = np.zeros(nb, dtype=np.int64)
    for i in range(6):
        rank_b += comb[B[:, i], i + 1]
    coberto[rank_b] = True

    # 2) B - {b_p} + {x} para cada p e x fora de B
    for p in range(6):
        R = np.delete(B, p, axis=1)  # (nb, 5) ordenado
        for x in range(v):
            mask = ~presence[:, x]
            if not mask.any():
                continue
            Rm = R[mask]
            q = (Rm < x).sum(axis=1)  # posição de inserção (0..5)
            rank = comb[x, q + 1]
            for j in range(5):
                idx = np.where(j < q, j + 1, j + 2)
                rank += comb[Rm[:, j], idx]
            coberto[rank] = True

    falhas = int((~coberto).sum())
    return (5 if falhas == 0 else 0), falhas, total
