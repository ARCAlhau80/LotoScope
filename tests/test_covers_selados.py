"""Confere que os covers da Mega e da Lotofácil foram selados com verificarCobertura."""
from __future__ import annotations

import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "dashboard" / "src" / "data"


def test_covers_megasena_todos_verificados():
    dados = json.loads((DATA / "covers-megasena.json").read_text(encoding="utf-8"))
    assert dados
    for chave, e in dados.items():
        assert e.get("verificado") is True, chave
        assert e.get("blocos"), chave
    selados = [e for e in dados.values() if "verificarCobertura" in str(e.get("metodo", ""))]
    # os 35 que estavam sem selo (incluindo 60,6,3 e 60,6,4) foram verificados agora
    assert len(selados) >= 35
    for chave in ("60,6,3", "60,6,4"):
        assert "verificarCobertura" in dados[chave]["metodo"]
        assert "100%" in dados[chave]["metodo"]


def test_covers_lotofacil_todos_verificados():
    dados = json.loads((DATA / "covers-lotofacil.json").read_text(encoding="utf-8"))
    assert len(dados) >= 583
    for chave, e in dados.items():
        assert e.get("verificado") is True, chave
        assert e.get("blocos"), chave
    selados = [e for e in dados.values() if "verificarCobertura" in str(e.get("metodo", ""))]
    assert len(selados) >= 563
