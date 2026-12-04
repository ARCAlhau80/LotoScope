#!/usr/bin/env python3
"""Importa os sistemas WeEf (6/v/B) que cobrem o alvo t=4 da Mega-Sena.

O arquivo lottodesigns.altervista.org nao hospeda o design para alguns v de
t=4; a linha da tabela aponta para o site do WeEf. Este script baixa a pagina
do sistema em sportloto4all.pro, extrai os blocos, verifica exaustivamente com
o motor e publica no registro se for menor que o design atual.

Paginas usadas (v -> id em sportloto4all.pro/content/view/<id>/20/):

  20 -> 287   (6/20/66)
  21 -> 288   (6/21/80)
  22 -> 289   (6/22/101)
  23 -> 290   (6/23/121)
  24 -> 247   (6/24/143)

Limites inferiores: tabela de lottodesigns (J.A. Bate, 1978). Eles sao
provas publicadas, mais fortes que o limite volumetrico do motor.

Uso
---
  python tools/designgen/importar_weef.py [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data"
CACHE = Path(tempfile.gettempdir()) / "weef-cache"

# v -> (id da pagina, limite inferior publicado por Bate 1978)
PAGINAS: dict[int, tuple[int, int]] = {
    20: (287, 34),
    21: (288, 42),
    22: (289, 52),
    23: (290, 63),
    24: (247, 75),
}


def baixar(url: str, destino: Path) -> bytes:
    if destino.exists() and destino.stat().st_size > 0:
        return destino.read_bytes()
    destino.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "LotoScope/1.0"})
    with urllib.request.urlopen(req, timeout=90) as resp:
        dados = resp.read()
    destino.write_bytes(dados)
    return dados


def extrair_blocos(html: bytes, v: int, k: int) -> list[list[int]]:
    texto = html.decode("cp1251", "replace")
    pres = re.findall(r"<pre[^>]*>(.*?)</pre>", texto, re.S | re.I)
    if not pres:
        raise ValueError("pagina sem <pre>")
    blocos: list[list[int]] = []
    for linha in pres[0].splitlines():
        limpa = re.sub(r"<[^>]+>", " ", linha)
        nums = [int(x) for x in re.findall(r"\d+", limpa)]
        if len(nums) != k:
            continue
        if len(set(nums)) != k or min(nums) < 1 or max(nums) > v:
            raise ValueError(f"bloco invalido: {nums}")
        blocos.append(sorted(nums))
    if not blocos:
        raise ValueError("nenhum bloco de 6 dezenas encontrado")
    if len({tuple(b) for b in blocos}) != len(blocos):
        raise ValueError("bloco duplicado")
    return blocos


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loteria", default="megasena")
    ap.add_argument("--m", type=int, default=6)
    ap.add_argument("--k", type=int, default=6)
    ap.add_argument("--t", type=int, default=4)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import engine  # noqa: E402

    registro_path = DADOS / f"lotto-{args.loteria}.json"
    registro = json.loads(registro_path.read_text(encoding="utf-8"))
    atualizados = 0

    for v, (pagina, lb) in PAGINAS.items():
        url = f"https://sportloto4all.pro/content/view/{pagina}/20/"
        cache = CACHE / f"{pagina}.html"
        html = baixar(url, cache)
        blocos = extrair_blocos(html, v, args.k)
        alvos = engine.mascaras(v, args.m)
        blocos0 = [engine.para_bloco([x - 1 for x in b]) for b in blocos]
        pior, falhas, total = engine.verificar(alvos, args.t, blocos0)
        if falhas:
            print(f"{v}: REJEITADO ({falhas}/{total} sem cobertura)")
            continue
        if lb > len(blocos):
            print(f"{v}: REJEITADO (LB {lb} > {len(blocos)} blocos)")
            continue

        chave = f"{v},{args.k},{args.m},{args.t}"
        atual = registro.get(chave)
        if atual and len(atual["blocos"]) <= len(blocos):
            print(f"{v}: mantido ({len(atual['blocos'])} <= {len(blocos)})")
            continue
        autor = f"WeEf's Lotto-System 6/{v}/{len(blocos)}"
        registro[chave] = {
            "v": v, "k": args.k, "m": args.m, "t": args.t,
            "blocos": blocos,
            "fonte": f"sportloto4all.pro — {autor}",
            "limiteInferior": lb,
            "verificado": True,
            "metodo": (
                f"importado de sportloto4all.pro; "
                f"verificacao exaustiva de {total:,} sorteios"
            ),
            "seed": 0,
            "tempoMs": 0,
            "origemUrl": url,
            "limiteFonte": "tabela publicada (J.A. Bate, 1978)",
        }
        atualizados += 1
        anterior = len(atual["blocos"]) if atual else 0
        print(f"{v}: {anterior} -> {len(blocos)} blocos (LB {lb})")

    if not args.dry_run:
        registro_path.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    print(f"\natualizados: {atualizados}")
    if args.dry_run:
        print("(dry-run: nada gravado)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
