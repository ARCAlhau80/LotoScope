"""Verifica exaustivamente os lotto designs L(25,15,15,t) do registro.

Para cada entrada ``25,15,15,t`` do ``lotto-lotofacil.json`` confere que TODO
15-subconjunto D do universo de 25 tem ``|D n B| >= t`` para algum bloco B.

Dois metodos, escolhidos pelo custo:
- ``t <= 11``: forca bruta direta com numpy (poucos blocos).
- ``t >= 12``: complemento/bola. A condicao equivale a ``|E n A| >= t-5``
  (E e A sao os complementos de 10 dezenas); marca-se a bola de cada A num
  bytearray indexado pela mascara (2^25) e confere-se que os 3.268.760
  10-subconjuntos estao cobertos. Por fim faz uma amostra direta por forca bruta.

Uso:
    python tools/lotto-design/verifica_registro_lotofacil.py [t ...]
"""
from __future__ import annotations

import itertools
import json
import sys
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[2]
DATA = RAIZ / "dashboard" / "src" / "data" / "lotto-lotofacil.json"
V, K, M = 25, 15, 15
N = 3268760
FULL = (1 << V) - 1


def todos_os_masks(tamanho: int) -> np.ndarray:
    out = np.empty(N, dtype=np.uint32)
    m = (1 << tamanho) - 1
    for i in range(N):
        out[i] = m
        c = m & (-m)
        r = m + c
        m = (((r ^ m) >> 2) // c) | r
    return out


def brute_force(blocos: list[list[int]], t: int, draws: np.ndarray, amostra: int = 0) -> int:
    masks = np.array([sum(1 << (n - 1) for n in b) for b in blocos], dtype=np.uint32)
    alvos = draws if amostra == 0 else draws[np.random.default_rng(1).choice(N, amostra, replace=False)]
    pior, falhas = 99, 0
    for ini in range(0, len(alvos), 100_000):
        chunk = alvos[ini:ini + 100_000]
        melhor = np.bitwise_count(chunk[:, None] & masks[None, :]).max(axis=1)
        pior = min(pior, int(melhor.min()))
        falhas += int((melhor < t).sum())
    return pior, falhas


def complemento_bola(blocos: list[list[int]], t: int) -> int:
    need = t - 5
    max_swaps = 10 - need
    assert max_swaps >= 0
    coberto = bytearray(1 << V)
    for b in blocos:
        a = FULL ^ sum(1 << (n - 1) for n in b)
        dentro = [i for i in range(V) if (a >> i) & 1]
        fora = [i for i in range(V) if not ((a >> i) & 1)]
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
    for combo in itertools.combinations(range(V), 10):
        mask = sum(1 << i for i in combo)
        if not coberto[mask]:
            falhas += 1
    return falhas


def main() -> int:
    registro = json.loads(DATA.read_text(encoding="utf-8"))
    alvos = [int(x) for x in sys.argv[1:]] or list(range(5, 15))
    draws = todos_os_masks(M)
    ok = True
    for t in alvos:
        entry = registro.get(f"{V},{K},{M},{t}")
        if entry is None:
            print(f"t={t:2d}: ausente no registro")
            continue
        blocos = entry["blocos"]
        if t <= 11:
            pior, falhas = brute_force(blocos, t, draws)
            metodo = "forca bruta"
        else:
            falhas = complemento_bola(blocos, t)
            _, falhas_amostra = brute_force(blocos, t, draws, amostra=2000)
            falhas += falhas_amostra
            pior = t if falhas == 0 else -1
            metodo = "complemento/bola + amostra"
        status = "OK" if falhas == 0 and pior >= t else "FALHOU"
        ok = ok and status == "OK"
        print(f"t={t:2d}: apostas={len(blocos):>6} pior={pior:>2} falhas={falhas} [{metodo}] {status}")
    print("OK" if ok else "FALHOU")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
