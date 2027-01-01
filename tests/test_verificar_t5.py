"""Testes do verificador exato L(v,6,6,5) por rank colex."""
from __future__ import annotations

from itertools import combinations

from tools.designgen.verificar_t5 import verificar_lotto_k6_t5


def _bruto(v: int, blocos: list[list[int]]) -> int:
    sets = [set(b) for b in blocos]
    falhas = 0
    for d in combinations(range(1, v + 1), 6):
        sd = set(d)
        if not any(len(sd & b) >= 5 for b in sets):
            falhas += 1
    return falhas


def test_v7_um_bloco_cobre_tudo_por_pigeonhole():
    pior, falhas, total = verificar_lotto_k6_t5(7, [[1, 2, 3, 4, 5, 6]])
    assert total == 7
    assert falhas == 0
    assert pior == 5


def test_conferencia_contra_forca_bruta_em_universos_pequenos():
    casos = [
        (8, [[1, 2, 3, 4, 5, 6]]),
        (9, [[1, 2, 3, 4, 5, 6], [4, 5, 6, 7, 8, 9]]),
        (10, [[1, 2, 3, 4, 5, 6], [5, 6, 7, 8, 9, 10], [1, 3, 5, 7, 9, 10]]),
    ]
    for v, blocos in casos:
        pior, falhas, total = verificar_lotto_k6_t5(v, blocos)
        assert total == len(list(combinations(range(1, v + 1), 6)))
        assert falhas == _bruto(v, blocos), (v, blocos, falhas)
        assert pior == (5 if falhas == 0 else 0)


def test_blocos_duplicados_sao_ignorados_e_invalidos_reprovados():
    _, f1, _ = verificar_lotto_k6_t5(9, [[1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1]])
    _, f2, _ = verificar_lotto_k6_t5(9, [[1, 2, 3, 4, 5, 6]])
    assert f1 == f2
    try:
        verificar_lotto_k6_t5(9, [[1, 2, 3, 4, 5, 5]])
        assert False, "deveria rejeitar bloco duplicado"
    except ValueError:
        pass
