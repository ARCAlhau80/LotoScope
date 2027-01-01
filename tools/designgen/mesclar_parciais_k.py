"""Mescla JSONs parciais gerados por importar_k_maior_megasena.py --partial-out."""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--registro", default="dashboard/src/data/lotto-megasena.json")
    ap.add_argument("parciais", nargs="+")
    args = ap.parse_args()
    path = Path(args.registro)
    registro = json.loads(path.read_text(encoding="utf-8"))
    antes = len(registro)
    adicionados = 0
    for pp in args.parciais:
        dados = json.loads(Path(pp).read_text(encoding="utf-8"))
        entries = dados.get("entries", {})
        for chave, entrada in entries.items():
            atual = registro.get(chave)
            if atual is None:
                adicionados += 1
            elif len(entrada.get("blocos", [])) > len(atual.get("blocos", [])):
                continue
            registro[chave] = entrada
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(
        json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    tmp.replace(path)
    print(
        f"registro {antes} -> {len(registro)} chaves (+{adicionados}); "
        f"tamanho {path.stat().st_size / 1e6:.2f} MB"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
