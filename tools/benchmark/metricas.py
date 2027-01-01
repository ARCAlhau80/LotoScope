"""Métricas do benchmark: acertos, z, metades, Holm, nulo correlacionado."""
from __future__ import annotations

import math
import random
from itertools import combinations

import numpy as np

from .algoritmos import (
    ALGORITMOS,
    ALGORITMOS_MES,
    Algoritmo,
    AlgoritmoMes,
    Contexto,
)
from .config import LoteriaConfig


def p_normal_bicaudal(z: float) -> float:
    """p-valor bicaudal da normal padrão (erfc evita dependência do scipy)."""
    if not math.isfinite(z):
        return 1.0
    return float(math.erfc(abs(z) / math.sqrt(2.0)))


def ajustar_holm(pvals: list[float]) -> list[float]:
    """Correção de Holm-Bonferroni; devolve na mesma ordem de entrada."""
    n = len(pvals)
    if n == 0:
        return []
    ordem = sorted(range(n), key=lambda idx: pvals[idx])
    ajustados = [0.0] * n
    acumulado = 0.0
    for rank, idx in enumerate(ordem):
        valor = (n - rank) * pvals[idx]
        acumulado = max(acumulado, min(1.0, valor))
        ajustados[idx] = acumulado
    return ajustados


def _estatistica_z(
    valores: np.ndarray, esperado: float, fallback_se: float | None = None
) -> tuple[float, float, float]:
    """Retorna (média, erro padrão, z) usando variância empírica.

    Quando todos os concursos dão o mesmo número de acertos (dp = 0), usa o
    erro padrão teórico hipergeométrico como fallback — sem isso um acerto
    constante acima/depois do acaso ficaria com z = 0.
    """
    n = len(valores)
    if n == 0:
        return 0.0, 0.0, 0.0
    media = float(np.mean(valores))
    if n < 2:
        return media, 0.0, 0.0
    dp = float(np.std(valores, ddof=1))
    se = dp / math.sqrt(n)
    if se <= 1e-12:
        se = fallback_se or 0.0
    z = (media - esperado) / se if se > 1e-12 else 0.0
    return media, se, z


def _validar_jogo(jogo: list[int], cfg: LoteriaConfig, indice: int, alg_id: str) -> tuple[int, ...]:
    nums = tuple(sorted(int(x) for x in jogo))
    if len(nums) != cfg.m:
        raise ValueError(f"{alg_id} concurso idx {indice}: jogo com {len(nums)} dezenas (esperado {cfg.m})")
    if len(set(nums)) != len(nums):
        raise ValueError(f"{alg_id} concurso idx {indice}: dezenas duplicadas em {nums}")
    if nums[0] < cfg.numero_minimo or nums[-1] > cfg.numero_maximo:
        raise ValueError(f"{alg_id} concurso idx {indice}: dezena fora do intervalo em {nums}")
    return nums


def _prob_faixa(cfg: LoteriaConfig, minimo_acertos: int) -> float:
    v, m = cfg.v, cfg.m
    if minimo_acertos > m:
        return 0.0
    if minimo_acertos <= 0:
        return 1.0
    total = math.comb(v, m)
    prob = 0.0
    for h in range(minimo_acertos, m + 1):
        if m - h <= v - m and h <= m:
            prob += math.comb(m, h) * math.comb(v - m, m - h) / total
    return prob


def avaliar_algoritmo(
    ctx: Contexto,
    alg: Algoritmo,
    inicio: int,
    seed: int = 7,
) -> tuple[dict, dict]:
    cfg = ctx.cfg
    indices = list(range(inicio, ctx.n))
    pesos = np.zeros((len(indices), cfg.v + 1), dtype=np.float32)
    acertos = np.zeros(len(indices), dtype=float)
    faixas = {str(t): 0 for t in cfg.faixas_premiadas}
    jogos_por_concurso = 0

    for pos, i in enumerate(indices):
        rng = random.Random(seed * 1_000_003 + i * 97_409 + sum(ord(c) for c in alg.id))
        jogos = alg.fn(ctx, i, rng)
        if not jogos:
            raise ValueError(f"{alg.id} não retornou jogos no concurso idx {i}")
        jogos_validos = [_validar_jogo(j, cfg, i, alg.id) for j in jogos]
        jogos_por_concurso = len(jogos_validos)
        g = len(jogos_validos)
        for jogo in jogos_validos:
            for num in jogo:
                pesos[pos, num] += 1.0 / g
        sorteio = set(ctx.numeros[i])
        hits_por_jogo = [len(sorteio.intersection(j)) for j in jogos_validos]
        acertos[pos] = float(np.mean(hits_por_jogo))
        melhor = max(hits_por_jogo)
        for t in cfg.faixas_premiadas:
            if melhor >= t:
                faixas[str(t)] += 1

    esperado = cfg.esperado()
    n = len(indices)
    se_teorico = math.sqrt(cfg.variancia_um() / n) if n > 0 else 0.0
    media, se, z = _estatistica_z(acertos, esperado, se_teorico)
    p = p_normal_bicaudal(z)
    meio = n // 2
    se_meio = math.sqrt(cfg.variancia_um() / meio) if meio > 0 else 0.0
    se_resto = math.sqrt(cfg.variancia_um() / (n - meio)) if n - meio > 0 else 0.0
    m1, _, z1 = _estatistica_z(acertos[:meio], esperado, se_meio)
    m2, _, z2 = _estatistica_z(acertos[meio:], esperado, se_resto)

    faixas_esperadas = {str(t): round(_prob_faixa(cfg, t) * n, 1) for t in cfg.faixas_premiadas}
    resumo = {
        "id": alg.id,
        "nome": alg.nome,
        "familia": alg.familia,
        "descricao": alg.descricao,
        "observacao": alg.observacao,
        "usa_ordem_saida": alg.usa_ordem,
        "ordem_saida_disponivel": bool(ctx.tem_ordem(inicio)) if alg.usa_ordem else None,
        "jogos_por_concurso": jogos_por_concurso,
        "previstos": n,
        "acertos": round(media, 4),
        "acaso": round(esperado, 4),
        "diferenca": round(media - esperado, 4),
        "z": round(z, 3),
        "p": p,
        "metade1": {"acertos": round(m1, 4), "z": round(z1, 3)},
        "metade2": {"acertos": round(m2, 4), "z": round(z2, 3)},
        "faixas": faixas,
        "faixas_esperadas": faixas_esperadas,
    }
    interno = {"acertos": acertos, "pesos": pesos, "z": z, "se": se}
    return resumo, interno


def _correlacao_nula(
    cfg: LoteriaConfig,
    internos: list[dict],
    ids: list[str],
    z_observados: list[float],
) -> np.ndarray:
    """Matriz de correlação dos z sob o nulo (sorteios honestos).

    Para pesos w_a(x) (média dos jogos do algoritmo), a covariância dos
    acertos em um concurso é:
        p(1-p)/(v-1) * ( v * Σ_x w_a(x) w_b(x) - m² )
    com p = m/v. Sorteios independentes entre concursos.
    """
    v, m = cfg.v, cfg.m
    p = m / v
    qtd = len(ids)
    R = np.eye(qtd, dtype=float)
    n = len(internos[0]["acertos"]) if internos else 0
    if n == 0:
        return R
    for a in range(qtd):
        for b in range(a + 1, qtd):
            wa = internos[a]["pesos"]
            wb = internos[b]["pesos"]
            overlap_total = float(np.einsum("ij,ij->i", wa, wb).sum())
            cov_total = p * (1 - p) / (v - 1) * (v * overlap_total - n * m * m)
            cov_media = cov_total / (n * n)
            se_a = internos[a]["se"] or math.sqrt(cfg.variancia_um() / n)
            se_b = internos[b]["se"] or math.sqrt(cfg.variancia_um() / n)
            rho = cov_media / (se_a * se_b) if se_a > 1e-12 and se_b > 1e-12 else 0.0
            # usa a correlação teórica mesmo se o z observado divergir
            if not math.isfinite(rho):
                rho = 0.0
            rho = max(-0.999, min(0.999, rho))
            R[a, b] = R[b, a] = rho
    for a in range(qtd):
        R[a, a] = 1.0
    return R


def _psd_mais_proxima(R: np.ndarray) -> np.ndarray:
    R = np.asarray(R, dtype=float)
    R = (R + R.T) / 2.0
    vals, vecs = np.linalg.eigh(R)
    vals = np.clip(vals, 1e-6, None)
    R2 = (vecs * vals) @ vecs.T
    d = np.sqrt(np.diag(R2))
    d[d == 0] = 1.0
    return R2 / np.outer(d, d)


def simular_max_z(corr: np.ndarray, z_observados: list[float], simulacoes: int, seed: int) -> float:
    """P(sorteio honesto produzir z máximo >= observado) via normal multivariada."""
    if simulacoes <= 0 or not z_observados:
        return 1.0
    R = _psd_mais_proxima(corr)
    rng = np.random.default_rng(seed)
    amostras = rng.multivariate_normal(np.zeros(len(z_observados)), R, size=simulacoes)
    maximos = amostras.max(axis=1)
    obs = max(z_observados)
    return float((np.count_nonzero(maximos >= obs) + 1) / (simulacoes + 1))


def avaliar_loteria(
    cfg: LoteriaConfig,
    concursos,
    *,
    inicio: int | None = None,
    seed: int = 7,
    simulacoes: int = 2000,
) -> dict:
    """Roda o walk-forward completo para uma modalidade."""
    ctx = Contexto(cfg, list(concursos))
    if ctx.n < 3:
        raise ValueError("São necessários ao menos 3 concursos para o walk-forward.")
    inicio_efetivo = cfg.min_historicos if inicio is None else int(inicio)
    if inicio_efetivo < 1:
        inicio_efetivo = 1
    if inicio_efetivo >= ctx.n:
        raise ValueError(f"início {inicio_efetivo} >= total de concursos {ctx.n}")
    indices = list(range(inicio_efetivo, ctx.n))

    resumos: list[dict] = []
    internos: list[dict] = []
    ids: list[str] = []
    for alg in ALGORITMOS:
        resumo, interno = avaliar_algoritmo(ctx, alg, inicio_efetivo, seed)
        resumos.append(resumo)
        internos.append(interno)
        ids.append(alg.id)

    p_holm = ajustar_holm([r["p"] for r in resumos])
    for r, ph in zip(resumos, p_holm):
        r["p_holm"] = ph

    # persistência: topo da 1ª metade (metade dos algoritmos, até 10) repete na 2ª?
    top_n = min(10, max(2, len(resumos) // 2))
    top = sorted(resumos, key=lambda r: (-r["metade1"]["acertos"], -r["metade1"]["z"], r["id"]))[:top_n]
    acertos_metade2 = []
    for r in top:
        alg_idx = next(idx for idx, a in enumerate(ALGORITMOS) if a.id == r["id"])
        arr = internos[alg_idx]["acertos"]
        meio = len(arr) // 2
        acertos_metade2.append(arr[meio:])
    if acertos_metade2 and len(acertos_metade2[0]) > 1:
        combinado = np.mean(np.vstack(acertos_metade2), axis=0)
        media2, _, z2 = _estatistica_z(
            combinado, cfg.esperado(), math.sqrt(cfg.variancia_um() / len(combinado))
        )
        p2 = p_normal_bicaudal(z2)
    else:
        media2, z2, p2 = 0.0, 0.0, 1.0
    persistencia = {
        "top_n": top_n,
        "algoritmos_top": [r["id"] for r in top],
        "algoritmos_top10": [r["id"] for r in top],
        "acertos_metade2": round(media2, 4),
        "z": round(z2, 3),
        "p": p2,
    }

    # correlação nula entre os z dos algoritmos e p simulado do melhor
    z_obs = [r["z"] for r in resumos]
    corr = _correlacao_nula(cfg, internos, ids, z_obs)
    p_melhor_simulado = simular_max_z(corr, z_obs, simulacoes, seed + 17)
    melhor = max(resumos, key=lambda r: r["z"])  # melhor z positivo

    resumos.sort(key=lambda r: (-r["acertos"], -r["z"], r["id"]))

    resultado = {
        "id": cfg.id,
        "nome": cfg.nome,
        "total_numeros": cfg.v,
        "numeros_por_jogo": cfg.m,
        "numero_minimo": cfg.numero_minimo,
        "numero_maximo": cfg.numero_maximo,
        "min_historicos": inicio_efetivo,
        "concursos_previstos": len(indices),
        "primeiro_concurso_previsto": concursos[inicio_efetivo].concurso,
        "ultimo_concurso": concursos[-1].concurso,
        "acaso": round(cfg.esperado(), 4),
        "melhor_z": {"id": melhor["id"], "nome": melhor["nome"], "z": melhor["z"]},
        "p_melhor_simulado": round(p_melhor_simulado, 4),
        "algoritmos": resumos,
        "persistencia_top10": persistencia,
        "_interno": {
            "ids": ids,
            "corr": corr.tolist(),
            "z": {ids[k]: z_obs[k] for k in range(len(ids))},
        },
    }

    if cfg.id == "diadesorte" and any(c.mes_sorte is not None for c in concursos):
        resultado["mes_da_sorte"] = avaliar_mes_sorte(ctx, inicio_efetivo, seed)
    return resultado


def avaliar_mes_sorte(ctx: Contexto, inicio: int, seed: int = 7) -> dict:
    """Ranking dos métodos de Mês da Sorte (1 em 12; acaso = 8,33%)."""
    cfg = ctx.cfg
    indices = [i for i in range(inicio, ctx.n) if ctx.meses[i] is not None and 1 <= ctx.meses[i] <= 12]
    chance = 1.0 / 12.0
    saida: list[dict] = []
    for alg in ALGORITMOS_MES:
        acertos = np.zeros(len(indices), dtype=float)
        for pos, i in enumerate(indices):
            rng = random.Random(seed * 1_000_003 + i * 97_409 + sum(ord(c) for c in alg.id))
            pred = alg.fn(ctx, i, rng)
            acertos[pos] = 1.0 if pred == ctx.meses[i] else 0.0
        n = len(indices)
        media = float(np.mean(acertos)) if n else 0.0
        if n > 1:
            dp = float(np.std(acertos, ddof=1))
            se = dp / math.sqrt(n)
            z = (media - chance) / se if se > 1e-12 else 0.0
        else:
            z = 0.0
        p = p_normal_bicaudal(z)
        meio = n // 2
        tx1 = float(np.mean(acertos[:meio])) if meio else 0.0
        tx2 = float(np.mean(acertos[meio:])) if n - meio else 0.0
        saida.append(
            {
                "id": alg.id,
                "nome": alg.nome,
                "descricao": alg.descricao,
                "acertos": int(round(media * n)),
                "previstos": n,
                "taxa": round(media, 4),
                "acaso_taxa": round(chance, 4),
                "z": round(z, 3),
                "p": p,
                "metade1_taxa": round(tx1, 4),
                "metade2_taxa": round(tx2, 4),
            }
        )
    ph = ajustar_holm([r["p"] for r in saida])
    for r, valor in zip(saida, ph):
        r["p_holm"] = valor
    saida.sort(key=lambda r: (-r["taxa"], -r["z"], r["id"]))
    return {
        "total_previstos": len(indices),
        "acaso_taxa": round(chance, 4),
        "algoritmos": saida,
    }


def avaliar_regularidade(
    resultados: dict[str, dict],
    *,
    simulacoes: int = 2000,
    seed: int = 7,
) -> dict:
    """Soma de z nas 3 modalidades para algoritmos em comum + p simulado."""
    loterias = [lid for lid in ("megasena", "lotofacil", "diadesorte") if lid in resultados]
    if not loterias:
        return {"algoritmos_comuns": [], "ranking": [], "p_melhor_simulado": 1.0}
    ids_comuns = None
    for lid in loterias:
        ids = set(resultados[lid]["_interno"]["ids"])
        ids_comuns = ids if ids_comuns is None else (ids_comuns & ids)
    ids_comuns = sorted(ids_comuns or [])
    if not ids_comuns:
        return {"algoritmos_comuns": [], "ranking": [], "p_melhor_simulado": 1.0}

    dim = len(ids_comuns)
    num_lot = len(loterias)
    R = np.zeros((num_lot * dim, num_lot * dim), dtype=float)
    for l_idx, lid in enumerate(loterias):
        interno = resultados[lid]["_interno"]
        orig_ids = interno["ids"]
        corr_orig = np.array(interno["corr"], dtype=float)
        pos_orig = {aid: k for k, aid in enumerate(orig_ids)}
        sel = [pos_orig[aid] for aid in ids_comuns]
        bloco = corr_orig[np.ix_(sel, sel)]
        R[l_idx * dim : (l_idx + 1) * dim, l_idx * dim : (l_idx + 1) * dim] = bloco

    z_por_lot = np.zeros((num_lot, dim), dtype=float)
    for l_idx, lid in enumerate(loterias):
        zmap = resultados[lid]["_interno"]["z"]
        for a_idx, aid in enumerate(ids_comuns):
            z_por_lot[l_idx, a_idx] = zmap[aid]
    obs_por_algo = z_por_lot.sum(axis=0) / math.sqrt(num_lot)
    max_obs = float(obs_por_algo.max())

    rng = np.random.default_rng(seed + 31)
    R_psd = _psd_mais_proxima(R)
    amostras = rng.multivariate_normal(np.zeros(num_lot * dim), R_psd, size=max(1, simulacoes))
    amostras = amostras.reshape(simulacoes, num_lot, dim)
    soma_sim = amostras.sum(axis=1) / math.sqrt(num_lot)
    max_sim = soma_sim.max(axis=1)
    p_melhor = float((np.count_nonzero(max_sim >= max_obs) + 1) / (simulacoes + 1))

    # nomes e famílias vindos de qualquer loteria
    meta: dict[str, dict] = {}
    for lid in loterias:
        for alg in resultados[lid]["algoritmos"]:
            meta.setdefault(alg["id"], alg)

    ranking = []
    for a_idx, aid in enumerate(ids_comuns):
        zs = {lid: round(float(z_por_lot[l_idx, a_idx]), 3) for l_idx, lid in enumerate(loterias)}
        ranking.append(
            {
                "id": aid,
                "nome": meta[aid]["nome"],
                "familia": meta[aid]["familia"],
                "descricao": meta[aid]["descricao"],
                "z_somado": round(float(obs_por_algo[a_idx]), 3),
                "z_por_loteria": zs,
            }
        )
    ranking.sort(key=lambda r: (-r["z_somado"], r["id"]))
    return {
        "loterias": loterias,
        "algoritmos_comuns": ids_comuns,
        "ranking": ranking,
        "melhor_id": ranking[0]["id"] if ranking else None,
        "melhor_z_somado": ranking[0]["z_somado"] if ranking else 0.0,
        "p_melhor_simulado": round(p_melhor, 4),
    }
