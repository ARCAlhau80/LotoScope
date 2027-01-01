#!/usr/bin/env python3
"""Diagnostico de cobertura para L(60,6,6,4): counts e alvos unicos por bloco."""
from __future__ import annotations

import argparse
import json
import math
import pickle
import time
from itertools import combinations
from pathlib import Path

import numpy as np

V, K, T = 60, 6, 4
TOTAL = math.comb(V, 6)


def carregar(caminho: str) -> list[tuple[int, ...]]:
    blocos = []
    for line in Path(caminho).read_text(encoding="utf-8").splitlines():
        xs = [int(x) for x in line.split()]
        if xs:
            blocos.append(tuple(sorted(int(x) - 1 for x in xs)))
    for b in blocos:
        if len(b) != K or len(set(b)) != K or b[0] < 0 or b[-1] >= V:
            raise ValueError(f"bloco invalido: {b}")
    if len(set(blocos)) != len(blocos):
        raise ValueError("blocos duplicados")
    return blocos


def build_tables():
    comb = np.zeros((V, 7), dtype=np.int64)
    for n in range(V):
        for i in range(1, 7):
            comb[n, i] = math.comb(n, i)
    inside4 = np.array(list(combinations(range(K), T)), dtype=np.int32)
    inside5 = np.array(list(combinations(range(K), 5)), dtype=np.int32)
    out4 = np.array(list(combinations(range(V - K), 2)), dtype=np.int32)
    allnum = np.arange(V, dtype=np.int32)
    return comb, inside4, inside5, out4, allnum


def ranks_do_bloco(B, comb, inside4, inside5, out4, allnum) -> np.ndarray:
    B = np.asarray(B, dtype=np.int32)
    bout = allnum[~np.isin(allnum, B)]
    inv = B[inside4]
    outv = bout[out4]
    D1 = np.empty((15, 1431, 6), dtype=np.int32)
    D1[:, :, :4] = inv[:, None, :]
    D1[:, :, 4:] = outv[None, :, :]
    D1 = D1.reshape(-1, 6)
    D1.sort(axis=1)
    r1 = (comb[D1[:, 0], 1] + comb[D1[:, 1], 2] + comb[D1[:, 2], 3]
          + comb[D1[:, 3], 4] + comb[D1[:, 4], 5] + comb[D1[:, 5], 6])
    inv5 = B[inside5]
    D2 = np.empty((6, 54, 6), dtype=np.int32)
    D2[:, :, :5] = inv5[:, None, :]
    D2[:, :, 5:] = bout[None, :, None]
    D2 = D2.reshape(-1, 6)
    D2.sort(axis=1)
    r2 = (comb[D2[:, 0], 1] + comb[D2[:, 1], 2] + comb[D2[:, 2], 3]
          + comb[D2[:, 3], 4] + comb[D2[:, 4], 5] + comb[D2[:, 5], 6])
    r3 = np.array([list(B)], dtype=np.int64)
    r3 = (comb[r3[:, 0], 1] + comb[r3[:, 1], 2] + comb[r3[:, 2], 3]
          + comb[r3[:, 3], 4] + comb[r3[:, 4], 5] + comb[r3[:, 5], 6])
    return np.concatenate([r1, r2, r3])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("arquivo")
    ap.add_argument("--saida-dir", default=None)
    args = ap.parse_args()
    blocos = carregar(args.arquivo)
    comb, inside4, inside5, out4, allnum = build_tables()
    t0 = time.time()
    counts = np.zeros(TOTAL, dtype=np.uint8)
    por_bloco = []
    for i, B in enumerate(blocos):
        r = ranks_do_bloco(B, comb, inside4, inside5, out4, allnum)
        counts[r] += 1
        por_bloco.append(r)
        if (i + 1) % 2000 == 0:
            print(f"  {i + 1}/{len(blocos)} blocos ({time.time() - t0:.1f}s)", flush=True)
    print(f"counts: {time.time() - t0:.1f}s | zeros={int((counts == 0).sum())} "
          f"ones={int((counts == 1).sum())} max={int(counts.max())}")
    unicos = np.array([int((counts[r] == 1).sum()) for r in por_bloco], dtype=np.int32)
    print(f"unicos/bloco: min={unicos.min()} mediana={float(np.median(unicos)):.0f} "
          f"max={unicos.max()} media={unicos.mean():.1f} zeros={int((unicos == 0).sum())}")
    if args.saida_dir:
        d = Path(args.saida_dir)
        d.mkdir(parents=True, exist_ok=True)
        np.save(d / "counts_8324.npy", counts)
        with open(d / "diagnostico_8324.pkl", "wb") as f:
            pickle.dump({"unicos": unicos, "blocos": blocos}, f)
        (d / "diagnostico_8324.json").write_text(
            json.dumps({
                "arquivo": args.arquivo,
                "blocos": len(blocos),
                "zeros": int((counts == 0).sum()),
                "ones": int((counts == 1).sum()),
                "max": int(counts.max()),
                "unicos_min": int(unicos.min()),
                "unicos_mediana": float(np.median(unicos)),
                "unicos_max": int(unicos.max()),
                "unicos_media": float(unicos.mean()),
                "unicos_zeros": int((unicos == 0).sum()),
            }, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"salvo em {d}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
