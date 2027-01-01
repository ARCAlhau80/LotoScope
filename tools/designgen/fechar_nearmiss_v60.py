#!/usr/bin/env python3
"""Fecha um estado near-miss de L(60,6,6,4): tenta trocar 1 bloco existente
por 1 bloco novo que cubra os alvos orfaos (U) e todos os alvos unicos do
bloco removido. Se conseguir, o cover completo tem b blocos (1 a menos que o
cover de origem que gerou o dump).

Formato do dump (gerado por wlsm2big_dump.exe):
  linha 1: b (numero de blocos parciais)
  b linhas: bloco (6 inteiros 1..60)
  linha: m (numero de alvos descobertos)
  m linhas: alvo (6 inteiros 1..60)
"""
from __future__ import annotations

import argparse
import json
import math
import time
from collections import Counter
from itertools import combinations
from pathlib import Path

import numpy as np

V, K, T = 60, 6, 4
TOTAL = math.comb(V, 6)
LIMIT_UNIQUE = 400  # blocos com mais alvos unicos que isso sao ignorados na troca 1->1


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
    return np.concatenate([r1, r2, r3]).astype(np.int32)


def unrank(rank: int) -> tuple[int, ...]:
    res = []
    r = int(rank)
    for i in range(K, 0, -1):
        n = i - 1
        while math.comb(n + 1, i) <= r:
            n += 1
        res.append(n)
        r -= math.comb(n, i)
    return tuple(sorted(res))


def mask_of(vals) -> int:
    m = 0
    for x in vals:
        m |= 1 << int(x)
    return m


def ler_dump(path: Path):
    linhas = path.read_text(encoding="utf-8").splitlines()
    it = iter(linhas)
    b = int(next(it).strip())
    blocos = []
    for _ in range(b):
        blocos.append(tuple(sorted(int(x) - 1 for x in next(it).split())))
    m = int(next(it).strip())
    orfaos = []
    for _ in range(m):
        orfaos.append(tuple(sorted(int(x) - 1 for x in next(it).split())))
    return blocos, orfaos


def candidatos_que_cobrem(alvos_masks: np.ndarray) -> np.ndarray:
    """Todos os 6-subsets (uint64 masks) que cobrem todos os alvos (inter>=4)."""
    D = tuple(p for p in range(V) if (int(alvos_masks[0]) >> p) & 1)
    pair_masks = np.array([mask_of(c) for c in combinations(range(V), 2)], dtype=np.uint64)
    dmask = np.uint64(mask_of(D))
    outm = pair_masks[(pair_masks & dmask) == 0]
    in4 = np.array([mask_of(c) for c in combinations(D, 4)], dtype=np.uint64)
    c4 = (in4[:, None] | outm[None, :]).ravel()
    in5 = np.array([mask_of(c) for c in combinations(D, 5)], dtype=np.uint64)
    singles = np.array([np.uint64(1 << p) for p in range(V) if not ((int(dmask) >> p) & 1)], dtype=np.uint64)
    c5 = (in5[:, None] | singles[None, :]).ravel()
    cand = np.concatenate([c4, c5, np.array([dmask], dtype=np.uint64)])
    for om in alvos_masks[1:]:
        cand = cand[np.bitwise_count(cand & om) >= 4]
        if cand.size == 0:
            break
    return np.unique(cand)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("dump", type=Path)
    ap.add_argument("--saida", type=Path, required=True)
    ap.add_argument("--limit-unique", type=int, default=LIMIT_UNIQUE)
    args = ap.parse_args()
    t0 = time.time()
    blocos, orfaos = ler_dump(args.dump)
    b = len(blocos)
    print(f"dump {args.dump.name}: b={b} orfaos={len(orfaos)}", flush=True)
    omasks = np.array([mask_of(t) for t in orfaos], dtype=np.uint64)
    cand = candidatos_que_cobrem(omasks)
    print(f"candidatos 1 bloco cobrindo U: {cand.size} ({time.time()-t0:.1f}s)", flush=True)
    if cand.size == 0:
        return 2
    comb, inside4, inside5, out4, allnum = build_tables()
    # 1a passada: counts dos b blocos parciais
    counts = np.zeros(TOTAL, dtype=np.uint8)
    for B in blocos:
        r = ranks_do_bloco(B, comb, inside4, inside5, out4, allnum)
        counts[r] += 1
    print(f"counts parciais: {time.time()-t0:.1f}s | ones={int((counts==1).sum())}", flush=True)
    # 2a passada: unicos por bloco + owner
    owner = np.full(TOTAL, -1, dtype=np.int16)
    uniq_count = np.zeros(b, dtype=np.int32)
    low_masks: dict[int, np.ndarray] = {}
    for i, B in enumerate(blocos):
        r = ranks_do_bloco(B, comb, inside4, inside5, out4, allnum)
        m = counts[r] == 1
        ur = r[m]
        uniq_count[i] = ur.size
        if ur.size:
            owner[ur] = i
        if ur.size <= args.limit_unique:
            low_masks[i] = np.array([mask_of(unrank(q)) for q in ur], dtype=np.uint64)
    print(f"unicos: {time.time()-t0:.1f}s | min={uniq_count.min()} blocos<=limit={len(low_masks)}", flush=True)
    # testa candidatos contra os baixos-unicos
    existing = {mask_of(B) for B in blocos}
    cand = cand[np.array([int(c) not in existing for c in cand], dtype=bool)]
    print(f"candidatos novos (nao existentes): {cand.size}", flush=True)
    if cand.size == 0:
        return 2
    # opcional: limitar candidatos a um numero viavel por bloco baixo-unicos
    for idx in sorted(low_masks, key=lambda i: uniq_count[i]):
        ums = low_masks[idx]
        if ums.size == 0:
            ok = np.ones(cand.size, dtype=bool)
        else:
            ok = np.ones(cand.size, dtype=bool)
            for tm in ums:
                ok &= np.bitwise_count(cand & tm) >= 4
                if not ok.any():
                    break
        if ok.any():
            for c in cand[ok]:
                nm = int(c)
                novo_bloco = tuple(p for p in range(V) if (nm >> p) & 1)
                # monta design completo: remove idx e adiciona novo bloque
                final = [list(x) for i, x in enumerate(blocos) if i != idx]
                final.append(list(novo_bloco))
                if len(final) != b:
                    raise AssertionError
                out = args.saida
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_text("\n".join(" ".join(str(x + 1) for x in sorted(blk)) for blk in final) + "\n",
                               encoding="utf-8")
                meta = {
                    "dump": str(args.dump),
                    "blocos_parciais": b,
                    "blocos_finais": len(final),
                    "removeu_indice": idx,
                    "removeu_bloco": [x + 1 for x in blocos[idx]],
                    "adicionou_bloco": [x + 1 for x in sorted(novo_bloco)],
                    "orfaos": len(orfaos),
                    "unicos_do_bloco_removido": int(uniq_count[idx]),
                    "tempo_s": round(time.time() - t0, 1),
                }
                (out.with_suffix(".json")).write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
                print(f"SUCESSO: remove bloco#{idx+1} {meta['removeu_bloco']} -> {meta['adicionou_bloco']} "
                      f"| final {len(final)} blocos | {time.time()-t0:.1f}s", flush=True)
                return 0
    print(f"sem troca 1->1 viavel entre {len(low_masks)} blocos (limite {args.limit_unique}) "
          f"({time.time()-t0:.1f}s)", flush=True)
    return 3


if __name__ == "__main__":
    raise SystemExit(main())
