"""Confere o catálogo de apostas múltiplas (k=7..15) da Mega-Sena."""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
REGISTRO = RAIZ / "dashboard" / "src" / "data" / "lotto-megasena.json"

CONTAGEM_ESPERADA = {
    6: 33,
    7: 97,
    8: 104,
    9: 115,
    10: 116,
    11: 76,
    12: 99,
    13: 55,
    14: 89,
    15: 76,
}


def test_registro_k_maior_estrutura_e_contagens():
    dados = json.loads(REGISTRO.read_text(encoding="utf-8"))
    contagem = Counter(int(chave.split(",")[1]) for chave in dados)
    assert dict(sorted(contagem.items())) == CONTAGEM_ESPERADA
    assert len(dados) == sum(CONTAGEM_ESPERADA.values())
    for chave, e in dados.items():
        assert e["verificado"] is True, chave
        assert e["blocos"], chave
        assert 1 <= e["limiteInferior"] <= len(e["blocos"]), chave


def test_amostra_k_maior_usa_verificacao_colex():
    dados = json.loads(REGISTRO.read_text(encoding="utf-8"))
    exemplos = {
        "60,7,6,3": 207,
        "60,12,6,4": 391,
        "45,11,6,5": 3133,
        "40,12,6,4": 66,
        "40,10,6,5": 2171,
    }
    for chave, blocos in exemplos.items():
        e = dados[chave]
        assert len(e["blocos"]) == blocos
        assert "lottodesigns.altervista.org" in e["origemUrl"]
        assert "rank colex" in e["metodo"] or "verificacao exaustiva" in e["metodo"]
