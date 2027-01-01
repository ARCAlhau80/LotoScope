"""Testes do verificador geral L(v,k,6,t) por rank colex."""
from __future__ import annotations

from itertools import combinations

import pytest

from tools.designgen.verificar_m6 import verificar_lotto_m6


def _bruto(v: int, k: int, blocos: list[list[int]], t: int) -> int:
    sets = [set(b) for b in blocos]
    falhas = 0
    for d in combinations(range(1, v + 1), 6):
        sd = set(d)
        if not any(len(sd & b) >= t for b in sets):
            falhas += 1
    return falhas


@pytest.mark.parametrize(
    "v,k,t,blocos",
    [
        (9, 7, 4, [[1, 2, 3, 4, 5, 6, 7]]),
        (10, 8, 4, [[1, 2, 3, 4, 5, 6, 7, 8], [2, 3, 4, 5, 6, 7, 8, 9]]),
        (11, 9, 5, [[1, 2, 3, 4, 5, 6, 7, 8, 9], [3, 4, 5, 6, 7, 8, 9, 10, 11]]),
        (10, 6, 3, [[1, 2, 3, 4, 5, 6], [5, 6, 7, 8, 9, 10]]),
    ],
)
def test_verificador_geral_igual_a_forca_bruta(v, k, t, blocos):
    pior, falhas, total = verificar_lotto_m6(v, k, blocos, t)
    assert total == len(list(combinations(range(1, v + 1), 6)))
    assert falhas == _bruto(v, k, blocos, t)
    assert pior == (t if falhas == 0 else 0)


def test_l_v_k_6_1_sempre_coberto_com_um_bloco_por_pigeonhole():
    # v=10, k=7, m=6 => t = k+m-v = 3 (pigeonhole)
    pior, falhas, total = verificar_lotto_m6(10, 7, [[1, 2, 3, 4, 5, 6, 7]], 3)
    assert (pior, falhas) == (3, 0)
    assert total == 210


def test_rejeita_bloco_invalido():
    with pytest.raises(ValueError):
        verificar_lotto_m6(10, 6, [[1, 2, 3, 4, 5, 5]], 3)
    with pytest.raises(ValueError):
        verificar_lotto_m6(10, 6, [[1, 2, 3, 4, 5, 11]], 3)
