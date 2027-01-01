"""Testes do agente conversacional: usa dados reais e nunca fabrica números."""
from __future__ import annotations

from agente_conversacional_multi import AgenteEstatistico, CoordenadorAgentes


def test_sem_dados_nao_fabrica_numeros_nem_confianca():
    ag = AgenteEstatistico()
    resp = ag.processar_entrada("frequencia", {})
    assert "dados_historicos" in resp
    assert "7, 13" not in resp
    decisao = ag.tomar_decisao({})
    assert decisao["numeros_recomendados"] == []
    assert decisao["confianca_estatistica"] is None


def test_frequencias_calculadas_de_dados_historicos():
    dados = [{"numeros": [1, 2, 3, 4, 5, 6]}, {"numeros": [1, 2, 3, 7, 8, 9]}]
    ag = AgenteEstatistico()
    resp = ag.processar_entrada("frequencia", {"dados_historicos": dados})
    # 1,2,3 saíram 2x; 4,5,6,7,8,9 saíram 1x
    assert "1 (2x)" in resp and "2 (2x)" in resp and "3 (2x)" in resp
    assert "2 sorteios" in resp
    decisao = ag.tomar_decisao({"dados_historicos": dados})
    assert decisao["numeros_recomendados"][:3] == [1, 2, 3]
    assert decisao["confianca_estatistica"] is None


def test_correlacao_e_tendencia_usam_dados_reais():
    dados = [
        {"numeros": [1, 2, 3, 4, 5]},
        {"numeros": [1, 2, 8, 9, 10]},
        {"numeros": [6, 7, 11, 12, 13]},
        {"numeros": [6, 7, 14, 15, 16]},
        {"numeros": [6, 7, 17, 18, 19]},
        {"numeros": [1, 20, 21, 22, 23]},
    ]
    ag = AgenteEstatistico()
    corr = ag.processar_entrada("correlação pares", {"dados_historicos": dados})
    assert "obs" in corr and "esperado" in corr
    tend = ag.processar_entrada("tendência", {"dados_historicos": dados})
    assert "metade" in tend and "Em alta" in tend
    # sem números fictícios de correlação fixos (7-14 r=0.34)
    assert "r=0.34" not in corr


def test_coordenador_consenso_so_recomenda_com_dados_reais():
    coord = CoordenadorAgentes()
    resp = coord.processar_pergunta("frequencia estatistica", {})
    assert "dados_historicos" in resp or "Nenhum" in resp
    dados = [{"numeros": [1, 2, 3, 4]}, {"numeros": [1, 2, 5, 6]}]
    coord.processar_pergunta("frequencia estatistica", {"dados_historicos": dados})
    consenso = coord._gerar_consenso()
    assert "1" in consenso and "2" in consenso
    assert "confiança" not in consenso.lower()
