#!/usr/bin/env python3
"""Pipeline offline genérico de lotto designs (64 bits).

Gera L(v,k,m,t) para qualquer loteria com v <= 63, verifica exaustivamente e
publica em dashboard/src/data/lotto-<loteria>.json. É o motor que falta para
Mega-Sena, Dia de Sorte, Quina, Dupla Sena, Timemania e Lotomania, cujos
universos passam dos 30 bits das máscaras do TypeScript.

Uso:
  python tools/designgen/engine.py --loteria diadesorte --v 31 --k 8 --m 7 --t 3 --gravar
  python tools/designgen/engine.py --loteria diadesorte --v 31 --m 7 --grade 8:15,3:5 --gravar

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


def ncomb(n: int, k: int) -> int:
    return math.comb(n, k) if 0 <= k <= n else 0


def mascaras(v: int, s: int) -> np.ndarray:
    """Todas as máscaras de s-subconjuntos de range(v), em ordem lexicográfica."""
    n = ncomb(v, s)
    return np.fromiter(
        (sum(1 << p for p in c) for c in combinations(range(v), s)),
        dtype=np.uint64,
        count=n,
    )


def popcount(a: np.ndarray) -> np.ndarray:
    return np.bitwise_count(a)


def cobertura(v: int, alvos: np.ndarray, bloco: np.uint64, t: int) -> np.ndarray:
    """Índices dos alvos com interseção >= t com o bloco."""
    return np.flatnonzero(popcount(alvos & bloco) >= t)


def bloco_do_alvo(alvo: np.uint64, k: int, v: int) -> np.uint64:
    """Bloco de k dezenas derivado de um alvo (cobre ao menos o alvo)."""
    b = int(alvo)
    n = b.bit_count()
    if n > k:
        for p in range(v):
            if n <= k:
                break
            if b >> p & 1:
                b &= ~(1 << p)
                n -= 1
        return np.uint64(b)
    for p in range(v):
        if n >= k:
            break
        if not (b >> p & 1):
            b |= 1 << p
            n += 1
    return np.uint64(b)


def dezenas(mask: np.uint64, v: int) -> list[int]:
    b = int(mask)
    return [p + 1 for p in range(v) if b >> p & 1]


def candidatos_aleatorios(v: int, k: int, pool: int, seed: int) -> list[np.uint64]:
    rng = np.random.default_rng(seed)
    vistos: set[int] = set()
    out: list[np.uint64] = []
    while len(out) < pool:
        pts = rng.choice(v, size=k, replace=False)
        b = 0
        for p in pts:
            b |= 1 << int(p)
        if b in vistos:
            continue
        vistos.add(b)
        out.append(np.uint64(b))
    return out


def guloso(
    v: int,
    k: int,
    m: int,
    t: int,
    alvos: np.ndarray,
    pool: int,
    seed: int,
    limite_s: float,
) -> np.ndarray:
    """Guloso lazy com reparo. Devolve máscaras dos blocos."""
    import heapq

    t0 = time.time()
    cands = candidatos_aleatorios(v, k, pool, seed)
    coberturas = [cobertura(v, alvos, c, t) for c in cands]

    coberto = np.zeros(alvos.shape[0], dtype=bool)
    heap = [(-len(cob), i) for i, cob in enumerate(coberturas) if len(cob) > 0]
    heapq.heapify(heap)
    escolhidos: list[np.uint64] = []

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
        b = bloco_do_alvo(alvos[faltando[0]], k, v)
        cob = cobertura(v, alvos, b, t)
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
    return np.array(escolhidos, dtype=np.uint64)


def podar(v: int, alvos: np.ndarray, blocos: np.ndarray, t: int) -> np.ndarray:
    """Remove blocos cuja cobertura é redundante (todos os alvos com contador >= 2)."""
    if len(blocos) <= 1:
        return blocos
    cont = np.zeros(alvos.shape[0], dtype=np.int32)
    for b in blocos:
        cont[cobertura(v, alvos, b, t)] += 1
    manter = np.ones(len(blocos), dtype=bool)
    for i, b in enumerate(blocos):
        idx = cobertura(v, alvos, b, t)
        if idx.size == 0:
            continue
        if cont[idx].min() >= 2:
            cont[idx] -= 1
            manter[i] = False
    return blocos[manter]


def verificar(alvos: np.ndarray, t: int, blocos: np.ndarray, chunk: int = 2_000_000) -> tuple[int, int, int]:
    """Verificação exaustiva em chunks sobre a matriz de alvos já materializada."""
    total = alvos.shape[0]
    pior = 99
    falhas = 0
    for ini in range(0, total, chunk):
        lote = alvos[ini:min(total, ini + chunk)]
        melhor = np.zeros(lote.shape[0], dtype=np.uint8)
        for b in blocos:
            np.maximum(melhor, popcount(lote & b), out=melhor)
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
        "fonte": "LotoScope (designgen 64 bits, guloso lazy + reparo)",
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
    ap.add_argument("--tempo-minimo", type=float, default=0.0,
                    help="pula casos cujo C(v,m) excede este tempo estimado (s)")
    args = ap.parse_args()

    if args.grade:
        kmin, kmax = (int(x) for x in args.grade.split(",")[0].split(":"))
        tmin, tmax = (int(x) for x in args.grade.split(",")[1].split(":"))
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
                print("  ", publicar(args.loteria, args.v, k, args.m, t, [[i + 1 for i in range(k)]], 1, 0))
            continue

        t0 = time.time()
        alvos = mascaras(args.v, args.m)
        print(f"  alvos materializados em {time.time() - t0:.1f}s", flush=True)
        blocos = guloso(args.v, k, args.m, t, alvos, args.pool, args.seed, args.tempo)
        blocos = podar(args.v, alvos, blocos, t)
        print(f"  após poda: {len(blocos)} blocos", flush=True)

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
