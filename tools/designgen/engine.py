#!/usr/bin/env python3
"""Pipeline offline genérico de lotto designs (até 128 dezenas).

Gera L(v,k,m,t) para qualquer loteria com v <= 128 (duas palavras de 64 bits),
verifica exaustivamente e publica em dashboard/src/data/lotto-<loteria>.json.
Cobre Mega-Sena, Dia de Sorte, Quina, Dupla Sena, Timemania e Lotomania, cujos
universos passam dos 30 bits das máscaras do TypeScript.

Uso:
  python tools/designgen/engine.py --loteria quina --v 80 --m 5 --k 5 --t 3 --gravar
  python tools/designgen/engine.py --loteria diadesorte --v 31 --m 7 --grade 8:15,3:4 --gravar

Algoritmo: guloso lazy com CSR de cobertura + reparo por alvo descoberto,
verificação exaustiva em blocos (numpy uint64) e publicação só do verificado.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from itertools import combinations
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data"

# Um subconjunto é (lo, hi): bits 0..63 em lo, 64..127 em hi. hi é None quando
# v <= 64 (economiza memória nos casos pequenos).
Alvo = tuple[np.ndarray, np.ndarray | None]
Bloco = tuple[int, int]


def ncomb(n: int, k: int) -> int:
    return math.comb(n, k) if 0 <= k <= n else 0


def _palavras(v: int, s: int) -> tuple[np.ndarray, np.ndarray | None]:
    n = ncomb(v, s)
    if v <= 64:
        lo = np.fromiter(
            (sum(1 << p for p in c) for c in combinations(range(v), s)),
            dtype=np.uint64,
            count=n,
        )
        return lo, None
    lo = np.empty(n, dtype=np.uint64)
    hi = np.empty(n, dtype=np.uint64)
    for i, c in enumerate(combinations(range(v), s)):
        l = 0
        h = 0
        for p in c:
            if p < 64:
                l |= 1 << p
            else:
                h |= 1 << (p - 64)
        lo[i] = l
        hi[i] = h
    return lo, hi


def mascaras(v: int, s: int) -> Alvo:
    return _palavras(v, s)


def elementos(bloco: Bloco, v: int) -> list[int]:
    lo, hi = bloco
    out = [p for p in range(min(v, 64)) if lo >> p & 1]
    if hi:
        out.extend(64 + p for p in range(max(0, v - 64)) if hi >> p & 1)
    return out


def para_bloco(pontos: list[int]) -> Bloco:
    lo = 0
    hi = 0
    for p in pontos:
        if p < 64:
            lo |= 1 << p
        else:
            hi |= 1 << (p - 64)
    return (lo, hi)


def intersecao(lo_alvos: np.ndarray, hi_alvos: np.ndarray | None, bloco: Bloco) -> np.ndarray:
    blo, bhi = bloco
    c = np.bitwise_count(lo_alvos & np.uint64(blo))
    if hi_alvos is not None:
        c = c + np.bitwise_count(hi_alvos & np.uint64(bhi))
    return c


def cobertura(alvos: Alvo, bloco: Bloco, t: int) -> np.ndarray:
    return np.flatnonzero(intersecao(alvos[0], alvos[1], bloco) >= t)


def candidatos_aleatorios(v: int, k: int, pool: int, seed: int) -> list[Bloco]:
    rng = np.random.default_rng(seed)
    vistos: set[tuple[int, int]] = set()
    out: list[Bloco] = []
    while len(out) < pool:
        pts = rng.choice(v, size=k, replace=False)
        b = para_bloco([int(p) for p in pts])
        if b in vistos:
            continue
        vistos.add(b)
        out.append(b)
    return out


def bloco_do_alvo(alvo: Bloco, k: int, v: int) -> Bloco:
    """Bloco de k dezenas derivado de um alvo (cobre ao menos o alvo)."""
    pts = sorted(elementos(alvo, v))
    if len(pts) > k:
        return para_bloco(pts[:k])
    usados = set(pts)
    for p in range(v):
        if len(pts) >= k:
            break
        if p not in usados:
            pts.append(p)
            usados.add(p)
    return para_bloco(sorted(pts))


def dezenas(bloco: Bloco, v: int) -> list[int]:
    return [p + 1 for p in elementos(bloco, v)]


def guloso(
    v: int,
    k: int,
    m: int,
    t: int,
    alvos: Alvo,
    pool: int,
    seed: int,
    limite_s: float,
) -> list[Bloco]:
    """Guloso lazy com reparo. Devolve os blocos."""
    import heapq

    t0 = time.time()
    cands = candidatos_aleatorios(v, k, pool, seed)
    coberturas = [cobertura(alvos, c, t) for c in cands]

    coberto = np.zeros(alvos[0].shape[0], dtype=bool)
    heap = [(-len(cob), i) for i, cob in enumerate(coberturas) if len(cob) > 0]
    heapq.heapify(heap)
    escolhidos: list[Bloco] = []

    while heap:
        if time.time() - t0 > limite_s:
            break
        neg, idx = heapq.heappop(heap)
        ganho = int((~coberto[coberturas[idx]]).sum())
        if ganho <= 0:
            continue
        if heap and ganho < -heap[0][0]:
            heapq.heappush(heap, (-ganho, idx))
            continue
        escolhidos.append(cands[idx])
        coberto[coberturas[idx]] = True

    # Reparo: injeta um bloco derivado de um alvo descoberto.
    reparos = 0
    while not coberto.all() and time.time() - t0 <= limite_s:
        faltando = np.flatnonzero(~coberto)
        if faltando.size == 0:
            break
        i = int(faltando[0])
        alvo = (int(alvos[0][i]), int(alvos[1][i]) if alvos[1] is not None else 0)
        b = bloco_do_alvo(alvo, k, v)
        cob = cobertura(alvos, b, t)
        if cob.size == 0:
            break
        coberto[cob] = True
        escolhidos.append(b)
        reparos += 1
        if reparos % 25 == 0:
            print(f"    reparo {reparos}: {int((~coberto).sum()):,} alvos restantes", flush=True)

    print(
        f"  guloso: {len(escolhidos)} blocos ({reparos} reparos) em {time.time() - t0:.1f}s",
        flush=True,
    )
    return escolhidos


def podar(v: int, alvos: Alvo, blocos: list[Bloco], t: int) -> list[Bloco]:
    """Remove blocos cuja cobertura é redundante (todos os alvos com contador >= 2)."""
    if len(blocos) <= 1:
        return blocos
    cont = np.zeros(alvos[0].shape[0], dtype=np.int32)
    for b in blocos:
        cont[cobertura(alvos, b, t)] += 1
    manter: list[Bloco] = []
    for b in blocos:
        idx = cobertura(alvos, b, t)
        if idx.size == 0:
            continue
        if cont[idx].min() >= 2:
            cont[idx] -= 1
            continue
        manter.append(b)
    return manter


def verificar(alvos: Alvo, t: int, blocos: list[Bloco], chunk: int = 2_000_000) -> tuple[int, int, int]:
    """Verificação exaustiva em chunks sobre a matriz de alvos já materializada."""
    total = alvos[0].shape[0]
    pior = 99
    falhas = 0
    for ini in range(0, total, chunk):
        fim = min(total, ini + chunk)
        sub = (alvos[0][ini:fim], None if alvos[1] is None else alvos[1][ini:fim])
        melhor = np.zeros(fim - ini, dtype=np.uint8)
        for b in blocos:
            np.maximum(melhor, intersecao(sub[0], sub[1], b), out=melhor)
        pior = min(pior, int(melhor.min()))
        falhas += int((melhor < t).sum())
    return pior, falhas, total


def limite_volume(v: int, k: int, m: int, t: int) -> int:
    por_bloco = 0
    for i in range(t, min(k, m) + 1):
        if 0 <= m - i <= v - k:
            por_bloco += ncomb(k, i) * ncomb(v - k, m - i)
    return math.ceil(ncomb(v, m) / por_bloco) if por_bloco else 0


def publicar(loteria: str, v: int, k: int, m: int, t: int, blocos, lb: int, tempo_ms: int) -> str:
    caminho = DADOS / f"lotto-{loteria}.json"
    registro = json.loads(caminho.read_text(encoding="utf-8")) if caminho.exists() else {}
    chave = f"{v},{k},{m},{t}"
    atual = registro.get(chave)
    if atual and len(atual["blocos"]) <= len(blocos):
        return f"mantido ({len(atual['blocos'])} <= {len(blocos)})"
    registro[chave] = {
        "v": v, "k": k, "m": m, "t": t,
        "blocos": blocos,
        "fonte": "LotoScope (designgen 128 bits, guloso lazy + reparo)",
        "limiteInferior": lb,
        "verificado": True,
        "metodo": "guloso_lazy_reparo",
        "seed": 7,
        "tempoMs": tempo_ms,
    }
    caminho.write_text(json.dumps(registro, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return "publicado"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loteria", required=True)
    ap.add_argument("--v", type=int, required=True)
    ap.add_argument("--m", type=int, required=True)
    ap.add_argument("--k", type=int)
    ap.add_argument("--t", type=int)
    ap.add_argument("--grade", help="kmin:kmax,tmin:tmax")
    ap.add_argument("--pool", type=int, default=300)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--tempo", type=float, default=300.0, help="segundos por design")
    ap.add_argument("--gravar", action="store_true")
    args = ap.parse_args()

    if args.grade:
        parte_k, parte_t = args.grade.split(",")
        kmin, kmax = (int(x) for x in parte_k.split(":"))
        tmin, tmax = (int(x) for x in parte_t.split(":"))
        casos = [(k, t) for k in range(kmin, kmax + 1) for t in range(tmin, tmax + 1) if t <= k]
    else:
        if args.k is None or args.t is None:
            print("informe --k/--t ou --grade")
            return 2
        casos = [(args.k, args.t)]

    print(f"{args.loteria}: v={args.v} m={args.m} casos={len(casos)} pool={args.pool}")
    for k, t in casos:
        total = ncomb(args.v, args.m)
        lb = limite_volume(args.v, k, args.m, t)
        print(f"\n=== L({args.v},{k},{args.m},{t}) alvos={total:,} LB={lb} ===", flush=True)
        if t > min(k, args.m):
            print("  inviável")
            continue
        if t <= k + args.m - args.v:
            print("  trivial: 1 aposta")
            if args.gravar:
                b = para_bloco(list(range(k)))
                print("  ", publicar(args.loteria, args.v, k, args.m, t, [dezenas(b, args.v)], 1, 0))
            continue

        t0 = time.time()
        alvos = mascaras(args.v, args.m)
        print(f"  alvos materializados em {time.time() - t0:.1f}s", flush=True)
        blocos = guloso(args.v, k, args.m, t, alvos, args.pool, args.seed, args.tempo)
        if len(blocos) <= 500:
            blocos = podar(args.v, alvos, blocos, t)
            print(f"  após poda: {len(blocos)} blocos", flush=True)
        else:
            print(f"  poda ignorada ({len(blocos)} blocos)", flush=True)

        t1 = time.time()
        piso, falhas, total = verificar(alvos, t, blocos)
        print(f"  verificação: piso={piso} falhas={falhas}/{total} em {time.time() - t1:.1f}s", flush=True)
        if falhas != 0:
            print("  PULANDO: não cobre 100%")
            continue

        lista = [dezenas(b, args.v) for b in blocos]
        lista.sort()
        if args.gravar:
            print("  ", publicar(args.loteria, args.v, k, args.m, t, lista, lb, int((time.time() - t0) * 1000)))
        else:
            print("  dry-run: ok")

    return 0


if __name__ == "__main__":
    sys.exit(main())
