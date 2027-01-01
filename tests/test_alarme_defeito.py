"""Testes do alarme de defeito (resultado impossível e bola/dígito esquecido)."""
from __future__ import annotations

from shared.loterias.alarme_defeito import (
    varrer_historico,
    verificar_resultado,
    verificar_resultado_basico,
)


class Cfg:
    total_numeros = 25
    numeros_por_jogo = 15
    numero_minimo = 1


def test_resultado_basico_valido_nao_gera_alerta():
    assert verificar_resultado_basico(list(range(1, 16)), cfg=Cfg()) == []


def test_resultado_impossivel_quantidade_duplicado_e_intervalo():
    a = verificar_resultado_basico([1, 2, 3], cfg=Cfg())
    assert [x.codigo for x in a] == ["quantidade_invalida"]
    b = verificar_resultado_basico([1] * 15, cfg=Cfg())
    codigos = {x.codigo for x in b}
    assert "duplicado" in codigos
    assert "quantidade_invalida" not in codigos
    c = verificar_resultado_basico(list(range(1, 15)) + [99], cfg=Cfg())
    assert [x.codigo for x in c] == ["fora_do_intervalo"]
    assert all(x.severidade == "erro" for x in a + b + c)


def test_repeticao_identica_e_detectada():
    jogo = list(range(1, 16))
    alertas = verificar_resultado(jogo, cfg=Cfg(), historico=[jogo])
    assert any(a.codigo == "repeticao_identica" and a.severidade == "erro" for a in alertas)


def test_bola_esquecida_e_detectada_na_janela():
    # 40 concursos sem a dezena 25 (sempre 1..15); esperado ~24 ocorrencias
    historico = [tuple(range(1, 16)) for _ in range(40)]
    jogo = list(range(1, 16))
    alertas = verificar_resultado(jogo, cfg=Cfg(), historico=historico, janela=40, janela_digitos=1000)
    bolas = [a for a in alertas if a.codigo == "bola_esquecida"]
    assert bolas, "deveria alertar dezena 25 ausente"
    assert any(a.detalhes["numero"] == 25 for a in bolas)
    assert all(a.severidade == "alerta" for a in bolas)


def test_digito_ausente_e_detectado():
    # todas as dezenas sorteadas terminam em 1..5 (sem finais 6,7,8,9,0)
    jogo = [1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 21, 22, 23, 24, 25]
    assert len(jogo) == 15 and len(set(jogo)) == 15
    historico = [tuple(jogo) for _ in range(60)]
    alertas = verificar_resultado(jogo, cfg=Cfg(), historico=historico, janela=1000, janela_digitos=60)
    digitos = [a for a in alertas if a.codigo == "digito_ausente"]
    assert digitos
    assert {a.detalhes["digito"] for a in digitos} >= {0, 6, 7, 8, 9}


def test_varrer_historico_associa_concurso():
    concursos = [(i, list(range(1, 16))) for i in range(1, 45)]
    alertas = varrer_historico(
        concursos, total_numeros=25, numeros_por_jogo=15, janela=40, janela_digitos=1000
    )
    assert alertas
    assert all("concurso" in a and a["concurso"] >= 1 for a in alertas)
    assert any(a["codigo"] == "bola_esquecida" for a in alertas)
    assert any(a["codigo"] == "repeticao_identica" for a in alertas)
