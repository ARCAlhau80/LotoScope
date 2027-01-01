"""Testes da verificação local da dezena 10 (sinal em aberto do documento)."""
from __future__ import annotations

from datetime import date

from tools.benchmark.bola10 import analisar_dezena, executar, gerar_markdown
from tools.benchmark.dados import Concurso


def test_analisar_dezena_detecta_excesso_e_respeita_escopo_de_ano():
    # 50 concursos todos contendo a dezena 10 (v=60, m=6 => p=0.1, esperado 5)
    concursos = [
        Concurso(concurso=i, numeros=(1, 2, 3, 4, 5, 10), data=date(2015 if i <= 25 else 2020, 1, 1))
        for i in range(1, 51)
    ]
    r = analisar_dezena(concursos, total_numeros=60, numeros_por_jogo=6, numero=10)
    assert r["concursos"] == 50
    assert r["observado"] == 50
    assert r["esperado"] == 5.0
    assert r["z"] > 5
    assert r["p"] < 0.001
    r2010 = analisar_dezena(concursos, total_numeros=60, numeros_por_jogo=6, numero=10, desde_ano=2010)
    assert r2010["concursos"] == 50
    r2018 = analisar_dezena(concursos, total_numeros=60, numeros_por_jogo=6, numero=10, desde_ano=2018)
    assert r2018["concursos"] == 25
    assert r2018["observado"] == 25


def test_analisar_dezena_sem_dados_e_sem_excesso():
    vazio = analisar_dezena([], total_numeros=60, numeros_por_jogo=6, numero=10)
    assert vazio["concursos"] == 0 and vazio["z"] == 0
    # 10 concursos em que a dezena 10 NUNCA sai: observado 0 vs esperado 1
    concursos = [Concurso(concurso=i, numeros=(1, 2, 3, 4, 5, 6)) for i in range(1, 11)]
    r = analisar_dezena(concursos, total_numeros=60, numeros_por_jogo=6, numero=10)
    assert r["observado"] == 0
    assert r["esperado"] == 1.0
    assert r["z"] < 0


def test_executar_e_markdown_com_carregador_fake():
    def fake(lid: str):
        if lid == "megasena":
            return [
                Concurso(concurso=i, numeros=(1, 2, 3, 4, 5, 10), data=date(2020, 1, 1))
                for i in range(1, 21)
            ]
        raise RuntimeError("sem tabela")

    doc = executar(["megasena", "lotofacil"], desde_ano=2010, carregador=fake)
    assert len(doc["resultados"]) == 2  # todo_historico + desde_2010
    assert doc["erros"].get("lotofacil")
    md = gerar_markdown(doc)
    assert "Mega-Sena" in md and "todo_historico" in md and "desde_2010" in md
