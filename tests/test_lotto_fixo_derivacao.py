"""Regressão: com dezenas fixas e/ou excluídas a garantia fica dentro do design.

Antes da correção, 1 fixo + garantia condicional em t>=12 não tinha design
reduzido no registro, o construtor por complementos não fechava e a rota caía
num cover guloso parcial ("fora do design"). O caso simultâneo de fixos e
excluídos também não era derivado.

A correção projeta os blocos do design do universo cheio no universo restante,
removendo fixos (sorteados) e excluídos (não sorteados). Prova: todo sorteio
D = D' ∪ fixos é coberto por um bloco B com |D ∩ B| >= t; como D' ⊆ R e
D' ∩ fixos = ∅, |D' ∩ (B ∩ R)| = |D ∩ B| - |B ∩ fixos| >= t-f. Aparar/completar
até k-f preserva o piso, então o total é f + (t-f) = t.

- Estrutura e amostra sempre.
- Exaustivo com ``LOTOSCOPE_SLOW=1``.
- Integração com a API real se ``LOTOSCOPE_API_URL`` estiver definida
  (ex.: ``LOTOSCOPE_API_URL=http://localhost:3003``).
"""
from __future__ import annotations

import itertools
import json
import os
import random
import urllib.request
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parents[1] / "dashboard" / "src" / "data" / "lotto-lotofacil.json"
VALIDAR_EXAUSTIVO = os.environ.get("LOTOSCOPE_SLOW") == "1"
API_URL = os.environ.get("LOTOSCOPE_API_URL", "").rstrip("/")

# (fixos, excluidos, t, rodar_exaustivo)
CASOS = [
    ([1], [], 11, True),
    ([1], [], 12, True),
    ([1], [], 13, False),
    ([1], [25], 12, True),
    ([1, 2], [25], 12, True),
    ([1], [24, 25], 12, True),
    ([], [25], 12, True),
]
IDS = [
    "1-fixo-t11",
    "1-fixo-t12",
    "1-fixo-t13",
    "1-fixo-1-excl-t12",
    "2-fixos-1-excl-t12",
    "1-fixo-2-excl-t12",
    "1-excl-t12",
]


def _registro() -> dict:
    return json.loads(DATA.read_text(encoding="utf-8"))


def _universo_restante(fixos: list[int], excluidos: list[int]) -> list[int]:
    remover = set(fixos) | set(excluidos)
    return [n for n in range(1, 26) if n not in remover]


def _projetar(
    blocos: list[list[int]],
    fixos: list[int],
    excluidos: list[int],
    universo_alvo: list[int],
    k_alvo: int,
) -> list[list[int]]:
    """Projeta blocos do universo cheio no universo alvo (como no TS)."""
    remover = set(fixos) | set(excluidos)
    alvo = set(universo_alvo)
    vistos: set[tuple[int, ...]] = set()
    saida: list[list[int]] = []
    for bloco in blocos:
        base = [n for n in bloco if n not in remover and n in alvo]
        if len(base) > k_alvo:
            base = base[:k_alvo]
        elif len(base) < k_alvo:
            ja_tem = set(base)
            for n in universo_alvo:
                if len(base) >= k_alvo:
                    break
                if n not in ja_tem:
                    base.append(n)
                    ja_tem.add(n)
        assert len(base) == k_alvo
        reduzido = tuple(sorted(base))
        if reduzido in vistos:
            continue
        vistos.add(reduzido)
        saida.append(list(reduzido))
    return saida


def _blocos_projetados(fixos: list[int], excluidos: list[int], t: int) -> tuple[list[list[int]], int]:
    universo = _universo_restante(fixos, excluidos)
    blocos = _projetar(
        _registro()[f"25,15,15,{t}"]["blocos"],
        fixos,
        excluidos,
        universo,
        k_alvo=15 - len(fixos),
    )
    return blocos, t - len(fixos)


@pytest.mark.parametrize("fixos,excluidos,t,_exaustivo", CASOS, ids=IDS)
def test_projecao_estrutura(fixos, excluidos, t, _exaustivo) -> None:
    blocos, _piso = _blocos_projetados(fixos, excluidos, t)
    universo = set(_universo_restante(fixos, excluidos))
    k_alvo = 15 - len(fixos)

    assert blocos, "projeção vazia"
    for bloco in blocos:
        assert len(bloco) == k_alvo
        assert len(set(bloco)) == k_alvo
        assert all(n in universo for n in bloco), "fixo/excluído não pode aparecer no bloco livre"
    assert len({tuple(b) for b in blocos}) == len(blocos)


@pytest.mark.parametrize("fixos,excluidos,t,_exaustivo", CASOS, ids=IDS)
def test_projecao_garante_amostra(fixos, excluidos, t, _exaustivo) -> None:
    blocos, piso = _blocos_projetados(fixos, excluidos, t)
    universo = _universo_restante(fixos, excluidos)
    m_livre = 15 - len(fixos)
    masks = [sum(1 << (x - 1) for x in bloco) for bloco in blocos]

    rng = random.Random(20261126 + t + len(fixos) * 10 + len(excluidos))
    pior = 99
    for _ in range(3000):
        sorteio = rng.sample(universo, m_livre)
        alvo = sum(1 << (x - 1) for x in sorteio)
        pior = min(pior, max((alvo & b).bit_count() for b in masks))
    assert pior >= piso, f"pior caso amostrado {pior} < {piso}"


@pytest.mark.parametrize("fixos,excluidos,t,exaustivo", CASOS, ids=IDS)
@pytest.mark.skipif(not VALIDAR_EXAUSTIVO, reason="verificação exaustiva: defina LOTOSCOPE_SLOW=1")
def test_projecao_exaustivo(fixos, excluidos, t, exaustivo) -> None:
    if not exaustivo:
        pytest.skip("caso grande demais para exaustivo")
    import numpy as np

    blocos, piso = _blocos_projetados(fixos, excluidos, t)
    universo = _universo_restante(fixos, excluidos)
    pos = {n: i for i, n in enumerate(universo)}
    masks = np.array([sum(1 << pos[x] for x in b) for b in blocos], dtype=np.uint32)
    v, m = len(universo), 15 - len(fixos)
    total = 1
    for i in range(m):
        total = total * (v - i) // (i + 1)

    alvos = np.empty(total, dtype=np.uint32)
    mask = (1 << m) - 1
    for i in range(total):
        alvos[i] = mask
        c = mask & (-mask)
        r = mask + c
        mask = (((r ^ mask) >> 2) // c) | r

    pior, falhas = 99, 0
    for ini in range(0, total, 100_000):
        chunk = alvos[ini:ini + 100_000]
        melhor = np.bitwise_count(chunk[:, None] & masks[None, :]).max(axis=1)
        pior = min(pior, int(melhor.min()))
        falhas += int((melhor < piso).sum())
    assert falhas == 0, f"{falhas} sorteios abaixo de {piso}"
    assert pior >= piso


@pytest.mark.parametrize(
    "fixos,excluidos,t",
    [([1], [25], 12), ([1, 2], [25], 12), ([], [25], 12)],
    ids=["1-fixo-1-excl-t12", "2-fixos-1-excl-t12", "1-excl-t12"],
)
@pytest.mark.skipif(not API_URL, reason="defina LOTOSCOPE_API_URL para testar a rota real")
def test_api_fixo_excluido_usa_lotto_design(fixos, excluidos, t) -> None:
    payload = {
        "loteria": "lotofacil",
        "k": 15,
        "t": t,
        "fixos": fixos,
        "excluidos": excluidos,
        "usarLottoDesign": True,
        "garantiaCondicional": True,
        "maxApostas": 200_000,
        "seed": 7,
        "usarCache": False,
        "removerRedundantes": True,
        "otimizado": True,
        "buscarMelhorSeed": 1,
        "limiteTempoMs": 20_000,
    }
    req = urllib.request.Request(
        f"{API_URL}/api/fechamento",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=600) as resp:
        data = json.loads(resp.read().decode())

    assert data.get("sucesso") is not False, data.get("error")
    assert data.get("modo", "").startswith("lotto_design"), data.get("modo")
    info = data.get("lottoDesign")
    assert info, data.get("lottoIgnorado")
    f = len(fixos)
    e = len(excluidos)
    assert (info["v"], info["k"], info["m"]) == (25 - f - e, 15 - f, 15 - f)
    assert info["t"] >= t - f
    assert info["pisoTotal"] >= t
    assert data["totalApostas"] == info["blocos"]

    universo = _universo_restante(fixos, excluidos)
    rng = random.Random(42 + t + f)
    pior = 99
    for _ in range(2000):
        sorteio = set(fixos) | set(rng.sample(universo, 15 - f))
        pior = min(pior, max(len(sorteio & set(a)) for a in data["apostas"]))
    assert pior >= t, f"pior caso amostrado {pior} < {t}"
