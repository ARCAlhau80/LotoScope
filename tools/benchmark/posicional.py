"""Avaliador walk-forward para loterias posicionais (Super Sete).

Super Sete sorteia 1 dígito (0-9) por coluna, em 7 colunas independentes.
O acaso acerta 0,7 dígitos por jogo (7 × 1/10), diferente do modelo
hipergeométrico de dezenas. As métricas (z, metades, Holm, nulo simulado)
seguem o mesmo protocolo do harness de dezenas.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Callable

import numpy as np

from .config import LoteriaConfig
from .dados import Concurso
from .metricas import (
    _estatistica_z,
    _psd_mais_proxima,
    ajustar_holm,
    p_normal_bicaudal,
    simular_max_z,
)


@dataclass(frozen=True)
class AlgoritmoPosicional:
    id: str
    nome: str
    familia: str
    descricao: str
    fn: Callable[[list[tuple[int, ...]], int, random.Random], tuple[int, ...]]


def _mais_frequente_por_coluna(draws, i: int, janela: int | None, cols: int) -> tuple[int, ...]:
    inicio = 0 if janela is None else max(0, i - janela)
    out = []
    for col in range(cols):
        cont = [0] * 10
        for t in range(inicio, i):
            d = draws[t][col]
            if 0 <= d <= 9:
                cont[d] += 1
        melhor = max(range(10), key=lambda d: (cont[d], -d))
        out.append(melhor)
    return tuple(out)


def _acaso(draws, i: int, rng: random.Random) -> tuple[int, ...]:
    cols = len(draws[0]) if draws else 7
    return tuple(rng.randint(0, 9) for _ in range(cols))


def _quentes_tudo(draws, i: int, rng: random.Random) -> tuple[int, ...]:
    cols = len(draws[0]) if draws else 7
    if i == 0:
        return _acaso(draws, i, rng)
    return _mais_frequente_por_coluna(draws, i, None, cols)


def _quentes_50(draws, i: int, rng: random.Random) -> tuple[int, ...]:
    cols = len(draws[0]) if draws else 7
    if i == 0:
        return _acaso(draws, i, rng)
    return _mais_frequente_por_coluna(draws, i, min(50, i), cols)


def _atrasadas(draws, i: int, rng: random.Random) -> tuple[int, ...]:
    cols = len(draws[0]) if draws else 7
    if i == 0:
        return _acaso(draws, i, rng)
    out = []
    for col in range(cols):
        ultimo = [-1] * 10
        for t in range(i):
            ultimo[draws[t][col]] = t
        atraso = [(i - 1 - ultimo[d]) if ultimo[d] >= 0 else i for d in range(10)]
        melhor = max(range(10), key=lambda d: (atraso[d], -d))
        out.append(melhor)
    return tuple(out)


def _repetir_ultimo(draws, i: int, rng: random.Random) -> tuple[int, ...]:
    if i == 0:
        return _acaso(draws, i, rng)
    return tuple(draws[i - 1])


ALGORITMOS_POSICIONAIS: list[AlgoritmoPosicional] = [
    AlgoritmoPosicional("acaso", "Acaso (referência)", "Acaso (referência)",
                        "Dígito uniforme 0-9 em cada coluna (acaso = 0,7 acertos)", _acaso),
    AlgoritmoPosicional("quentes_tudo", "Quentes de todo o histórico", "Frequência",
                        "Dígito mais frequente em cada coluna em todo o histórico", _quentes_tudo),
    AlgoritmoPosicional("quentes_50", "Quentes dos últimos 50", "Frequência",
                        "Dígito mais frequente em cada coluna nos últimos 50 concursos", _quentes_50),
    AlgoritmoPosicional("atrasadas", "Atrasadas por coluna", "Atraso",
                        "Dígito há mais tempo sem sair em cada coluna", _atrasadas),
    AlgoritmoPosicional("repetir_ultimo", "Repetir o último jogo", "Ligação com os anteriores",
                        "Repete os 7 dígitos do último concurso", _repetir_ultimo),
]


def _prob_faixa_posicional(minimo_acertos: int, cols: int = 7) -> float:
    total = 0.0
    for h in range(max(0, minimo_acertos), cols + 1):
        total += math.comb(cols, h) * (0.1 ** h) * (0.9 ** (cols - h))
    return total


def avaliar_supersete(
    cfg: LoteriaConfig,
    concursos: list[Concurso],
    *,
    inicio: int | None = None,
    seed: int = 7,
    simulacoes: int = 2000,
) -> dict:
    if len(concursos) < 3:
        raise ValueError("São necessários ao menos 3 concursos para o walk-forward.")
    inicio_efetivo = cfg.min_historicos if inicio is None else int(inicio)
    if inicio_efetivo < 1:
        inicio_efetivo = 1
    if inicio_efetivo >= len(concursos):
        raise ValueError(f"início {inicio_efetivo} >= total de concursos {len(concursos)}")
    draws = [tuple(int(x) for x in c.numeros) for c in concursos]
    cols = len(draws[0])
    indices = list(range(inicio_efetivo, len(concursos)))
    n = len(indices)
    esperado = cols * 0.1
    var_um = cols * 0.1 * 0.9
    se_teorico = math.sqrt(var_um / n)

    resumos: list[dict] = []
    internos: list[dict] = []
    ids: list[str] = []
    for alg in ALGORITMOS_POSICIONAIS:
        acertos = np.zeros(n, dtype=float)
        picks = np.zeros((n, cols), dtype=np.int8)
        faixas = {str(t): 0 for t in cfg.faixas_premiadas}
        for pos, i in enumerate(indices):
            rng = random.Random(seed * 1_000_003 + i * 97_409 + sum(ord(c) for c in alg.id))
            pred = alg.fn(draws, i, rng)
            pred = tuple(int(x) for x in pred)
            if len(pred) != cols or any(x < 0 or x > 9 for x in pred):
                raise ValueError(f"{alg.id} previsão inválida no concurso idx {i}: {pred}")
            picks[pos] = pred
            hits = sum(1 for c in range(cols) if pred[c] == draws[i][c])
            acertos[pos] = float(hits)
            for t in cfg.faixas_premiadas:
                if hits >= t:
                    faixas[str(t)] += 1
        media, se, z = _estatistica_z(acertos, esperado, se_teorico)
        p = p_normal_bicaudal(z)
        meio = n // 2
        se_meio = math.sqrt(var_um / meio) if meio > 0 else 0.0
        se_resto = math.sqrt(var_um / (n - meio)) if n - meio > 0 else 0.0
        m1, _, z1 = _estatistica_z(acertos[:meio], esperado, se_meio)
        m2, _, z2 = _estatistica_z(acertos[meio:], esperado, se_resto)
        resumos.append({
            "id": alg.id,
            "nome": alg.nome,
            "familia": alg.familia,
            "descricao": alg.descricao,
            "observacao": "",
            "usa_ordem_saida": False,
            "ordem_saida_disponivel": None,
            "jogos_por_concurso": 1,
            "previstos": n,
            "acertos": round(media, 4),
            "acaso": round(esperado, 4),
            "diferenca": round(media - esperado, 4),
            "z": round(z, 3),
            "p": p,
            "metade1": {"acertos": round(m1, 4), "z": round(z1, 3)},
            "metade2": {"acertos": round(m2, 4), "z": round(z2, 3)},
            "faixas": faixas,
            "faixas_esperadas": {
                str(t): round(_prob_faixa_posicional(t, cols) * n, 1) for t in cfg.faixas_premiadas
            },
        })
        internos.append({"acertos": acertos, "picks": picks})
        ids.append(alg.id)

    ph = ajustar_holm([r["p"] for r in resumos])
    for r, valor in zip(resumos, ph):
        r["p_holm"] = valor

    # persistência: topo da 1ª metade repete na 2ª?
    top_n = min(10, max(2, len(resumos) // 2))
    top = sorted(resumos, key=lambda r: (-r["metade1"]["acertos"], -r["metade1"]["z"], r["id"]))[:top_n]
    segundos = []
    for r in top:
        idx = ids.index(r["id"])
        arr = internos[idx]["acertos"]
        segundos.append(arr[len(arr) // 2:])
    if segundos and len(segundos[0]) > 1:
        combinado = np.mean(np.vstack(segundos), axis=0)
        media2, _, z2 = _estatistica_z(combinado, esperado, se_teorico)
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

    # covariância nula entre algoritmos: por coluna, P(ambos acertam)=0.1 se
    # mesmo dígito, senão 0; covariância = 0.09 ou -0.01 por coluna.
    R = np.eye(len(resumos), dtype=float)
    se_alg = []
    for interno in internos:
        dp = float(np.std(interno["acertos"], ddof=1)) if n > 1 else 0.0
        se_alg.append(dp / math.sqrt(n) if dp > 0 else se_teorico)
    for a in range(len(resumos)):
        pa = internos[a]["picks"]
        for b in range(a + 1, len(resumos)):
            pb = internos[b]["picks"]
            iguais = (pa == pb).sum(axis=1)
            cov_por_concurso = iguais * 0.09 + (cols - iguais) * (-0.01)
            cov_media = float(cov_por_concurso.sum()) / (n * n)
            rho = cov_media / (se_alg[a] * se_alg[b]) if se_alg[a] > 0 and se_alg[b] > 0 else 0.0
            rho = max(-0.999, min(0.999, rho)) if math.isfinite(rho) else 0.0
            R[a, b] = R[b, a] = rho

    z_obs = [r["z"] for r in resumos]
    p_melhor = simular_max_z(R, z_obs, simulacoes, seed + 17)
    melhor = max(resumos, key=lambda r: r["z"])
    resumos.sort(key=lambda r: (-r["acertos"], -r["z"], r["id"]))

    return {
        "id": cfg.id,
        "nome": cfg.nome,
        "tipo": "posicional",
        "total_numeros": cfg.v,
        "numeros_por_jogo": cfg.m,
        "numero_minimo": cfg.numero_minimo,
        "numero_maximo": cfg.numero_maximo,
        "min_historicos": inicio_efetivo,
        "concursos_previstos": n,
        "primeiro_concurso_previsto": concursos[inicio_efetivo].concurso,
        "ultimo_concurso": concursos[-1].concurso,
        "acaso": round(esperado, 4),
        "melhor_z": {"id": melhor["id"], "nome": melhor["nome"], "z": melhor["z"]},
        "p_melhor_simulado": round(p_melhor, 4),
        "algoritmos": resumos,
        "persistencia_top10": persistencia,
        "_interno": {"ids": ids, "corr": R.tolist(), "z": {ids[k]: z_obs[k] for k in range(len(ids))}},
    }
