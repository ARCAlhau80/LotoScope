#!/usr/bin/env python3
"""Deriva fechamentos do pool L(v,5,5,t) para tamanhos sem design publicado.

Estratégia: parte de um design verificado com v0 > v, remove as dezenas
v+1..v0, mantém os blocos que continuam com 5 dezenas e repara os sorteios
descobertos com o guloso do engine. Verifica exaustivamente antes de gravar.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data" / "lotto-pool.json"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import engine  # noqa: E402


def derivar(base: list[list[int]], v: int, t: int) -> list[list[int]]:
    alvos = engine.mascaras(v, 5)
    sol = []
    cont = np.zeros(alvos[0].shape[0], dtype=np.int32)
    for b in base:
        if any(x > v for x in b):
            continue
        mask = engine.para_bloco([x - 1 for x in b])
        cob = engine.cobertura(alvos, mask, t)
        sol.append((mask, cob))
        cont[cob] += 1
    engine.reparar(alvos, sol, cont, 5, v, t)
    sol, cont = engine.podar(sol, cont)
    sol, cont = engine.podar(sol, cont)
    pior, falhas, total = engine.verificar(alvos, t, [m for m, _ in sol])
    if falhas:
        raise ValueError(f"derivado {v},{t} nao cobre: {falhas}/{total}")
    return [engine.dezenas(m, v) for m, _ in sol]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vmax", type=int, default=36)
    ap.add_argument("--ts", default="3,4")
    ap.add_argument("--gravar", action="store_true")
    args = ap.parse_args()
    ts = [int(x) for x in args.ts.split(",") if x.strip()]

    reg = json.loads(DADOS.read_text(encoding="utf-8")) if DADOS.exists() else {}
    for t in ts:
        disponiveis = sorted(
            int(k.split(",")[0]) for k in reg if k.endswith(f",{t}")
        )
        if not disponiveis:
            print(f"t={t}: nenhum design base")
            continue
        for v in range(5, args.vmax + 1):
            chave = f"{v},{t}"
            if chave in reg:
                continue
            v0 = next((x for x in disponiveis if x > v), None)
            if v0 is None:
                print(f"{chave}: sem base maior")
                continue
            base = reg[f"{v0},{t}"]["blocos"]
            try:
                blocos = derivar(base, v, t)
            except Exception as e:
                print(f"{chave}: ERRO {e}")
                continue
            atual = reg.get(chave)
            if atual and len(atual.get("blocos", [])) <= len(blocos):
                print(f"{chave}: mantido")
                continue
            reg[chave] = {
                "v": v,
                "k": 5,
                "t": t,
                "m": 5,
                "blocos": blocos,
                "fonte": f"LotoScope — derivado de L({v0},5,5,{t}) + reparo",
                "verificado": True,
                "metodo": f"remocao de pontos + reparo guloso; verificado em C({v},5)",
            }
            print(f"{chave}: {len(blocos)} blocos (base {v0}: {len(base)})")

    if args.gravar:
        DADOS.write_text(
            json.dumps(reg, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(f"gravado: {DADOS} ({len(reg)} entradas)")
    else:
        print("(dry-run: use --gravar)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
