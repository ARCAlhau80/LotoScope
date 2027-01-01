#!/usr/bin/env python3
"""Importa/otimiza L(v,k,k,t) da Lotofacil (t=12..14) do LDDr para todos os
pares fixos/excluidos (f=0..t-1, x=0..9).

Verifica cada design exaustivamente com `verificar_kigualm` (complemento).
T=15 e cobertura completa por enumeracao (t=m=k) e nao e armazenado no registro.
"""
from __future__ import annotations

import json
import math
import subprocess
import tempfile
from pathlib import Path

import sys

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import importar_lottodesigns as ild  # noqa: E402

REG = RAIZ / "dashboard" / "src" / "data" / "lotto-lotofacil.json"
VERIF = Path(r"C:\Users\AR CALHAU\AppData\Local\Temp\opencode\verificar_kigualm.exe")


def volume_lb(v: int, k: int, m: int, t: int) -> int:
    per = sum(
        math.comb(k, i) * math.comb(v - k, m - i)
        for i in range(t, min(k, m) + 1)
        if 0 <= m - i <= v - k
    )
    return math.ceil(math.comb(v, m) / per) if per else 0


def main() -> int:
    reg = json.loads(REG.read_text(encoding="utf-8"))
    tables: dict[tuple[int, int, int], dict] = {}

    def get_table(k: int, t: int, m: int):
        key = (k, t, m)
        if key not in tables:
            try:
                tables[key] = ild.ler_tabela(k, t, m)
            except Exception as e:
                print(f"tabela {key}: {e}", flush=True)
                tables[key] = {}
        return tables[key]

    imported = improved = 0
    failed = []
    skipped_no_url = []
    total_new_blocks = 0
    for T in (12, 13, 14):
        nT = 0
        for f in range(0, T):
            vbase = 25 - f
            k = m = 15 - f
            t = T - f
            for x in range(0, 10):
                v = vbase - x
                if t <= 0 or v < m or t <= k + m - v:
                    continue  # trivial / pigeonhole
                chave = f"{v},{k},{m},{t}"
                meta = get_table(k, t, m).get(v)
                if not meta or meta.get("b") is None:
                    continue
                rec = int(meta["b"])
                atual = reg.get(chave)
                if atual is not None and len(atual["blocos"]) <= rec:
                    continue
                if not meta.get("url"):
                    skipped_no_url.append(chave)
                    continue
                try:
                    blocos = ild.ler_design(meta["url"], v, k)
                    if len(blocos) != rec:
                        raise ValueError(f"tabela diz {rec} blocos, arquivo tem {len(blocos)}")
                    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as tf:
                        tf.write("\n".join(" ".join(str(y) for y in b) for b in blocos) + "\n")
                        tmp = tf.name
                    res = subprocess.run([str(VERIF), str(v), str(k), str(t), tmp], capture_output=True, text=True, timeout=120)
                    Path(tmp).unlink(missing_ok=True)
                    if res.returncode != 0 or "falhas=0" not in res.stdout:
                        raise ValueError(f"verificacao falhou: {res.stdout.strip()} {res.stderr.strip()}")
                except Exception as e:
                    failed.append((chave, str(e)))
                    print(f"FALHA {chave}: {e}", flush=True)
                    continue
                lb_pub = int(meta.get("lb") or 0)
                lb = max(lb_pub, volume_lb(v, k, m, t))
                metodo_lb = meta.get("lb_metodo") or ""
                fonte_lb = (
                    f"tabela publicada ({metodo_lb})" if lb_pub and metodo_lb
                    else "tabela publicada" if lb_pub
                    else "limite volumetrico"
                )
                if atual and int(atual.get("limiteInferior") or 0) >= lb:
                    lb = int(atual["limiteInferior"])
                    fonte_lb = atual.get("limiteFonte", "limite anterior")
                autor = meta.get("autor") or "arquivo Lotto Designs"
                data = meta.get("data") or ""
                fonte = f"lottodesigns.altervista.org - {autor}" + (f" ({data})" if data else "")
                reg[chave] = {
                    "v": v, "k": k, "m": m, "t": t,
                    "blocos": blocos,
                    "fonte": fonte,
                    "limiteInferior": lb,
                    "verificado": True,
                    "metodo": "importado de lottodesigns.altervista.org; verificacao exaustiva propria por complemento",
                    "seed": 0,
                    "tempoMs": 0,
                    "origemUrl": meta["url"],
                    "limiteFonte": fonte_lb,
                }
                if atual is None:
                    imported += 1
                    print(f"T={T} +{chave}: {len(blocos)} blocos (LB {lb})", flush=True)
                else:
                    improved += 1
                    print(f"T={T} {chave}: {len(atual['blocos'])} -> {len(blocos)} blocos (LB {lb})", flush=True)
                nT += 1
                total_new_blocks += len(blocos)
        print(f"=== T={T}: atualizados {nT} ===", flush=True)

    REG.write_text(json.dumps(reg, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"TOTAL novos={imported} melhorados={improved} blocos_adicionados={total_new_blocks} falhas={len(failed)} sem_url={len(skipped_no_url)}")
    if failed:
        print("FALHAS:", failed)
    if skipped_no_url:
        print("SEM URL:", skipped_no_url)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
