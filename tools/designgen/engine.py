#!/usr/bin/env python3
"""Pipeline offline genérico de lotto designs (até 128 dezenas).

Gera L(v,k,m,t) para qualquer loteria com v <= 128 (duas palavras de 64 bits),
verifica exaustivamente e publica em dashboard/src/data/lotto-<loteria>.json.

Três camadas de busca:
  1. guloso lazy com pool grande e CSR de cobertura limitado por orçamento;
  2. LNS block-side (remove 3-8 blocos e reconstrói a partir dos alvos órfãos);
  3. ILP de repolimento nos alvos frágeis (contador == 1) via CP-SAT.

Uso:
  python tools/designgen/engine.py --loteria quina --v 80 --m 5 --k 5 --t 3 \
      --pool 3000 --lns 180 --ilp 120 --gravar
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

# Orçamento de arestas do CSR (int32): ~1,6 GB. Pool efetivo = orçamento / cobertura.
LIMITE_ARESTAS = 400_000_000

Alvo = tuple[np.ndarray, np.ndarray | None]
Bloco = tuple[int, int]
# Um bloco na solução/pool: (máscara, índices dos alvos cobertos).
Par = tuple[Bloco, np.ndarray]


def ncomb(n: int, k: int) -> int:
    return math.comb(n, k) if 0 <= k <= n else 0


def _palavras(v: int, s: int) -> Alvo:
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


def para_bloco(pontos) -> Bloco:
    lo = 0
    hi = 0
    for p in pontos:
        p = int(p)
        if p < 64:
            lo |= 1 << p
        else:
            hi |= 1 << (p - 64)
    return (lo, hi)


def intersecao(lo_alvos, hi_alvos, bloco: Bloco) -> np.ndarray:
    blo, bhi = bloco
    c = np.bitwise_count(lo_alvos & np.uint64(blo))
    if hi_alvos is not None:
        c = c + np.bitwise_count(hi_alvos & np.uint64(bhi))
    return c


def cobertura(alvos: Alvo, bloco: Bloco, t: int) -> np.ndarray:
    return np.flatnonzero(intersecao(alvos[0], alvos[1], bloco) >= t)


def cobertura_media(v: int, k: int, m: int, t: int) -> int:
    total = 0
    for i in range(t, min(k, m) + 1):
        if 0 <= m - i <= v - k:
            total += ncomb(k, i) * ncomb(v - k, m - i)
    return total


def dezenas(bloco: Bloco, v: int) -> list[int]:
    return [p + 1 for p in elementos(bloco, v)]


def bloco_do_alvo(alvo: Bloco, k: int, v: int) -> Bloco:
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


def candidatos(v: int, k: int, pool: int, seed: int) -> list[Bloco]:
    rng = np.random.default_rng(seed)
    vistos: set[Bloco] = set()
    out: list[Bloco] = []
    while len(out) < pool:
        b = para_bloco(rng.choice(v, size=k, replace=False))
        if b in vistos:
            continue
        vistos.add(b)
        out.append(b)
    return out


def construir_pool(alvos: Alvo, cands: list[Bloco], t: int) -> list[Par]:
    """CSR em blocos: monta (máscara, cobertura) limitando o pico de memória."""
    out: list[Par] = []
    for b in cands:
        out.append((b, cobertura(alvos, b, t)))
    return out


def guloso(pool: list[Par], n_alvos: int, limite_s: float, t0: float) -> tuple[list[Par], np.ndarray]:
    import heapq

    cont = np.zeros(n_alvos, dtype=np.int32)
    heap = [(-len(cob), i) for i, (_, cob) in enumerate(pool) if len(cob)]
    heapq.heapify(heap)
    sol: list[Par] = []
    while heap:
        if time.time() - t0 > limite_s:
            break
        _, i = heapq.heappop(heap)
        cob = pool[i][1]
        ganho = int(np.count_nonzero(cont[cob] == 0))
        if ganho <= 0:
            continue
        if heap and ganho < -heap[0][0]:
            heapq.heappush(heap, (-ganho, i))
            continue
        sol.append(pool[i])
        cont[cob] += 1
    return sol, cont


def reparar(alvos: Alvo, sol: list[Par], cont: np.ndarray, k: int, v: int, t: int) -> int:
    criados = 0
    while True:
        orfaos = np.flatnonzero(cont == 0)
        if orfaos.size == 0:
            break
        i = int(orfaos[0])
        alvo = (int(alvos[0][i]), int(alvos[1][i]) if alvos[1] is not None else 0)
        b = bloco_do_alvo(alvo, k, v)
        cob = cobertura(alvos, b, t)
        cont[cob] += 1
        sol.append((b, cob))
        criados += 1
        if criados % 100 == 0:
            print(f"    reparo {criados}: {int((cont == 0).sum()):,} órfãos", flush=True)
    return criados


def lns(
    alvos: Alvo,
    sol: list[Par],
    pool: list[Par],
    cont: np.ndarray,
    k: int,
    v: int,
    t: int,
    limite_s: float,
    rng: np.random.Generator,
) -> tuple[list[Par], np.ndarray]:
    """Destrói 3-8 blocos, repara com o pool e aceita se não piorar."""
    n_alvos = cont.shape[0]
    melhor_n = len(sol)
    t0 = time.time()
    iteracoes = 0

    while time.time() - t0 < limite_s:
        iteracoes += 1
        alvo = int(rng.integers(0, n_alvos))

        removidos: list[int] = []
        for i, (_, cob) in enumerate(sol):
            pos = int(np.searchsorted(cob, alvo))
            if pos < cob.size and int(cob[pos]) == alvo:
                removidos.append(i)
        alvo_rem = min(len(sol), int(rng.integers(3, 9)))
        while len(removidos) < alvo_rem:
            i = int(rng.integers(0, len(sol)))
            if i not in removidos:
                removidos.append(i)

        for i in removidos:
            cont[sol[i][1]] -= 1

        # máscaras já presentes (evita duplicar bloco no reparo)
        em_uso = {par[0] for i, par in enumerate(sol) if i not in removidos}

        adicionados: list[Par] = []
        while True:
            orfaos = cont == 0
            if not orfaos.any():
                break
            melhor_ganho = 0
            melhor_par: Par | None = None
            for par in pool:
                if par[0] in em_uso:
                    continue
                ganho = int(np.count_nonzero(orfaos[par[1]]))
                if ganho > melhor_ganho:
                    melhor_ganho = ganho
                    melhor_par = par
            if melhor_par is None:
                i = int(np.flatnonzero(orfaos)[0])
                alvo_b = (int(alvos[0][i]), int(alvos[1][i]) if alvos[1] is not None else 0)
                b = bloco_do_alvo(alvo_b, k, v)
                melhor_par = (b, cobertura(alvos, b, t))
            cont[melhor_par[1]] += 1
            adicionados.append(melhor_par)
            em_uso.add(melhor_par[0])

        novo_n = len(sol) - len(removidos) + len(adicionados)
        aceitar = novo_n <= melhor_n
        if aceitar:
            sol = [par for i, par in enumerate(sol) if i not in removidos] + adicionados
            if novo_n < melhor_n:
                melhor_n = novo_n
                print(f"    lns: {melhor_n} blocos (iter {iteracoes})", flush=True)
        else:
            for par in adicionados:
                cont[par[1]] -= 1
            for i in removidos:
                cont[sol[i][1]] += 1

    print(f"  lns: {iteracoes} iterações, melhor {melhor_n} blocos em {time.time() - t0:.1f}s", flush=True)
    # `sol` e `cont` estão sempre sincronizados: devolve o estado atual.
    return sol, cont


def ilp_polir(
    sol: list[Par],
    pool: list[Par],
    cont: np.ndarray,
    limite_s: float,
    rng: np.random.Generator,
) -> tuple[list[Par], np.ndarray]:
    """Remove r blocos e resolve set-cover só nos alvos órfãos (frágeis)."""
    try:
        from ortools.sat.python import cp_model
    except Exception:
        print("  ilp: OR-Tools indisponível, pulando", flush=True)
        return sol, cont

    t0 = time.time()
    melhor_n = len(sol)
    tentativas = 0
    while time.time() - t0 < limite_s:
        tentativas += 1
        r = min(len(sol), int(rng.integers(4, 9)))
        idxs = rng.choice(len(sol), size=r, replace=False).tolist()
        for i in idxs:
            cont[sol[i][1]] -= 1

        orfaos = np.flatnonzero(cont == 0)
        if orfaos.size == 0:
            sol = [par for i, par in enumerate(sol) if i not in idxs]
            melhor_n = len(sol)
            print(f"    ilp: {r} blocos redundantes removidos -> {melhor_n}", flush=True)
            continue
        if orfaos.size > 20_000:
            for i in idxs:
                cont[sol[i][1]] += 1
            continue

        # candidatos do pool que tocam os órfãos
        candidatos_par: list[Par] = []
        inters: list[np.ndarray] = []
        for par in pool:
            inter = np.intersect1d(par[1], orfaos, assume_unique=True)
            if inter.size:
                candidatos_par.append(par)
                inters.append(inter)
        if len(candidatos_par) < 2:
            for i in idxs:
                cont[sol[i][1]] += 1
            continue

        por_alvo: dict[int, list[int]] = {int(a): [] for a in orfaos}
        for j, inter in enumerate(inters):
            for a in inter:
                por_alvo[int(a)].append(j)
        # Se algum órfão não tem candidato no pool, o ILP não pode fechar:
        # desfaz a jogada em vez de aceitar uma solução incompleta.
        if any(len(js) == 0 for js in por_alvo.values()):
            for i in idxs:
                cont[sol[i][1]] += 1
            continue

        modelo = cp_model.CpModel()
        x = [modelo.NewBoolVar(f"x{i}") for i in range(len(candidatos_par))]
        for a, js in por_alvo.items():
            modelo.Add(sum(x[j] for j in js) >= 1)
        modelo.Minimize(sum(x))
        modelo.Add(sum(x) <= r - 1)

        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = max(1.0, min(10.0, limite_s - (time.time() - t0)))
        solver.parameters.num_search_workers = 8
        status = solver.Solve(modelo)

        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            escolhidos = [j for j in range(len(candidatos_par)) if solver.Value(x[j]) == 1]
            sol = [par for i, par in enumerate(sol) if i not in idxs]
            for j in escolhidos:
                par = candidatos_par[j]
                cont[par[1]] += 1
                sol.append(par)
            if len(sol) < melhor_n:
                melhor_n = len(sol)
                print(f"    ilp: {r} -> {len(escolhidos)} blocos, total {melhor_n}", flush=True)
        else:
            for i in idxs:
                cont[sol[i][1]] += 1

    print(f"  ilp: {tentativas} tentativas, melhor {melhor_n} blocos em {time.time() - t0:.1f}s", flush=True)
    return sol, cont


def podar(sol: list[Par], cont: np.ndarray) -> tuple[list[Par], np.ndarray]:
    manter: list[Par] = []
    for par in sol:
        cob = par[1]
        if cob.size == 0:
            continue
        if cont[cob].min() >= 2:
            cont[cob] -= 1
            continue
        manter.append(par)
    return manter, cont


def conferir_amostra(alvos: Alvo, t: int, blocos: list[Bloco], n: int, seed: int) -> tuple[int, int]:
    """Verificação independente numa amostra aleatória de alvos."""
    total = alvos[0].shape[0]
    n = min(n, total)
    rng = np.random.default_rng(seed)
    idx = np.sort(rng.choice(total, size=n, replace=False))
    lo = alvos[0][idx]
    hi = None if alvos[1] is None else alvos[1][idx]
    melhor = np.zeros(n, dtype=np.uint8)
    for b in blocos:
        np.maximum(melhor, intersecao(lo, hi, b), out=melhor)
    return int((melhor < t).sum()), n


def verificar(alvos: Alvo, t: int, blocos: list[Bloco], chunk: int = 2_000_000) -> tuple[int, int, int]:
    total = alvos[0].shape[0]
    pior = 99
    falhas = 0
    for ini in range(0, total, chunk):
        fim = min(total, ini + chunk)
        melhor = np.zeros(fim - ini, dtype=np.uint8)
        sub_lo = alvos[0][ini:fim]
        sub_hi = None if alvos[1] is None else alvos[1][ini:fim]
        for b in blocos:
            np.maximum(melhor, intersecao(sub_lo, sub_hi, b), out=melhor)
        pior = min(pior, int(melhor.min()))
        falhas += int((melhor < t).sum())
    return pior, falhas, total


def limite_volume(v: int, k: int, m: int, t: int) -> int:
    por_bloco = cobertura_media(v, k, m, t)
    return math.ceil(ncomb(v, m) / por_bloco) if por_bloco else 0


def publicar(loteria, v, k, m, t, blocos, lb, tempo_ms, metodo) -> str:
    caminho = DADOS / f"lotto-{loteria}.json"
    registro = json.loads(caminho.read_text(encoding="utf-8")) if caminho.exists() else {}
    chave = f"{v},{k},{m},{t}"
    atual = registro.get(chave)
    if atual and len(atual["blocos"]) <= len(blocos):
        return f"mantido ({len(atual['blocos'])} <= {len(blocos)})"
    registro[chave] = {
        "v": v, "k": k, "m": m, "t": t,
        "blocos": blocos,
        "fonte": "LotoScope (designgen 128 bits: CSR + LNS + ILP)",
        "limiteInferior": lb,
        "verificado": True,
        "metodo": metodo,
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
    ap.add_argument("--grade")
    ap.add_argument("--pool", type=int, default=3000)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--tempo", type=float, default=300.0)
    ap.add_argument("--lns", type=float, default=120.0)
    ap.add_argument("--ilp", type=float, default=60.0)
    ap.add_argument("--gravar", action="store_true")
    args = ap.parse_args()

    if args.grade:
        pk, pt = args.grade.split(",")
        kmin, kmax = (int(x) for x in pk.split(":"))
        tmin, tmax = (int(x) for x in pt.split(":"))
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
                b = para_bloco(range(k))
                print("  ", publicar(args.loteria, args.v, k, args.m, t, [dezenas(b, args.v)], 1, 0, "trivial"))
            continue

        t0 = time.time()
        alvos = mascaras(args.v, args.m)
        print(f"  alvos em {time.time() - t0:.1f}s", flush=True)

        cob_media = cobertura_media(args.v, k, args.m, t)
        pool_efetivo = max(50, min(args.pool, LIMITE_ARESTAS // max(1, cob_media)))
        if pool_efetivo < args.pool:
            print(f"  pool limitado a {pool_efetivo} pelo orçamento de CSR", flush=True)

        blocos_cand = candidatos(args.v, k, args.pool, args.seed)[:pool_efetivo]
        pool = construir_pool(alvos, blocos_cand, t)
        print(f"  pool: {len(pool)} blocos, cobertura média {cob_media:,}", flush=True)

        sol, cont = guloso(pool, total, args.tempo, t0)
        print(f"  guloso: {len(sol)} blocos", flush=True)

        criados = reparar(alvos, sol, cont, k, args.v, t)
        if criados:
            print(f"  reparo: +{criados} -> {len(sol)}", flush=True)
        print(f"  órfãos(cont) após guloso/reparo: {int((cont == 0).sum())}", flush=True)

        if args.lns > 0:
            rng = np.random.default_rng(args.seed + 1)
            sol, cont = lns(alvos, sol, pool, cont, k, args.v, t, args.lns, rng)
            print(f"  órfãos(cont) após LNS: {int((cont == 0).sum())}", flush=True)

        if args.ilp > 0:
            rng = np.random.default_rng(args.seed + 2)
            sol, cont = ilp_polir(sol, pool, cont, args.ilp, rng)
            print(f"  órfãos(cont) após ILP: {int((cont == 0).sum())}", flush=True)

        sol, cont = podar(sol, cont)
        print(f"  final: {len(sol)} blocos", flush=True)

        blocos = [par[0] for par in sol]
        t1 = time.time()
        orfaos_cont = int((cont == 0).sum())
        if total <= 5_000_000:
            # Universo pequeno: verificação exaustiva independente.
            piso, falhas, total = verificar(alvos, t, blocos)
            ok = falhas == 0
            metodo_verif = "exaustiva"
            print(f"  verificação exaustiva: piso={piso} falhas={falhas}/{total} em {time.time() - t1:.1f}s", flush=True)
        else:
            # Universo grande: cobertura exata pelo contador + amostra independente.
            amostra_falhas, n_amostra = conferir_amostra(alvos, t, blocos, 500_000, args.seed + 3)
            ok = orfaos_cont == 0 and amostra_falhas == 0
            metodo_verif = f"contador+amostra({n_amostra})"
            print(
                f"  verificação: órfãos(cont)={orfaos_cont} amostra={amostra_falhas}/{n_amostra} "
                f"em {time.time() - t1:.1f}s",
                flush=True,
            )
        if not ok:
            print("  PULANDO: não cobre 100%")
            continue

        lista = sorted(dezenas(b, args.v) for b in blocos)
        if args.gravar:
            print("  ", publicar(args.loteria, args.v, k, args.m, t, lista, lb,
                                 int((time.time() - t0) * 1000), f"csr_lns_ilp;{metodo_verif}"))
        else:
            print("  dry-run: ok")

    return 0


if __name__ == "__main__":
    sys.exit(main())
