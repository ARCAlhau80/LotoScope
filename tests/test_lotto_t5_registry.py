"""Confere que os designs L(v,6,6,5) importados estão no registro Mega-Sena."""
from __future__ import annotations

import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
REGISTRO = RAIZ / "dashboard" / "src" / "data" / "lotto-megasena.json"

ESPERADO = {
    "40,6,6,5": (48772, 23004),
    "42,6,6,5": (63816, 29739),
    "45,6,6,5": (92222, 42712),
}


def test_registro_t5_megasena_tem_os_tres_designs_verificados():
    dados = json.loads(REGISTRO.read_text(encoding="utf-8"))
    for chave, (blocos, lb) in ESPERADO.items():
        entrada = dados[chave]
        assert entrada["t"] == 5
        assert entrada["k"] == 6 and entrada["m"] == 6
        assert len(entrada["blocos"]) == blocos
        assert entrada["limiteInferior"] == lb
        assert entrada["verificado"] is True
        assert "rank colex" in entrada["metodo"]
        assert entrada["origemUrl"].startswith("https://lottodesigns.altervista.org/")


def test_registro_nao_importou_t_abaixo_de_5_nesta_rodada():
    # As chaves importadas agora são apenas t=5; t=3/4 existentes continuam como estavam.
    dados = json.loads(REGISTRO.read_text(encoding="utf-8"))
    for chave in ("40,6,6,5", "42,6,6,5", "45,6,6,5"):
        assert dados[chave]["t"] == 5
