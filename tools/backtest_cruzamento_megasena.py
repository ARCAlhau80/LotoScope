#!/usr/bin/env python3
"""Backtest do Cruzamento A × fechamento do pool — Mega-Sena.

Regra do app (Otimizado 2/Cruzamento):
  - janela de y concursos anteriores ao alvo;
  - A = dezenas que NÃO saíram na janela;
  - P = união da janela sem os DOIS últimos sorteios;
  - Cruzamento: para cada ausente a, usa os blocos do fechamento
    L(|P|,5,5,t) e gera {a} ∪ bloco.
  - Fillers independentes: cada ausente recebe sua própria permutação de P
    (os grupos não compartilham os mesmos blocos).

O script compara o conjunto da regra com a MESMA quantidade de apostas
aleatórias de 6 dezenas, ao longo do histórico.

Uso:
  python tools/backtest_cruzamento_megasena.py --t 3 --seeds 3
  python tools/backtest_cruzamento_megasena.py --t 4 --limite 100 --seeds 2
  python tools/backtest_cruzamento_megasena.py --t 3 --modo compartilhado --seeds 3
  python tools/backtest_cruzamento_megasena.py --t 4 --amostra-blocos 100 --seeds 3
"""
from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import numpy as np
import pyodbc

CONN = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=localhost;DATABASE=Lotofacil;Trusted_Connection=yes;"
)
RAIZ = Path(__file__).resolve().parents[1]
POOL = RAIZ / "dashboard" / "src" / "data" / "lotto-pool.json"
UNIVERSO = np.arange(1, 61, dtype=np.int16)
PREMIOS = {4: 800.0, 5: 30_000.0, 6: 50_000_000.0}


def carregar() -> tuple[np.ndarray, np.ndarray]:
    conn = pyodbc.connect(CONN)
    cur = conn.cursor()
    cur.execute(
        "SELECT Concurso,N1,N2,N3,N4,N5,N6 FROM Resultados_MegaSenaFechado ORDER BY Concurso"
    )
    rows = cur.fetchall()
    conn.close()
    concursos = np.array([int(r[0]) for r in rows], dtype=int)
    dezenas = np.array([[int(x) for x in r[1:7]] for r in rows], dtype=np.int16)
    return concursos, dezenas


def carregar_covers() -> dict[str, list[list[int]]]:
    reg = json.loads(POOL.read_text(encoding="utf-8"))
    return {chave: item["blocos"] for chave, item in reg.items()}


def separar(janela: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    uniao = np.unique(janela)
    ultimos2 = np.unique(janela[-2:])
    ausentes = np.setdiff1d(UNIVERSO, uniao, assume_unique=True)
    pool = np.setdiff1d(uniao, ultimos2, assume_unique=True)
    return ausentes, pool


def gerar_regra(
    ausentes: np.ndarray,
    pool: np.ndarray,
    blocos: list[list[int]],
    modo: str,
    amostra: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Gera |ausentes| x blocos apostas {ausente} ∪ bloco."""
    if len(ausentes) == 0 or len(pool) < 5 or not blocos:
        return np.empty((0, 6), dtype=np.int16)
    base = np.array(blocos, dtype=np.int32) - 1  # 0-based
    lista: list[np.ndarray] = []
    if modo == "compartilhado":
        perm = rng.permutation(pool)
        mapped = perm[base]  # (B,5)
        if amostra and amostra < len(mapped):
            idx = rng.choice(len(mapped), size=amostra, replace=False)
            mapped = mapped[idx]
        for a in ausentes:
            lista.append(
                np.concatenate([np.full((len(mapped), 1), a, dtype=np.int16), mapped], axis=1)
            )
    else:
        for a in ausentes:
            perm = rng.permutation(pool)
            mapped = perm[base]
            if amostra and amostra < len(mapped):
                idx = rng.choice(len(mapped), size=amostra, replace=False)
                mapped = mapped[idx]
            lista.append(
                np.concatenate([np.full((len(mapped), 1), a, dtype=np.int16), mapped], axis=1)
            )
    return np.sort(np.vstack(lista), axis=1).astype(np.int16)


def gerar_aleatorio(quantidade: int, rng: np.random.Generator) -> np.ndarray:
    idx = np.argsort(rng.random((quantidade, 60)), axis=1)[:, :6]
    return (idx + 1).astype(np.int16)


def avaliar(bets: np.ndarray, alvo: np.ndarray) -> tuple[int, int, int, int, float]:
    if len(bets) == 0:
        return 0, 0, 0, 0, 0.0
    hits = np.isin(bets, alvo).sum(axis=1)
    n4 = int((hits == 4).sum())
    n5 = int((hits == 5).sum())
    n6 = int((hits == 6).sum())
    return int(hits.max()), n4, n5, n6, n4 * PREMIOS[4] + n5 * PREMIOS[5] + n6 * PREMIOS[6]


def rodar(concursos, dezenas, covers, janela_y, t, modo, amostra, seed, limite):
    rng_r = np.random.default_rng(seed)
    rng_a = np.random.default_rng(seed + 1_000_003)
    ini = max(janela_y, len(dezenas) - limite) if limite else janela_y
    acc_r = np.zeros(10)
    acc_a = np.zeros(10)
    n = 0
    gatilho = 0
    garantia_ok = 0
    garantia_check = 0
    for i in range(ini, len(dezenas)):
        ausentes, pool = separar(dezenas[i - janela_y:i])
        if len(ausentes) == 0 or len(pool) < 5:
            continue
        cover = covers.get(f"{len(pool)},{t}")
        if cover is None:
            continue
        regra = gerar_regra(ausentes, pool, cover, modo, amostra, rng_r)
        if len(regra) == 0:
            continue
        rand = gerar_aleatorio(len(regra), rng_a)
        alvo = dezenas[i]
        ar = avaliar(regra, alvo)
        aa = avaliar(rand, alvo)
        for acc, av in ((acc_r, ar), (acc_a, aa)):
            acc[0] += 1 if av[0] >= 4 else 0
            acc[1] += 1 if av[0] >= 5 else 0
            acc[2] += 1 if av[0] >= 6 else 0
            acc[3] += av[1]
            acc[4] += av[2]
            acc[5] += av[3]
            acc[6] += av[4]
            acc[7] += len(regra) if acc is acc_r else len(rand)
            acc[8] += 1
        n += 1
        h_pool = int(np.isin(alvo, pool).sum())
        if h_pool >= 5:
            gatilho += 1
            if amostra == 0:
                # O fechamento completo deve garantir t acertos DO POOL no grupo.
                # Exclui o acerto da dezena ausente (chave) para medir só os fillers.
                hits = np.isin(regra, alvo).sum(axis=1)
                chave_hit = (np.isin(regra, ausentes) & np.isin(regra, alvo)).sum(axis=1)
                pool_hit = hits - chave_hit
                if int(pool_hit.max()) >= t:
                    garantia_ok += 1
                garantia_check += 1
    return {
        "n": n,
        "gatilho": gatilho,
        "garantia_ok": garantia_ok,
        "garantia_check": garantia_check,
        "regra": acc_r / max(1, n),
        "aleatorio": acc_a / max(1, n),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--janela", type=int, default=7)
    ap.add_argument("--t", type=int, choices=[3, 4], default=3)
    ap.add_argument("--seeds", type=int, default=3)
    ap.add_argument("--modo", choices=["independente", "compartilhado"], default="independente")
    ap.add_argument("--amostra-blocos", type=int, default=0,
                    help="0 = todos os blocos; >0 = amostra por ausente")
    ap.add_argument("--limite", type=int, default=0,
                    help="0 = todo o histórico; N = últimos N concursos alvo")
    args = ap.parse_args()

    t0 = time.time()
    concursos, dezenas = carregar()
    covers = carregar_covers()
    print(f"histórico: {len(dezenas)} concursos; janela={args.janela}; t={args.t}; "
          f"modo={args.modo}; amostra={args.amostra_blocos or 'todos'}; "
          f"limite={args.limite or 'todos'}")

    resultados = []
    for seed in range(args.seeds):
        r = rodar(
            concursos, dezenas, covers, args.janela, args.t,
            args.modo, args.amostra_blocos, seed, args.limite,
        )
        resultados.append(r)
        print(f"  seed {seed}: {r['n']} alvos, {int(r['regra'][7]):,} apostas regra; "
              f"gatilho 5-no-pool={r['gatilho']} ({100*r['gatilho']/max(1,r['n']):.2f}%)")

    nomes = ["P(max>=4)", "P(max>=5)", "P(max>=6)", "#4", "#5", "#6", "prêmio", "apostas", "alvos"]
    print(f"\n{'métrica':<14} {'regra':>18} {'aleatório':>18} {'diferença':>16}")
    for idx, nome in enumerate(nomes):
        r = np.array([x["regra"][idx] for x in resultados])
        a = np.array([x["aleatorio"][idx] for x in resultados])
        d = r - a
        print(f"{nome:<14} {r.mean():>10.5f}±{r.std():<7.5f} {a.mean():>10.5f}±{a.std():<7.5f} {d.mean():>+10.5f}±{d.std():<7.5f}")

    # garantia
    g = [x for x in resultados if x["garantia_check"] > 0]
    if g:
        ok = sum(x["garantia_ok"] for x in g)
        chk = sum(x["garantia_check"] for x in g)
        print(f"\nGarantia nos gatilhos (5 no pool): {ok}/{chk} grupos com >= t acertos do pool")
    tot = sum(x["regra"][7] for x in resultados)
    n4 = sum(x["regra"][3] for x in resultados)
    print(f"Acertos de 4 (total regra): {n4:,.0f} em {tot:,.0f} apostas = {n4/tot:.6f}/aposta")
    p4 = math.comb(6, 4) * math.comb(54, 2) / math.comb(60, 6)
    print(f"Prob. teórica por aposta aleatória: 4={p4:.6f}")
    print(f"Tempo: {time.time()-t0:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
