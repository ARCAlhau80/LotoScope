"""Valida os designs reduzidos da Lotofácil com muitos fixos (f = 6..13).

Com f fixos e garantia condicional, k=15, t vira L(25-f, 15-f, 15-f, t-f);
o covering equivalente é C(25-f, 15-f, t-f). Este teste confere
exaustivamente (todos os sorteios possíveis) os lotto designs e coverings
adicionados para f=6..13, t'=1..14-f.
"""
from __future__ import annotations

import itertools
import json
from math import comb
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
DATA = RAIZ / "dashboard" / "src" / "data"
LOTTO = DATA / "lotto-lotofacil.json"
COVERS = DATA / "covers-lotofacil.json"

# Casos pesados (t' perto de k', LB > 500) ficam servidos pelo covering.
PULAR_LOTTO = {"19,9,9,8", "18,8,8,7"}


def _lotto() -> dict:
    return json.loads(LOTTO.read_text(encoding="utf-8"))


def _covers() -> dict:
    return json.loads(COVERS.read_text(encoding="utf-8"))


def _mascaras(n: int, r: int) -> np.ndarray:
    total = comb(n, r)
    out = np.empty(total, dtype=np.uint32)
    for i, combo in enumerate(itertools.combinations(range(n), r)):
        mask = 0
        for x in combo:
            mask |= 1 << x
        out[i] = mask
    return out


def test_registry_fixos_6_a_14_cobre_todas_as_tuplas():
    lotto = _lotto()
    covers = _covers()
    faltando_lotto: list[str] = []
    faltando_cover: list[str] = []
    for f in range(6, 14):
        v, k = 25 - f, 15 - f
        for tp in range(1, 15 - f):
            lk = f"{v},{k},{k},{tp}"
            ck = f"{v},{k},{tp}"
            if lk not in PULAR_LOTTO and lk not in lotto:
                faltando_lotto.append(lk)
            if ck not in covers:
                faltando_cover.append(ck)
    # f=14, t<=14 é fixos_bastam (1 aposta), sem design reduzido necessário.
    assert not faltando_lotto, f"lotto ausente: {faltando_lotto}"
    assert not faltando_cover, f"cover ausente: {faltando_cover}"


def test_lotto_fixos_verificado_exaustivamente():
    lotto = _lotto()
    for f in range(6, 14):
        v, k = 25 - f, 15 - f
        for tp in range(1, 15 - f):
            chave = f"{v},{k},{k},{tp}"
            if chave in PULAR_LOTTO:
                assert f"{v},{k},{tp}" in _covers(), f"{chave} sem fallback de covering"
                continue
            e = lotto[chave]
            assert (e["v"], e["k"], e["m"], e["t"]) == (v, k, k, tp)
            assert e["verificado"] is True
            masks = np.array(
                [sum(1 << (n - 1) for n in b) for b in e["blocos"]],
                dtype=np.uint32,
            )
            alvos = _mascaras(v, k)
            pior = k + 1
            for ini in range(0, len(alvos), 4096):
                chunk = alvos[ini:ini + 4096]
                melhor = np.bitwise_count(chunk[:, None] & masks[None, :]).max(axis=1)
                pior = min(pior, int(melhor.min()))
            assert pior >= tp, f"{chave}: pior caso {pior} < {tp}"


def test_covers_fixos_validos():
    covers = _covers()
    for f in range(6, 14):
        v, k = 25 - f, 15 - f
        for tp in range(1, 15 - f):
            chave = f"{v},{k},{tp}"
            e = covers[chave]
            cobertos: set[tuple[int, ...]] = set()
            for bloco in e["blocos"]:
                assert len(bloco) == k and len(set(bloco)) == k
                assert all(1 <= n <= v for n in bloco)
                cobertos.update(itertools.combinations(sorted(bloco), tp))
            assert len(cobertos) == comb(v, tp), f"{chave} parcial"
