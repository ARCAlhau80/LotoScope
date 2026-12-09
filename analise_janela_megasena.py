#!/usr/bin/env python3
"""Analise de janela de repeticoes — Mega-Sena.

Para cada concurso, conta quantas das 6 dezenas sorteadas ja apareceram
nos N concursos anteriores (N = 1, 3, 4, 5, 6, 7, 8, 10, 15, 16) e compara com o
esperado sob sorteios independentes.

Tambem mede:
  - probabilidade de uma dezena sair em funcao do "gap" (atraso);
  - probabilidade em funcao da frequencia na janela (quente/fria);
  - efeito de excluir as K dezenas mais frias / mais quentes;
  - o caso concreto do concurso 3082.

Uso:
  python analise_janela_megasena.py
  python analise_janela_megasena.py --json saida.json
"""
from __future__ import annotations

import argparse
import json
import math
from collections import Counter, defaultdict
from datetime import datetime

import numpy as np
import pyodbc
from scipy.stats import chi2

DB = dict(
    server="localhost",
    database="Lotofacil",
    user="sa",
    password="LotoScope@2024",
    table="Resultados_MegaSenaFechado",
)
N_TOTAL = 60
N_DRAW = 6
JANELAS = [1, 3, 4, 5, 6, 7, 8, 10, 15, 16]


def carregar() -> tuple[np.ndarray, np.ndarray]:
    conn = pyodbc.connect(
        "DRIVER={ODBC Driver 17 for SQL Server};"
        f"SERVER={DB['server']};DATABASE={DB['database']};"
        f"UID={DB['user']};PWD={DB['password']};TrustServerCertificate=yes;",
        timeout=15,
    )
    cur = conn.cursor()
    cur.execute(
        f"SELECT Concurso,N1,N2,N3,N4,N5,N6 FROM {DB['table']} ORDER BY Concurso"
    )
    rows = cur.fetchall()
    conn.close()
    concursos = np.array([r[0] for r in rows], dtype=int)
    dezenas = np.array([[r[1], r[2], r[3], r[4], r[5], r[6]] for r in rows], dtype=int)
    return concursos, dezenas


def hyper_pmf(k: int, pop: int, sucessos: int, amostra: int) -> float:
    if k < 0 or k > amostra or amostra - k > pop - sucessos:
        return 0.0
    return math.comb(sucessos, k) * math.comb(pop - sucessos, amostra - k) / math.comb(pop, amostra)


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    centro = (p + z * z / (2 * n)) / d
    meio = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, centro - meio), min(1.0, centro + meio))


def analise_repeticoes(concursos: np.ndarray, dezenas: np.ndarray) -> dict:
    saida = {}
    for N in JANELAS:
        reps, unioes = [], []
        for i in range(N, len(dezenas)):
            uniao = set(dezenas[i - N:i].ravel())
            reps.append(len(set(dezenas[i].tolist()) & uniao))
            unioes.append(len(uniao))
        reps = np.array(reps)
        unioes = np.array(unioes)
        dist = np.bincount(reps, minlength=7)[:7]
        # distribuicao esperada sob independencia, condicionada ao tamanho da uniao
        esperada = np.zeros(7)
        for U in unioes:
            for k in range(7):
                esperada[k] += hyper_pmf(k, N_TOTAL, int(U), N_DRAW)
        # chi-quadrado nominal (as janelas se sobrepoem; p é otimista)
        obs_c = dist.astype(float).copy()
        exp_c = esperada.astype(float).copy()
        while len(obs_c) > 2 and exp_c[-1] < 5:
            obs_c[-2] += obs_c[-1]
            exp_c[-2] += exp_c[-1]
            obs_c = obs_c[:-1]
            exp_c = exp_c[:-1]
        chi = float(((obs_c - exp_c) ** 2 / exp_c).sum())
        p_chi = float(chi2.sf(chi, max(1, len(obs_c) - 1)))
        cdf = np.cumsum(dist) / dist.sum()

        def pct(q: float) -> int:
            return int(np.searchsorted(cdf, q, side="left"))
        media = float(reps.mean())
        media_esp = float((unioes / 10).mean())  # 6 * U / 60
        var_esp = float((6 * (unioes / 60) * (1 - unioes / 60) * (54 / 59)).mean())
        se = math.sqrt(var_esp / len(reps)) if len(reps) else float("nan")
        saida[N] = {
            "janela": N,
            "concursos": int(len(reps)),
            "media_repeticoes": media,
            "media_esperada": media_esp,
            "z": (media - media_esp) / se if se > 0 else None,
            "uniao_media": float(unioes.mean()),
            "dist_obs": {str(k): int(v) for k, v in enumerate(dist)},
            "dist_obs_pct": {str(k): round(100 * v / len(reps), 2) for k, v in enumerate(dist)},
            "dist_esperada_pct": {str(k): round(100 * v / len(reps), 2) for k, v in enumerate(esperada)},
            "p_ge1": float((reps >= 1).mean()),
            "p_ge2": float((reps >= 2).mean()),
            "p_ge3": float((reps >= 3).mean()),
            "p_ge4": float((reps >= 4).mean()),
            "p_ge5": float((reps >= 5).mean()),
            "p_ge6": float((reps >= 6).mean()),
            "chi2": chi,
            "p_chi2": p_chi,
            "p10": pct(0.10),
            "p25": pct(0.25),
            "p75": pct(0.75),
            "p90": pct(0.90),
        }
    return saida


def analise_gap(dezenas: np.ndarray) -> dict:
    """P(dezena sair | gap), gap = concursos desde a ultima aparicao."""
    bins = [(0, 0), (1, 1), (2, 2), (3, 3), (4, 4), (5, 5), (6, 7), (8, 10), (11, 15), (16, 20), (21, 999)]
    hits = defaultdict(int)
    total = defaultdict(int)
    ultimo = {x: -1 for x in range(1, N_TOTAL + 1)}
    for i, D in enumerate(dezenas):
        Di = set(D.tolist())
        for x in range(1, N_TOTAL + 1):
            ult = ultimo[x]
            gap = i - ult - 1 if ult >= 0 else i
            b = next(f"{a}-{b}" if a != b else str(a) for a, b in bins if a <= gap <= b)
            total[b] += 1
            if x in Di:
                hits[b] += 1
        for x in Di:
            ultimo[x] = i
    out = {}
    for b in [f"{a}-{b}" if a != b else str(a) for a, b in bins]:
        lo, hi = wilson(hits[b], total[b])
        out[b] = {
            "n": total[b],
            "saidas": hits[b],
            "p": hits[b] / total[b] if total[b] else None,
            "ic95": [round(lo, 4), round(hi, 4)],
        }
    return out


def analise_frequencia(dezenas: np.ndarray, N: int) -> dict:
    """P(dezena sair | quantas vezes apareceu nos N concursos anteriores)."""
    hits = defaultdict(int)
    total = defaultdict(int)
    for i in range(N, len(dezenas)):
        freq = Counter(dezenas[i - N:i].ravel().tolist())
        Di = set(dezenas[i].tolist())
        for x in range(1, N_TOTAL + 1):
            f = freq.get(x, 0)
            total[f] += 1
            if x in Di:
                hits[f] += 1
    out = {}
    for f in sorted(total):
        lo, hi = wilson(hits[f], total[f])
        out[str(f)] = {
            "n": total[f],
            "saidas": hits[f],
            "p": hits[f] / total[f] if total[f] else None,
            "ic95": [round(lo, 4), round(hi, 4)],
        }
    return out


def analise_exclusao(dezenas: np.ndarray, N: int) -> dict:
    """Exclui as K dezenas mais frias (menos freq. + maior gap) ou mais quentes."""
    out = {}
    for modo in ("frias", "quentes"):
        por_k = {}
        for K in (5, 10, 15, 20, 25, 30):
            acertos = []
            for i in range(N, len(dezenas)):
                freq = Counter(dezenas[i - N:i].ravel().tolist())
                ultimo = {}
                for j in range(i - 1, max(-1, i - N - 1), -1):
                    for x in dezenas[j].tolist():
                        ultimo.setdefault(x, i - j - 1)
                score = []
                for x in range(1, N_TOTAL + 1):
                    f = freq.get(x, 0)
                    gap = ultimo.get(x, N)
                    score.append((x, f, gap))
                if modo == "frias":
                    # menos frequentes primeiro; empate: maior gap
                    score.sort(key=lambda t: (t[1], -t[2]))
                else:
                    # mais frequentes primeiro; empate: menor gap
                    score.sort(key=lambda t: (-t[1], t[2]))
                excluidas = {t[0] for t in score[:K]}
                acertos.append(len(set(dezenas[i].tolist()) & excluidas))
            acertos = np.array(acertos)
            media = float(acertos.mean())
            esp = K / 10.0  # 6 * K / 60
            var = 6 * (K / 60) * (1 - K / 60) * (54 / 59)
            se = math.sqrt(var / len(acertos))
            por_k[K] = {
                "media_acertos_excluidas": media,
                "esperado": esp,
                "z": (media - esp) / se,
                "p_acertar_ao_menos_1": float((acertos >= 1).mean()),
                "p_zero": float((acertos == 0).mean()),
                "p10": int(np.percentile(acertos, 10)),
                "p90": int(np.percentile(acertos, 90)),
            }
        out[modo] = por_k
    return out


def caso_3082(concursos: np.ndarray, dezenas: np.ndarray) -> dict:
    idx = int(np.where(concursos == 3082)[0][0])
    alvo = set(dezenas[idx].tolist())
    out = {"concurso": 3082, "dezenas": sorted(alvo), "janelas": {}}
    for N in JANELAS:
        if idx - N < 0:
            continue
        ant = dezenas[idx - N:idx]
        uniao = set(ant.ravel().tolist())
        inter = sorted(alvo & uniao)
        out["janelas"][N] = {
            "concursos_anteriores": concursos[idx - N:idx].tolist(),
            "uniao": sorted(uniao),
            "tamanho_uniao": len(uniao),
            "repetidas": inter,
            "qtd_repetidas": len(inter),
            "esperado": round(len(uniao) / 10, 2),
        }
    return out


def estado_atual(concursos: np.ndarray, dezenas: np.ndarray) -> dict:
    """Frequencia/gap atuais (janela que termina no ultimo concurso)."""
    i = len(dezenas) - 1
    out = {
        "concurso_base": int(concursos[i]),
        "dezenas_base": sorted(dezenas[i].tolist()),
        "janelas": {},
        "gap": {},
    }
    for N in JANELAS:
        recorte = dezenas[max(0, i - N + 1):i + 1]
        freq = Counter(recorte.ravel().tolist())
        uniao = sorted(freq)
        out["janelas"][N] = {
            "tamanho_uniao": len(uniao),
            "uniao": uniao,
            "freq": {str(x): int(freq[x]) for x in sorted(freq)},
        }
    ultimo = {}
    for j in range(i, -1, -1):
        for x in dezenas[j].tolist():
            ultimo.setdefault(x, i - j)
    out["gap"] = {str(x): int(ultimo.get(x, i + 1)) for x in range(1, N_TOTAL + 1)}
    freq10 = Counter(dezenas[max(0, i - 9):i + 1].ravel().tolist())
    out["quentes_10"] = [[x, int(f)] for x, f in sorted(freq10.items(), key=lambda t: (-t[1], t[0]))[:12]]
    out["frios_gap"] = [[x, int(g)] for x, g in sorted(
        ((x, ultimo.get(x, i + 1)) for x in range(1, N_TOTAL + 1)), key=lambda t: (-t[1], t[0])
    )[:12]]
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=None)
    args = ap.parse_args()

    concursos, dezenas = carregar()
    print(f"Base: {len(concursos)} concursos ({concursos[0]}..{concursos[-1]})\n")

    rep = analise_repeticoes(concursos, dezenas)
    print("=" * 78)
    print("1) QUANTAS DAS 6 DEZENAS SORTEADAS JA ESTAVAM NA JANELA ANTERIOR")
    print("=" * 78)
    print(f"{'N':>3} {'concursos':>9} {'media':>6} {'esperado':>8} {'z':>7} {'P>=1':>7} {'P>=2':>7} {'P>=3':>7} {'faixa 10-90%':>12} {'p(chi2)':>8}")
    for N in JANELAS:
        r = rep[N]
        z = f"{r['z']:+.2f}" if r["z"] is not None else "-"
        faixa = f"{r['p10']}-{r['p90']}"
        print(f"{N:>3} {r['concursos']:>9} {r['media_repeticoes']:>6.3f} {r['media_esperada']:>8.3f} {z:>7} "
              f"{100*r['p_ge1']:>6.2f}% {100*r['p_ge2']:>6.2f}% {100*r['p_ge3']:>6.2f}% "
              f"{faixa:>12} {r['p_chi2']:>8.3f}")

    print("\nDistribuicao detalhada (obs % | esperado %):")
    for N in JANELAS:
        r = rep[N]
        obs = " ".join(f"{k}:{r['dist_obs_pct'][str(k)]:5.2f}" for k in range(7))
        esp = " ".join(f"{k}:{r['dist_esperada_pct'][str(k)]:5.2f}" for k in range(7))
        print(f"  N={N:>2}  obs  {obs}")
        print(f"        esp  {esp}")

    gap = analise_gap(dezenas)
    print("\n" + "=" * 78)
    print("2) P(DEZENA SAIR) POR GAP (concursos desde a ultima aparicao)")
    print("=" * 78)
    for b, r in gap.items():
        print(f"  gap {b:>6}: n={r['n']:>7}  p={100*r['p']:>5.2f}%  IC95 [{100*r['ic95'][0]:.2f}%, {100*r['ic95'][1]:.2f}%]")

    print("\n" + "=" * 78)
    print("3) P(DEZENA SAIR) POR FREQUENCIA NA JANELA")
    print("=" * 78)
    for N in (3, 5, 7, 10):
        f = analise_frequencia(dezenas, N)
        print(f"  N={N}: " + "  ".join(
            f"f={k}:{100*v['p']:.2f}% (n={v['n']})" for k, v in f.items()
        ))

    print("\n" + "=" * 78)
    print("4) EXCLUIR AS K DEZENAS MAIS FRIAS / MAIS QUENTES")
    print("=" * 78)
    for N in (3, 5, 7, 10):
        ex = analise_exclusao(dezenas, N)
        print(f"  N={N}")
        for modo in ("frias", "quentes"):
            linha = "  ".join(
                f"K={K}: {v['media_acertos_excluidas']:.3f} (esp {v['esperado']:.1f}, z {v['z']:+.2f}, "
                f"P0={100*v['p_zero']:.0f}%, faixa {v['p10']}-{v['p90']})"
                for K, v in ex[modo].items()
            )
            print(f"    {modo:>8}: {linha}")

    c = caso_3082(concursos, dezenas)
    print("\n" + "=" * 78)
    print("5) CASO 3082")
    print("=" * 78)
    print(f"  dezenas: {c['dezenas']}")
    for N, r in c["janelas"].items():
        print(f"  N={N:>2}: uniao={r['tamanho_uniao']:>2} repetidas={r['qtd_repetidas']} "
              f"{r['repetidas']} (esperado {r['esperado']})")

    e = estado_atual(concursos, dezenas)
    print("\n" + "=" * 78)
    print(f"6) ESTADO ATUAL (base {e['concurso_base']} -> proximo concurso)")
    print("=" * 78)
    print(f"  ultimo sorteio: {e['dezenas_base']}")
    for N in JANELAS:
        j = e["janelas"][N]
        print(f"  janela N={N:>2}: uniao={j['tamanho_uniao']:>2} dezenas (complemento={N_TOTAL - j['tamanho_uniao']:>2})")
    print("  mais quentes nos ultimos 10 (dezena: freq): " + ", ".join(f"{x}:{f}" for x, f in e["quentes_10"]))
    print("  maiores gaps (dezena: atraso):             " + ", ".join(f"{x}:{g}" for x, g in e["frios_gap"]))

    if args.json:
        payload = {
            "gerado_em": datetime.now().isoformat(timespec="seconds"),
            "base": {"concursos": int(len(concursos)), "primeiro": int(concursos[0]), "ultimo": int(concursos[-1])},
            "repeticoes": {str(k): v for k, v in rep.items()},
            "gap": gap,
            "frequencia": {str(N): analise_frequencia(dezenas, N) for N in (3, 4, 5, 6, 7, 10)},
            "exclusao": {str(N): analise_exclusao(dezenas, N) for N in (3, 4, 5, 6, 7, 10)},
            "caso_3082": c,
            "estado_atual": e,
        }
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
        print(f"\nJSON salvo em {args.json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
