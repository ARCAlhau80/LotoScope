#!/usr/bin/env python3
"""Importa os fechamentos do POOL (k=5) para o modo Cruzamento.

O modo Cruzamento usa um fechamento L(v,5,5,t) sobre o pool de dezenas da
janela e cruza com cada dezena ausente. Este script baixa os designs
publicados no LDDr (lottodesigns.altervista.org), verifica exaustivamente e
grava em dashboard/src/data/lotto-pool.json.

Para v > 20 em t=4 o LDDr aponta para o WeEf (fora do ar). Esses casos ficam
para o engine.py / preenchimento manual; o script só publica o que verificou.

Uso:
  python tools/designgen/importar_pool_covers.py
  python tools/designgen/importar_pool_covers.py --vmin 5 --vmax 30 --ts 3,4
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data" / "lotto-pool.json"
CACHE = Path(tempfile.gettempdir()) / "lotoscope-pool-covers"

URL = "https://lottodesigns.altervista.org/FilesTXT/V{v}/{v},05,0{t},05%20combs.txt"


def baixar(v: int, t: int) -> str | None:
    cache = CACHE / f"{v}-{t}.txt"
    if cache.exists() and cache.stat().st_size > 0:
        return cache.read_text(encoding="utf-8", errors="replace")
    url = URL.format(v=v, t=t)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LotoScope/1.0"})
        with urllib.request.urlopen(req, timeout=45) as resp:
            bruto = resp.read()
    except Exception:
        return None
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(bruto)
    return bruto.decode("utf-8", errors="replace")


def extrair(texto: str, v: int, t: int) -> list[list[int]] | None:
    blocos = []
    for linha in texto.splitlines():
        nums = [int(x) for x in re.findall(r"\d+", linha)]
        if len(nums) != 5:
            continue
        if len(set(nums)) != 5:
            continue
        if any(n < 1 or n > v for n in nums):
            continue
        blocos.append(sorted(nums))
    return blocos or None


def verificar(v: int, t: int, blocos: list[list[int]]) -> tuple[int, int, int]:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import engine  # noqa: E402

    alvos = engine.mascaras(v, 5)
    masks = [engine.para_bloco([x - 1 for x in b]) for b in blocos]
    return engine.verificar(alvos, t, masks)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--vmin", type=int, default=5)
    ap.add_argument("--vmax", type=int, default=30)
    ap.add_argument("--ts", default="3,4")
    ap.add_argument("--gravar", action="store_true")
    args = ap.parse_args()
    ts = [int(x) for x in args.ts.split(",") if x.strip()]

    registro: dict[str, dict] = {}
    if DADOS.exists():
        try:
            registro = json.loads(DADOS.read_text(encoding="utf-8"))
        except Exception:
            registro = {}

    importados = 0
    for v in range(args.vmin, args.vmax + 1):
        for t in ts:
            if t >= v:
                continue
            texto = baixar(v, t)
            if texto is None:
                print(f"{v},{t}: indisponivel no LDDr")
                continue
            blocos = extrair(texto, v, t)
            if not blocos:
                print(f"{v},{t}: arquivo sem blocos validos")
                continue
            pior, falhas, total = verificar(v, t, blocos)
            if falhas:
                print(f"{v},{t}: INVALIDO ({falhas}/{total})")
                continue
            chave = f"{v},{t}"
            atual = registro.get(chave)
            if atual and len(atual.get("blocos", [])) <= len(blocos):
                print(f"{v},{t}: mantido ({len(atual['blocos'])} <= {len(blocos)})")
                continue
            registro[chave] = {
                "v": v,
                "k": 5,
                "t": t,
                "m": 5,
                "blocos": blocos,
                "fonte": f"lottodesigns.altervista.org — L({v},5,5,{t})",
                "verificado": True,
                "metodo": f"verificacao exaustiva de {total:,} sorteios",
            }
            importados += 1
            print(f"{v},{t}: {len(blocos)} blocos, pior={pior}, {total:,} sorteios")

    if args.gravar:
        DADOS.parent.mkdir(parents=True, exist_ok=True)
        DADOS.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(f"gravado: {DADOS} ({len(registro)} entradas, {importados} novas)")
    else:
        print(f"(dry-run: {importados} novas; use --gravar)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
