#!/usr/bin/env python3
"""Backtest da regra da janela — Mega-Sena.

Regra testada:
  - janela de y concursos anteriores ao alvo (padrão 7);
  - A = dezenas que NÃO saíram na janela;
  - remove da janela as dezenas dos 2 últimos sorteios (o anterior e o
    ante-anterior ao alvo);
  - P = união da janela sem essas 12 dezenas;
  - cada aposta fixa 1 dezena de A e completa com 5 dezenas de P.

O teste compara, para cada concurso alvo, o conjunto da regra com a MESMA
quantidade de apostas aleatórias (6 dezenas de 1..60), ao longo de todo o
histórico. Como a aposta é fixa antes do sorteio, a probabilidade de acerto
por aposta é a mesma de uma aposta aleatória; o teste mede se o histórico
mostra algum desvio além do ruído.

Uso:
  python tools/backtest_regra_janela_megasena.py --janela 7 --seeds 50
  python tools/backtest_regra_janela_megasena.py --janela 7 --fixo primeiro --seeds 20
"""
from __future__ import annotations

import argparse
import math
import time

import numpy as np
import pyodbc

CONN = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=localhost;DATABASE=Lotofacil;Trusted_Connection=yes;"
)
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


def separar(janela: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Retorna (ausentes, pool) para uma janela y x 6 (mais antigo -> mais novo)."""
    uniao = np.unique(janela)
    ultimos2 = np.unique(janela[-2:])
    ausentes = np.setdiff1d(UNIVERSO, uniao, assume_unique=True)
    pool = np.setdiff1d(uniao, ultimos2, assume_unique=True)
    return ausentes, pool


def escolher_fixos(ausentes: np.ndarray, modo: str, rng: np.random.Generator) -> np.ndarray:
    if modo == "todos":
        return ausentes
    if len(ausentes) == 0:
        return ausentes
    if modo == "primeiro":
        return ausentes[:1]
    if modo == "ultimo":
        return ausentes[-1:]
    return np.array([int(rng.choice(ausentes))], dtype=np.int16)


def gerar_regra(
    ausentes: np.ndarray,
    pool: np.ndarray,
    modo: str,
    amostras: int,
    fillers_modo: str,
    rng: np.random.Generator,
) -> np.ndarray:
    """Gera |fixos| x amostras apostas {fixo} ∪ 5 do pool.

    fillers_modo:
      - compartilhados: as mesmas `amostras` combinações de 5 são usadas para
        todos os fixos (a leitura literal de "as demais 5 dezenas");
      - independentes: cada fixo recebe `amostras` combinações próprias
        (aproxima a enumeração completa x*C(p,5)).
    """
    fixos = escolher_fixos(ausentes, modo, rng)
    if len(fixos) == 0 or len(pool) < 5:
        return np.empty((0, 6), dtype=np.int16)
    if fillers_modo == "compartilhados":
        idx = np.argsort(rng.random((amostras, len(pool))), axis=1)[:, :5]
        fillers = np.tile(pool[idx], (len(fixos), 1))  # (f*S,5)
        chaves = np.repeat(fixos[:, None], amostras, axis=1).reshape(-1, 1)
    else:
        idx = np.argsort(
            rng.random((len(fixos), amostras, len(pool))), axis=2
        )[:, :, :5]
        fillers = pool[idx].reshape(-1, 5)
        chaves = np.repeat(fixos[:, None], amostras, axis=1).reshape(-1, 1)
    bets = np.concatenate([chaves, fillers], axis=1)
    return np.sort(bets, axis=1).astype(np.int16)


def gerar_aleatorio(quantidade: int, rng: np.random.Generator) -> np.ndarray:
    idx = np.argsort(rng.random((quantidade, 60)), axis=1)[:, :6]
    return (idx + 1).astype(np.int16)


def avaliar(bets: np.ndarray, alvo: np.ndarray) -> tuple[int, int, int, int, int, float]:
    if len(bets) == 0:
        return 0, 0, 0, 0, 0, 0.0
    hits = np.isin(bets, alvo).sum(axis=1)
    n4 = int((hits == 4).sum())
    n5 = int((hits == 5).sum())
    n6 = int((hits == 6).sum())
    return (
        int(hits.max()),
        n4,
        n5,
        n6,
        int(hits.sum()),
        n4 * PREMIOS[4] + n5 * PREMIOS[5] + n6 * PREMIOS[6],
    )


def resumo_contagens(concursos, dezenas, janela_y):
    xs, ps, cps = [], [], []
    for i in range(janela_y, len(dezenas)):
        ausentes, pool = separar(dezenas[i - janela_y:i])
        p = len(pool)
        if p < 5:
            continue
        xs.append(len(ausentes))
        ps.append(p)
        cps.append(math.comb(p, 5))
    xs = np.array(xs)
    ps = np.array(ps)
    cps = np.array(cps)
    print(f"\nCONTAGEM DAS COMBINAÇÕES (janela y={janela_y}, {len(xs)} alvos)")
    print(f"  ausentes x:       mediana {np.median(xs):.0f}  faixa {xs.min()}..{xs.max()}")
    print(f"  pool p:           mediana {np.median(ps):.0f}  faixa {ps.min()}..{ps.max()}")
    print(f"  C(p,5) p/ 1 fixo: mediana {np.median(cps):,.0f}  faixa {cps.min():,}..{cps.max():,}")
    print(f"  x*C(p,5) p/ todos: mediana {np.median(xs*cps):,.0f}  faixa {(xs*cps).min():,}..{(xs*cps).max():,}")
    return xs, ps, cps


def rodar_seed(concursos, dezenas, janela_y, modo, amostras, fillers_modo, seed, limite=None):
    rng_regra = np.random.default_rng(seed)
    rng_rand = np.random.default_rng(seed + 1_000_003)
    # métricas: P(max>=4), P(max>=5), P(max>=6), P(>=1x4), P(>=1x5), P(>=1x6),
    #           #4, #5, #6, premio, total_apostas
    acc_r = np.zeros(11, dtype=float)
    acc_a = np.zeros(11, dtype=float)
    n = 0
    fim = len(dezenas) if limite is None else min(len(dezenas), janela_y + limite)
    for i in range(janela_y, fim):
        ausentes, pool = separar(dezenas[i - janela_y:i])
        if len(pool) < 5 or len(ausentes) == 0:
            continue
        regra = gerar_regra(ausentes, pool, modo, amostras, fillers_modo, rng_regra)
        if len(regra) == 0:
            continue
        rand = gerar_aleatorio(len(regra), rng_rand)
        alvo = dezenas[i]
        ar = avaliar(regra, alvo)
        aa = avaliar(rand, alvo)
        for acc, av in ((acc_r, ar), (acc_a, aa)):
            acc[0] += 1 if av[0] >= 4 else 0
            acc[1] += 1 if av[0] >= 5 else 0
            acc[2] += 1 if av[0] >= 6 else 0
            acc[3] += 1 if av[1] > 0 else 0
            acc[4] += 1 if av[2] > 0 else 0
            acc[5] += 1 if av[3] > 0 else 0
            acc[6] += av[1]
            acc[7] += av[2]
            acc[8] += av[3]
            acc[9] += av[5]
            acc[10] += len(regra) if acc is acc_r else len(rand)
        n += 1
    return n, acc_r / max(1, n), acc_a / max(1, n)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--janela", type=int, default=7)
    ap.add_argument("--seeds", type=int, default=20)
    ap.add_argument("--amostras", type=int, default=1,
                    help="fillers de 5 por fixo; 1 = uma aposta por ausente")
    ap.add_argument("--fixo", choices=["todos", "primeiro", "ultimo", "aleatorio"], default="todos")
    ap.add_argument("--fillers", choices=["compartilhados", "independentes"], default="compartilhados")
    ap.add_argument("--limite", type=int, default=None, help="máximo de concursos alvo")
    args = ap.parse_args()

    t0 = time.time()
    concursos, dezenas = carregar()
    xs, ps, cps = resumo_contagens(concursos, dezenas, args.janela)

    print(f"\nTESTE HISTÓRICO — {len(dezenas) - args.janela} alvos, "
          f"{args.seeds} seeds, {args.amostras} amostra(s) por fixo, "
          f"fixo={args.fixo}, fillers={args.fillers}")
    resultados = []
    n_alvos = 0
    for seed in range(args.seeds):
        n, r, a = rodar_seed(
            concursos, dezenas, args.janela, args.fixo,
            args.amostras, args.fillers, seed, args.limite,
        )
        n_alvos = n
        resultados.append((r, a))
        if seed == 0:
            print(f"  seed 0: {n} alvos, {int(r[10]):,} apostas regra / {int(a[10]):,} aleatórias")
    arr = np.array(resultados)  # (seeds, 2, 11)

    nomes = [
        "P(max>=4)", "P(max>=5)", "P(max>=6)",
        "P(>=1x4)", "P(>=1x5)", "P(>=1x6)",
        "#4 por alvo", "#5 por alvo", "#6 por alvo",
        "prêmio por alvo", "apostas por alvo",
    ]
    print(f"\n{'métrica':<18} {'regra':>18} {'aleatório':>18} {'diferença':>16}")
    for idx, nome in enumerate(nomes):
        r = arr[:, 0, idx]
        a = arr[:, 1, idx]
        diff = r - a
        print(f"{nome:<18} {r.mean():>10.5f}±{r.std():<7.5f} {a.mean():>10.5f}±{a.std():<7.5f} {diff.mean():>+10.5f}±{diff.std():<7.5f}")

    total_r = arr[:, 0, 10].mean() * n_alvos
    total_a = arr[:, 1, 10].mean() * n_alvos
    n4_r = arr[:, 0, 6].mean() * n_alvos
    n4_a = arr[:, 1, 6].mean() * n_alvos
    print(f"\nApostas totais (média por seed): regra {total_r:,.0f} · aleatório {total_a:,.0f}")
    print(f"Acertos de 4 (média por seed):    regra {n4_r:,.1f} · aleatório {n4_a:,.1f}")
    p4 = math.comb(6, 4) * math.comb(54, 2) / math.comb(60, 6)
    p5 = math.comb(6, 5) * math.comb(54, 1) / math.comb(60, 6)
    p6 = 1 / math.comb(60, 6)
    print(f"Prob. teórica por aposta: 4={p4:.8f}  5={p5:.8f}  6={p6:.10f}")
    print("Qualquer aposta fixa de 6 dezenas tem essa mesma distribuição; a regra "
          "não muda a probabilidade por aposta.")
    print(f"Tempo: {time.time() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
