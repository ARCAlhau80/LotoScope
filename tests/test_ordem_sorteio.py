"""Testes de persistência da ordem de sorteio (backfill + atualizador)."""
from __future__ import annotations

from shared.loterias import atualizador_base
from shared.loterias.config_lotofacil import CONFIG_LOTOFACIL
from tools.benchmark.backfill_ordem_sorteio import serializar_ordem


def test_serializar_ordem_valida():
    assert serializar_ordem([3, 1, 2], 3) == "3,1,2"
    assert serializar_ordem(["3", "1", "2"], 3) == "3,1,2"
    assert serializar_ordem([1, 2], 3) is None
    assert serializar_ordem([1, 1, 2], 3) is None
    assert serializar_ordem(["a", "b", "c"], 3) is None
    assert serializar_ordem(None, 3) is None


class _FakeCursor:
    def __init__(self):
        self.execucoes = []

    def execute(self, sql, params):
        self.execucoes.append((sql, params))
        if sql.strip().upper().startswith("UPDATE"):
            return type("R", (), {"rowcount": 0})()
        return None

    def close(self):
        pass


class _FakeConn:
    def __init__(self):
        self.cursor_obj = _FakeCursor()

    def cursor(self):
        return self.cursor_obj

    def commit(self):
        pass

    def close(self):
        pass


def test_atualizador_persiste_ordem_sorteio(monkeypatch):
    numeros = list(range(1, 16))
    ordem = list(reversed(numeros))
    payload = {
        "listaDezenas": [str(n) for n in numeros],
        "dezenasSorteadasOrdemSorteio": [str(n) for n in ordem],
        "dataApuracao": "24/12/2026",
    }
    conn = _FakeConn()
    cfg = CONFIG_LOTOFACIL
    atualizador = atualizador_base.AtualizadorBase(cfg, get_connection=lambda: conn)
    monkeypatch.setattr(atualizador, "_api_request_with_retry", lambda concurso: payload)
    monkeypatch.setattr(atualizador, "extra_campos_estatisticos", lambda *a, **k: {})
    ok = atualizador.atualizar_concurso_individual(1)
    assert ok is True
    inserts = [e for e in conn.cursor_obj.execucoes if e[0].strip().upper().startswith("INSERT")]
    assert inserts, "deveria inserir o concurso"
    sql, params = inserts[0]
    assert "Ordem_Sorteio" in sql
    assert ",".join(str(n) for n in ordem) in [str(p) for p in params]


def test_atualizador_descarta_resultado_impossivel(monkeypatch):
    payload = {
        "listaDezenas": ["1", "1", "2", "3", "4", "5"],
        "dezenasSorteadasOrdemSorteio": ["1", "2", "3", "4", "5", "6"],
        "dataApuracao": "24/12/2026",
    }
    conn = _FakeConn()
    cfg = CONFIG_LOTOFACIL
    atualizador = atualizador_base.AtualizadorBase(cfg, get_connection=lambda: conn)
    monkeypatch.setattr(atualizador, "_api_request_with_retry", lambda concurso: payload)
    monkeypatch.setattr(atualizador, "extra_campos_estatisticos", lambda *a, **k: {})
    ok = atualizador.atualizar_concurso_individual(1)
    assert ok is False
    assert conn.cursor_obj.execucoes == []
