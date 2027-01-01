"""Confere os designs L(60,6,6,t) importados e verificados exaustivamente."""
from __future__ import annotations

import json
from pathlib import Path

REGISTRO = Path(__file__).resolve().parents[1] / "dashboard" / "src" / "data" / "lotto-megasena.json"

ESPERADO = {
    "60,6,6,3": (317, 201),
    "60,6,6,4": (8327, 3427),
    "60,6,6,5": (420445, 190934),
}


def test_v60_megasena_designs_verificados_exaustivamente():
    dados = json.loads(REGISTRO.read_text(encoding="utf-8"))
    for chave, (blocos, lb) in ESPERADO.items():
        e = dados[chave]
        assert len(e["blocos"]) == blocos
        assert e["limiteInferior"] == lb
        assert e["verificado"] is True
        assert "verificacao exaustiva propria" in e["metodo"]
        assert "50,063,860 sorteios" in e["metodo"]
        assert e["origemUrl"].startswith("https://lottodesigns.altervista.org/")
    # o design próprio antigo de 856 blocos foi substituído
    assert len(dados["60,6,6,3"]["blocos"]) == 317
