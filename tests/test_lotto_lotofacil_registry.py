"""Valida o registro de lotto designs da Lotofácil.

- Estrutura de todas as entradas (sempre).
- Amostra de sorteios para os designs L(25,15,15,t) altos (sempre, rápido).
- Verificação exaustiva por complemento/bola com ``LOTOSCOPE_SLOW=1``.
"""
from __future__ import annotations

import itertools
import json
import os
import random
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parents[1] / "dashboard" / "src" / "data" / "lotto-lotofacil.json"
VALIDAR_GRANDES = os.environ.get("LOTOSCOPE_SLOW") == "1"


def _registro() -> dict:
    return json.loads(DATA.read_text(encoding="utf-8"))


def test_lotto_20_10_10_6_cobre_todos_os_alvos_com_no_maximo_10_blocos() -> None:
    entry = _registro()["20,10,10,6"]

    assert entry["v"] == 20
    assert entry["k"] == 10
    assert entry["m"] == 10
    assert entry["t"] == 6
    assert entry["verificado"] is True

    blocos = entry["blocos"]
    assert len(blocos) <= 10, f"design regrediu para {len(blocos)} blocos"
    for bloco in blocos:
        assert len(bloco) == 10
        assert len(set(bloco)) == 10
        assert all(1 <= n <= 20 for n in bloco)

    masks = [sum(1 << (n - 1) for n in bloco) for bloco in blocos]
    for combo in itertools.combinations(range(20), 10):
        alvo = sum(1 << p for p in combo)
        pior = max(bin(b & alvo).count("1") for b in masks)
        assert pior >= 6, f"alvo {combo} tem pior caso {pior}"


def test_registro_lotto_lotofacil_estrutura() -> None:
    registro = _registro()
    assert registro, "registro vazio"

    for chave, entry in registro.items():
        v, k, m, t = (int(x) for x in chave.split(","))
        assert (entry["v"], entry["k"], entry["m"], entry["t"]) == (v, k, m, t), chave
        assert 0 < t <= min(k, m) <= v, f"{chave}: parâmetros inválidos"
        assert entry["blocos"], f"{chave}: sem blocos"
        assert entry["fonte"], f"{chave}: sem fonte"
        assert entry["limiteInferior"] >= 1, f"{chave}: sem limite inferior"
        assert entry["verificado"] is True, f"{chave}: sem selo verificado"

        vistos: set[tuple[int, ...]] = set()
        for bloco in entry["blocos"]:
            assert len(bloco) == k, f"{chave}: bloco com {len(bloco)} dezenas"
            assert len(set(bloco)) == k, f"{chave}: dezenas repetidas no bloco"
            assert all(1 <= n <= v for n in bloco), f"{chave}: dezena fora do universo"
            tupla = tuple(bloco)
            assert tupla not in vistos, f"{chave}: bloco repetido"
            vistos.add(tupla)


def test_lotto_25_15_15_15_nao_esta_no_bundle() -> None:
    """t=15 = todas as C(25,15)=3.268.760 apostas; a rota trata como cobertura
    completa (t >= m) e não deve ser embutido no registro."""
    assert "25,15,15,15" not in _registro()


def _sorteios_amostra(v: int, m: int, n: int, seed: int) -> list[list[int]]:
    rng = random.Random(seed)
    return [rng.sample(range(1, v + 1), m) for _ in range(n)]


def test_lotto_25_15_15_altos_amostra() -> None:
    """Confere uma amostra de sorteios contra todos os blocos (sempre roda)."""
    registro = _registro()
    for t in (12, 13, 14):
        entry = registro[f"25,15,15,{t}"]
        masks = [sum(1 << (n - 1) for n in bloco) for bloco in entry["blocos"]]
        for sorteio in _sorteios_amostra(25, 15, 100, 20261126 + t):
            alvo = sum(1 << (n - 1) for n in sorteio)
            pior = max((alvo & b).bit_count() for b in masks)
            assert pior >= t, f"t={t}: sorteio {sorteio} tem pior caso {pior}"


def _verifica_exaustivo_complemento(entry: dict) -> None:
    """Verifica TODOS os alvos via complemento/bola (k = m)."""
    v, k, m, t = entry["v"], entry["k"], entry["m"], entry["t"]
    assert k == m, "método por complemento exige k = m"
    s = v - k                      # tamanho do bloco complementar / do alvo complementar
    need = t - m - k + v           # |D n B| = m + k - v + |E n A|  =>  |E n A| >= need
    assert need >= 1
    max_swaps = s - need
    cheio = (1 << v) - 1
    coberto = bytearray(1 << v)
    for bloco in entry["blocos"]:
        a = cheio ^ sum(1 << (n - 1) for n in bloco)
        dentro = [i for i in range(v) if (a >> i) & 1]
        fora = [i for i in range(v) if not ((a >> i) & 1)]
        for qtd in range(0, max_swaps + 1):
            for rem in itertools.combinations(dentro, qtd):
                for add in itertools.combinations(fora, qtd):
                    mask = a
                    for x in rem:
                        mask ^= 1 << x
                    for x in add:
                        mask ^= 1 << x
                    coberto[mask] = 1

    falhas = 0
    for combo in itertools.combinations(range(v), s):
        mask = sum(1 << i for i in combo)
        if not coberto[mask]:
            falhas += 1
    assert falhas == 0, f"{v},{k},{m},{t}: {falhas} alvos sem cobertura"


@pytest.mark.skipif(not VALIDAR_GRANDES, reason="verificação exaustiva: defina LOTOSCOPE_SLOW=1")
def test_lotto_25_15_15_altos_exaustivo() -> None:
    registro = _registro()
    for t in (12, 13, 14):
        _verifica_exaustivo_complemento(registro[f"25,15,15,{t}"])
