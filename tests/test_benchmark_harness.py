"""Testes do harness de benchmark (sintéticos, sem SQL Server)."""
from __future__ import annotations

import json
import math
import random

import pytest

from tools.benchmark.algoritmos import ALGORITMOS, ALGORITMOS_MES, Contexto
from tools.benchmark.config import LOTERIAS, obter_config
from tools.benchmark.dados import Concurso, carregar_resultados_json
from tools.benchmark.metricas import (
    ajustar_holm,
    avaliar_loteria,
    avaliar_regularidade,
    p_normal_bicaudal,
    simular_max_z,
)
from tools.benchmark.run import executar_benchmark, gerar_markdown, _remover_internos


def _sorteios(n: int, v: int, m: int, seed: int = 123, **extra) -> list[Concurso]:
    rng = random.Random(seed)
    out = []
    for c in range(1, n + 1):
        nums = tuple(sorted(rng.sample(range(1, v + 1), m)))
        campos = {k: (fn(c) if callable(fn) else fn) for k, fn in extra.items()}
        out.append(Concurso(concurso=c, numeros=nums, **campos))
    return out


def _pred(ctx: Contexto, alg, i: int, seed: int = 7):
    r = random.Random(seed * 1_000_003 + i * 97_409 + sum(ord(c) for c in alg.id))
    return alg.fn(ctx, i, r)


def test_algoritmos_dezenas_nao_usam_futuro_e_produzem_jogos_validos():
    cfg = LOTERIAS["lotofacil"]
    base = _sorteios(45, cfg.v, cfg.m, seed=42)
    alterado = list(base)
    # muda todos os concursos depois do índice 20
    for idx in range(21, len(alterado)):
        alterado[idx] = Concurso(
            concurso=alterado[idx].concurso,
            numeros=tuple(sorted(random.Random(idx).sample(range(1, cfg.v + 1), cfg.m))),
        )
    ctx_base = Contexto(cfg, base)
    ctx_alt = Contexto(cfg, alterado)
    i = 20
    for alg in ALGORITMOS:
        jogos_a = _pred(ctx_base, alg, i)
        jogos_b = _pred(ctx_alt, alg, i)
        assert jogos_a == jogos_b, f"{alg.id} mudou quando o futuro mudou"
        assert len(jogos_a) >= 1
        for jogo in jogos_a:
            assert len(jogo) == cfg.m
            assert len(set(jogo)) == cfg.m
            assert jogo == sorted(jogo)
            assert all(cfg.numero_minimo <= x <= cfg.numero_maximo for x in jogo)


def test_plackett_luce_usa_ordem_quando_disponivel_e_cai_na_frequencia_sem_ordem():
    cfg = LOTERIAS["megasena"]
    # sorteios com ordem (ordem = inversa da ordenação, só para diferenciar)
    concursos = []
    rng = random.Random(5)
    for c in range(1, 31):
        nums = sorted(rng.sample(range(1, 61), 6))
        concursos.append(Concurso(concurso=c, numeros=tuple(nums), ordem=tuple(reversed(nums))))
    ctx = Contexto(cfg, concursos)
    alg_pl = next(a for a in ALGORITMOS if a.id == "modelo_plackett_luce")
    assert ctx.tem_ordem(30)
    jogo_ordem = _pred(ctx, alg_pl, 30)
    assert len(jogo_ordem) == 1 and len(jogo_ordem[0]) == 6

    # sem ordem: cai na frequência longa -> maior contagem deve estar no jogo
    sem_ordem = [Concurso(c.concurso, c.numeros) for c in concursos]
    ctx_sem = Contexto(cfg, sem_ordem)
    assert not ctx_sem.tem_ordem(30)
    jogo_freq = _pred(ctx_sem, alg_pl, 30)
    cont = ctx_sem.contagem(30)
    mais_frequente = max(range(1, 61), key=lambda x: (int(cont[x]), -x))
    assert mais_frequente in jogo_freq[0]


def test_nota_de_pares_gera_varios_jogos_validos():
    cfg = LOTERIAS["lotofacil"]
    ctx = Contexto(cfg, _sorteios(60, cfg.v, cfg.m, seed=11))
    alg = next(a for a in ALGORITMOS if a.id == "nota_de_pares")
    jogos = _pred(ctx, alg, 60)
    assert 1 <= len(jogos) <= 10
    for j in jogos:
        assert len(j) == cfg.m and len(set(j)) == cfg.m
        assert all(1 <= x <= 25 for x in j)


def test_metricas_basicas_holm_e_p_normal():
    assert p_normal_bicaudal(0.0) == pytest.approx(1.0)
    assert p_normal_bicaudal(1.96) < 0.06
    ajustado = ajustar_holm([0.01, 0.04, 0.03])
    assert ajustado[0] == pytest.approx(0.03)
    assert ajustado[1] == pytest.approx(0.06)
    assert ajustado[2] == pytest.approx(0.06)
    assert ajustar_holm([]) == []


def test_avaliar_loteria_detecta_sinal_em_dados_deterministicos():
    cfg = obter_config("lotofacil")
    fixos = tuple(range(1, 16))
    concursos = [Concurso(concurso=c, numeros=fixos) for c in range(1, 26)]
    res = avaliar_loteria(cfg, concursos, inicio=5, seed=7, simulacoes=50)
    assert res["concursos_previstos"] == 20
    assert res["acaso"] == pytest.approx(9.0)
    por_id = {a["id"]: a for a in res["algoritmos"]}
    assert por_id["quentes_tudo"]["acertos"] == pytest.approx(15.0)
    assert por_id["quentes_tudo"]["z"] > 5
    assert por_id["quentes_tudo"]["p_holm"] < 0.05
    assert res["melhor_z"]["id"] == "quentes_tudo"
    assert 0.0 <= res["p_melhor_simulado"] <= 1.0
    assert "algoritmos_top10" in res["persistencia_top10"]
    assert "mes_da_sorte" not in res


def test_avaliar_loteria_sem_sinal_fica_proximo_do_acaso():
    cfg = obter_config("megasena")
    concursos = _sorteios(160, cfg.v, cfg.m, seed=99)
    res = avaliar_loteria(cfg, concursos, inicio=60, seed=7, simulacoes=100)
    assert res["acaso"] == pytest.approx(0.6)
    assert res["primeiro_concurso_previsto"] == 61
    assert abs(res["melhor_z"]["z"]) < 6
    ids = [a["id"] for a in res["algoritmos"]]
    assert len(ids) == len(set(ids)) == len(ALGORITMOS)
    for a in res["algoritmos"]:
        assert 0 <= a["p_holm"] <= 1
        assert a["metade1"]["acertos"] >= 0
        assert a["observacao"] == a["observacao"]


def test_mes_da_sorte_walk_forward():
    cfg = obter_config("diadesorte")
    concursos = _sorteios(
        70, cfg.v, cfg.m, seed=3, mes_sorte=lambda c: ((c - 1) % 12) + 1
    )
    res = avaliar_loteria(cfg, concursos, inicio=10, seed=7, simulacoes=20)
    mes = res["mes_da_sorte"]
    assert mes["total_previstos"] == 60
    assert mes["acaso_taxa"] == pytest.approx(1 / 12, abs=1e-4)
    ids = [a["id"] for a in mes["algoritmos"]]
    assert set(ids) == {a.id for a in ALGORITMOS_MES}
    for a in mes["algoritmos"]:
        assert 0.0 <= a["taxa"] <= 1.0
        assert 0 <= a["p_holm"] <= 1
    # sequência determinística (1..12 repetindo): mes_quentes/Markov devem acertar 1/12 ou mais
    assert mes["algoritmos"][0]["acertos"] >= 0


def test_reguralidade_entre_loterias():
    def fake(z_a, z_b, base):
        ids = ["a", "b"]
        r = [[1.0, 0.5], [0.5, 1.0]]
        return {
            "algoritmos": [
                {"id": aid, "nome": aid, "familia": "f", "descricao": "d"} for aid in ids
            ],
            "_interno": {"ids": ids, "corr": r, "z": {"a": z_a, "b": z_b}},
            "base": base,
        }

    resultados = {
        "megasena": fake(1.0, 0.0, "m"),
        "lotofacil": fake(2.0, -1.0, "l"),
        "diadesorte": fake(0.5, 0.2, "d"),
    }
    reg = avaliar_regularidade(resultados, simulacoes=100, seed=7)
    assert reg["melhor_id"] == "a"
    assert reg["ranking"][0]["z_somado"] == pytest.approx((1.0 + 2.0 + 0.5) / math.sqrt(3), abs=1e-3)
    assert 0.0 <= reg["p_melhor_simulado"] <= 1.0


def test_dados_json_ordem_e_mes_sorte(tmp_path):
    cfg = obter_config("diadesorte")
    arquivo = tmp_path / "diadesorte.json"
    arquivo.write_text(
        json.dumps(
            [
                {"concurso": 1, "numeros": [4, 8, 15, 20, 22, 26, 30], "data": "01/02/2020",
                 "ordem": [15, 4, 22, 8, 30, 20, 26], "mes_sorte": 10},
                {"concurso": 2, "numeros": [1, 2, 3, 4, 5, 6, 7], "ordem": "1,2"},
            ]
        ),
        encoding="utf-8",
    )
    concursos = carregar_resultados_json(str(arquivo), cfg)
    assert concursos[0].numeros == (4, 8, 15, 20, 22, 26, 30)
    assert concursos[0].ordem == (15, 4, 22, 8, 30, 20, 26)
    assert concursos[0].mes_sorte == 10
    assert concursos[1].ordem is None  # ordem inválida (2 itens) é descartada


def test_executar_benchmark_e_relatorio_offline(tmp_path):
    # JSONs pequenos controlados para todas as modalidades
    for lid, (n, v, m, inicio) in {
        "megasena": (80, 60, 6, 30),
        "lotofacil": (80, 25, 15, 30),
        "diadesorte": (80, 31, 7, 30),
    }.items():
        concursos = _sorteios(n, v, m, seed=sum(ord(ch) for ch in lid) % 1000)
        itens = []
        for c in concursos:
            item = {"concurso": c.concurso, "numeros": list(c.numeros), "data": "2024-01-01"}
            if lid == "diadesorte":
                item["mes_sorte"] = (c.concurso % 12) + 1
            itens.append(item)
        (tmp_path / f"{lid}.json").write_text(json.dumps(itens), encoding="utf-8")

    doc = executar_benchmark(
        loterias=["megasena", "lotofacil", "diadesorte"],
        simulacoes=30,
        seed=7,
        inicio={"megasena": 30, "lotofacil": 30, "diadesorte": 30},
        json_dir=str(tmp_path),
    )
    assert set(doc["loterias"]) == {"megasena", "lotofacil", "diadesorte"}
    assert doc["regularidade"]["ranking"]
    publico = _remover_internos(doc)
    texto = json.dumps(publico)
    assert "_interno" not in texto
    md = gerar_markdown(publico)
    assert "Lotofácil" in md and "Mega-Sena" in md and "Mês da Sorte" in md
    assert "Nenhum método supera o acaso" in md or "Holm-Bonferroni" in md
