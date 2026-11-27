#!/usr/bin/env python3
"""Matriz de cenarios do subsistema de fechamento (versao para o brief).

Para cada (loteria, k, t) do escopo mostra:
  - cover  : blocos do cover exato no registro (None se nao existe)
  - lotto  : blocos do lotto design no registro (exato ou t' > t)
  - LB     : limite inferior declarado no registro (ou "-")
  - 1 bloco: True quando t <= k + m - v (piso trivial: qualquer bloco basta)
  - R$/ap. : preco de UMA aposta de k dezenas
  - status : caminho do request hoje (default sem lotto / com lotto)

Uso:
  python tools/covering/matriz_cenarios.py            # tabela markdown
  python tools/covering/matriz_cenarios.py --json     # dados/matriz-covering.json
"""
from __future__ import annotations

import json
import math
import sys
from math import comb
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data"

# Limites reais do request (dashboard/app/api/fechamento/route.ts)
LIMITE_ALVOS_LOTTO = 800_000
LIMITE_ALVOS_COMPLEMENTO = 4_000_000
LIMITE_APOSTAS_PRATICO = 50_000
LIMITE_ALVOS_SOLVER = 200_000

LOTERIAS = {
    "lotofacil": {"v": 25, "m": 15, "base": 15, "preco": 3.5, "kmin": 15, "kmax": 20, "tmin": 5, "tmax": 15},
    "megasena": {"v": 60, "m": 6, "base": 6, "preco": 6.0, "kmin": 6, "kmax": 20, "tmin": 3, "tmax": 6},
}


def carregar(nome: str) -> dict:
    caminho = DADOS / nome
    return json.loads(caminho.read_text(encoding="utf-8")) if caminho.exists() else {}


COVERS = {"lotofacil": carregar("covers-lotofacil.json"), "megasena": carregar("covers-megasena.json")}
LOTTOS = {"lotofacil": carregar("lotto-lotofacil.json"), "megasena": carregar("lotto-megasena.json")}


def schonheim(v: int, k: int, t: int) -> int:
    if t <= 0 or k <= 0 or v <= 0 or k > v or t > k:
        return 0
    if t == 1:
        return math.ceil(v / k)
    return math.ceil((v / k) * schonheim(v - 1, k - 1, t - 1))


def fracao_bloco_lotto(v: int, k: int, m: int, t: int) -> float:
    total = 0
    for i in range(t, min(k, m) + 1):
        if 0 <= m - i <= v - k:
            total += comb(k, i) * comb(v - k, m - i)
    return total / comb(v, m) if comb(v, m) else 0.0


def custo_aposta(k: int, base: int, preco: float) -> float:
    return preco if k < base else comb(k, base) * preco


def busca_cover(loteria: str, v: int, k: int, t: int):
    return COVERS[loteria].get(f"{v},{k},{t}")


def busca_lotto(loteria: str, v: int, k: int, m: int, t: int):
    """Mesma regra de dashboard/src/lib/fechamento/lotto.ts."""
    reg = LOTTOS[loteria]
    exato = reg.get(f"{v},{k},{m},{t}")
    if exato:
        return exato, "exato"
    melhor = None
    for chave, design in reg.items():
        try:
            dv, dk, dm, dt = (int(x) for x in chave.split(","))
        except ValueError:
            continue
        if dv != v or dk != k or dm != m or dt < t:
            continue
        if melhor is None or len(design["blocos"]) < len(melhor["blocos"]):
            melhor = design
    return (melhor, "t maior") if melhor else (None, None)


def classificar(loteria: str, k: int, t: int) -> dict:
    cfg = LOTERIAS[loteria]
    v, m = cfg["v"], cfg["m"]
    cover = busca_cover(loteria, v, k, t)
    lotto, lotto_tipo = busca_lotto(loteria, v, k, m, t)
    trivial = t <= k + m - v
    lb = None
    if cover:
        lb = cover.get("limiteInferior")
    elif lotto:
        lb = lotto.get("limiteInferior")
    alvos_m = comb(v, m)
    alvos_t = comb(v, t)
    alvos_comp = comb(v, v - m) if 0 <= v - m <= v else 0

    # Caminho do request (default = sem lotto; com lotto = liga usarLottoDesign).
    if cover:
        default = f"cover {len(cover['blocos'])}"
    elif t <= 5 and alvos_t <= LIMITE_ALVOS_SOLVER:
        default = "cp-sat"
    elif lb is not None and lb > LIMITE_APOSTAS_PRATICO:
        default = "bloqueado"
    else:
        default = "guloso"

    if lotto:
        com_lotto = f"lotto {len(lotto['blocos'])}" + ("" if lotto_tipo == "exato" else "*")
    elif k >= m and alvos_m <= LIMITE_ALVOS_LOTTO:
        com_lotto = "direto"
    elif k >= m and alvos_comp <= LIMITE_ALVOS_COMPLEMENTO:
        com_lotto = "complemento"
    else:
        com_lotto = "bloqueado"

    return {
        "loteria": loteria, "v": v, "k": k, "t": t, "m": m,
        "cover_blocos": len(cover["blocos"]) if cover else None,
        "lotto_blocos": len(lotto["blocos"]) if lotto else None,
        "lotto_tipo": lotto_tipo,
        "lotto_t_efetivo": lotto.get("t") if lotto else None,
        "lb_registro": lb,
        "lb_fraco": schonheim(v, k, t),
        "trivial_1_bloco": trivial,
        "alvos_lotto": alvos_m,
        "alvos_cover": alvos_t,
        "alvos_complemento": alvos_comp,
        "fracao_bloco_lotto": round(fracao_bloco_lotto(v, k, m, t), 6),
        "custo_aposta": round(custo_aposta(k, cfg["base"], cfg["preco"]), 2),
        "status_default": default,
        "status_com_lotto": com_lotto,
    }


def main() -> None:
    linhas = []
    for loteria, cfg in LOTERIAS.items():
        for k in range(cfg["kmin"], cfg["kmax"] + 1):
            for t in range(cfg["tmin"], cfg["tmax"] + 1):
                if t <= k:
                    linhas.append(classificar(loteria, k, t))

    if "--json" in sys.argv:
        destino = RAIZ / "dados" / "matriz-covering.json"
        destino.parent.mkdir(exist_ok=True)
        destino.write_text(json.dumps(linhas, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{destino} ({len(linhas)} cenarios)")
        return

    atual = None
    for l in linhas:
        if l["loteria"] != atual:
            atual = l["loteria"]
            cfg = LOTERIAS[atual]
            print(f"\n### {atual} (v={cfg['v']}, m={cfg['m']})\n")
            print("| k | t | cover | lotto | LB | 1 bloco | R$/aposta | default | com lotto |")
            print("|---:|---:|---:|---:|---:|:---:|---:|---|---|")
        print(
            f"| {l['k']} | {l['t']} | {l['cover_blocos'] if l['cover_blocos'] is not None else '-'} "
            f"| {l['lotto_blocos'] if l['lotto_blocos'] is not None else '-'}{'*' if l['lotto_tipo'] == 't maior' else ''} "
            f"| {l['lb_registro'] if l['lb_registro'] is not None else '-'} "
            f"| {'sim' if l['trivial_1_bloco'] else ''} "
            f"| {l['custo_aposta']:,.2f} | {l['status_default']} | {l['status_com_lotto']} |"
        )


if __name__ == "__main__":
    main()
