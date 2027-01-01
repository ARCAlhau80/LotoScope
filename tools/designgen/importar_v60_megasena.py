#!/usr/bin/env python3
"""Importa e verifica exaustivamente os lotto designs L(60,6,6,t) do LDDr.

Importa os arquivos gratuitos do Lotto Designs archive para o universo cheio
da Mega-Sena:
  - t=3: 317 blocos (substitui o design próprio de 856 blocos)
  - t=4: 8.327 blocos
  - t=5: 420.445 blocos

Verificação exaustiva própria:
  - t=3/4: verificar_m6.verificar_lotto_m6 (rank colex geral)
  - t=5: verificar_t5.verificar_lotto_k6_t5 (rank colex vetorizado por bloco)
Os recordes atuais do Covering Repository (312 / 8.305 / 419.777) estão atrás
de assinatura/não têm arquivo livre; ficam registrados como referência.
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
from verificar_m6 import verificar_lotto_m6  # noqa: E402
from verificar_t5 import verificar_lotto_k6_t5  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ts", default="3,4,5")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    ts = [int(x) for x in args.ts.split(",") if x.strip()]

    registro_path = DADOS / "lotto-megasena.json"
    registro = json.loads(registro_path.read_text(encoding="utf-8"))
    erros = 0

    for t in ts:
        tabela = ild.ler_tabela(6, t, 6)
        meta = tabela.get(60)
        if not meta or not meta.get("url"):
            print(f"L(60,6,6,{t}): sem design disponível no LDDr")
            continue
        print(f"Baixando L(60,6,6,{t}) ({meta.get('b')} blocos) de {meta['url']} ...", flush=True)
        blocos = ild.ler_design(meta["url"], 60, 6)
        if meta.get("b") and len(blocos) != int(meta["b"]):
            print(f"  AVISO: tabela diz {meta['b']}, arquivo tem {len(blocos)}")
        t0 = time.time()
        if t == 5:
            pior, falhas, total = verificar_lotto_k6_t5(60, blocos)
            metodo_verif = "rank colex vetorizado (k=6,t=5)"
        else:
            pior, falhas, total = verificar_lotto_m6(60, 6, blocos, t)
            metodo_verif = "rank colex geral (m=6)"
        dt = time.time() - t0
        if falhas:
            print(f"  FALHA: {falhas}/{total} sorteios sem cobertura (pior={pior}) — não publicado")
            erros += 1
            continue
        lb = int(meta.get("lb") or 0)
        chave = f"60,6,6,{t}"
        atual = registro.get(chave)
        if atual is not None and len(atual.get("blocos", [])) <= len(blocos):
            print(f"  mantido atual {len(atual['blocos'])} <= {len(blocos)}")
            continue
        autor = (meta.get("autor") or "arquivo Lotto Designs").strip()
        data = (meta.get("data") or "").strip()
        fonte = f"lottodesigns.altervista.org - {autor}" + (f" ({data})" if data else "")
        registro[chave] = {
            "v": 60,
            "k": 6,
            "m": 6,
            "t": t,
            "blocos": blocos,
            "fonte": fonte,
            "limiteInferior": lb,
            "verificado": True,
            "metodo": (
                f"importado de lottodesigns.altervista.org; verificacao exaustiva propria "
                f"de {total:,} sorteios ({metodo_verif})"
            ),
            "seed": 0,
            "tempoMs": int(dt * 1000),
            "origemUrl": meta["url"],
            "limiteFonte": "tabela publicada",
        }
        antes = len(atual["blocos"]) if atual else None
        print(
            f"  OK: {len(blocos)} blocos (antes: {antes}) verificados em {dt:.1f}s "
            f"({total:,} sorteios, 0 falhas) | LB {lb} | gap {len(blocos)/lb if lb else 0:.2f}x",
            flush=True,
        )

    if not args.dry_run and erros == 0:
        tmp = registro_path.with_suffix(".json.tmp")
        tmp.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        tmp.replace(registro_path)
        print(f"Registro gravado: {registro_path} ({registro_path.stat().st_size / 1e6:.2f} MB)")
    return 1 if erros else 0


if __name__ == "__main__":
    raise SystemExit(main())
