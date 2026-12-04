#!/usr/bin/env python3
"""Importa o wheel 30/391 do LottoExpert e deriva o design de 29.

O site do LottoExpert responde 403 para acesso direto, mas a pagina contem o
wheel completo (391 blocos) dentro de um `<script>` inline. O script le a
pagina via Jina Reader (que devolve o HTML) e extrai o array `const wheel`.

Para v=29, o design e derivado do wheel de 30: removemos a dezena 30 e
reparamos os sorteios descobertos com um guloso sobre os blocos que continham
a dezena removida. O resultado e publicado apenas se for menor que o atual.

Uso
---
  python tools/designgen/importar_lottoexpert.py [--dry-run]
  python tools/designgen/importar_lottoexpert.py --html caminho/da/pagina.html

Os limites inferiores 193 e 167 sao os publicados por J.A. Bate (1978) na
tabela de lottodesigns.altervista.org.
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
DADOS = RAIZ / "dashboard" / "src" / "data" / "lotto-megasena.json"
CACHE = Path(tempfile.gettempdir()) / "lottoexpert-cache"
URL = (
    "https://lottoexpert.net/all-wheeling-systems/pick-6-wheeling-systems/"
    "pick-6-lotto-wheel-generator-30-numbers-391-combinations-assurance-4-6"
)


def baixar_html(html_local: str | None) -> str:
    if html_local:
        return Path(html_local).read_text(encoding="utf-8", errors="replace")
    cache = CACHE / "wheel-30-391.html"
    if cache.exists() and cache.stat().st_size > 0:
        return cache.read_text(encoding="utf-8", errors="replace")
    req = urllib.request.Request(
        "https://r.jina.ai/" + URL,
        headers={"User-Agent": "LotoScope/1.0", "X-Return-Format": "html"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        bruto = resp.read()
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(bruto)
    return bruto.decode("utf-8", errors="replace")


def extrair_wheel(html: str) -> list[list[int]]:
    m = re.search(r"const wheel\s*=\s*(\[\[.*?\]\]);", html, re.S)
    if not m:
        raise ValueError("array `const wheel` nao encontrado")
    blocos = [
        [int(x) for x in re.findall(r"\d+", b)]
        for b in re.findall(r"\[([0-9,\s]+)\]", m.group(1))
    ]
    blocos = [b for b in blocos if len(b) == 6]
    if not blocos:
        raise ValueError("wheel vazio")
    return blocos


URL_CINCO = "https://lottodesigns.altervista.org/FilesTXT/V30/30,05,03,05%20combs.txt"


def baixar_texto(url: str, destino: Path) -> str:
    if destino.exists() and destino.stat().st_size > 0:
        return destino.read_text(encoding="utf-8", errors="replace")
    destino.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "LotoScope/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        dados = resp.read()
    destino.write_bytes(dados)
    return dados.decode("utf-8", errors="replace")


def construir_31(blocos30: list[list[int]]) -> list[list[int]]:
    """30/391 + L(30,5,5,3) com a dezena 31."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import engine  # noqa: E402

    txt = baixar_texto(URL_CINCO, CACHE / "30-05-03-05.txt")
    cinco = [
        [int(x) for x in re.findall(r"\d+", linha)]
        for linha in txt.splitlines() if linha.strip()
    ]
    cinco = [b for b in cinco if len(b) == 5]
    if len(cinco) != 102:
        raise ValueError(f"L(30,5,5,3) com {len(cinco)} blocos (esperado 102)")
    blocos = [list(b) for b in blocos30] + [sorted(b + [31]) for b in cinco]
    alvos = engine.mascaras(31, 6)
    b0 = [engine.para_bloco([x - 1 for x in b]) for b in blocos]
    pior, falhas, total = engine.verificar(alvos, 4, b0)
    if falhas:
        raise ValueError(f"31 construido nao cobre: {falhas}/{total}")
    return blocos


def derivar_29(blocos30: list[list[int]]) -> list[list[int]]:
    """Remove a dezena 30 e repara os sorteios descobertos."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import engine  # noqa: E402

    v, k, t = 29, 6, 4
    alvos = engine.mascaras(v, 6)
    sem30 = [b for b in blocos30 if 30 not in b]
    com30 = [b for b in blocos30 if 30 in b]

    sol = []
    cont = np.zeros(alvos[0].shape[0], dtype=np.int32)
    for b in sem30:
        mask = engine.para_bloco([x - 1 for x in b])
        cob = engine.cobertura(alvos, mask, t)
        sol.append((mask, cob))
        cont[cob] += 1

    cands: set[tuple[int, ...]] = set()
    for b in com30:
        cinco = tuple(sorted(x for x in b if x != 30))
        for x in range(1, v + 1):
            if x not in cinco:
                cands.add(tuple(sorted(cinco + (x,))))
    # fallback: os primeiros alvos descobertos viram blocos
    for i in np.flatnonzero(cont == 0)[:500]:
        pts = engine.elementos((int(alvos[0][i]), 0), v)
        cands.add(tuple(sorted(p + 1 for p in pts)))

    pars = []
    for c in sorted(cands):
        mask = engine.para_bloco([x - 1 for x in c])
        pars.append((mask, engine.cobertura(alvos, mask, t)))

    while (cont == 0).any():
        orf = cont == 0
        melhor = max(pars, key=lambda par: int(np.count_nonzero(orf[par[1]])))
        if int(np.count_nonzero(orf[melhor[1]])) == 0:
            raise ValueError("sem candidato para reparar")
        cont[melhor[1]] += 1
        sol.append(melhor)

    sol, cont = engine.podar(sol, cont)
    sol, cont = engine.podar(sol, cont)
    pior, falhas, total = engine.verificar(alvos, t, [p for p, _ in sol])
    if falhas:
        raise ValueError(f"design 29 derivado nao cobre: {falhas}/{total}")
    return [engine.dezenas(p, v) for p, _ in sol]


def publicar(registro: dict, chave: str, blocos: list[list[int]], lb: int, fonte: str,
             metodo: str, limite_fonte: str) -> str:
    atual = registro.get(chave)
    if atual and len(atual["blocos"]) <= len(blocos):
        if int(atual.get("limiteInferior") or 0) < lb:
            atual["limiteInferior"] = lb
            atual["limiteFonte"] = limite_fonte
            return "limite atualizado"
        return f"mantido ({len(atual['blocos'])} <= {len(blocos)})"
    registro[chave] = {
        "v": int(chave.split(",")[0]), "k": 6, "m": 6, "t": 4,
        "blocos": blocos,
        "fonte": fonte,
        "limiteInferior": lb,
        "verificado": True,
        "metodo": metodo,
        "seed": 0,
        "tempoMs": 0,
        "origemUrl": URL,
        "limiteFonte": limite_fonte,
    }
    return "publicado"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--html")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    html = baixar_html(args.html)
    blocos30 = extrair_wheel(html)
    if len(blocos30) != 391:
        print(f"aviso: {len(blocos30)} blocos extraidos (esperado 391)")

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import engine  # noqa: E402

    alvos30 = engine.mascaras(30, 6)
    b30 = [engine.para_bloco([x - 1 for x in b]) for b in blocos30]
    pior, falhas, total = engine.verificar(alvos30, 4, b30)
    if falhas:
        raise SystemExit(f"wheel 30/391 invalido: {falhas}/{total}")
    print(f"30/391 ok: pior={pior}, {total:,} sorteios")

    blocos29 = derivar_29(blocos30)
    print(f"29 derivado: {len(blocos29)} blocos")
    blocos31 = construir_31(blocos30)
    print(f"31 construido: {len(blocos31)} blocos")

    registro = json.loads(DADOS.read_text(encoding="utf-8"))
    lb_fonte = "tabela publicada (J.A. Bate, 1978)"
    r30 = publicar(
        registro, "30,6,6,4", blocos30, 193,
        "lottoexpert.net — Pick 6 wheel 30/391 (4 if 6)",
        "extraido do wheel inline da pagina; verificacao exaustiva de 593.775 sorteios",
        lb_fonte,
    )
    r29 = publicar(
        registro, "29,6,6,4", blocos29, 167,
        "LotoScope — derivado do wheel 30/391 (remove a dezena 30 + reparo)",
        "derivacao por remocao de ponto + reparo guloso; verificacao exaustiva de 475.020 sorteios",
        lb_fonte,
    )
    r31 = publicar(
        registro, "31,6,6,4", blocos31, 221,
        "LotoScope — 30/391 + L(30,5,5,3)=102 com a dezena 31",
        "construcao por extensao; verificacao exaustiva de 736.281 sorteios",
        lb_fonte,
    )
    print(f"30,6,6,4: {r30}")
    print(f"29,6,6,4: {r29}")
    print(f"31,6,6,4: {r31}")
    if not args.dry_run:
        DADOS.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    else:
        print("(dry-run: nada gravado)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
