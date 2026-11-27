#!/usr/bin/env python3
"""Publica no registro os lotto designs já medidos/derivados.

Regra (D3 do RESPOSTA-FABLE-motor-covering.md): nenhum design entra no JSON sem
verificação exaustiva de 100% dos C(v,m) alvos. Este script verifica por força
bruta *antes* de escrever e nunca piora uma chave existente.

Fontes dos casos:
  - t* = 1  -> fórmula fechada r = floor(m/(v-k)) + 1 (ótimo provado)
  - demais  -> API /api/fechamento (construtor por complementos, seed 7)

Uso:
  python tools/covering/publicar_medidos.py            # dry-run
  python tools/covering/publicar_medidos.py --gravar   # escreve o JSON
"""
from __future__ import annotations

import json
import math
import sys
import urllib.error
import urllib.request
from itertools import combinations
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[2]
REGISTRO = RAIZ / "dashboard" / "src" / "data" / "lotto-lotofacil.json"
API = "http://localhost:3003/api/fechamento"

V, M = 25, 15

# (k, t) resolvidos por fórmula fechada (t* = 1).
CASOS_T1 = [(16, 7), (17, 8), (18, 9), (19, 10)]

# (k, t) medidos na API pelo construtor por complementos.
CASOS_API = [(17, 12), (18, 12), (19, 12), (20, 12), (19, 13), (20, 13)]

FONTE_T1 = (
    "LotoScope (formula fechada t*=1: floor(m/(v-k))+1; verificado por forca "
    "bruta; otimo provado)"
)
FONTE_API = "LotoScope (complementos + guloso por bitset; verificado por forca bruta)"


def alvos(v: int = V, m: int = M) -> np.ndarray:
    n = math.comb(v, m)
    return np.fromiter(
        (sum(1 << p for p in c) for c in combinations(range(v), m)),
        dtype=np.int64,
        count=n,
    )


def design_t1(k: int, v: int = V, m: int = M) -> list[list[int]]:
    """Blocos B = universo \\ A, com A_i janelas cíclicas de tamanho v-k."""
    kd = v - k
    r = m // kd + 1
    blocos: list[list[int]] = []
    for i in range(r):
        a = {(i * kd + j) % v for j in range(kd)}
        blocos.append(sorted(p + 1 for p in range(v) if p not in a))
    return blocos


def design_api(k: int, t: int, seed: int = 7) -> tuple[list[list[int]], dict]:
    corpo = {
        "loteria": "lotofacil",
        "k": k,
        "t": t,
        "maxApostas": 0,
        "seed": seed,
        "usarLottoDesign": True,
        "garantiaCondicional": False,
        "limiteTempoMs": 60_000,
    }
    req = urllib.request.Request(
        API,
        data=json.dumps(corpo).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=185) as resp:
        dados = json.loads(resp.read())
    if not dados.get("sucesso"):
        raise RuntimeError(f"API falhou em {k},{t}: {dados.get('error')}")
    if dados.get("modo") != "lotto_design":
        raise RuntimeError(f"API caiu no fallback em {k},{t}: modo={dados.get('modo')}")
    blocos = [sorted(int(x) for x in a) for a in dados["apostas"]]
    return blocos, dados.get("lottoDesign") or {}


def verifica(blocos: list[list[int]], t: int, mascaras: np.ndarray) -> int:
    """Nº de alvos com pior caso < t (0 = design válido)."""
    melhor = np.zeros(mascaras.shape[0], dtype=np.uint8)
    for b in blocos:
        np.maximum(melhor, np.bitwise_count(mascaras & np.int64(sum(1 << (p - 1) for p in b))), out=melhor)
    return int((melhor < t).sum())


def limite_volume(k: int, t: int, v: int = V, m: int = M) -> int:
    cobertos = sum(
        math.comb(k, i) * math.comb(v - k, m - i)
        for i in range(t, min(k, m) + 1)
        if 0 <= m - i <= v - k
    )
    return math.ceil(math.comb(v, m) / cobertos)


def main() -> None:
    gravar = "--gravar" in sys.argv
    registro: dict = json.loads(REGISTRO.read_text(encoding="utf-8"))
    print(f"registro atual: {len(registro)} chaves")
    print("gerando alvos C(25,15)...", end=" ", flush=True)
    mascaras = alvos()
    print(f"{mascaras.shape[0]} alvos")

    novos: dict[str, dict] = {}
    for k, t in CASOS_T1:
        blocos = design_t1(k)
        falhas = verifica(blocos, t, mascaras)
        r = len(blocos)
        print(f"  {k:>2},{t:>2} t1  blocos={r} falhas={falhas}")
        assert falhas == 0, f"{k},{t}: design inválido"
        assert r == math.floor(M / (V - k)) + 1
        novos[f"{V},{k},{M},{t}"] = {
            "v": V, "k": k, "m": M, "t": t,
            "blocos": blocos,
            "fonte": FONTE_T1,
            "limiteInferior": r,
            "verificado": True,
        }

    for k, t in CASOS_API:
        blocos, info = design_api(k, t)
        falhas = verifica(blocos, t, mascaras)
        print(f"  {k:>2},{t:>2} api blocos={len(blocos)} falhas={falhas} verificado_api={info.get('verificado')}")
        assert falhas == 0, f"{k},{t}: design da API inválido"
        lb = max(limite_volume(k, t), int(info.get("limiteInferior") or 0))
        novos[f"{V},{k},{M},{t}"] = {
            "v": V, "k": k, "m": M, "t": t,
            "blocos": blocos,
            "fonte": FONTE_API,
            "limiteInferior": lb,
            "verificado": True,
        }

    alterados = 0
    for chave, novo in novos.items():
        atual = registro.get(chave)
        if atual and len(atual["blocos"]) <= len(novo["blocos"]):
            print(f"  mantido {chave}: {len(atual['blocos'])} <= {len(novo['blocos'])}")
            continue
        registro[chave] = novo
        alterados += 1

    print(f"\n{len(novos)} verificados, {alterados} gravados, registro final: {len(registro)} chaves")
    if not gravar:
        print("dry-run (use --gravar)")
        return
    REGISTRO.write_text(
        json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"escrito {REGISTRO} ({REGISTRO.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
