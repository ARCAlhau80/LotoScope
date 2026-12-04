#!/usr/bin/env python3
"""Importa designs publicados do arquivo lottodesigns.altervista.org.

Notacao do arquivo: [v,k,t,m] = L(v,k,m,t). Ou seja, todo m-subconjunto de
[v] intersecta algum bloco de k elementos em >= t pontos. E a mesma tupla
canonica usada pelo LotoScope.

O que o script faz, para cada (v,k,t):

  1. le a tabela HTML (k,t,m) e localiza a linha de v: quantidade B de blocos,
     autor, data, link do design e limite inferior publicado;
  2. baixa o design .txt (com cache em tmp);
  3. verifica EXAUSTIVAMENTE com o proprio motor (engine.verificar): todo
     m-subconjunto de [v] tem interseccao >= t com algum bloco;
  4. publica no registro apenas se o design for menor que o atual;
  5. grava o limite inferior publicado, que e mais forte que o volumetrico
     calculado pelo motor;
  6. para os valores provados exatos (tabela EXATOS), usa o valor exato e o
     gap fecha.

Atribuicao: a tabela e mantida pelo arquivo "Lotto Designs archive"
(lottodesigns.altervista.org). Cada entrada preserva autor e data no campo
`fonte` e a URL no campo `origemUrl`.

Uso
---
  python tools/designgen/importar_lottodesigns.py --loteria megasena --m 6 \\
      --vmin 20 --vmax 30 --kmin 6 --kmax 12 --tmin 3 --tmax 4

  python tools/designgen/importar_lottodesigns.py ... --dry-run
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DADOS = RAIZ / "dashboard" / "src" / "data"
BASE = "https://lottodesigns.altervista.org"
CACHE = Path(tempfile.gettempdir()) / "lottodesigns-cache"

# Valores provados exatos na literatura, usados para fechar o gap.
# L(19,6,6,3)=9 e L(20,6,6,3)=10: Heseleva, Zelenskiy, Dumanska e Hudyma
# (2026), "A support multihypergraph approach to lotto designs and the exact
# values of L(n,6,6,3) for n up to 20" (Zenodo 23500002).
EXATOS: dict[tuple[int, int, int, int], tuple[int, str]] = {
    (19, 6, 6, 3): (9, "Heseleva et al., 2026 (exato)"),
    (20, 6, 6, 3): (10, "Heseleva et al., 2026 (exato)"),
}


def baixar(url: str, destino: Path) -> bytes:
    if destino.exists() and destino.stat().st_size > 0:
        return destino.read_bytes()
    destino.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "LotoScope/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        dados = resp.read()
    destino.write_bytes(dados)
    return dados


def texto(celula: str) -> str:
    s = re.sub(r"<[^>]+>", " ", celula)
    s = s.replace("&#8805;", ">=").replace("&#8805", ">=")
    s = s.replace("&ge;", ">=").replace("&nbsp;", " ")
    return re.sub(r"\s+", " ", s).strip()


def ler_tabela(k: int, t: int, m: int) -> dict[int, dict]:
    """Le a tabela HTML de (k,t,m) e devolve {v: metadados}."""
    url = f"{BASE}/FilesHTML/Table=v,{k:02d},{t:02d},{m:02d}.html"
    cache = CACHE / "tabelas" / f"table-{k:02d}-{t:02d}-{m:02d}.html"
    html = baixar(url, cache).decode("utf-8", "replace")

    linhas: dict[int, dict] = {}
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I):
        celulas = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S | re.I)
        if len(celulas) < 3:
            continue
        chave = texto(celulas[0])
        partes = [p.strip() for p in chave.split(",")]
        if len(partes) != 4 or not all(p.isdigit() for p in partes):
            continue
        dv, dk, dt, dm = (int(p) for p in partes)
        if (dk, dt, dm) != (k, t, m):
            continue
        b_txt = texto(celulas[1])
        b = int(b_txt) if b_txt.isdigit() else None
        link = re.search(r'href="([^"]*combs\.txt)"', row, re.I)
        lb = re.search(r"LB\s*(?:=|>=)\s*(\d+)", texto(row))
        # O HTML do arquivo tem uma celula de link sem </td> em varias linhas.
        # Quando isso acontece, autor e data escorregam uma celula para tras.
        autor = ""
        data = ""
        if len(celulas) > 2 and "<a " in celulas[2].lower():
            if texto(celulas[2]):
                autor = texto(celulas[2])
                data = texto(celulas[3]) if len(celulas) > 3 else ""
            else:
                autor = texto(celulas[3]) if len(celulas) > 3 else ""
                data = texto(celulas[4]) if len(celulas) > 4 else ""
        metodo_lb = re.search(
            r"LB\s*(?:=|>=)\s*\d+\s*</td>\s*<td[^>]*>(.*?)</td>", row, re.S | re.I
        )
        linhas[dv] = {
            "b": b,
            "url": link.group(1).replace("&amp;", "&") if link else None,
            "lb": int(lb.group(1)) if lb else None,
            "autor": re.sub(r"^-?\s*Invers\([^)]*\)\s*", "", autor).strip(" -"),
            "data": data,
            "lb_metodo": texto(metodo_lb.group(1)) if metodo_lb else "",
        }
    return linhas


def ler_design(url: str, v: int, k: int) -> list[list[int]]:
    nome = url.rsplit("/", 1)[-1].replace("%20", " ")
    cache = CACHE / "designs" / nome
    bruto = baixar(url, cache).decode("utf-8", "replace")
    blocos: list[list[int]] = []
    for linha in bruto.splitlines():
        if not linha.strip():
            continue
        nums = [int(x) for x in re.findall(r"\d+", linha)]
        if len(nums) != k:
            raise ValueError(f"linha com {len(nums)} numeros (esperado {k}): {linha!r}")
        if len(set(nums)) != k or min(nums) < 1 or max(nums) > v:
            raise ValueError(f"bloco invalido: {nums}")
        blocos.append(sorted(nums))
    if not blocos:
        raise ValueError("design vazio")
    if len({tuple(b) for b in blocos}) != len(blocos):
        raise ValueError("bloco duplicado")
    return blocos


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loteria", default="megasena")
    ap.add_argument("--m", type=int, default=6)
    ap.add_argument("--vmin", type=int, required=True)
    ap.add_argument("--vmax", type=int, required=True)
    ap.add_argument("--kmin", type=int, required=True)
    ap.add_argument("--kmax", type=int, required=True)
    ap.add_argument("--tmin", type=int, required=True)
    ap.add_argument("--tmax", type=int, required=True)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument(
        "--metadados",
        action="store_true",
        help="so corrige fonte/data das entradas ja importadas (nao reverifica)",
    )
    args = ap.parse_args()

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import engine  # noqa: E402

    registro_path = DADOS / f"lotto-{args.loteria}.json"
    registro = json.loads(registro_path.read_text(encoding="utf-8"))

    if args.metadados:
        corrigidos = 0
        for k in range(args.kmin, args.kmax + 1):
            for t in range(args.tmin, min(args.tmax, k, args.m) + 1):
                try:
                    tabela = ler_tabela(k, t, args.m)
                except Exception:
                    continue
                for v in range(args.vmin, args.vmax + 1):
                    meta = tabela.get(v)
                    chave = f"{v},{k},{args.m},{t}"
                    entrada = registro.get(chave)
                    if not meta or not entrada:
                        continue
                    if not str(entrada.get("origemUrl", "")).startswith(BASE):
                        continue
                    autor = meta.get("autor") or "arquivo Lotto Designs"
                    data = meta.get("data") or ""
                    entrada["fonte"] = (
                        f"lottodesigns.altervista.org — {autor}"
                        + (f" ({data})" if data else "")
                    )
                    corrigidos += 1
        if not args.dry_run:
            registro_path.write_text(
                json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )
        print(f"metadados corrigidos: {corrigidos}")
        return 0

    tabelas: dict[tuple[int, int], dict[int, dict]] = {}
    importados = 0
    melhorados = 0
    falhas: list[str] = []

    for k in range(args.kmin, args.kmax + 1):
        for t in range(args.tmin, min(args.tmax, k, args.m) + 1):
            if (k, t) not in tabelas:
                try:
                    tabelas[(k, t)] = ler_tabela(k, t, args.m)
                except Exception as e:  # tabela ausente
                    falhas.append(f"tabela {k},{t},{args.m}: {e}")
                    continue
            tabela = tabelas[(k, t)]
            for v in range(args.vmin, args.vmax + 1):
                if k > v or t > min(k, args.m):
                    continue
                meta = tabela.get(v)
                if not meta or not meta.get("b") or not meta.get("url"):
                    continue
                chave = f"{v},{k},{args.m},{t}"
                try:
                    blocos = ler_design(meta["url"], v, k)
                    alvos = engine.mascaras(v, args.m)
                    blocos0 = [engine.para_bloco([x - 1 for x in b]) for b in blocos]
                    pior, nfalhas, total = engine.verificar(alvos, t, blocos0)
                except Exception as e:
                    falhas.append(f"{chave}: {e}")
                    continue
                if nfalhas:
                    falhas.append(f"{chave}: {nfalhas}/{total} sorteios sem cobertura")
                    continue

                atual = registro.get(chave)
                lb_publicado = meta.get("lb") or 0
                lb = max(lb_publicado, engine.limite_volume(v, k, args.m, t))
                exato = EXATOS.get((v, k, args.m, t))
                if exato:
                    lb, fonte_lb = exato
                else:
                    metodo_lb = meta.get("lb_metodo") or ""
                    fonte_lb = (
                        f"tabela publicada ({metodo_lb})" if lb_publicado and metodo_lb
                        else "tabela publicada" if lb_publicado
                        else "limite volumetrico"
                    )
                if lb > len(blocos):
                    falhas.append(
                        f"{chave}: LB {lb} > {len(blocos)} blocos verificados (inconsistente)"
                    )
                    continue
                # Nunca rebaixar um limite inferior ja mais forte.
                if atual and int(atual.get("limiteInferior") or 0) >= lb:
                    lb = int(atual["limiteInferior"])
                    fonte_lb = atual.get("limiteFonte", "limite anterior")

                melhor = atual is None or len(blocos) < len(atual["blocos"])
                novo_lb = atual is None or lb > int(atual.get("limiteInferior") or 0)
                if not melhor and not novo_lb:
                    continue

                autor = meta.get("autor") or "arquivo Lotto Designs"
                data = meta.get("data") or ""
                fonte = f"lottodesigns.altervista.org — {autor}" + (f" ({data})" if data else "")
                if melhor:
                    entrada = {
                        "v": v, "k": k, "m": args.m, "t": t,
                        "blocos": blocos,
                        "fonte": fonte,
                        "limiteInferior": lb,
                        "verificado": True,
                        "metodo": (
                            f"importado de lottodesigns.altervista.org; "
                            f"verificacao exaustiva de {total:,} sorteios"
                        ),
                        "seed": 0,
                        "tempoMs": 0,
                        "origemUrl": meta["url"],
                        "limiteFonte": fonte_lb,
                    }
                else:
                    # Os blocos continuam sendo os nossos: so o limite inferior
                    # publicado e mais forte e passa a ser usado.
                    entrada = dict(atual)
                    entrada["limiteInferior"] = lb
                    entrada["limiteFonte"] = fonte_lb
                registro[chave] = entrada
                importados += 1
                if melhor and atual is not None and len(blocos) < len(atual["blocos"]):
                    melhorados += 1
                    print(
                        f"{chave}: {len(atual['blocos'])} -> {len(blocos)} blocos "
                        f"(LB {lb})",
                        flush=True,
                    )
                elif atual is None:
                    print(f"{chave}: +{len(blocos)} blocos (LB {lb})", flush=True)
                time.sleep(0.05)

    if not args.dry_run:
        registro_path.write_text(
            json.dumps(registro, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    print(
        f"\nentradas atualizadas: {importados} | designs menores: {melhorados} "
        f"| falhas: {len(falhas)}"
    )
    for f in falhas[:20]:
        print("  FALHA:", f)
    if args.dry_run:
        print("(dry-run: nada gravado)")
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(main())
