"""Verificação local do sinal em aberto "bola 10" citado no documento.

O documento relata que a dezena 10 saiu acima do esperado em 7 loterias da
CAIXA desde 2010 (z = +4,09 com regra pré-escrita), mas que o ganho prático
seria de centésimos de acerto. Aqui recalculamos o z em cada modalidade do
banco local, no histórico completo e desde 2010 quando há data.

Uso:
    python -m tools.benchmark.bola10
    python -m tools.benchmark.bola10 --desde-ano 2010
"""
from __future__ import annotations

import argparse
import json
import math
import os
from datetime import date, datetime
from typing import Any

from .config import obter_config
from .dados import Concurso, carregar_resultados

LOTERIAS_PADRAO = [
    "megasena",
    "lotofacil",
    "diadesorte",
    "quina",
    "lotomania",
    "duplasena",
    "timemania",
    "maismilionaria",
]


def _ano(valor: Any) -> int | None:
    if isinstance(valor, (date, datetime)):
        return valor.year
    if isinstance(valor, str):
        for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
            try:
                return datetime.strptime(valor[:10], fmt).year
            except ValueError:
                continue
        partes = valor.replace("/", "-").split("-")
        if partes and partes[0].isdigit() and len(partes[0]) == 4:
            return int(partes[0])
    return None


def analisar_dezena(
    concursos: list[Concurso],
    *,
    total_numeros: int,
    numeros_por_jogo: int,
    numero: int = 10,
    desde_ano: int | None = None,
) -> dict[str, Any]:
    """Conta em quantos concursos a dezena saiu e calcula z vs binomial."""
    if desde_ano is not None:
        filtrados = [c for c in concursos if (_ano(c.data) or 0) >= desde_ano]
    else:
        filtrados = list(concursos)
    n = len(filtrados)
    if n == 0 or total_numeros <= 0:
        return {
            "concursos": 0, "observado": 0, "esperado": 0.0, "z": 0.0, "p": 1.0,
            "taxa": 0.0, "taxa_esperada": 0.0,
        }
    observado = sum(1 for c in filtrados if numero in c.numeros)
    p_sorteio = numeros_por_jogo / total_numeros
    esperado = n * p_sorteio
    var = n * p_sorteio * (1 - p_sorteio)
    z = (observado - esperado) / math.sqrt(var) if var > 0 else 0.0
    p = math.erfc(abs(z) / math.sqrt(2.0))
    return {
        "concursos": n,
        "observado": observado,
        "esperado": round(esperado, 2),
        "z": round(z, 3),
        "p": p,
        "taxa": round(observado / n, 4),
        "taxa_esperada": round(p_sorteio, 4),
    }


def executar(
    loterias: list[str] | None = None,
    *,
    numero: int = 10,
    desde_ano: int | None = None,
    carregador=None,
) -> dict[str, Any]:
    loterias = loterias or LOTERIAS_PADRAO
    carregador = carregador or carregar_resultados
    saida: list[dict[str, Any]] = []
    erros: dict[str, str] = {}
    for lid in loterias:
        try:
            cfg = obter_config(lid)
        except KeyError as exc:
            erros[lid] = str(exc)
            continue
        if cfg.posicional:
            continue
        try:
            concursos = carregador(lid)
        except Exception as exc:  # pragma: no cover - depende do SQL local
            erros[lid] = f"{type(exc).__name__}: {exc}"
            continue
        escopos = [("todo_historico", None)]
        if desde_ano is not None and any(_ano(c.data) is not None for c in concursos):
            escopos.append((f"desde_{desde_ano}", desde_ano))
        for nome_escopo, ano in escopos:
            base = analisar_dezena(
                concursos,
                total_numeros=cfg.v,
                numeros_por_jogo=cfg.m,
                numero=numero,
                desde_ano=ano,
            )
            saida.append({"loteria": lid, "nome": cfg.nome, "escopo": nome_escopo, **base})
    return {
        "numero": numero,
        "desde_ano": desde_ano,
        "resultados": saida,
        "erros": erros,
        "nota": (
            "Sinal de z alto (aprox. +4) só teria valor prático se confirmado em concursos "
            "futuros; o ganho esperado é de centésimos de acerto por jogo. Regra pré-escrita: "
            "comparar z observado com o que a sorte produz entre muitas modalidades."
        ),
    }


def gerar_markdown(doc: dict[str, Any]) -> str:
    linhas = [
        f"# Bola {doc['numero']} — verificação por modalidade\n",
        "Contagem em concursos (cada concurso conta 1 se a dezena saiu). "
        "Esperado = concursos × m/v; z binomial; p bicaudal.\n",
        "| Modalidade | Escopo | Concursos | Observado | Esperado | Taxa | z | p |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for r in doc["resultados"]:
        linhas.append(
            f"| {r['nome']} | {r['escopo']} | {r['concursos']} | {r['observado']} | "
            f"{r['esperado']} | {r['taxa'] * 100:.2f}% | {r['z']:+.2f} | {r['p']:.4f} |"
        )
    linhas.append(f"\n> {doc['nota']}\n")
    return "\n".join(linhas)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verificação local do sinal da dezena 10")
    parser.add_argument("--loterias", default=",".join(LOTERIAS_PADRAO))
    parser.add_argument("--numero", type=int, default=10)
    parser.add_argument("--desde-ano", type=int, default=2010)
    parser.add_argument("--out", default=os.path.join("dados", "analise-bola10.json"))
    parser.add_argument("--relatorio", default="RELATORIO-BOLA10.md")
    args = parser.parse_args(argv)
    loterias = [x.strip().lower() for x in args.loterias.split(",") if x.strip()]
    doc = executar(loterias, numero=args.numero, desde_ano=args.desde_ano)
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=2)
    with open(args.relatorio, "w", encoding="utf-8") as fh:
        fh.write(gerar_markdown(doc))
    for r in doc["resultados"]:
        print(f"{r['nome']:16s} {r['escopo']:14s} obs={r['observado']:4d} esp={r['esperado']:7.1f} z={r['z']:+.2f} p={r['p']:.4f}")
    if doc.get("erros"):
        print("erros:", doc["erros"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
