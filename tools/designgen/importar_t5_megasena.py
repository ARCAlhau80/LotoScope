#!/usr/bin/env python3
"""Importa designs L(v,6,6,5) (garantia de QUINA) da Mega-Sena do arquivo
Lotto Designs (lottodesigns.altervista.org) para v = 40, 42, 45.

Só trata t=5 (acima de t=4). t=6 não é design reduzido: L(v,6,6,6)=C(v,6)
(cobertura completa, milhões de apostas) e fica fora do registro.

A verificação é exaustiva usando rank colex vetorizado (verificar_t5.py), que
confere todos os C(v,6) sorteios (até 8.145.060 para v=45).

Uso:
    python tools/designgen/importar_t5_megasena.py
    python tools/designgen/importar_t5_megasena.py --v 40,42,45 --dry-run
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data"
sys.path.insert(0, str(Path(__file__).resolve().parent))

import importar_lottodesigns as ild  # noqa: E402
from verificar_t5 import verificar_lotto_k6_t5  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loteria", default="megasena")
    ap.add_argument("--v", default="40,42,45")
    ap.add_argument("--t", type=int, default=5, help="apenas t=5 (=4+1) é suportado")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if args.t != 5:
        print("Este importador cobre apenas t=5 (acima de t=4); t=6 é cobertura completa.")
        return 2

    registro_path = DADOS / f"lotto-{args.loteria}.json"
    registro = json.loads(registro_path.read_text(encoding="utf-8")) if registro_path.exists() else {}
    tabela = ild.ler_tabela(6, 5, 6)
    alvos_v = sorted({int(x) for x in args.v.split(",") if x.strip()})
    erro = False

    for v in alvos_v:
        meta = tabela.get(v)
        if not meta or not meta.get("url"):
            print(f"L({v},6,6,5): sem design disponível no arquivo (pulado)")
            continue
        print(f"Baixando L({v},6,6,5) de {meta['url']} ...", flush=True)
        blocos = ild.ler_design(meta["url"], v, 6)
        if meta.get("b") and len(blocos) != meta["b"]:
            print(f"  AVISO: tabela diz {meta['b']} blocos, arquivo tem {len(blocos)}")
        t0 = time.time()
        pior, falhas, total = verificar_lotto_k6_t5(v, blocos)
        dt = time.time() - t0
        if falhas:
            print(f"  FALHA: {falhas}/{total} sorteios sem cobertura (pior={pior}) — não publicado")
            erro = True
            continue
        lb_vol = 0  # limite publicado do arquivo é mais forte (Schönheim/Bate)
        lb = max(int(meta.get("lb") or 0), lb_vol)
        chave = f"{v},6,6,5"
        atual = registro.get(chave)
        if atual and len(atual.get("blocos", [])) <= len(blocos):
            print(f"  mantido atual ({len(atual['blocos'])} <= {len(blocos)})")
            if lb > int(atual.get("limiteInferior") or 0):
                atual["limiteInferior"] = lb
                atual["limiteFonte"] = "tabela publicada"
            continue
        if lb > len(blocos):
            print(f"  FALHA: LB {lb} > {len(blocos)} blocos")
            erro = True
            continue
        autor = (meta.get("autor") or "arquivo Lotto Designs").strip()
        data = (meta.get("data") or "").strip()
        fonte = f"lottodesigns.altervista.org - {autor}" + (f" ({data})" if data else "")
        registro[chave] = {
            "v": v,
            "k": 6,
            "m": 6,
            "t": 5,
            "blocos": blocos,
            "fonte": fonte,
            "limiteInferior": lb,
            "verificado": True,
            "metodo": (
                f"importado de lottodesigns.altervista.org; "
                f"verificacao exaustiva propria de {total:,} sorteios (rank colex)"
            ),
            "seed": 0,
            "tempoMs": int(dt * 1000),
            "origemUrl": meta["url"],
            "limiteFonte": "tabela publicada",
        }
        gap = len(blocos) / lb if lb else 0.0
        print(
            f"  OK: {len(blocos)} blocos verificados em {dt:.1f}s "
            f"({total:,} sorteios) | LB {lb} | gap {gap:.2f}x"
        )

    if not args.dry_run and not erro:
        tmp = registro_path.with_suffix(".json.tmp")
        tmp.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        tmp.replace(registro_path)
        print(f"Registro gravado: {registro_path} ({registro_path.stat().st_size / 1e6:.1f} MB)")
    elif args.dry_run:
        print("(dry-run: nada gravado)")
    return 1 if erro else 0


if __name__ == "__main__":
    raise SystemExit(main())
