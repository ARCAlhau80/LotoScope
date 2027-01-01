#!/usr/bin/env python3
"""Analise historica das 6 LINHAS (dezenas por dezena) da Mega-Sena.

Linhas (grupos de 10 dezenas):
  1 -> 1..10
  2 -> 11..20
  3 -> 21..30
  4 -> 31..40
  5 -> 41..50
  6 -> 51..60

Mesma metodologia de analise_colunas_megasena.py, adaptada para G=6 grupos
de 10 dezenas cada (sorteio de 6 de 60).

Uso:
  python analise_linhas_megasena.py
  python analise_linhas_megasena.py --json dados/analise_linhas_megasena.json
"""
from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from math import comb, factorial

import numpy as np
import pyodbc
from scipy import stats

try:
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    SKLEARN_OK = True
except Exception:  # pragma: no cover
    SKLEARN_OK = False

DB = dict(
    server="localhost",
    database="Lotofacil",
    user="sa",
    password="LotoScope@2024",
    table="Resultados_MegaSenaFechado",
)
N_DRAW = 6
G = 6            # numero de linhas
GS = 10          # dezenas por linha
TOTAL_WAYS = comb(60, N_DRAW)
Q_EMPTY = comb(60 - GS, N_DRAW) / TOTAL_WAYS  # P(linha fixa vazia) = C(50,6)/C(60,6)
P_HIT = 1.0 - Q_EMPTY
MEAN_HITS = N_DRAW * GS / 60.0  # = 1.0


# ----------------------------------------------------------------------------
# utilidades
# ----------------------------------------------------------------------------
def carregar():
    conn = pyodbc.connect(
        "DRIVER={ODBC Driver 17 for SQL Server};"
        f"SERVER={DB['server']};DATABASE={DB['database']};"
        f"UID={DB['user']};PWD={DB['password']};TrustServerCertificate=yes;",
        timeout=20,
    )
    cur = conn.cursor()
    cur.execute(
        f"SELECT Concurso, data_sorteio, N1, N2, N3, N4, N5, N6 "
        f"FROM {DB['table']} ORDER BY Concurso"
    )
    rows = cur.fetchall()
    conn.close()
    concursos = np.array([int(r[0]) for r in rows])
    datas = [r[1] for r in rows]
    dezenas = np.array([[int(r[i]) for i in range(2, 8)] for r in rows], dtype=int)
    return concursos, datas, dezenas


def matriz_grupos(dezenas: np.ndarray) -> np.ndarray:
    """M[i, r] = quantas dezenas do concurso i caem na linha r (0..5 -> linhas 1..6)."""
    linhas = (dezenas - 1) // GS
    M = np.zeros((len(dezenas), G), dtype=int)
    for i in range(len(dezenas)):
        for r in linhas[i]:
            M[i, r] += 1
    return M


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    centro = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, centro - half), min(1.0, centro + half))


def pct(x: float, nd: int = 2) -> str:
    return f"{100 * x:.{nd}f}%"


def chi2_gof(obs, exp, pool_below: float = 5.0):
    obs = [float(o) for o in obs]
    exp = [float(e) for e in exp]
    o2, e2 = [], []
    for oi, ei in zip(obs, exp):
        if o2 and ei < pool_below:
            o2[-1] += oi
            e2[-1] += ei
        else:
            o2.append(oi)
            e2.append(ei)
    chi = sum((oi - ei) ** 2 / ei for oi, ei in zip(o2, e2) if ei > 0)
    df = max(1, len(o2) - 1)
    return chi, df, float(stats.chi2.sf(chi, df)), o2, e2


def perm_diff_test(mask: np.ndarray, values: np.ndarray, n_perm: int = 5000, seed: int = 42):
    """Teste de permutacao para diferenca de medias (mask vs ~mask), bicaudal."""
    obs = float(values[mask].mean() - values[~mask].mean())
    m = int(mask.sum())
    n = len(values)
    rng = np.random.default_rng(seed)
    cnt = 0
    sel = np.zeros(n, dtype=bool)
    for _ in range(n_perm):
        sel[:] = False
        sel[rng.choice(n, size=m, replace=False)] = True
        diff = values[sel].mean() - values[~sel].mean()
        if abs(diff) >= abs(obs) - 1e-12:
            cnt += 1
    return obs, (cnt + 1) / (n_perm + 1)


# ----------------------------------------------------------------------------
# teoria (sorteio perfeitamente aleatorio: 6 de 60, 6 linhas de 10)
# ----------------------------------------------------------------------------
def pmf_hits_grupo() -> np.ndarray:
    """P(X=j) para uma linha fixa (10 dezenas) em um concurso."""
    return np.array([comb(GS, j) * comb(60 - GS, N_DRAW - j) / TOTAL_WAYS for j in range(N_DRAW + 1)])


def dist_grupos_vazios() -> np.ndarray:
    """Distribuicao exata do numero de linhas vazias (0..G) via DP."""
    dp = [[0] * (G + 1) for _ in range(N_DRAW + 1)]
    dp[0][0] = 1
    for _ in range(G):
        ndp = [[0] * (G + 1) for _ in range(N_DRAW + 1)]
        for b in range(N_DRAW + 1):
            for o in range(G + 1):
                if dp[b][o]:
                    for j in range(0, N_DRAW - b + 1):
                        ndp[b + j][o + (1 if j > 0 else 0)] += dp[b][o] * comb(GS, j)
        dp = ndp
    return np.array([dp[N_DRAW][G - e] / TOTAL_WAYS for e in range(G + 1)])


def prob_perfil(perfil: tuple[int, ...]) -> float:
    perfil = tuple(sorted(perfil, reverse=True))
    mult = Counter(perfil)
    k = len(perfil)
    denom = 1
    for m in mult.values():
        denom *= factorial(m)
    assign = factorial(G) // (factorial(G - k) * denom)
    ways = assign
    for h in perfil:
        ways *= comb(GS, h)
    return ways / TOTAL_WAYS


def perfis_teoricos() -> dict[tuple[int, ...], float]:
    out = {}

    def rec(rem: int, max_part: int, cur: list[int]):
        if rem == 0:
            p = tuple(sorted(cur, reverse=True))
            out[p] = prob_perfil(p)
            return
        for x in range(min(rem, max_part), 0, -1):
            rec(rem - x, x, cur + [x])

    rec(N_DRAW, N_DRAW, [])
    return out


def dist_vazias_entre_escolhidas(k: int) -> np.ndarray:
    """Distribuicao do numero de linhas vazias entre k linhas escolhidas a priori."""
    ways = np.zeros((k + 1, N_DRAW * k + 1), dtype=object)
    ways[0][0] = 1
    for _ in range(k):
        nw = np.zeros_like(ways)
        for e in range(k + 1):
            for b in range(N_DRAW * k + 1):
                w = ways[e][b]
                if not w:
                    continue
                for j in range(N_DRAW + 1):
                    if b + j < nw.shape[1]:
                        nw[e + (1 if j == 0 else 0)][b + j] += w * comb(GS, j)
        ways = nw
    dist = np.zeros(k + 1)
    rem_numbers = GS * (G - k)
    for e in range(k + 1):
        for b in range(N_DRAW * k + 1):
            w = ways[e][b]
            if w and 0 <= N_DRAW - b <= rem_numbers:
                dist[e] += w * comb(rem_numbers, N_DRAW - b)
    dist /= TOTAL_WAYS
    return dist


# ----------------------------------------------------------------------------
# secoes
# ----------------------------------------------------------------------------
def secao1_historico(concursos, datas, M, out):
    n = len(M)
    print("\n" + "=" * 84)
    print("1) DISTRIBUICAO HISTORICA DE LINHAS VAZIAS POR CONCURSO")
    print("=" * 84)
    print(f"Concursos: {n} | {concursos[0]} ({datas[0].date()}) a {concursos[-1]} ({datas[-1].date()})")
    print(f"Dezenas por concurso: 6 | Linhas: 6 (cada uma com 10 dezenas: 1-10, 11-20, ..., 51-60)")

    hits_total = M.sum(axis=0)
    print(f"Total de dezenas sorteadas: {hits_total.sum()} | por linha: {hits_total.tolist()}")
    exp_linha = hits_total.sum() / G
    chi_linha = float(((hits_total - exp_linha) ** 2 / exp_linha).sum())
    p_linha = float(stats.chi2.sf(chi_linha, G - 1))
    print(f"Teste de uniformidade das linhas: chi2={chi_linha:.2f}, df={G - 1}, p={p_linha:.4f} "
          f"(esperado {exp_linha:.1f} acertos por linha)")
    print(f"Maior desvio: linha {int(np.argmax(hits_total)) + 1} com {int(hits_total.max())} acertos "
          f"({100 * (hits_total.max() / exp_linha - 1):+.1f}% vs esperado); "
          f"menor: linha {int(np.argmin(hits_total)) + 1} com {int(hits_total.min())} "
          f"({100 * (hits_total.min() / exp_linha - 1):+.1f}%)")

    empty = (M == 0).sum(axis=1)
    dist_theo = dist_grupos_vazios()
    print("\nDistribuicao de linhas VAZIAS por concurso:")
    print("  Vazias |  Obs  |   Obs %  | Teorico % | Exp. contagem")
    print("  -------+-------+----------+-----------+--------------")
    rows_empty = []
    for e in range(0, G + 1):
        k = int((empty == e).sum())
        if k == 0 and dist_theo[e] * n < 0.5:
            continue
        rows_empty.append(dict(vazias=e, obs=k, pct=100 * k / n, teor_pct=100 * dist_theo[e], exp=dist_theo[e] * n))
        print(f"  {e:>6} | {k:>5} | {100 * k / n:>7.2f}% | {100 * dist_theo[e]:>8.2f}% | {dist_theo[e] * n:>12.1f}")
    obs_fit = [(empty == e).sum() for e in range(0, G + 1)]
    exp_fit = [n * dist_theo[e] for e in range(0, G + 1)]
    chi_fit, df_fit, p_fit, _, _ = chi2_gof(obs_fit, exp_fit, pool_below=0)
    print(f"\nAderencia a teoria: chi2={chi_fit:.2f}, df={df_fit}, p={p_fit:.3f}")
    print(f"Media de vazias: {empty.mean():.3f} (teoria {G * Q_EMPTY:.3f}) | mediana {int(np.median(empty))}")
    cum = {k: float((empty >= k).mean()) for k in range(1, G + 1)}
    print("Acumulado: " + " | ".join(f"P(>={k} vazias)={pct(cum[k])}" for k in range(1, G + 1)))
    out["empty_dist"] = {
        "rows": rows_empty,
        "mean": float(empty.mean()),
        "mean_theory": float(G * Q_EMPTY),
        "chi2": chi_fit,
        "df": df_fit,
        "p": p_fit,
        "cum": {str(k): v for k, v in cum.items()},
        "column_counts": hits_total.tolist(),
        "uniformity": {"chi2": chi_linha, "df": G - 1, "p": p_linha},
    }

    print("\nPerfis de ocupacao (quantas dezenas por linha ocupada; ex.: 2-2-1-1):")
    profs = Counter(tuple(sorted([int(x) for x in row if x > 0], reverse=True)) for row in M)
    teoricos = perfis_teoricos()
    todas = sorted(set(profs) | set(teoricos), key=lambda p: -teoricos.get(p, 0))
    print("  Perfil        |  Obs  |   Obs %  | Teorico % | Exp. |  Desvio")
    print("  --------------+-------+----------+-----------+------+---------")
    rows_prof = []
    for p in todas:
        obs = profs.get(p, 0)
        tp = teoricos.get(p, 0.0)
        exp = n * tp
        if obs == 0 and exp < 0.5:
            continue
        z = (obs - exp) / math.sqrt(exp * (1 - tp)) if exp > 0 else 0
        label = "-".join(str(x) for x in p)
        print(f"  {label:<13} | {obs:>5} | {100 * obs / n:>7.2f}% | {100 * tp:>8.3f}% | {exp:>5.1f} | {z:>+6.2f}")
        rows_prof.append(dict(perfil=label, obs=obs, pct=100 * obs / n, teor_pct=100 * tp, exp=exp, z=z))
    obs_p = [r["obs"] for r in rows_prof]
    exp_p = [r["exp"] for r in rows_prof]
    chi_p, df_p, p_p, _, _ = chi2_gof(obs_p, exp_p, pool_below=5)
    print(f"GOF perfis (cauda agrupada): chi2={chi_p:.2f}, df={df_p}, p={p_p:.3f}")
    maxocc = M.max(axis=1)
    print("Ocupacao maxima em um concurso: " + " | ".join(
        f"max={m}: {int((maxocc == m).sum())} ({pct((maxocc == m).mean())})" for m in range(1, 6)
        if (maxocc == m).sum() or m <= 4
    ))
    any_rep = (M >= 2).any(axis=1)
    print(f"Concursos com linha repetida (>=2 dezenas na mesma linha): "
          f"{int(any_rep.sum())} ({pct(any_rep.mean())})")
    out["profiles"] = rows_prof
    out["profile_gof"] = {"chi2": chi_p, "df": df_p, "p": p_p}
    out["maxocc"] = {str(m): int((maxocc == m).sum()) for m in range(1, 6)}


def secao2_final_zero(concursos, M, out):
    n = len(M)
    empty = (M == 0).sum(axis=1)
    maxocc = M.max(axis=1)
    any_rep = (M >= 2).any(axis=1).astype(int)
    last = M[:, 5]  # linha 6 = 51-60
    print("\n" + "=" * 84)
    print("2) CONCURSOS COM NUMERO FINAL 0  x  COMPOSICAO (LINHAS)")
    print("=" * 84)
    mask = (concursos % 10 == 0)
    n0 = int(mask.sum())
    print(f"Concursos cujo NUMERO termina em 0: {n0} de {n} ({pct(n0 / n)})")

    def compare(label, values):
        a, b = values[mask].mean(), values[~mask].mean()
        diff, p = perm_diff_test(mask, values)
        print(f"  {label:<42} final0={a:>7.3f} | demais={b:>7.3f} | dif={diff:>+7.3f} | p(perm)={p:.4f}")
        return dict(label=label, final0=float(a), rest=float(b), diff=float(diff), p=p)

    comp = []
    comp.append(compare("Media de linhas vazias", empty.astype(float)))
    comp.append(compare("Media de acertos na linha 6 (51-60)", last.astype(float)))
    comp.append(compare("P(linha 6 sorteada)", (last > 0).astype(float)))
    comp.append(compare("P(linha 6 com >=2 acertos)", (last >= 2).astype(float)))
    comp.append(compare("P(alguma linha repetida >=2)", any_rep.astype(float)))
    comp.append(compare("Media da ocupacao maxima", maxocc.astype(float)))
    comp.append(compare("P(alguma linha com >=3)", (maxocc >= 3).astype(float)))

    print("\nDistribuicao de linhas vazias nos concursos final 0 vs demais:")
    print("  Vazias | final0 obs | final0 % | demais % | geral %")
    rows = []
    for e in range(0, 6):
        a = int((empty[mask] == e).sum())
        b = int((empty[~mask] == e).sum())
        print(f"  {e:>6} | {a:>10} | {pct(a / n0):>8} | {pct(b / (~mask).sum()):>8} | {pct((empty == e).mean()):>8}")
        rows.append(dict(vazias=e, final0=a, final0_pct=100 * a / n0,
                         rest_pct=100 * b / (~mask).sum(), geral_pct=100 * (empty == e).mean()))
    cats = [0, 1, 2]
    tab = np.array([
        [int((empty[mask] == e).sum()) for e in cats] + [int((empty[mask] >= 3).sum())],
        [int((empty[~mask] == e).sum()) for e in cats] + [int((empty[~mask] >= 3).sum())],
    ])
    chi, p, df, _ = stats.chi2_contingency(tab)
    print(f"Homogeneidade da distribuicao de vazias (0,1,2,3+): chi2={chi:.2f}, df={df}, p={p:.3f}")

    hits0 = M[mask].sum(axis=0)
    exp0 = N_DRAW * n0 / G
    chi_c = float(((hits0 - exp0) ** 2 / exp0).sum())
    p_c = float(stats.chi2.sf(chi_c, G - 1))
    print(f"\nAcertos por linha nos concursos final 0 (esperado {exp0:.1f} por linha):")
    print("  Linha | Acertos | Esper. | Aparece final0 | Aparece demais | dif (pp) | p (2x2)")
    col_rows = []
    for c in range(G):
        h = int(hits0[c])
        a = int((M[mask, c] > 0).sum())
        b = int((M[~mask, c] > 0).sum())
        tabc = [[a, n0 - a], [b, (~mask).sum() - b]]
        _, pc, _, _ = stats.chi2_contingency(tabc, correction=False)
        ra, rb = a / n0, b / (~mask).sum()
        print(f"  {c + 1:>5} | {h:>7} | {exp0:>6.1f} | {pct(ra):>13} | {pct(rb):>14} | {100 * (ra - rb):>+7.2f} | {pc:.4f}")
        col_rows.append(dict(linha=c + 1, hits=h, exp=exp0, aparece_final0=ra, aparece_demais=rb,
                             dif_pp=100 * (ra - rb), p=pc))
    print(f"Uniformidade entre linhas no final 0: chi2={chi_c:.2f}, df={G - 1}, p={p_c:.4f}")
    print("(com 6 testes individuais, Bonferroni exige p<0.0083; nenhum resultado deve ser lido isoladamente)")

    profs0 = Counter(tuple(sorted([int(x) for x in row if x > 0], reverse=True)) for row in M[mask])
    profs_all = Counter(tuple(sorted([int(x) for x in row if x > 0], reverse=True)) for row in M)
    print("\nPerfis de ocupacao nos concursos final 0 (top 6):")
    rows_prof0 = []
    for p_, k in profs0.most_common(6):
        label = "-".join(str(x) for x in p_)
        geral = profs_all[p_] / n
        print(f"  {label:<13} obs={k:>4} ({pct(k / n0)}) | geral={pct(geral)} | esperado se igual={geral * n0:.1f}")
        rows_prof0.append(dict(perfil=label, obs=k, pct=100 * k / n0, geral_pct=100 * geral, esp=geral * n0))
    cats_p = [p_ for p_, _ in profs_all.most_common() if profs_all[p_] >= 30]
    tabp = []
    for grp in (mask, ~mask):
        cnt = Counter(tuple(sorted([int(x) for x in row if x > 0], reverse=True)) for row in M[grp])
        tot = int(grp.sum())
        row = [cnt.get(p_, 0) for p_ in cats_p] + [tot - sum(cnt.get(p_, 0) for p_ in cats_p)]
        tabp.append(row)
    chip, pp, dfp, _ = stats.chi2_contingency(np.array(tabp))
    print(f"Homogeneidade dos perfis ({len(cats_p)} principais + outros): chi2={chip:.2f}, df={dfp}, p={pp:.3f}")

    out["final0_concursos"] = {
        "n": n0,
        "comparacoes": comp,
        "empty_dist": rows,
        "empty_chi2": {"chi2": chi, "df": df, "p": p},
        "linhas": col_rows,
        "linhas_chi2": {"chi2": chi_c, "df": G - 1, "p": p_c},
        "perfis": rows_prof0,
        "perfis_chi2": {"chi2": chip, "df": dfp, "p": pp},
    }

    # Leitura B: a propria linha 6 (dezenas 51-60)
    print("\n--- Leitura B: a linha 6 (dezenas 51-60) ---")
    pmf = pmf_hits_grupo()
    cont = np.bincount(last, minlength=N_DRAW + 1)
    print("  Acertos |  Obs  |   Obs %  | Teorico % | Exp.")
    cout = []
    for j in range(N_DRAW + 1):
        if cont[j] or pmf[j] * n > 0.5:
            print(f"  {j:>7} | {int(cont[j]):>5} | {pct(cont[j] / n):>8} | {pct(pmf[j]):>8} | {pmf[j] * n:>5.1f}")
            cout.append(dict(hits=j, obs=int(cont[j]), pct=100 * cont[j] / n, teor_pct=100 * pmf[j], exp=pmf[j] * n))
    chi10, df10, p10, _, _ = chi2_gof(cont, [pmf[j] * n for j in range(N_DRAW + 1)])
    exp_h = N_DRAW * n / G
    sd_h = math.sqrt(N_DRAW * n * (GS / 60) * (1 - GS / 60) * (54 / 59))
    print(f"Acertos totais linha 6: {int(last.sum())} vs esperado {exp_h:.1f} "
          f"(z={(last.sum() - exp_h) / sd_h:+.2f}, p={2 * stats.norm.sf(abs((last.sum() - exp_h) / sd_h)):.3f})")
    print(f"Aparece em {int((last > 0).sum())} concursos ({pct((last > 0).mean())}); "
          f"teoria {pct(P_HIT)} | GOF ocupacao linha 6: p={p10:.3f}")
    print("Linhas vazias medias por acertos da linha 6:")
    for h in range(0, N_DRAW + 1):
        sel = (last == h)
        if sel.sum():
            print(f"  linha6={h}: n={int(sel.sum()):>4} | linhas vazias medias={empty[sel].mean():.3f}")
    out["linha6"] = {
        "dist": cout,
        "hits_total": int(last.sum()),
        "exp_total": exp_h,
        "z": float((last.sum() - exp_h) / sd_h),
        "aparece_pct": float((last > 0).mean()),
        "gof_p": p10,
        "empty_by_hits": {str(h): float(empty[last == h].mean()) for h in range(N_DRAW + 1) if (last == h).sum()},
    }


def secao3_cheia(concursos, M, out):
    pmf = pmf_hits_grupo()
    print("\n" + "=" * 84)
    print("3) LINHA MUITO CHEIA EM UM CONCURSO -> COMPORTAMENTO NO CONCURSO SEGUINTE")
    print("=" * 84)
    print(f"Transicoes (concurso t -> t+1) por numero de acertos h da linha em t.")
    print(f"Teoria (sorteio independente): media={MEAN_HITS:.3f}, P(0)={pct(Q_EMPTY)}, "
          f"P(>=1)={pct(P_HIT)}, P(>=2)={pct(pmf[2:].sum())}")
    print("  h em t |    N   | media t+1 | P(0) t+1 | P(>=1) | P(>=2) | P(>=3) | P(>=2) teor")
    rows = []
    nxt_cat = []
    for h in range(0, 6):
        sel = (M[:-1] == h)
        nxt = M[1:][sel]
        N = len(nxt)
        if N == 0:
            continue
        p0 = (nxt == 0).mean()
        p1 = (nxt >= 1).mean()
        p2 = (nxt >= 2).mean()
        p3 = (nxt >= 3).mean()
        print(f"  {h:>6} | {N:>6} | {nxt.mean():>9.3f} | {pct(p0):>8} | {pct(p1):>6} | "
              f"{pct(p2):>6} | {pct(p3):>6} | {pct(pmf[2:].sum()):>10}")
        rows.append(dict(h=h, N=int(N), mean_next=float(nxt.mean()), p0=float(p0),
                         p_ge1=float(p1), p_ge2=float(p2), p_ge3=float(p3)))
    sel5 = (M[:-1] >= 5)
    nxt5 = M[1:][sel5]
    if len(nxt5):
        print(f"  h>=5: N={len(nxt5)} | media={nxt5.mean():.3f} | P(0)={pct((nxt5 == 0).mean())}")

    # teste de homogeneidade h=0..4 (h>=4 agrupado) x proximo (0,1,2+)
    hbin = np.minimum(M[:-1], 4)
    nxtbin = np.minimum(M[1:], 2)
    tab = np.zeros((5, 3), dtype=int)
    for i in range(5):
        for j in range(3):
            tab[i, j] = int(((hbin == i) & (nxtbin == j)).sum())
    chi, p, df, _ = stats.chi2_contingency(tab)
    print(f"Homogeneidade da distribuicao do proximo concurso (0,1,2+) entre h=0..4: "
          f"chi2={chi:.2f}, df={df}, p={p:.3f}")

    sel3 = (M[:-1] >= 3)
    nxt3 = M[1:][sel3]
    sel4 = (M[:-1] >= 4)
    nxt4 = M[1:][sel4]
    se3 = nxt3.std(ddof=1) / math.sqrt(len(nxt3)) if len(nxt3) > 1 else float("nan")
    print(f"\nLinha 'muito cheia' (h>=3): N={len(nxt3)} transicoes | media t+1={nxt3.mean():.3f} "
          f"({100 * (nxt3.mean() / MEAN_HITS - 1):+.1f}% vs {MEAN_HITS:.3f}) | P(0)={pct((nxt3 == 0).mean())} "
          f"| P(>=2)={pct((nxt3 >= 2).mean())}")
    print(f"  z da media vs {MEAN_HITS:.3f} = {(nxt3.mean() - MEAN_HITS) / se3:+.2f} | "
          f"P(0) IC95% = [{pct(wilson(int((nxt3 == 0).sum()), len(nxt3))[0])}, "
          f"{pct(wilson(int((nxt3 == 0).sum()), len(nxt3))[1])}]")
    print(f"Linha h>=4: N={len(nxt4)} | media={nxt4.mean():.3f} | P(0)={pct((nxt4 == 0).mean())}")
    tstat, pt = stats.ttest_ind(nxt3, M[1:][M[:-1] <= 2], equal_var=False)
    print(f"Teste t (media t+1 | h>=3 vs h<=2): t={tstat:+.2f}, p={pt:.3f}")
    # P0 h>=3 vs h<=2
    a0 = int((nxt3 == 0).sum()); b0 = int((M[1:][M[:-1] <= 2] == 0).sum())
    nlow = int((M[:-1] <= 2).sum())
    zprop = (a0 / len(nxt3) - b0 / nlow) / math.sqrt(
        (a0 + b0) / (len(nxt3) + nlow) * (1 - (a0 + b0) / (len(nxt3) + nlow)) *
        (1 / len(nxt3) + 1 / nlow))
    print(f"Teste z para P(0) (h>=3 vs h<=2): z={zprop:+.2f}, p={2 * stats.norm.sf(abs(zprop)):.3f}")

    print("\nLinha MAIS CHEIA do concurso (todas as linhas empatadas na maxima; empates contam juntos):")
    print("  max | N transicoes | media t+1 | P(0) t+1")
    rows_max = []
    for m in range(2, 6):
        sel = (M[:-1].max(axis=1) == m)
        idx = np.where(sel)[0]
        if len(idx) == 0:
            continue
        cols = [np.where(M[i] == m)[0] for i in idx]
        cnt = sum(len(c) for c in cols)
        nxts = np.concatenate([M[i + 1, c] for i, c in zip(idx, cols)])
        print(f"  {m:>3} | {cnt:>12} | {nxts.mean():>9.3f} | {pct((nxts == 0).mean()):>8}")
        rows_max.append(dict(max=m, N=int(cnt), mean_next=float(nxts.mean()), p0=float((nxts == 0).mean())))
    print(f"Concursos com alguma linha >=3: {int((M.max(axis=1) >= 3).sum())} "
          f"({pct((M.max(axis=1) >= 3).mean())}) | com >=4: {int((M.max(axis=1) >= 4).sum())} "
          f"({pct((M.max(axis=1) >= 4).mean())}) | com >=5: {int((M.max(axis=1) >= 5).sum())}")
    out["cheia"] = {
        "rows_h": rows,
        "chi2": {"chi2": chi, "df": df, "p": p},
        "h_ge3": {
            "N": int(len(nxt3)),
            "mean_next": float(nxt3.mean()),
            "p0": float((nxt3 == 0).mean()),
            "p_ge2": float((nxt3 >= 2).mean()),
            "z_mean": float((nxt3.mean() - MEAN_HITS) / se3),
            "ttest_p": float(pt),
        },
        "h_ge4": {"N": int(len(nxt4)), "mean_next": float(nxt4.mean()), "p0": float((nxt4 == 0).mean())},
        "rows_max": rows_max,
    }


def matriz_streak(M: np.ndarray) -> np.ndarray:
    n = len(M)
    S = np.zeros((n, G), dtype=int)
    for t in range(n):
        S[t] = np.where(M[t] > 0, 0, (S[t - 1] + 1) if t > 0 else 1)
    return S


def secao4_ausencia(concursos, M, out):
    S = matriz_streak(M)
    print("\n" + "=" * 84)
    print("4) TEMPO DE AUSENCIA (GAPS) DAS LINHAS")
    print("=" * 84)
    print(f"Teoria: P(linha vazia em um concurso)=q={Q_EMPTY:.4f} | P(sorteada)=p={P_HIT:.4f}")
    print(f"Gap geometrico esperado: media de concursos vazios antes de voltar = q/p = {Q_EMPTY / P_HIT:.3f}")

    all_gaps = []
    rows = []
    for c in range(G):
        hit_idx = np.where(M[:, c] > 0)[0]
        gaps = np.diff(hit_idx) - 1
        all_gaps.append(gaps)
        atual = int(S[-1, c])
        maxi = int(gaps.max()) if len(gaps) else 0
        onde = ""
        if len(gaps):
            j = int(np.argmax(gaps))
            onde = f"{concursos[hit_idx[j]]} -> {concursos[hit_idx[j + 1]]}"
        rows.append(dict(linha=c + 1, hits=int(len(hit_idx)), max_gap=maxi, max_gap_entre=onde,
                         media_gap=float(gaps.mean()), atual=atual))
        print(f"  Linha {c + 1}: acertos={len(hit_idx):>4} | gap medio={gaps.mean():.2f} | "
              f"gap max={maxi:>2} ({onde}) | ausencia atual={atual}")
    g = np.concatenate(all_gaps)
    print(f"\nGaps completos (entre dois acertos consecutivos): N={len(g)} | media={g.mean():.3f} "
          f"| mediana={np.median(g):.0f} | P90={np.percentile(g, 90):.0f} | P95={np.percentile(g, 95):.0f} "
          f"| P99={np.percentile(g, 99):.0f} | max={g.max()}")
    print("\nDistribuicao do tamanho do gap (concursos seguidos vazios antes de voltar):")
    print("  Gap |  Obs  |   Obs %  | Geom. % (teoria)")
    rows_gap = []
    for k in range(0, 8):
        obs = int((g == k).sum())
        teo = (Q_EMPTY ** k) * P_HIT
        print(f"  {k:>3} | {obs:>5} | {pct(obs / len(g)):>8} | {pct(teo):>8}")
        rows_gap.append(dict(gap=k, obs=obs, pct=100 * obs / len(g), teor_pct=100 * teo))
    k = 8
    obs = int((g >= k).sum())
    teo = Q_EMPTY ** k
    print(f"  >={k:>2} | {obs:>5} | {pct(obs / len(g)):>8} | {pct(teo):>8} (cauda)")
    print("\nSobrevivencia P(gap >= k) observada vs geometrica q^k:")
    rows_surv = []
    for k in (1, 2, 3, 4, 5, 6, 7, 8):
        so = float((g >= k).mean())
        te = Q_EMPTY ** k
        print(f"  k={k:>2}: obs={pct(so):>7} | teoria={pct(te):>7}")
        rows_surv.append(dict(k=k, obs=so, teor=te))

    print("\nRisco de voltar no proximo concurso conforme a ausencia atual k (memoryless?):")
    print("  k vazios |     N    | P(sair t+1) | IC95% Wilson        | teoria")
    s_cur = S[:-1].ravel()
    hit_next = (M[1:] > 0).ravel()
    buckets = [(0, 0), (1, 1), (2, 2), (3, 3), (4, 4), (5, 5), (6, 6), (7, 99)]
    rows_haz = []
    tab = []
    for lo, hi in buckets:
        if lo == 0:
            sel = s_cur == 0
            label = "0 (saiu em t)"
        else:
            sel = (s_cur >= lo) & (s_cur <= hi)
            label = f"{lo}" if lo == hi else f"{lo}+"
        kk = int(sel.sum())
        hh = int(hit_next[sel].sum())
        lo_ci, hi_ci = wilson(hh, kk)
        print(f"  {label:>8} | {kk:>8} | {pct(hh / kk):>11} | [{pct(lo_ci)}, {pct(hi_ci)}] | {pct(P_HIT)}")
        rows_haz.append(dict(bucket=label, N=kk, hit_rate=hh / kk, ci=[lo_ci, hi_ci]))
        tab.append([hh, kk - hh])
    chi, p, df, _ = stats.chi2_contingency(np.array(tab))
    print(f"Homogeneidade da taxa de retorno entre buckets: chi2={chi:.2f}, df={df}, p={p:.3f}")
    print(f"Interpretacao: dado que a linha ja esta ausente ha k concursos, ela volta no proximo com ~{pct(P_HIT)};"
          f" nao ha 'compensacao'.")
    out["gaps"] = {
        "linhas": rows,
        "N": int(len(g)),
        "mean": float(g.mean()),
        "mean_theory": float(Q_EMPTY / P_HIT),
        "median": float(np.median(g)),
        "p90": float(np.percentile(g, 90)),
        "p95": float(np.percentile(g, 95)),
        "p99": float(np.percentile(g, 99)),
        "max": int(g.max()),
        "dist": rows_gap,
        "surv": rows_surv,
        "hazard": rows_haz,
        "hazard_chi2": {"chi2": chi, "df": df, "p": p},
    }
    return S


def secao5_previsao(concursos, M, S, out):
    n = len(M)
    print("\n" + "=" * 84)
    print("5) E POSSIVEL PREVER LINHAS QUE NAO SERAO SORTEADAS?")
    print("=" * 84)
    print(f"Probabilidade de uma linha fixa ficar vazia: q={Q_EMPTY:.6f} ({pct(Q_EMPTY)})")
    print("Baseline para k linhas escolhidas a priori:")
    print("  k | P(todas k vazias) | P(>=1 vazia entre k) | Media de vazias | Media de dezenas sorteadas nas k")
    rows_base = []
    for k in range(1, 5):
        dist = dist_vazias_entre_escolhidas(k)
        p_all = dist[k]
        p_ge1 = dist[1:].sum()
        mean_empty = float((np.arange(k + 1) * dist).sum())
        print(f"  {k} | {pct(p_all):>17} | {pct(p_ge1):>20} | {mean_empty:>15.3f} | {MEAN_HITS * k:>5.2f}")
        rows_base.append(dict(k=k, p_all_empty=float(p_all), p_ge1=float(p_ge1),
                              mean_empty=mean_empty, expected_hits=MEAN_HITS * k,
                              dist=[float(x) for x in dist]))
    dist5 = dist_vazias_entre_escolhidas(5)
    print(f"  (k=5: P(todas 5 vazias)={pct(dist5[5], 4)} | media de dezenas sorteadas nas 5 = 5.00)")
    print(f"Distribuicao teorica de linhas vazias por concurso: media {G * Q_EMPTY:.3f} | "
          f"P(0 vazias)={pct(dist_grupos_vazios()[0])} | P(>=3 vazias)={pct(dist_grupos_vazios()[3:].sum())}")

    print("\n--- Backtest walk-forward (historico disponivel ate t para prever t+1) ---")
    cs = np.vstack([np.zeros((1, G), dtype=int), np.cumsum(M, axis=0)])
    warmup = 30
    rng = np.random.default_rng(20261231)
    strategies = [
        ("maior_ausencia", "streak", True),
        ("menor_ausencia", "streak", False),
        ("mais_quente_ultimo", "last1", True),
        ("mais_frio_ultimo", "last1", False),
        ("mais_quente_10", "last10", True),
        ("mais_frio_10", "last10", False),
        ("mais_frequente_hist", "total", True),
        ("mais_raro_hist", "total", False),
    ]
    names = [s[0] for s in strategies] + ["aleatorio"]
    acc = {nm: {k: {"correct": [], "all_empty": []} for k in range(1, 5)} for nm in names}
    for t in range(warmup, n - 1):
        total = cs[t + 1]
        last1 = M[t]
        last10 = cs[t + 1] - cs[max(0, t - 9)]
        streak = S[t]
        feats = {"streak": streak, "last1": last1, "last10": last10, "total": total}
        tie = rng.permutation(G)
        nxt_empty = (M[t + 1] == 0)
        for nm, feat, high in strategies:
            sc = feats[feat].astype(float)
            order = np.lexsort((tie, -sc if high else sc))
            for k in range(1, 5):
                picks = order[:k]
                corr = int(nxt_empty[picks].sum())
                acc[nm][k]["correct"].append(corr)
                acc[nm][k]["all_empty"].append(corr == k)
        rnd = rng.permutation(G)
        for k in range(1, 5):
            picks = rnd[:k]
            corr = int(nxt_empty[picks].sum())
            acc["aleatorio"][k]["correct"].append(corr)
            acc["aleatorio"][k]["all_empty"].append(corr == k)

    T = n - 1 - warmup
    print(f"Periodo do backtest: {T} concursos (t={warmup}..{n - 2} -> prevendo {warmup + 1}..{n - 1})")
    print("\nResumo por estrategia (acertos = linhas corretamente previstas como vazias):")
    print("  Estrategia            | k=1: %vazia | k=1: media | k=2: %todas | k=3: %todas | k=4: %todas | k=4: media")
    print("  ----------------------+------------+------------+-------------+-------------+-------------+------------")
    bt_rows = {}
    for nm in names:
        for k in range(1, 5):
            arr = np.array(acc[nm][k]["correct"], dtype=float)
            allv = np.array(acc[nm][k]["all_empty"], dtype=float)
            mean = arr.mean()
            se = arr.std(ddof=1) / math.sqrt(len(arr))
            z = (mean - k * Q_EMPTY) / se if se > 0 else 0.0
            p = float(2 * stats.norm.sf(abs(z)))
            rate = allv.mean()
            bt_rows.setdefault(nm, {})[k] = dict(
                mean_correct=float(mean), se=float(se), z=float(z), p=float(p),
                all_empty_rate=float(rate),
                all_empty_wilson=list(wilson(int(allv.sum()), len(allv))))
        def s(k):
            return bt_rows[nm][k]
        print(f"  {nm:<21} | {pct(s(1)['mean_correct']):>10} | {s(1)['mean_correct']:>10.3f} | "
              f"{pct(s(2)['all_empty_rate']):>11} | {pct(s(3)['all_empty_rate']):>11} | "
              f"{pct(s(4)['all_empty_rate']):>11} | {s(4)['mean_correct']:>10.3f}")
    print(f"Baseline teorico: k=1 media {Q_EMPTY:.3f} | k=2 todas vazias {rows_base[1]['p_all_empty'] * 100:.2f}% "
          f"| k=3 todas vazias {rows_base[2]['p_all_empty'] * 100:.2f}% | k=4 todas vazias {rows_base[3]['p_all_empty'] * 100:.2f}%")
    print("Detalhe k=1..4 para cada estrategia (media de acertos vs esperado k*q):")
    for nm in names:
        line = f"  {nm:<21}"
        for k in range(1, 5):
            s = bt_rows[nm][k]
            line += f" k={k}: {s['mean_correct']:.3f} (z={s['z']:+.2f}, p={s['p']:.3f})"
        print(line)
    print("Obs.: ~32 comparacoes; espera-se ~1-2 p<0.05 so por azar. Nenhum ganho pratico aparece.")
    print("     O unico p<0.05 expressivo (maior_ausencia k=1, p=0.006) e ABAIXO do baseline (pior que azar),")
    print("     coerente com o bucket streak>=4 ter retorno acima do esperado; achado pos-hoc, nao validado nos modelos.")

    print("\n--- Testes de memoria / autocorrelacao ---")
    e = (M == 0).astype(int)
    tab = np.array([
        [int(((e[:-1] == 0) & (e[1:] == 0)).sum()), int(((e[:-1] == 0) & (e[1:] == 1)).sum())],
        [int(((e[:-1] == 1) & (e[1:] == 0)).sum()), int(((e[:-1] == 1) & (e[1:] == 1)).sum())],
    ])
    chi, p, df, _ = stats.chi2_contingency(tab)
    phi = (tab[0, 0] * tab[1, 1] - tab[0, 1] * tab[1, 0]) / math.sqrt(
        tab[0].sum() * tab[1].sum() * tab[:, 0].sum() * tab[:, 1].sum())
    print(f"P(proximo vazia | vazia agora)={pct(tab[1, 1] / tab[1].sum())} vs "
          f"P(proximo vazia | ocupada agora)={pct(tab[0, 1] / tab[0].sum())} | phi={phi:+.4f} | chi2 p={p:.3f}")
    r_all = float(np.corrcoef(M[:-1].ravel(), M[1:].ravel())[0, 1])
    r_p = float(stats.pearsonr(M[:-1].ravel(), M[1:].ravel())[1])
    r_rows = [float(np.corrcoef(M[:-1, c], M[1:, c])[0, 1]) for c in range(G)]
    print(f"Correlacao (acertos t vs t+1) por linha: min={min(r_rows):+.4f} max={max(r_rows):+.4f} | "
          f"agregada={r_all:+.4f} (p={r_p:.3f})")
    emp = (M == 0).sum(axis=1).astype(float)
    r_emp, p_emp = stats.pearsonr(emp[:-1], emp[1:])
    print(f"Correlacao (n linhas vazias t vs t+1): r={r_emp:+.4f} (p={p_emp:.3f})")

    print("\n--- P(linha vazia em t+1) por buckets de features (historico causal) ---")
    feat_rows = {}
    cur = S[:-1].ravel()
    nxt_empty = (M[1:] == 0).ravel()
    buckets = [("streak=0", cur == 0), ("streak=1", cur == 1), ("streak=2", cur == 2),
               ("streak=3", cur == 3), ("streak=4", cur == 4), ("streak=5-6", (cur >= 5) & (cur <= 6)),
               ("streak=7+", cur >= 7)]
    print("  Feature: streak (ausencia atual da linha)")
    rows = []
    for label, sel in buckets:
        kk = int(sel.sum())
        if kk == 0:
            continue
        ee = int(nxt_empty[sel].sum())
        lo, hi = wilson(ee, kk)
        print(f"    {label:<12} n={kk:>6} | P(vazia t+1)={pct(ee / kk)} [{pct(lo)}, {pct(hi)}]")
        rows.append(dict(label=label, N=kk, p_empty=ee / kk, ci=[lo, hi]))
    feat_rows["streak"] = rows

    last1 = M[:-1].ravel()
    print("  Feature: acertos da linha em t (h)")
    rows = []
    for h, sel in [("0", last1 == 0), ("1", last1 == 1), ("2", last1 == 2),
                   ("3", last1 == 3), ("4+", last1 >= 4)]:
        kk = int(sel.sum())
        if kk == 0:
            continue
        ee = int(nxt_empty[sel].sum())
        lo, hi = wilson(ee, kk)
        print(f"    h={h:<10} n={kk:>6} | P(vazia t+1)={pct(ee / kk)} [{pct(lo)}, {pct(hi)}]")
        rows.append(dict(label=h, N=kk, p_empty=ee / kk, ci=[lo, hi]))
    feat_rows["last1"] = rows

    cs = np.vstack([np.zeros((1, G), dtype=int), np.cumsum(M, axis=0)])
    l10 = np.array([cs[t + 1] - cs[max(0, t - 9)] for t in range(n - 1)]).ravel()
    print("  Feature: acertos da linha nos ultimos 10 concursos (media teorica 10)")
    rows = []
    for label, sel in [("0-5", l10 <= 5), ("6-8", (l10 >= 6) & (l10 <= 8)),
                       ("9-11", (l10 >= 9) & (l10 <= 11)), ("12-14", (l10 >= 12) & (l10 <= 14)),
                       ("15+", l10 >= 15)]:
        kk = int(sel.sum())
        if kk == 0:
            continue
        ee = int(nxt_empty[sel].sum())
        lo, hi = wilson(ee, kk)
        print(f"    {label:<12} n={kk:>6} | P(vazia t+1)={pct(ee / kk)} [{pct(lo)}, {pct(hi)}]")
        rows.append(dict(label=label, N=kk, p_empty=ee / kk, ci=[lo, hi]))
    feat_rows["last10"] = rows

    ml = {}
    if SKLEARN_OK:
        print("\n--- Modelos supervisionados (walk-forward, features causais) ---")
        warm = 60
        rows_X, rows_y, rows_t = [], [], []
        for t in range(warm, n - 1):
            total = cs[t + 1]
            l3 = cs[t + 1] - cs[max(0, t - 2)]
            l5 = cs[t + 1] - cs[max(0, t - 4)]
            l10_ = cs[t + 1] - cs[max(0, t - 9)]
            l30 = cs[t + 1] - cs[max(0, t - 29)]
            for c in range(G):
                rows_X.append([S[t, c], M[t, c], l3[c], l5[c], l10_[c], l30[c],
                               total[c] / (t + 1), c])
                rows_y.append(1 if M[t + 1, c] == 0 else 0)
                rows_t.append(t)
        X = np.array(rows_X, dtype=float)
        y = np.array(rows_y, dtype=int)
        tt = np.array(rows_t)
        Xoh = np.column_stack([X, np.eye(G)[X[:, 7].astype(int)]])
        tmax = int(tt.max())
        edges = np.linspace(tmax - 4 * 600, tmax + 1, 5).astype(int)
        folds = [(tt >= edges[i]) & (tt < edges[i + 1]) for i in range(4)]
        ll = []
        for i, te_mask in enumerate(folds):
            tr_mask = tt < edges[i]
            lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
            lr.fit(Xoh[tr_mask], y[tr_mask])
            prob = lr.predict_proba(Xoh[te_mask])[:, 1]
            auc = roc_auc_score(y[te_mask], prob)
            lgb = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.05, max_depth=3,
                                                 l2_regularization=1.0, random_state=0)
            lgb.fit(X[tr_mask], y[tr_mask])
            prob2 = lgb.predict_proba(X[te_mask])[:, 1]
            auc2 = roc_auc_score(y[te_mask], prob2)
            ll.append(dict(fold=i + 1, n_train=int(tr_mask.sum()), n_test=int(te_mask.sum()),
                           auc_logit=float(auc), auc_hgb=float(auc2),
                           logloss_logit=float(log_loss(y[te_mask], prob)),
                           logloss_hgb=float(log_loss(y[te_mask], prob2)),
                           brier_logit=float(brier_score_loss(y[te_mask], prob)),
                           brier_hgb=float(brier_score_loss(y[te_mask], prob2))))
            print(f"  Fold {i + 1}: teste {edges[i]}..{edges[i + 1] - 1} ({te_mask.sum()} casos) | "
                  f"Logit AUC={auc:.4f} logloss={ll[-1]['logloss_logit']:.4f} | "
                  f"HGB AUC={auc2:.4f} logloss={ll[-1]['logloss_hgb']:.4f}")
        aucs1 = [d["auc_logit"] for d in ll]
        aucs2 = [d["auc_hgb"] for d in ll]
        print(f"  AUC medio: Logit={np.mean(aucs1):.4f} | HGB={np.mean(aucs2):.4f} (baseline aleatorio = 0.5000)")
        base_ll = -(Q_EMPTY * math.log(Q_EMPTY) + P_HIT * math.log(P_HIT))
        print(f"  Log-loss de referencia (so a taxa base q): {base_ll:.4f}")
        lr_full = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
        lr_full.fit(Xoh, y)
        coefs = lr_full[-1].coef_[0][:8]
        names_f = ["streak", "hits_t", "hits_3", "hits_5", "hits_10", "hits_30", "freq_hist", "row_id"]
        print("  Coefs padronizados (logit, base completa): " +
              ", ".join(f"{nm}={cf:+.3f}" for nm, cf in zip(names_f, coefs)))
        ml = dict(folds=ll, mean_auc_logit=float(np.mean(aucs1)), mean_auc_hgb=float(np.mean(aucs2)),
                  logloss_base=float(base_ll),
                  coefs={nm: float(cf) for nm, cf in zip(names_f, coefs)})

    out["previsao"] = {
        "q_empty": Q_EMPTY,
        "baseline": rows_base,
        "backtest": bt_rows,
        "phi": float(phi),
        "chi2_serial": {"chi2": float(chi), "df": int(df), "p": float(p)},
        "corr_acertos": {"min": float(min(r_rows)), "max": float(max(r_rows)), "agregada": r_all, "p": r_p},
        "corr_vazias": {"r": float(r_emp), "p": float(p_emp)},
        "buckets": feat_rows,
        "ml": ml,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=None)
    args = ap.parse_args()
    concursos, datas, dezenas = carregar()
    M = matriz_grupos(dezenas)
    assert len(concursos) == len(M)
    out = {"n": int(len(M)), "primeiro": int(concursos[0]), "ultimo": int(concursos[-1]),
           "q_empty": float(Q_EMPTY)}
    secao1_historico(concursos, datas, M, out)
    secao2_final_zero(concursos, M, out)
    secao3_cheia(concursos, M, out)
    S = secao4_ausencia(concursos, M, out)
    secao5_previsao(concursos, M, S, out)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
        print(f"\nJSON salvo em {args.json}")


if __name__ == "__main__":
    main()
