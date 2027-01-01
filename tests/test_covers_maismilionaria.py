"""Valida o registry de covering designs da +Milionária e a camada de trevos.

Todo cover em ``covers-maismilionaria.json`` precisa cobrir 100% dos
``t``-subconjuntos de dezenas do universo ``v``. A garantia de trevos é um
segundo covering C(6, 2, s) multiplicado em produto (s=0 → 1x, s=1 → 3x,
s=2 → 15x).
"""
from __future__ import annotations

import json
from itertools import combinations
from math import comb
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
COVERS = RAIZ / "dashboard" / "src" / "data" / "covers-maismilionaria.json"


def test_covers_maismilionaria_sao_validos():
    dados: dict[str, dict] = json.loads(COVERS.read_text(encoding="utf-8"))
    assert dados, "registry de covers da +Milionária vazio"

    for chave, cover in dados.items():
        v, k, t = cover["v"], cover["k"], cover["t"]
        assert chave == f"{v},{k},{t}"
        assert v >= k >= t >= 1
        assert cover["fonte"], f"C({v},{k},{t}) sem fonte"
        assert cover["limiteInferior"] >= 1
        assert cover.get("verificado") is True, f"C({v},{k},{t}) sem selo verificado"

        cobertos: set[tuple[int, ...]] = set()
        for bloco in cover["blocos"]:
            assert len(bloco) == k and len(set(bloco)) == k
            assert all(1 <= p <= v for p in bloco)
            cobertos.update(combinations(sorted(bloco), t))
        assert len(cobertos) == comb(v, t), f"C({v},{k},{t}) parcial: {len(cobertos)}/{comb(v, t)}"
        assert len(cover["blocos"]) >= cover["limiteInferior"]


def test_trevos_covering_minimo_para_6_2():
    def cobre(blocos: list[tuple[int, int]], s: int) -> bool:
        return all(
            any(len(set(sorteio) & set(bloco)) >= s for bloco in blocos)
            for sorteio in combinations(range(1, 7), 2)
        )

    s0 = [(1, 2)]
    s1 = [(1, 2), (3, 4), (5, 6)]
    s2 = list(combinations(range(1, 7), 2))
    assert cobre(s0, 0)
    assert not cobre(s0, 1)
    assert cobre(s1, 1)
    assert not cobre([(1, 2), (3, 4)], 1)
    assert cobre(s2, 2)
    assert not cobre(s1, 2)
