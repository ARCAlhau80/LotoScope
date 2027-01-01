#!/usr/bin/env python3
"""
Importa coverings C(v,k,t) verificados do La Jolla Covering Repository (Zenodo).

Fonte: https://zenodo.org/records/24119701  (DOI 10.5281/zenodo.10779736, CC-BY-4.0)
Arquivos: coverdata.json (metadados: tamanho, limite inferior, histórico) e
covers.json (~4 GB, todos os blocos). Como covers.json é enorme, o script usa
HTTP Range para baixar apenas a janela de bytes ao redor da chave desejada.

Uso:
  python tools/importar_covering_repository.py --spec 4,2,5,25
  python tools/importar_covering_repository.py --loteria megasena --spec 6,4,7,25
  python tools/importar_covering_repository.py --spec 6,4,7,14 --dry-run

Cada design importado é verificado exaustivamente (todos os C(v,t) subconjuntos
precisam estar contidos em algum bloco) antes de ser gravado, e recebe sha256,
fonte, licença e limite inferior.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import itertools
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

DEFAULT_RECORD = "24119701"
ZENODO_API = "https://zenodo.org/api/records/{record}"
KEY_RE = re.compile(r'"C\((\d+),(\d+),(\d+)\)": \[')


def run_curl(url: str, byte_range: str | None = None, timeout: int = 120) -> bytes:
    cmd = ["curl.exe", "-s", "-L", "-A", "LotoScope-Covering-Importer/1.0"]
    if byte_range:
        cmd += ["-r", byte_range]
    cmd.append(url)
    for tentativa in range(3):
        proc = subprocess.run(cmd, capture_output=True, timeout=timeout)
        if proc.returncode == 0 and proc.stdout:
            return proc.stdout
        time.sleep(1 + tentativa)
    raise RuntimeError(f"Falha ao baixar {url} ({byte_range})")


def urls_do_registro(record: str) -> dict[str, str]:
    raw = run_curl(ZENODO_API.format(record=record), timeout=60)
    data = json.loads(raw)
    files = {}
    for f in data.get("files", []):
        link = (f.get("links") or {}).get("self") or (f.get("links") or {}).get("content")
        if link and f.get("key"):
            files[f["key"]] = link
    if "coverdata.json" not in files or "covers.json" not in files:
        raise RuntimeError("Registro Zenodo não contém coverdata.json/covers.json")
    return files


def garantir_coverdata(cache_dir: Path, record: str, url: str) -> dict:
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / f"coverdata-{record}.json"
    if not path.exists() or path.stat().st_size < 1000:
        raw = run_curl(url, timeout=120)
        path.write_bytes(raw)
    return json.loads(path.read_text(encoding="utf-8"))


def estimar_offset(meta: dict, v: int, k: int, t: int, bytes_por_bloco: float) -> tuple[int, int]:
    chave = f"C({v},{k},{t})"
    chaves = list(meta.keys())
    if chave not in meta:
        raise KeyError(f"{chave} não existe no coverdata")
    idx = chaves.index(chave)
    blocos_antes = sum(int(meta[x].get("size", 0)) for x in chaves[:idx])
    # cabeçalhos de chave ocupam pouco; blocos têm ~15-21 bytes cada.
    estimativa = int(blocos_antes * bytes_por_bloco + idx * 16)
    return estimativa, int(meta[chave].get("size", 0))


def ler_janela(covers_url: str, estimativa: int, janela: int) -> tuple[str, int]:
    ini = max(0, estimativa - janela)
    fim = estimativa + janela
    raw = run_curl(covers_url, f"{ini}-{fim}", timeout=180)
    return raw.decode("utf-8", "replace"), ini


def extrair_cover(meta: dict, covers_url: str, v: int, k: int, t: int) -> list[list[int]]:
    estimativa, _tamanho = estimar_offset(meta, v, k, t, bytes_por_bloco=19.5)
    marker = f'"C({v},{k},{t})": ['
    dec = json.JSONDecoder()
    janela = max(3_000_000, int(estimativa * 0.12))
    for _ in range(4):
        chunk, base = ler_janela(covers_url, estimativa, janela)
        pos = chunk.find(marker)
        if pos >= 0:
            arr_start = base + pos + len(marker) - 1
            # Se a chave caiu perto do fim do chunk, garante o array completo.
            local_start = pos + len(marker) - 1
            try:
                blocks, _end = dec.raw_decode(chunk, local_start)
            except json.JSONDecodeError:
                chunk, base = ler_janela(covers_url, estimativa + janela, janela * 2)
                pos = chunk.find(marker)
                if pos < 0:
                    raise RuntimeError(f"Chave {v},{k},{t} encontrada mas array incompleto")
                blocks, _end = dec.raw_decode(chunk, pos + len(marker) - 1)
            return blocks
        # Se não achou, decide se estimativa está antes ou depois pelo primeiro
        # cabeçalho de chave presente no chunk.
        achados = list(KEY_RE.finditer(chunk))
        if not achados:
            janela *= 2
            continue
        first = next((m for m in achados if base + m.start() >= estimativa - janela), achados[0])
        fv, fk, ft = map(int, first.groups())
        alvo = (k, t, v)
        atual = (fk, ft, fv)
        if atual > alvo:
            estimativa = max(0, base + first.start() - janela)
        else:
            estimativa = base + first.start() + janela
        janela = max(3_000_000, int(janela * 1.25))
    raise RuntimeError(f"Não foi possível localizar C({v},{k},{t}) com a janela atual")


def verificar_cobertura(v: int, k: int, t: int, blocks: list[list[int]]) -> None:
    vistos = set()
    for b in blocks:
        if len(b) != k or len(set(b)) != k or min(b) < 1 or max(b) > v:
            raise ValueError(f"Bloco inválido em C({v},{k},{t}): {b}")
        for sub in itertools.combinations(sorted(b), t):
            vistos.add(sub)
    total = sum(1 for _ in itertools.combinations(range(1, v + 1), t))
    if len(vistos) != total:
        raise ValueError(f"C({v},{k},{t}) inválido: {len(vistos)}/{total} subconjuntos cobertos")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--loteria", default="megasena", help="nome do arquivo covers-<loteria>.json")
    ap.add_argument("--record", default=DEFAULT_RECORD, help="ID do registro Zenodo")
    ap.add_argument("--spec", action="append", required=True, metavar="K,T,V_MIN,V_MAX",
                    help="ex.: 6,4,7,25 (pode repetir)")
    ap.add_argument("--cache-dir", default=str(Path(__file__).resolve().parent.parent / ".cache" / "covering-repository"))
    ap.add_argument("--out", default=None, help="arquivo de saída (default dashboard/src/data/covers-<loteria>.json)")
    ap.add_argument("--dry-run", action="store_true", help="verifica mas não grava")
    ap.add_argument("--force", action="store_true", help="substitui design existente mesmo se maior")
    args = ap.parse_args()

    root = Path(__file__).resolve().parent.parent
    out_path = Path(args.out) if args.out else root / "dashboard" / "src" / "data" / f"covers-{args.loteria}.json"
    cache_dir = Path(args.cache_dir)

    files = urls_do_registro(args.record)
    meta = garantir_coverdata(cache_dir, args.record, files["coverdata.json"])
    covers_url = files["covers.json"]
    destino = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}

    specs = []
    for spec in args.spec:
        k, t, vmin, vmax = [int(x.strip()) for x in spec.split(",")]
        specs.append((k, t, vmin, vmax))

    importados = 0
    atualizados = 0
    ignorados = 0
    agora = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    for k, t, vmin, vmax in specs:
        for v in range(vmin, vmax + 1):
            chave_meta = f"C({v},{k},{t})"
            if chave_meta not in meta:
                print(f"[skip] {chave_meta} não existe no coverdata", flush=True)
                ignorados += 1
                continue
            blocks = extrair_cover(meta, covers_url, v, k, t)
            verificar_cobertura(v, k, t, blocks)
            chave = f"{v},{k},{t}"
            existente = destino.get(chave)
            if existente and not args.force and len(existente.get("blocos", [])) <= len(blocks):
                print(f"[ok] C({v},{k},{t}) = {len(blocks)} blocos (existente {len(existente.get('blocos', []))} mantido)", flush=True)
                ignorados += 1
                continue
            novo = {
                "v": v,
                "k": k,
                "t": t,
                "blocos": blocks,
                "limiteInferior": meta[chave_meta].get("low_bd"),
                "fonte": "La Jolla Covering Repository (Zenodo DOI 10.5281/zenodo.10779736)",
                "fonteUrl": f"https://zenodo.org/records/{args.record}",
                "licenca": "CC-BY-4.0",
                "verificado": True,
                "sha256": hashlib.sha256(json.dumps(blocks, separators=(",", ":")).encode()).hexdigest(),
                "importadoEm": agora,
            }
            if existente:
                atualizados += 1
            else:
                importados += 1
            destino[chave] = novo
            print(f"[importado] C({v},{k},{t}) = {len(blocks)} blocos (LB {novo['limiteInferior']})", flush=True)

    if not args.dry_run:
        out_path.write_text(json.dumps(destino, ensure_ascii=False), encoding="utf-8")
        print(f"Gravado {out_path} ({out_path.stat().st_size} bytes)")
    print(f"Resumo: novos={importados}, atualizados={atualizados}, mantidos/ignorados={ignorados}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
