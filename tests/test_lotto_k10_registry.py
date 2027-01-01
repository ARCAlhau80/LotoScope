"""Confere as entradas k=10 (aposta múltipla) importadas para a Mega-Sena."""
from __future__ import annotations

import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
REGISTRO = RAIZ / "dashboard" / "src" / "data" / "lotto-megasena.json"

ESPERADO = {
    "40,10,6,3": (20, 10),
    "42,10,6,3": (24, 12),
    "45,10,6,3": (29, 14),
    "40,10,6,4": (141, 46),
    "42,10,6,4": (195, 57),
    "45,10,6,4": (289, 75),
    "40,10,6,5": (2171, 548),
    "42,10,6,5": (2828, 709),
    "45,10,6,5": (4436, 1017),
    "60,10,6,3": (67, 34),
}


def test_registro_k10_megasena_importado_e_verificado():
    dados = json.loads(REGISTRO.read_text(encoding="utf-8"))
    for chave, (blocos, lb) in ESPERADO.items():
        entrada = dados[chave]
        assert entrada["k"] == 10
        assert entrada["m"] == 6
        assert len(entrada["blocos"]) == blocos
        assert entrada["limiteInferior"] == lb
        assert entrada["verificado"] is True
        assert "rank colex" in entrada["metodo"]
    # o catálogo k=10 deve ter centenas de combinações possíveis cobertas
    chaves_k10 = [k for k in dados if k.split(",")[1] == "10"]
    assert len(chaves_k10) >= 100
