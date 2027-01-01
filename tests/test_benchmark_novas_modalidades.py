"""Testes da expansão do benchmark para as demais modalidades."""
from __future__ import annotations

import math
import random

import pytest

from tools.benchmark.config import LOTERIAS, obter_config
from tools.benchmark.dados import Concurso, concurso_de_dict, deduplicar_por_concurso
from tools.benchmark.metricas import avaliar_loteria
from tools.benchmark.posicional import avaliar_supersete
from tools.benchmark.backfill_ordem_sorteio import extrair_ordem_api


def test_configs_das_novas_modalidades_existem():
    for lid, (v, m) in {
        "quina": (80, 5),
        "lotomania": (100, 20),
        "duplasena": (50, 6),
        "timemania": (80, 7),
        "maismilionaria": (50, 6),
        "supersete": (10, 7),
    }.items():
        cfg = obter_config(lid)
        assert cfg.v == v and cfg.m == m
        assert len(cfg.colunas) == m
    assert obter_config("lotomania").numero_minimo == 0
    assert obter_config("supersete").posicional is True
    assert obter_config("quina").posicional is False
    # preserva as 3 modalidades originais
    assert {"megasena", "lotofacil", "diadesorte"} <= set(LOTERIAS)


def test_deduplicar_dupla_sena_e_ordem_posicional():
    c1 = Concurso(1, (3, 1, 2))
    c1b = Concurso(1, (3, 1, 2))
    c2 = Concurso(2, (4, 5, 6))
    assert [c.concurso for c in deduplicar_por_concurso([c1, c1b, c2])] == [1, 2]

    cfg_pos = obter_config("supersete")
    c = concurso_de_dict({"concurso": 1, "mes_sorte": None, "N1": 2, "N2": 9, "N3": 9, "N4": 8, "N5": 7, "N6": 7, "N7": 6}, cfg_pos)
    assert c.numeros == (2, 9, 9, 8, 7, 7, 6)  # não ordena: colunas importam

    cfg = obter_config("lotomania")
    c2 = concurso_de_dict({"concurso": 1, "N1": 20, "N2": 0, "N3": 99}, cfg)
    assert c2.numeros == (0, 20, 99)


def test_avaliar_supersete_walk_forward_e_sinal_deterministico():
    cfg = obter_config("supersete")
    fixos = (1, 2, 3, 4, 5, 6, 7)
    concursos = [Concurso(concurso=i, numeros=fixos) for i in range(1, 26)]
    res = avaliar_supersete(cfg, concursos, inicio=5, seed=7, simulacoes=30)
    assert res["tipo"] == "posicional"
    assert res["acaso"] == pytest.approx(0.7)
    assert res["concursos_previstos"] == 20
    por_id = {a["id"]: a for a in res["algoritmos"]}
    assert por_id["quentes_tudo"]["acertos"] == pytest.approx(7.0)
    assert por_id["quentes_tudo"]["z"] > 5
    assert por_id["quentes_tudo"]["p_holm"] < 0.05
    assert res["melhor_z"]["id"] in ("quentes_tudo", "quentes_50", "repetir_ultimo")
    assert 0 <= res["p_melhor_simulado"] <= 1
    for a in res["algoritmos"]:
        assert 0 <= a["p_holm"] <= 1
        assert a["previstos"] == 20


def test_avaliar_loteria_lotomania_inclui_zero_e_nota_de_pares():
    cfg = obter_config("lotomania")
    rng = random.Random(42)
    concursos = [
        Concurso(concurso=c, numeros=tuple(sorted(rng.sample(range(0, 100), 20))))
        for c in range(1, 41)
    ]
    res = avaliar_loteria(cfg, concursos, inicio=20, seed=7, simulacoes=20)
    assert res["acaso"] == pytest.approx(4.0)
    assert res["concursos_previstos"] == 20
    por_id = {a["id"]: a for a in res["algoritmos"]}
    assert por_id["nota_de_pares"]["jogos_por_concurso"] >= 1
    assert por_id["nota_de_pares"]["acertos"] >= 0
    for a in res["algoritmos"]:
        assert math.isfinite(a["z"])


def test_extrair_ordem_api_aceita_dezenas_extras_de_trevos_e_segundo_sorteio():
    assert extrair_ordem_api([35, 38, 48, 13, 32, 36, 25, 21, 28, 18, 39, 44], 6) == [35, 38, 48, 13, 32, 36]
    assert extrair_ordem_api([26, 38, 37, 3, 43, 13, 5, 1], 6) == [26, 38, 37, 3, 43, 13]
    assert extrair_ordem_api([3, 1, 2], 3) == [3, 1, 2]
    assert extrair_ordem_api([1, 1, 2], 3) is None
    assert extrair_ordem_api([1, 2], 3) is None
    assert extrair_ordem_api(["x", "y", "z"], 3) is None
    assert extrair_ordem_api(list(range(20)), 6) is None
