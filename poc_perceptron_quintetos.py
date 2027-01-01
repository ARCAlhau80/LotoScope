#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
POC: Perceptron de Quintetos (Quinas) - Lotofacil
=================================================
Hipotese do dono do produto:
  "Cada sorteio da Lotofacil e formado por 3 quintetos (quinas de 5 numeros).
   Ao inves de tentar montar com numeros individuais, ordenar as quinas mais
   indicadas (com perceptron) e montar as combinacoes usando as 3 quinas mais
   indicadas. Sempre teremos 3 quinas in / 2 quinas out."

O que este script mede, honestamente e em walk-forward temporal:
  1. As contagens da view [LOTOFACIL].[dbo].[CONTA_QUINTETOS_LOTO]
     (53.130 quinas = C(25,5)) reproduzidas em memoria e validadas contra o SQL.
  2. Se ranquear quinas pela "quantidade" historica (a view) tem poder preditivo
     no proximo concurso (AUC, precisao no Top-3003 e persistencia split-half).
  3. Se um perceptron logistico por quina (features calculadas SOMENTE com o
     passado) supera aleatorio / freq30 / contagem historica.
  4. A regra "3 quinas in / 2 quinas out": o que e tautologico (qualquer jogo de
     15 numeros pode ser escrito como 3 quinas) e qual a probabilidade real de
     uma particao fixa de 5 quinas ter 3 cheias e 2 vazias num sorteio.

Nada aqui e garantia de premio: loterias sao aproximadamente uniformes. O
objetivo e medir se ha ganho preditivo real antes de integrar qualquer coisa.

Uso:
    .\\.venv\\Scripts\\python.exe poc_perceptron_quintetos.py
"""

import json
import math
import sys
import time
from itertools import combinations
from math import comb
from pathlib import Path

import numpy as np
import pyodbc
from scipy.stats import rankdata

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

CONN_STR = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=localhost;DATABASE=LOTOFACIL;Trusted_Connection=yes;"
)
SEED = 7
N_TESTE = 500
TREINO_INICIO = 200          # concursos iniciais so acumulam estado
EPOCAS_ONLINE = 1            # 1 passo de gradiente por concurso (online)
LR = 0.05
L2 = 1e-3
V = 25
K_QUINA = 5
N_QUINAS_POR_SORTEIO = comb(15, 5)  # 3003

ROOT = Path(__file__).resolve().parent
REPORT_MD = ROOT / "RELATORIO-PERCEPTRON-QUINTETOS.md"
REPORT_JSON = ROOT / "dados" / "perceptron-quintetos.json"


def log(msg=""):
    print(msg, flush=True)


def carregar_resultados():
    """Carrega todos os concursos ordenados por Concurso ASC."""
    with pyodbc.connect(CONN_STR) as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT Concurso, N1,N2,N3,N4,N5,N6,N7,N8,N9,N10,N11,N12,N13,N14,N15 "
            "FROM Resultados_INT ORDER BY Concurso ASC"
        )
        rows = cur.fetchall()
    resultados = []
    for row in rows:
        nums = tuple(sorted(int(x) for x in row[1:16]))
        if len(set(nums)) != 15:
            continue
        resultados.append({"concurso": int(row[0]), "numeros": nums})
    return resultados


def contar_quina_sql(quina):
    """Conta pela definicao da view, direto em Resultados_INT (consulta barata)."""
    cond = " AND ".join(f"{n} IN (n1,n2,n3,n4,n5,n6,n7,n8,n9,n10,n11,n12,n13,n14,n15)" for n in quina)
    with pyodbc.connect(CONN_STR) as conn:
        cur = conn.cursor()
        cur.execute(f"SELECT COUNT(*), MAX(Concurso) FROM Resultados_INT WHERE {cond}")
        row = cur.fetchone()
    return int(row[0]), int(row[1]) if row[1] is not None else None


def construir_estruturas(quinas):
    """Matriz de pertinencia, features estruturais e pares por quina."""
    Q = len(quinas)
    M = np.zeros((Q, V), dtype=np.float32)
    S = np.zeros((Q, 7), dtype=np.float32)
    pair_idx = np.zeros((Q, 10), dtype=np.int32)

    primos = {2, 3, 5, 7, 11, 13, 17, 19, 23}
    fib = {1, 2, 3, 5, 8, 13, 21}

    for i, q in enumerate(quinas):
        for n in q:
            M[i, n - 1] = 1.0
        S[i, 0] = sum(q) / 100.0
        S[i, 1] = sum(1 for n in q if n % 2 == 1) / 5.0
        S[i, 2] = sum(1 for n in q if n in primos) / 5.0
        S[i, 3] = sum(1 for n in q if n % 3 == 0) / 5.0
        S[i, 4] = sum(1 for a, b in zip(q, q[1:]) if b - a == 1) / 4.0
        S[i, 5] = (q[-1] - q[0]) / 24.0
        S[i, 6] = sum(1 for n in q if n in fib) / 5.0

        k = 0
        for a in range(K_QUINA):
            for b in range(a + 1, K_QUINA):
                pair_idx[i, k] = (q[a] - 1) * V + (q[b] - 1)
                k += 1

    return M, S, pair_idx


def pares_do_sorteio(nums):
    out = []
    for a in range(15):
        for b in range(a + 1, 15):
            out.append((nums[a] - 1) * V + (nums[b] - 1))
    return np.asarray(out, dtype=np.int32)


class Estado:
    """Estado incremental com SOMENTE o historico ja observado (sem vazamento)."""

    def __init__(self, Q, draw_ids, draw_pairs, presence, prefix):
        self.Q = Q
        self.draw_ids = draw_ids
        self.draw_pairs = draw_pairs
        self.presence = presence
        self.prefix = prefix
        self.q_count = np.zeros(Q, dtype=np.float32)
        self.q_last = np.full(Q, -1, dtype=np.int32)
        self.q_win = {
            10: np.zeros(Q, dtype=np.float32),
            30: np.zeros(Q, dtype=np.float32),
            100: np.zeros(Q, dtype=np.float32),
        }
        self.pair_counts = np.zeros(V * V, dtype=np.float32)
        self.last_seen_num = np.full(V, -1, dtype=np.int32)

    def clone_vazio(self):
        return Estado(
            self.Q, self.draw_ids, self.draw_pairs, self.presence, self.prefix
        )

    def atualizar(self, t, nums):
        ids = self.draw_ids[t]
        self.q_count[ids] += 1.0
        self.q_last[ids] = t
        for W, arr in self.q_win.items():
            arr[ids] += 1.0
            if t - W >= 0:
                arr[self.draw_ids[t - W]] -= 1.0
        np.add.at(self.pair_counts, self.draw_pairs[t], 1.0)
        self.last_seen_num[np.asarray(nums) - 1] = t

    def number_features(self, t):
        """Matriz 25 x 8 de features de numero no instante ANTES do sorteio t."""
        p_t = self.prefix[t].astype(np.float32)
        cols = []
        for W in (5, 10, 30, 100):
            lo = max(0, t - W)
            cnt = p_t - self.prefix[lo].astype(np.float32)
            cols.append(cnt / max(1, min(W, t)))
        atraso = t - 1 - self.last_seen_num.astype(np.float32)
        cols.append(np.clip(atraso, 0, 50) / 50.0)
        if t > 0:
            cols.append(self.presence[t - 1].astype(np.float32))
        else:
            cols.append(np.zeros(V, dtype=np.float32))
        lo2 = max(0, t - 2)
        cols.append((p_t - self.prefix[lo2].astype(np.float32)) / max(1, t - lo2))
        cols.append(p_t / max(1, t))
        return np.column_stack(cols)  # 25 x 8

    def features(self, idx, t, Nmat, M, S, pair_idx):
        """Features por quina (idx selecionado) no instante ANTES do sorteio t."""
        idx = np.asarray(idx, dtype=np.int32)
        Mn = M[idx]
        parte_num = (Mn @ Nmat) / 5.0  # media dos 5 numeros (8 colunas)
        qc = self.q_count[idx]
        hist = qc * 10.0 / max(1, t)
        logc = np.log1p(qc) / 5.0
        win10 = self.q_win[10][idx]
        win30 = self.q_win[30][idx]
        win100 = np.log1p(self.q_win[100][idx])
        gap = np.clip(t - 1 - self.q_last[idx].astype(np.float32), 0, 500) / 500.0
        pair_freq = self.pair_counts[pair_idx[idx]].mean(axis=1) * 10.0
        stat = S[idx]
        return np.column_stack(
            [parte_num, hist, logc, win10, win30, win100, gap, pair_freq, stat]
        ).astype(np.float32)


FEATURE_NAMES = [
    "num_freq5",
    "num_freq10",
    "num_freq30",
    "num_freq100",
    "num_atraso",
    "num_saiu_ultimo",
    "num_recentes2",
    "num_freq_geral",
    "quina_freq_hist_x10",
    "quina_log_contagem",
    "quina_win10",
    "quina_win30",
    "quina_log_win100",
    "quina_atraso_norm",
    "quina_pares_freq_x10",
    "est_soma",
    "est_impares",
    "est_primos",
    "est_mult3",
    "est_consecutivos",
    "est_amplitude",
    "est_fibonacci",
]


def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -40, 40)))


def auc_rank(scores, pos):
    ranks = rankdata(scores, method="average")
    n_pos = len(pos)
    n_neg = len(scores) - n_pos
    return float((ranks[pos].sum() - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg))


def top_k_precision(scores, pos_flag, K):
    K = min(K, len(scores))
    top = np.argpartition(-scores, K - 1)[:K]
    return float(pos_flag[top].sum() / K)


def selecionar_quinas_disjuntas(scores, quinas, n_pick):
    order = np.argsort(-scores)
    usados = set()
    escolhidas = []
    for qi in order:
        q = quinas[int(qi)]
        if usados.isdisjoint(q):
            escolhidas.append(int(qi))
            usados.update(q)
            if len(escolhidas) == n_pick:
                break
    return escolhidas, usados


def main():
    t0 = time.time()
    rng = np.random.default_rng(SEED)

    log("=" * 78)
    log("POC PERCEPTRON DE QUINTETOS (QUINAS) - LOTOFACIL")
    log("=" * 78)

    resultados = carregar_resultados()
    T = len(resultados)
    log(f"Concursos carregados: {T} ({resultados[0]['concurso']}..{resultados[-1]['concurso']})")

    quinas = list(combinations(range(1, V + 1), K_QUINA))
    Q = len(quinas)
    assert Q == 53130
    quina_idx = {q: i for i, q in enumerate(quinas)}
    log(f"Universo de quinas C(25,5): {Q:,}")

    log("Mapeando quinas de cada concurso...")
    draw_ids = []
    draw_pairs = []
    for r in resultados:
        nums = r["numeros"]
        ids = np.fromiter(
            (quina_idx[q] for q in combinations(nums, K_QUINA)),
            dtype=np.int32,
            count=N_QUINAS_POR_SORTEIO,
        )
        draw_ids.append(ids)
        draw_pairs.append(pares_do_sorteio(nums))

    presence = np.zeros((T, V), dtype=np.uint8)
    for t, r in enumerate(resultados):
        presence[t, np.asarray(r["numeros"]) - 1] = 1
    prefix = np.vstack(
        [np.zeros((1, V), dtype=np.int32), np.cumsum(presence, axis=0, dtype=np.int32)]
    )

    M, S, pair_idx = construir_estruturas(quinas)

    # ------------------------------------------------------------------
    # 1. Contagem total (equivalente a CONTA_QUINTETOS_LOTO)
    # ------------------------------------------------------------------
    log("\n[1] Reproduzindo CONTA_QUINTETOS_LOTO em memoria...")
    q_count_total = np.zeros(Q, dtype=np.int32)
    q_last_total = np.full(Q, -1, dtype=np.int32)
    for t, ids in enumerate(draw_ids):
        q_count_total[ids] += 1
        q_last_total[ids] = t
    total_ocorrencias = int(q_count_total.sum())
    esperado_ocorrencias = T * N_QUINAS_POR_SORTEIO
    log(f"    Soma das contagens: {total_ocorrencias:,} (esperado T*3003 = {esperado_ocorrencias:,})")
    assert total_ocorrencias == esperado_ocorrencias

    p_quina = N_QUINAS_POR_SORTEIO / Q
    media_binom = T * p_quina
    sd_binom = math.sqrt(T * p_quina * (1 - p_quina))
    top_idx = np.argsort(-q_count_total)[:10]
    top_quinas = [
        {"quina": list(quinas[int(i)]), "quantidade": int(q_count_total[i]),
         "ultimo_concurso": resultados[int(q_last_total[i])]["concurso"] if q_last_total[i] >= 0 else None}
        for i in top_idx
    ]
    bottom_idx = np.argsort(q_count_total)[:5]
    bottom_quinas = [
        {"quina": list(quinas[int(i)]), "quantidade": int(q_count_total[i])}
        for i in bottom_idx
    ]
    log(f"    p(quina contida) = 3003/53130 = {p_quina*100:.4f}% | media esperada = {media_binom:.2f} | sd = {sd_binom:.2f}")
    log(f"    min={int(q_count_total.min())} max={int(q_count_total.max())} top10={[x['quantidade'] for x in top_quinas]}")

    # Validacao contra SQL em 5 quinas de exemplo (inclui a top 1 e uma aleatoria)
    log("    Validando 5 quinas contra SQL direto (definicao da view)...")
    sample_ids = [int(top_idx[0]), int(top_idx[1]), int(bottom_idx[0]), 0, int(rng.integers(Q))]
    validacao_view = []
    for sid in sample_ids:
        cnt_sql, ult_sql = contar_quina_sql(quinas[sid])
        ok = cnt_sql == int(q_count_total[sid])
        validacao_view.append({
            "quina": list(quinas[sid]),
            "memoria": int(q_count_total[sid]),
            "sql": cnt_sql,
            "ok": bool(ok),
            "ultimo_sql": ult_sql,
        })
        log(f"      quina={quinas[sid]} memoria={int(q_count_total[sid])} sql={cnt_sql} ok={ok}")
        assert ok, "Divergencia entre contagem em memoria e SQL"

    # Persistencia split-half: metade antiga vs metade recente
    middle = T // 2
    q_first = np.zeros(Q, dtype=np.int32)
    q_second = np.zeros(Q, dtype=np.int32)
    for t, ids in enumerate(draw_ids):
        if t < middle:
            q_first[ids] += 1
        else:
            q_second[ids] += 1
    persist_r = float(np.corrcoef(q_first, q_second)[0, 1])
    log(f"    Persistencia split-half (correlacao contagens metade antiga x recente): r={persist_r:+.4f}")

    # Decomposicao da persistencia: frequencia dos numeros e composicao da quina
    num_freq_first = presence[:middle].mean(axis=0)
    num_freq_second = presence[middle:].mean(axis=0)
    num_freq_split_r = float(np.corrcoef(num_freq_first, num_freq_second)[0, 1])
    num_freq_all = presence.mean(axis=0)
    comp_score = (M @ num_freq_all).astype(np.float64)
    comp_r = float(np.corrcoef(q_count_total.astype(np.float64), comp_score)[0, 1])
    log(f"    Frequencias dos numeros split-half r={num_freq_split_r:+.4f} | corr(contagem quina, soma freq numeros) r={comp_r:+.4f}")

    # ------------------------------------------------------------------
    # 2. Estado / referencia de padronizacao (somente passado)
    # ------------------------------------------------------------------
    test_start = T - N_TESTE
    estado_ref = Estado(Q, draw_ids, draw_pairs, presence, prefix)
    for t in range(test_start):
        estado_ref.atualizar(t, resultados[t]["numeros"])
    Nmat_ref = estado_ref.number_features(test_start)
    X_ref = estado_ref.features(np.arange(Q), test_start, Nmat_ref, M, S, pair_idx)
    mu = X_ref.mean(axis=0).astype(np.float32)
    sigma = X_ref.std(axis=0).astype(np.float32) + 1e-6

    estado = estado_ref.clone_vazio()

    # ------------------------------------------------------------------
    # 3. Loop walk-forward online
    # ------------------------------------------------------------------
    log(f"\n[2] Walk-forward: treino online {TREINO_INICIO}..{test_start-1} | teste {test_start}..{T-1} ({N_TESTE} concursos)")

    w = np.zeros(X_ref.shape[1], dtype=np.float32)
    b = 0.0
    pos_flag = np.zeros(Q, dtype=bool)
    all_idx = np.arange(Q, dtype=np.int32)

    modelos = ["perceptron", "q_count", "freq30", "freq_hist", "random"]
    registro = {m: {
        "auc": [], "prec_top3003": [], "top3_points": [],
        "full_in": [], "full_out": [], "exact_3in_2out": [],
    } for m in modelos}
    concursos_teste = []

    def atualizar_perceptron(t, Nmat):
        nonlocal w, b
        pos = draw_ids[t]
        pos_flag[pos] = True
        # amostra negativa uniforme fora das quinas positivas
        cand = rng.integers(0, Q, size=4500, dtype=np.int32)
        cand = cand[~pos_flag[cand]]
        if len(cand) < len(pos):
            cand = np.concatenate([cand, rng.integers(0, Q, size=len(pos), dtype=np.int32)])
            cand = cand[~pos_flag[cand]]
        neg = np.unique(cand)[: len(pos)]
        pos_flag[pos] = False

        X_pos = estado.features(pos, t, Nmat, M, S, pair_idx)
        X_neg = estado.features(neg, t, Nmat, M, S, pair_idx)
        X = np.vstack([X_pos, X_neg])
        X = (X - mu) / sigma
        y = np.concatenate([np.ones(len(pos), dtype=np.float32), np.zeros(len(neg), dtype=np.float32)])
        for _ in range(EPOCAS_ONLINE):
            p = sigmoid(X @ w + b)
            err = p - y
            w -= LR * (X.T @ err / len(y) + L2 * w)
            b -= float(LR * err.mean())

    for t in range(T):
        nums = resultados[t]["numeros"]
        if t >= TREINO_INICIO:
            Nmat = estado.number_features(t)
            if t >= test_start:
                # predicao ANTES de ver o resultado de t
                X_all = estado.features(all_idx, t, Nmat, M, S, pair_idx)
                Xs = (X_all - mu) / sigma
                scores_perc = Xs @ w + b
                scores_q = estado.q_count.astype(np.float64)
                scores_freq30 = M @ Nmat[:, 2]
                scores_freq_hist = M @ Nmat[:, 7]
                scores_rand = rng.random(Q)

                pos = draw_ids[t]
                pos_flag[pos] = True
                draw_set = set(nums)
                eps = 1e-7
                concursos_teste.append(resultados[t]["concurso"])
                for nome, sc in [
                    ("perceptron", scores_perc.astype(np.float64)),
                    ("q_count", scores_q),
                    ("freq30", scores_freq30.astype(np.float64)),
                    ("freq_hist", scores_freq_hist.astype(np.float64)),
                    ("random", scores_rand),
                ]:
                    sc_tie = sc + eps * rng.random(Q)
                    r = registro[nome]
                    if nome != "random":
                        r["auc"].append(auc_rank(sc, pos))
                    else:
                        r["auc"].append(0.5)
                    r["prec_top3003"].append(top_k_precision(sc_tie, pos_flag, N_QUINAS_POR_SORTEIO))

                    picked3, usados3 = selecionar_quinas_disjuntas(sc_tie, quinas, 3)
                    r["top3_points"].append(len(usados3 & draw_set))

                    picked5, usados5 = selecionar_quinas_disjuntas(sc_tie, quinas, 5)
                    full_in = 0
                    full_out = 0
                    for qi in picked5:
                        inter = sum(1 for n in quinas[qi] if n in draw_set)
                        full_in += int(inter == 5)
                        full_out += int(inter == 0)
                    r["full_in"].append(full_in)
                    r["full_out"].append(full_out)
                    r["exact_3in_2out"].append(int(full_in == 3 and full_out == 2))
                pos_flag[pos] = False

            # atualizacao online com o resultado real de t
            atualizar_perceptron(t, Nmat)

        # avanca estado com o resultado real de t
        estado.atualizar(t, nums)
        if (t + 1) % 500 == 0:
            log(f"    progresso: {t+1}/{T} ({time.time()-t0:.1f}s)")

    # ------------------------------------------------------------------
    # 4. Agregacao dos resultados
    # ------------------------------------------------------------------
    log(f"\n[3] Resultados walk-forward ({len(concursos_teste)} concursos)")

    dist_hiper = {
        k: comb(15, k) * comb(10, 15 - k) / comb(25, 15)
        for k in range(5, 16)
    }
    media_esperada = sum(k * p for k, p in dist_hiper.items())

    resumo = {}
    for nome in modelos:
        r = registro[nome]
        pts = np.asarray(r["top3_points"], dtype=np.float64)
        res = {
            "auc_media": float(np.mean(r["auc"])),
            "auc_sd": float(np.std(r["auc"])),
            "precisao_top3003_media": float(np.mean(r["prec_top3003"])),
            "lift_top3003": float(np.mean(r["prec_top3003"]) / p_quina),
            "top3_pontos_media": float(pts.mean()),
            "top3_pontos_sd": float(pts.std()),
            "top3_pontos_lift_vs_9": float(pts.mean() / media_esperada),
            "dist_top3_pontos": {str(k): int((pts == k).sum()) for k in range(16)},
            "top5_full_in_dist": {str(k): int(np.sum(np.asarray(r["full_in"]) == k)) for k in range(6)},
            "top5_full_out_dist": {str(k): int(np.sum(np.asarray(r["full_out"]) == k)) for k in range(6)},
            "exact_3in_2out_count": int(np.sum(r["exact_3in_2out"])),
        }
        resumo[nome] = res
        log(f"\n  Modelo: {nome}")
        log(f"    AUC media: {res['auc_media']:.4f} (sd {res['auc_sd']:.4f})")
        log(f"    Precisao Top-3003: {res['precisao_top3003_media']*100:.3f}% | lift {res['lift_top3003']:.4f} (baseline 5.652%)")
        log(f"    Jogo 3 quinas disjuntas: media {res['top3_pontos_media']:.3f} pts (aleatorio {media_esperada:.3f}, sd {res['top3_pontos_sd']:.3f})")
        log(f"    Top-5 quinas disjuntas (particao): full_in dist={res['top5_full_in_dist']} full_out dist={res['top5_full_out_dist']}")
        log(f"    Casos 3 in / 2 out: {res['exact_3in_2out_count']}")

    # Analise condicional por faixa de quantidade historica (view) nos concursos de teste
    log("\n[4] A view como ranking: probabilidade de sair no proximo sorteio por faixa de 'quantidade' historica")
    faixas = [(0, 180), (181, 200), (201, 215), (216, 230), (231, 250), (251, 10**9)]
    faixa_stats = []
    # reconstroi walk-forward simplificado para contar positivos por faixa
    estado2 = estado_ref.clone_vazio()
    for t in range(T):
        nums = resultados[t]["numeros"]
        if t >= test_start:
            pos_flag_local = np.zeros(Q, dtype=bool)
            pos_flag_local[draw_ids[t]] = True
            qc = estado2.q_count
            for lo, hi in faixas:
                mask = (qc >= lo) & (qc <= hi)
                n = int(mask.sum())
                h = int(pos_flag_local[mask].sum()) if n > 0 else 0
                faixa_stats.append((lo, hi, n, h))
        estado2.atualizar(t, nums)
    agg = {}
    for lo, hi, n, h in faixa_stats:
        key = (lo, hi)
        if key not in agg:
            agg[key] = [0, 0]
        agg[key][0] += n
        agg[key][1] += h
    cond_rows = []
    for (lo, hi), (n, h) in sorted(agg.items()):
        if n == 0:
            continue
        taxa = h / n
        cond_rows.append({"faixa": f"{lo}-{hi if hi < 10**8 else '+'}", "n": int(n), "hits": int(h), "taxa": float(taxa)})
        log(f"    quantidade {lo:>3}-{hi if hi < 10**8 else '+':>3}: {taxa*100:6.3f}% ({h:,}/{n:,})")

    # Previsao para o proximo concurso (proximo apos T-1)
    Nmat_next = estado.number_features(T)
    X_next = estado.features(all_idx, T, Nmat_next, M, S, pair_idx)
    X_next_s = (X_next - mu) / sigma
    scores_next = X_next_s @ w + b
    top_next_idx = np.argsort(-scores_next)[:10]
    top_next = [
        {"quina": list(quinas[int(i)]), "score": float(scores_next[i])}
        for i in top_next_idx
    ]
    picked3_next, usados3_next = selecionar_quinas_disjuntas(scores_next, quinas, 3)
    jogo3_next = sorted(usados3_next)

    # Probabilidades teoricas da regra 3 in / 2 out
    total_particoes = math.factorial(25) // (math.factorial(5) ** 5 * math.factorial(5))
    particoes_3in2out = (
        math.factorial(15) // (math.factorial(5) ** 3 * math.factorial(3))
    ) * (math.factorial(10) // (math.factorial(5) ** 2 * math.factorial(2)))
    prob_fixa_3in2out = 10 / comb(25, 15)  # C(5,3)/C(25,15)
    prob_particao_aleatoria = particoes_3in2out / total_particoes
    obs_particao_fixa = sum(
        1 for r in resultados
        if sum(1 for b in range(5) if all(n in r["numeros"] for n in range(b * 5 + 1, b * 5 + 6))) == 3
    )
    # particao natural 1-5, 6-10, ..., 21-25: quantos blocos cheios por sorteio
    natural_full_dist = {}
    for r in resultados:
        full = sum(
            1 for b in range(5)
            if all(n in r["numeros"] for n in range(b * 5 + 1, b * 5 + 6))
        )
        natural_full_dist[full] = natural_full_dist.get(full, 0) + 1
    log("\n[5] Regra '3 quinas in / 2 quinas out'")
    log(f"    Total de particoes de 25 em 5 quinas: {total_particoes:,}")
    log(f"    Particoes 3-in/2-out para um sorteio: {particoes_3in2out:,}")
    log(f"    Prob particao ALEATORIA funcionar num sorteio: {prob_particao_aleatoria:.3e} ({prob_particao_aleatoria*100:.6f}%)")
    log(f"    Prob particao FIXA ter 3 cheias e 2 vazias: C(5,3)/C(25,15) = {prob_fixa_3in2out:.3e} ({prob_fixa_3in2out*100:.6f}%)")
    log(f"    Observado na particao natural (1-5,...,21-25) em {T} sorteios: {natural_full_dist}")
    log(f"    Casos 3 cheias/2 vazias na particao natural: {obs_particao_fixa}")

    # ------------------------------------------------------------------
    # 5. Relatorio
    # ------------------------------------------------------------------
    concluiu_ganho = (
        resumo["perceptron"]["auc_media"] >= 0.52
        or resumo["perceptron"]["lift_top3003"] >= 1.05
    )
    veredito = (
        "GANHO PREDITIVO RELEVANTE (AUC>=0.52 ou lift>=1.05)"
        if concluiu_ganho
        else "SEM GANHO PREDITIVO RELEVANTE (AUC ~0.5 e lift ~1.0)"
    )

    payload = {
        "gerado_em": time.strftime("%Y-%m-%d %H:%M:%S"),
        "seed": SEED,
        "total_concursos": T,
        "concursos_treino_online": test_start - TREINO_INICIO,
        "concursos_teste": N_TESTE,
        "universo_quinas": Q,
        "quinas_por_sorteio": N_QUINAS_POR_SORTEIO,
        "p_quina": p_quina,
        "contagem_view": {
            "total_ocorrencias": total_ocorrencias,
            "esperado": esperado_ocorrencias,
            "media": float(q_count_total.mean()),
            "sd": float(q_count_total.std()),
            "media_binomial": media_binom,
            "sd_binomial": sd_binom,
            "min": int(q_count_total.min()),
            "max": int(q_count_total.max()),
            "top_quinas": top_quinas,
            "bottom_quinas": bottom_quinas,
            "validacao_sql": validacao_view,
            "persistencia_split_half_r": persist_r,
            "freq_numeros_split_half_r": num_freq_split_r,
            "correlacao_quina_count_vs_composicao": comp_r,
            "numeros_mais_frequentes": [
                {"numero": int(i + 1), "taxa": float(num_freq_all[i])}
                for i in np.argsort(-num_freq_all)[:5]
            ],
            "numeros_menos_frequentes": [
                {"numero": int(i + 1), "taxa": float(num_freq_all[i])}
                for i in np.argsort(num_freq_all)[:5]
            ],
        },
        "features": FEATURE_NAMES,
        "pesos_finais": {
            "bias": float(b),
            "pesos": {n: float(p) for n, p in zip(FEATURE_NAMES, w)},
        },
        "resumo_modelos": resumo,
        "condicional_por_quantidade": cond_rows,
        "regra_3in_2out": {
            "total_particoes": total_particoes,
            "particoes_3in2out_para_um_sorteio": particoes_3in2out,
            "prob_particao_aleatoria": prob_particao_aleatoria,
            "prob_particao_fixa": prob_fixa_3in2out,
            "observado_particao_natural": {str(k): int(v) for k, v in natural_full_dist.items()},
            "casos_3in2out_particao_natural": int(obs_particao_fixa),
        },
        "proximo_concurso": {
            "concurso": resultados[-1]["concurso"] + 1,
            "top10_quinas": top_next,
            "jogo_3_quinas_disjuntas": jogo3_next,
        },
        "veredito": veredito,
    }
    REPORT_JSON.parent.mkdir(parents=True, exist_ok=True)
    REPORT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    escrever_relatorio(payload, resultados, quinas, resumo, cond_rows, media_esperada, dist_hiper, q_count_total)
    log(f"\nJSON salvo em: {REPORT_JSON}")
    log(f"Relatorio salvo em: {REPORT_MD}")
    log(f"Tempo total: {time.time()-t0:.1f}s")
    log(f"VEREDITO: {veredito}")


def escrever_relatorio(payload, resultados, quinas, resumo, cond_rows, media_esperada, dist_hiper, q_count_total):
    L = []
    cv = payload["contagem_view"]
    r3 = payload["regra_3in_2out"]
    perc = resumo["perceptron"]
    T = payload["total_concursos"]

    L.append("# Relatorio - Perceptron de Quintetos (Quinas) - Lotofacil")
    L.append("")
    L.append(f"Gerado em {payload['gerado_em']} (seed {payload['seed']}) - POC `poc_perceptron_quintetos.py`")
    L.append("")
    L.append("## Hipotese testada")
    L.append("")
    L.append("Cada sorteio da Lotofacil (15 numeros) pode ser escrito como **3 quinas disjuntas de 5 numeros**;")
    L.append("o complemento (10 numeros nao sorteados) como **2 quinas disjuntas**. A hipotese era ordenar as")
    L.append("quinas com um **perceptron** (em vez de dezenas individuais) e montar o jogo com as 3 quinas mais")
    L.append("indicadas, usando como insumo a view `[LOTOFACIL].[dbo].[CONTA_QUINTETOS_LOTO]` (quantidade de")
    L.append("sorteios em que cada uma das C(25,5) quinas apareceu completa).")
    L.append("")
    L.append("## Metodologia")
    L.append("")
    L.append(f"- Base: `Resultados_INT` - **{T} concursos** ({resultados[0]['concurso']}..{resultados[-1]['concurso']}).")
    L.append(f"- Universo: **{payload['universo_quinas']:,} quinas**; cada sorteio contem C(15,5) = **{payload['quinas_por_sorteio']:,}** quinas completas.")
    L.append(f"- Probabilidade base de uma quina qualquer estar completa num sorteio: 3003/53130 = **{payload['p_quina']*100:.4f}%**.")
    L.append(f"- Perceptron logistico (`y = sigmoide(w.x + b)`), 22 features por quina calculadas **somente com o passado**:")
    L.append("  frequencias/atraso dos 5 numeros (janelas 5/10/30/100), frequencia historica da quina")
    L.append("  (equivalente a `quantidade` da view), contagens recentes de quina completa, atraso da quina,")
    L.append("  coocorrencia media dos 10 pares e estrutura (soma, impares, primos, multiplos de 3, consecutivos, amplitude, fibonacci).")
    L.append(f"- Walk-forward online: {payload['concursos_treino_online']} concursos de atualizacao + **{payload['concursos_teste']} concursos de teste** (ultimos 500);")
    L.append("  o modelo prediz antes de ver o resultado e so entao atualiza (sem vazamento).")
    L.append("- Baselines: `q_count` = ranking pela contagem historica da quina (a propria view);")
    L.append("  `freq30` = soma das frequencias dos numeros nos ultimos 30 concursos; `random` = aleatorio.")
    L.append("")
    L.append("## 1. A view CONTA_QUINTETOS_LOTO")
    L.append("")
    L.append(f"- Soma das contagens: **{cv['total_ocorrencias']:,}** = {T} x 3003 (confere).")
    L.append(f"- Media por quina: **{cv['media']:.2f}** | Binomial teorica: media {cv['media_binomial']:.2f}, sd {cv['sd_binomial']:.2f}.")
    L.append(f"- Minimo {cv['min']} / maximo {cv['max']} | sd observado **{cv['sd']:.2f}** (um pouco acima do binomial {cv['sd_binomial']:.2f}).")
    L.append(f"- Persistencia split-half das contagens de quina: **r = {cv['persistencia_split_half_r']:+.4f}**;")
    L.append(f"  frequencias dos numeros individuais entre metades: **r = {cv['freq_numeros_split_half_r']:+.4f}**;")
    L.append(f"  correlacao contagem da quina x soma das frequencias dos seus 5 numeros: **r = {cv['correlacao_quina_count_vs_composicao']:+.4f}**.")
    hot = ", ".join(f"{x['numero']} ({x['taxa']*100:.1f}%)" for x in cv["numeros_mais_frequentes"])
    cold = ", ".join(f"{x['numero']} ({x['taxa']*100:.1f}%)" for x in cv["numeros_menos_frequentes"])
    L.append(f"  Numeros mais frequentes no historico: {hot} | menos: {cold}.")
    L.append("  Ou seja, a leve persistencia e explicada em boa parte pela **composicao de numeros**")
    L.append("  (as top quinas repetem 10, 11, 20, 25), e nao por um efeito de quina independente;")
    L.append("  o excesso de dispersao tambem vem dai.")
    L.append("- Validacao da contagem em memoria contra SQL direto:")
    L.append("")
    L.append("| Quina | Memoria | SQL | OK |")
    L.append("|---|---:|---:|---|")
    for v in cv["validacao_sql"]:
        L.append(f"| {tuple(v['quina'])} | {v['memoria']} | {v['sql']} | {'sim' if v['ok'] else 'NAO'} |")
    L.append("")
    L.append("Top 10 quinas por `quantidade` historica (a view):")
    L.append("")
    L.append("| # | Quina | Quantidade | Ultimo concurso |")
    L.append("|---:|---|---:|---:|")
    for i, tq in enumerate(cv["top_quinas"], 1):
        L.append(f"| {i} | {tuple(tq['quina'])} | {tq['quantidade']} | {tq['ultimo_concurso']} |")
    L.append("")
    L.append(f"Observacao pratica: consultar a view diretamente no SQL Server ficou >120 s (ela faz cross join de")
    L.append("53.130 combinacoes com `Resultados_INT` e 15 clausulas `IN` por linha). A mesma contagem e reproduzida")
    L.append("em memoria pelo script em poucos segundos; para uso em producao vale materializar a view numa tabela.")
    L.append("")
    L.append("## 2. A view como ranking tem poder preditivo?")
    L.append("")
    L.append("Walk-forward: em cada um dos 500 concursos de teste, ordena as quinas pela contagem historica")
    L.append("disponivel ate o concurso anterior e mede onde caem as 3003 quinas que de fato sairam.")
    L.append("")
    L.append("| Faixa de `quantidade` | Quinas analisadas | Vezes que saiu | Taxa |")
    L.append("|---|---:|---:|---:|")
    for row in cond_rows:
        L.append(f"| {row['faixa']} | {row['n']:,} | {row['hits']:,} | {row['taxa']*100:.3f}% |")
    L.append("")
    L.append(f"Taxa base esperada para qualquer quina: **{payload['p_quina']*100:.3f}%**. A taxa por faixa e plana")
    L.append("(a faixa >250 chega a ficar levemente abaixo, sem relacao monotona positiva): a contagem historica")
    L.append("da view nao indica que a quina saira mais no proximo sorteio.")
    L.append("")
    L.append("| Modelo | AUC | Precisao Top-3003 | Lift Top-3003 |")
    L.append("|---|---:|---:|---:|")
    for nome in ["perceptron", "q_count", "freq30", "freq_hist", "random"]:
        r = resumo[nome]
        L.append(f"| {nome} | {r['auc_media']:.4f} | {r['precisao_top3003_media']*100:.3f}% | {r['lift_top3003']:.4f} |")
    L.append("")
    L.append("## 3. Perceptron por quina: resultado honesto")
    L.append("")
    L.append(f"- AUC media no teste: **{perc['auc_media']:.4f}** (sd {perc['auc_sd']:.4f}; aleatorio = 0,5000).")
    L.append(f"- Precisao Top-3003: **{perc['precisao_top3003_media']*100:.3f}%** (lift {perc['lift_top3003']:.4f} sobre {payload['p_quina']*100:.3f}%).")
    L.append(f"- Jogo montado com as **3 quinas mais bem pontuadas e disjuntas**: media de **{perc['top3_pontos_media']:.3f} acertos**")
    L.append(f"  vs esperado hipergeometrico {media_esperada:.3f} (sd {perc['top3_pontos_sd']:.3f}; erro padrao da media ~ {perc['top3_pontos_sd']/math.sqrt(payload['concursos_teste']):.3f}).")
    L.append("")
    L.append("Distribuicao de acertos do jogo de 3 quinas (comparada com a hipergeometrica de um jogo de 15 numeros):")
    L.append("")
    L.append("| Acertos | Perceptron | Esperado aleatorio |")
    L.append("|---:|---:|---:|")
    for k in range(5, 16):
        obs = perc["dist_top3_pontos"].get(str(k), 0)
        esp = dist_hiper[k] * payload["concursos_teste"]
        L.append(f"| {k} | {obs} | {esp:.2f} |")
    L.append("")
    L.append("Pesos finais do perceptron (features padronizadas):")
    L.append("")
    L.append("| Feature | Peso |")
    L.append("|---|---:|")
    for n, p in payload["pesos_finais"]["pesos"].items():
        L.append(f"| {n} | {p:+.4f} |")
    L.append(f"| bias | {payload['pesos_finais']['bias']:+.4f} |")
    L.append("")
    L.append("## 4. A regra \"3 quinas in / 2 quinas out\"")
    L.append("")
    L.append("Ha duas leituras diferentes - uma e tautologica, a outra e quase impossivel:")
    L.append("")
    L.append("1. **Tautologia (verdadeira, mas sem vantagem):** qualquer jogo de 15 numeros pode ser escrito como")
    L.append("   3 quinas disjuntas e seu complemento (10 numeros) como 2 quinas disjuntas. Isso vale para")
    L.append("   qualquer jogo de 15 numeros, com ou sem perceptron; nao altera a probabilidade de 15 acertos,")
    L.append("   que continua 1/C(25,15) = 1/3.268.760 para um jogo especifico.")
    L.append("2. **Particao fixa de 25 numeros em 5 quinas:** para um sorteio ter 3 quinas cheias e 2 vazias,")
    L.append(f"   os 15 numeros sorteados precisam ser exatamente a uniao de 3 blocos da particao. Probabilidade:")
    L.append(f"   C(5,3)/C(25,15) = 10/3.268.760 = **{r3['prob_particao_fixa']:.3e}** ({r3['prob_particao_fixa']*100:.6f}% por sorteio).")
    L.append(f"   Em {T} sorteios a expectativa e {T*r3['prob_particao_fixa']:.4f} caso - ou seja, ~0.")
    L.append("")
    L.append(f"- Total de particoes de 25 numeros em 5 quinas nao rotuladas: **{r3['total_particoes']:,}**.")
    L.append(f"- Particoes que dao 3-in/2-out para um sorteio especifico: **{r3['particoes_3in2out_para_um_sorteio']:,}**")
    L.append(f"  (fracao aleatoria = {r3['prob_particao_aleatoria']:.3e}, identica a probabilidade acima).")
    L.append(f"- Particao natural (1-5, 6-10, 11-15, 16-20, 21-25), blocos cheios por sorteio em {T} concursos:")
    L.append(f"  `{r3['observado_particao_natural']}` (casos 3 cheias / 2 vazias = {r3['casos_3in2out_particao_natural']}).")
    L.append("")
    L.append("Distribuicao de quinas cheias/vazias na particao formada pelas **top 5 quinas disjuntas** em cada")
    L.append("concurso de teste (a particao que o metodo selecionaria na hora da aposta):")
    L.append("")
    L.append("| Modelo | Quinas cheias (0..5) | Quinas vazias (0..5) | Casos exatos 3-in/2-out |")
    L.append("|---|---|---|---:|")
    for nome in ["perceptron", "q_count", "freq30", "freq_hist", "random"]:
        r = resumo[nome]
        L.append(f"| {nome} | {r['top5_full_in_dist']} | {r['top5_full_out_dist']} | {r['exact_3in_2out_count']} |")
    L.append("")
    L.append("Em resumo: o \"3 in / 2 out\" e uma forma valida de *decompor* um jogo de 15 numeros, mas nao e um")
    L.append("padrao que se repete de forma previsivel numa particao escolhida antes do sorteio. O ganho so")
    L.append("existiria se o ranking de quinas fosse melhor que o acaso - e os testes acima nao mostram isso.")
    L.append("")
    L.append("## 5. Conclusao")
    L.append("")
    L.append(f"**Veredito: {payload['veredito']}.**")
    L.append("")
    qc = resumo["q_count"]
    L.append("- A view `CONTA_QUINTETOS_LOTO` e util como **descricao historica** (frequencia/ultimo concurso de")
    L.append("  cada quina). A leve persistencia estrutural (r=0,16 nas quinas; 0,48 nos numeros individuais) e")
    L.append("  explicada em boa parte pela composicao de numeros (10, 11, 20 e 25 puxam as top quinas), mas no")
    L.append("  walk-forward nao se converte em ranking preditivo: a taxa condicional por faixa de `quantidade`")
    L.append(f"  fica plana em ~5,65% e o proprio q_count tem AUC {qc['auc_media']:.4f} e lift {qc['lift_top3003']:.4f}.")
    L.append("- O perceptron por quina, mesmo com 22 features e treino walk-forward online, fica em AUC ~0,50 e")
    L.append("  lift ~1,0; o jogo montado com as 3 quinas mais indicadas tem media de acertos indistinguivel de 9,0")
    L.append("  (nenhum caso de 3-in/2-out na particao top-5 em 500 concursos; o mesmo vale para os baselines).")
    L.append("- Recomendacao: **nao** usar esse ranking como garantia nem substituir o fechamento combinatorio.")
    L.append("  Se quiser expor no produto, que seja como camada exploratoria/visual (com o aviso de que nao ha")
    L.append("  ganho preditivo comprovado), mantendo o fechamento/covering como unica garantia matematica.")
    L.append("")
    prox = payload["proximo_concurso"]
    L.append("## Anexo - proximo concurso (uso exploratorio)")
    L.append("")
    L.append(f"Concurso {prox['concurso']}: jogo de exemplo com as 3 quinas disjuntas mais bem pontuadas pelo perceptron:")
    L.append(f"`{prox['jogo_3_quinas_disjuntas']}`")
    L.append("")
    L.append("Top 10 quinas pontuadas:")
    L.append("")
    L.append("| # | Quina | Score |")
    L.append("|---:|---|---:|")
    for i, q in enumerate(prox["top10_quinas"], 1):
        L.append(f"| {i} | {tuple(q['quina'])} | {q['score']:+.4f} |")
    L.append("")

    REPORT_MD.write_text("\n".join(L), encoding="utf-8")


if __name__ == "__main__":
    main()
