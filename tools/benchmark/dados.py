"""Carregamento dos resultados (SQL Server ou JSON) para o benchmark."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Iterable

from .config import LoteriaConfig, obter_config


@dataclass
class Concurso:
    concurso: int
    numeros: tuple[int, ...]
    data: str | date | datetime | None = None
    ordem: tuple[int, ...] | None = None
    mes_sorte: int | None = None


def _parse_ordem(valor: Any, esperado_m: int) -> tuple[int, ...] | None:
    if valor is None:
        return None
    if isinstance(valor, (list, tuple)):
        partes = list(valor)
    else:
        texto = str(valor).strip()
        if not texto:
            return None
        texto = texto.strip("[]")
        partes = [p.strip() for p in texto.replace(";", ",").split(",") if p.strip()]
    try:
        nums = tuple(int(float(p)) for p in partes)
    except (TypeError, ValueError):
        return None
    if len(nums) != esperado_m:
        return None
    return nums


def _parse_mes(valor: Any) -> int | None:
    if valor is None or valor == "":
        return None
    try:
        mes = int(valor)
    except (TypeError, ValueError):
        return None
    return mes if 1 <= mes <= 12 else None


def _parse_data(valor: Any) -> str | date | datetime | None:
    if valor is None or valor == "":
        return None
    if isinstance(valor, (date, datetime)):
        return valor.date() if isinstance(valor, datetime) else valor
    texto = str(valor).strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d/%m/%Y %H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(texto, fmt).date()
        except ValueError:
            continue
    return texto


def concurso_de_dict(item: dict[str, Any], cfg: LoteriaConfig) -> Concurso:
    concurso = int(item.get("concurso", item.get("Concurso", 0)))
    numeros_brutos = item.get("numeros")
    if numeros_brutos is None:
        numeros_brutos = [item.get(c) for c in cfg.colunas]
        if "numeros" in item or any(n is not None for n in numeros_brutos):
            numeros_brutos = [n for n in numeros_brutos if n is not None and n != ""]
    if cfg.posicional:
        numeros = tuple(int(n) for n in numeros_brutos)
    else:
        numeros = tuple(sorted(int(n) for n in numeros_brutos))
    ordem = item.get("ordem", item.get("Ordem_Sorteio"))
    if ordem is None:
        ordem = item.get(cfg.ordem_col) if cfg.ordem_col else None
    mes = item.get("mes_sorte", item.get("Mes_Sorte"))
    if mes is None and cfg.mes_sorte_col:
        mes = item.get(cfg.mes_sorte_col)
    return Concurso(
        concurso=concurso,
        numeros=numeros,
        data=_parse_data(item.get("data", item.get(cfg.data_col))),
        ordem=_parse_ordem(ordem, cfg.m),
        mes_sorte=_parse_mes(mes),
    )


def deduplicar_por_concurso(concursos: list[Concurso]) -> list[Concurso]:
    """Mantém o primeiro registro de cada concurso (ex.: Dupla Sena tem linhas repetidas)."""
    vistos: set[int] = set()
    saida: list[Concurso] = []
    for c in concursos:
        if c.concurso in vistos:
            continue
        vistos.add(c.concurso)
        saida.append(c)
    return saida


def carregar_resultados_json(caminho: str, cfg: LoteriaConfig) -> list[Concurso]:
    with open(caminho, "r", encoding="utf-8") as fh:
        bruto = json.load(fh)
    if isinstance(bruto, dict):
        itens = bruto.get("resultados") or bruto.get("concursos") or []
    else:
        itens = bruto
    out = [concurso_de_dict(item, cfg) for item in itens]
    out.sort(key=lambda c: c.concurso)
    return deduplicar_por_concurso(out)


def _conectar():
    import pyodbc  # import tardio: testes não precisam de pyodbc/SQL Server

    driver = os.environ.get("DB_DRIVER", "ODBC Driver 17 for SQL Server")
    server = os.environ.get("DB_SERVER", "localhost")
    database = os.environ.get("DB_NAME", "Lotofacil")
    user = os.environ.get("DB_USER", "sa")
    senha = os.environ.get("DB_PASSWORD", "LotoScope@2024")
    cs = (
        f"DRIVER={{{driver}}};SERVER={server};DATABASE={database};"
        f"UID={user};PWD={senha};TrustServerCertificate=yes;"
    )
    return pyodbc.connect(cs, timeout=30)


def _colunas_existentes(cur, tabela: str) -> set[str]:
    cur.execute(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ?",
        (tabela,),
    )
    return {str(r[0]).lower() for r in cur.fetchall()}


def carregar_resultados_sql(loteria_id: str, conn=None) -> list[Concurso]:
    cfg = obter_config(loteria_id)
    fechar = False
    if conn is None:
        conn = _conectar()
        fechar = True
    try:
        cur = conn.cursor()
        existentes = _colunas_existentes(cur, cfg.tabela)
        cols = ["Concurso", cfg.data_col, *cfg.colunas]
        if cfg.mes_sorte_col and cfg.mes_sorte_col.lower() in existentes:
            cols.append(cfg.mes_sorte_col)
        tem_ordem = cfg.ordem_col.lower() in existentes
        if tem_ordem:
            cols.append(cfg.ordem_col)
        sql = f"SELECT {', '.join(cols)} FROM {cfg.tabela} ORDER BY Concurso"
        cur.execute(sql)
        nomes = [d[0] for d in cur.description]
        concursos: list[Concurso] = []
        for row in cur.fetchall():
            valores = {nome: row[idx] for idx, nome in enumerate(nomes)}
            concurso = int(valores["Concurso"])
            if cfg.posicional:
                numeros = tuple(int(valores[c]) for c in cfg.colunas)
            else:
                numeros = tuple(sorted(int(valores[c]) for c in cfg.colunas))
            ordem = _parse_ordem(valores.get(cfg.ordem_col), cfg.m) if tem_ordem else None
            mes = _parse_mes(valores.get(cfg.mes_sorte_col)) if cfg.mes_sorte_col else None
            concursos.append(
                Concurso(
                    concurso=concurso,
                    numeros=numeros,
                    data=_parse_data(valores.get(cfg.data_col)),
                    ordem=ordem,
                    mes_sorte=mes,
                )
            )
        cur.close()
        return deduplicar_por_concurso(concursos)
    finally:
        if fechar:
            conn.close()


def carregar_resultados(loteria_id: str, *, fonte: str = "sql", caminho: str | None = None) -> list[Concurso]:
    """Carrega resultados do SQL Server (padrão) ou de um JSON local."""
    cfg = obter_config(loteria_id)
    if caminho:
        return carregar_resultados_json(caminho, cfg)
    if fonte == "sql":
        return carregar_resultados_sql(loteria_id)
    raise ValueError(f"Fonte desconhecida: {fonte}")


def para_json_compacto(concursos: Iterable[Concurso]) -> list[dict[str, Any]]:
    """Serialização auxiliar para fixtures/testes."""
    saida = []
    for c in concursos:
        item: dict[str, Any] = {"concurso": c.concurso, "numeros": list(c.numeros)}
        if c.data is not None:
            item["data"] = c.data.isoformat() if hasattr(c.data, "isoformat") else str(c.data)
        if c.ordem is not None:
            item["ordem"] = list(c.ordem)
        if c.mes_sorte is not None:
            item["mes_sorte"] = c.mes_sorte
        saida.append(item)
    return saida
