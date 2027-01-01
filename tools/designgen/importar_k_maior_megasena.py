#!/usr/bin/env python3
"""Importa designs L(v,k,6,t) com k > 6 (apostas múltiplas) para a Mega-Sena.

Fonte: arquivo Lotto Designs (lottodesigns.altervista.org). Cada arquivo é
baixado, verificado exaustivamente por rank colex (`verificar_m6.py`) e só é
publicado no registro se cobrir 100% dos C(v,6) sorteios e for menor que o
design atual (ou inexistente).

Uso (exemplo foco k=10):
    python tools/designgen/importar_k_maior_megasena.py --k 10 --vmin 10 --vmax 60 --tmin 3 --tmax 5 --max-blocos 5000
    python tools/designgen/importar_k_maior_megasena.py --k 10 --v 40,42,45
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data"
sys.path.insert(0, str(Path(__file__).resolve().parent))

import importar_lottodesigns as ild  # noqa: E402
from verificar_m6 import verificar_lotto_m6  # noqa: E402


def _volume_lb(v: int, k: int, t: int) -> int:
    por_bloco = 0
    for i in range(max(t, 0), min(k, 6) + 1):
        if 6 - i <= v - k:
            por_bloco += math.comb(k, i) * math.comb(v - k, 6 - i)
    return math.ceil(math.comb(v, 6) / por_bloco) if por_bloco else 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loteria", default="megasena")
    ap.add_argument("--k", type=int, default=10, help="tamanho do bloco (aposta múltipla); default 10")
    ap.add_argument("--v", default="", help="lista de v separada por vírgula (ignora vmin/vmax)")
    ap.add_argument("--vmin", type=int, default=10)
    ap.add_argument("--vmax", type=int, default=60)
    ap.add_argument("--tmin", type=int, default=3)
    ap.add_argument("--tmax", type=int, default=5)
    ap.add_argument("--max-blocos", type=int, default=5000)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--partial-out", default="", help="grava apenas as entradas novas num JSON parcial (para merge paralelo)")
    args = ap.parse_args()

    k = args.k
    if k <= 6:
        print("k deve ser > 6 neste importador (use importar_lottodesigns.py para k=6).")
        return 2
    vs_fixos = sorted({int(x) for x in args.v.split(",") if x.strip()}) if args.v else None
    registro_path = DADOS / f"lotto-{args.loteria}.json"
    registro = json.loads(registro_path.read_text(encoding="utf-8"))

    importados = 0
    melhorados = 0
    pulados = 0
    falhas: list[str] = []
    total_blocos_verificados = 0
    novos_parciais: dict = {}

    for t in range(args.tmin, args.tmax + 1):
        if t > min(k, 6):
            continue
        try:
            tabela = ild.ler_tabela(k, t, 6)
        except Exception as exc:
            print(f"tabela {k},{t},6 indisponível: {exc}")
            continue
        vs = vs_fixos if vs_fixos is not None else list(range(args.vmin, args.vmax + 1))
        for v in vs:
            meta = tabela.get(v)
            if not meta or not meta.get("url") or not meta.get("b"):
                continue
            b = int(meta["b"])
            if b > args.max_blocos:
                pulados += 1
                continue
            chave = f"{v},{k},6,{t}"
            atual = registro.get(chave)
            atual_n = len(atual.get("blocos", [])) if atual else None
            if atual is not None and atual_n <= b:
                # Só atualiza limite inferior se o publicado for mais forte.
                lb_novo = max(int(meta.get("lb") or 0), _volume_lb(v, k, t))
                if lb_novo > int(atual.get("limiteInferior") or 0) and lb_novo <= atual_n:
                    atual["limiteInferior"] = lb_novo
                    atual["limiteFonte"] = "tabela publicada"
                    novos_parciais[chave] = atual
                continue
            try:
                blocos = ild.ler_design(meta["url"], v, k)
            except Exception as exc:
                falhas.append(f"{chave}: download/parse: {exc}")
                continue
            if len(blocos) != b:
                print(f"  AVISO {chave}: tabela diz {b}, arquivo tem {len(blocos)}")
            t0 = time.time()
            pior, nfalhas, total = verificar_lotto_m6(v, k, blocos, t)
            dt = time.time() - t0
            if nfalhas:
                falhas.append(f"{chave}: {nfalhas}/{total} sorteios sem cobertura")
                continue
            lb = max(int(meta.get("lb") or 0), _volume_lb(v, k, t))
            if lb > len(blocos):
                falhas.append(f"{chave}: LB {lb} > {len(blocos)} blocos")
                continue
            autor = (meta.get("autor") or "arquivo Lotto Designs").strip()
            data = (meta.get("data") or "").strip()
            fonte = f"lottodesigns.altervista.org - {autor}" + (f" ({data})" if data else "")
            entrada = {
                "v": v,
                "k": k,
                "m": 6,
                "t": t,
                "blocos": blocos,
                "fonte": fonte,
                "limiteInferior": lb,
                "verificado": True,
                "metodo": (
                    f"importado de lottodesigns.altervista.org; verificacao exaustiva propria "
                    f"de {total:,} sorteios (rank colex, m=6)"
                ),
                "seed": 0,
                "tempoMs": int(dt * 1000),
                "origemUrl": meta["url"],
                "limiteFonte": "tabela publicada" if meta.get("lb") else "limite volumetrico",
            }
            registro[chave] = entrada
            novos_parciais[chave] = entrada
            importados += 1
            total_blocos_verificados += len(blocos)
            if atual is not None:
                melhorados += 1
            gap = len(blocos) / lb if lb else 0.0
            print(
                f"{chave}: {'melhorado' if atual is not None else 'novo'} "
                f"{len(blocos)} blocos (LB {lb}, gap {gap:.2f}x) verificado em {dt:.1f}s",
                flush=True,
            )

    if not args.dry_run and args.partial_out:
        pp = Path(args.partial_out)
        pp.write_text(
            json.dumps({"k": k, "entries": novos_parciais}, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        print(f"Parcial gravado: {pp} ({len(novos_parciais)} entradas)")
    elif not args.dry_run and novos_parciais:
        # aplica também eventuais melhorias de LB em chaves existentes
        for chave, entrada in novos_parciais.items():
            registro[chave] = entrada
        tmp = registro_path.with_suffix(".json.tmp")
        tmp.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        tmp.replace(registro_path)
        print(f"Registro gravado: {registro_path} ({registro_path.stat().st_size / 1e6:.2f} MB)")
    print(
        f"k={k}: novos/melhorados={importados} (melhorados={melhorados}) | "
        f"blocos verificados={total_blocos_verificados} | pulados(>max)={pulados} | "
        f"falhas={len(falhas)}"
    )
    for f in falhas[:20]:
        print("  FALHA:", f)
    if args.dry_run:
        print("(dry-run: nada gravado)")
    return 1 if falhas else 0


if __name__ == "__main__":
    raise SystemExit(main())
