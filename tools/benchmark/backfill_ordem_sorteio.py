"""Backfill de Ordem_Sorteio a partir da API da Caixa (retomável).

Uso:
    python -m tools.benchmark.backfill_ordem_sorteio --loterias megasena,lotofacil,diadesorte
    python -m tools.benchmark.backfill_ordem_sorteio --limite 100 --workers 4

Percorre concursos com Ordem_Sorteio NULL, busca `dezenasSorteadasOrdemSorteio`
e grava "a,b,c,...". Valida quantidade e conjunto das dezenas antes de gravar.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import os
import random
import threading
import time
from typing import Any

import requests

from .config import obter_config

API_BASE = "https://servicebus2.caixa.gov.br/portaldeloterias/api"
PATHS = {
    "lotofacil": "lotofacil",
    "megasena": "megasena",
    "diadesorte": "diadesorte",
    "quina": "quina",
    "lotomania": "lotomania",
    "duplasena": "duplasena",
    "timemania": "timemania",
    "maismilionaria": "maismilionaria",
}


def extrair_ordem_api(ordem: Any, m: int) -> list[int] | None:
    """Normaliza a ordem da API: aceita lista com exatamente m dezenas ou mais
    itens (ex.: +Milionária devolve 6 dezenas + 2 trevos; Dupla Sena devolve os
    dois sorteios) e usa as primeiras m, que correspondem ao sorteio principal."""
    try:
        nums = [int(x) for x in ordem]
    except (TypeError, ValueError):
        return None
    if len(nums) < m or len(nums) > 2 * m:
        return None
    primeiros = nums[:m]
    if len(set(primeiros)) != m:
        return None
    return primeiros


def _conectar():
    import pyodbc

    driver = os.environ.get("DB_DRIVER", "ODBC Driver 17 for SQL Server")
    server = os.environ.get("DB_SERVER", "localhost")
    database = os.environ.get("DB_NAME", "Lotofacil")
    user = os.environ.get("DB_USER", "sa")
    senha = os.environ.get("DB_PASSWORD", "LotoScope@2024")
    cs = (
        f"DRIVER={{{driver}}};SERVER={server};DATABASE={database};"
        f"UID={user};PWD={senha};TrustServerCertificate=yes;"
    )
    return pyodbc.connect(cs, timeout=30)


def serializar_ordem(ordem: list[Any], m: int) -> str | None:
    """Valida tamanho e converte a ordem em string 'a,b,c' (ou None)."""
    try:
        nums = [int(x) for x in ordem]
    except (TypeError, ValueError):
        return None
    if len(nums) != m or len(set(nums)) != m:
        return None
    return ",".join(str(n) for n in nums)


def buscar_ordem(
    sessao: requests.Session | None,
    loteria_id: str,
    concurso: int,
    *,
    timeout: float = 15.0,
    tentativas: int = 5,
) -> list[int] | None:
    path = PATHS.get(loteria_id, loteria_id)
    url = f"{API_BASE}/{path}/{concurso}"
    headers = {"User-Agent": "Mozilla/5.0 (LotoScope backfill ordem)"}
    for tentativa in range(tentativas):
        try:
            resp = (sessao or requests).get(url, timeout=timeout, headers=headers)
            if resp.status_code == 200:
                dados = resp.json()
                ordem = dados.get("dezenasSorteadasOrdemSorteio") or []
                esperado = obter_config(loteria_id).m
                return extrair_ordem_api(ordem, esperado)
            if resp.status_code in (403, 429, 502, 503, 504):
                time.sleep(3.0 * (tentativa + 1))
                continue
            return None
        except requests.RequestException:
            time.sleep(1.0 * (tentativa + 1))
    return None


def _trabalhador(
    cn,
    loteria_id: str,
    concursos: list[int],
    *,
    delay: float,
    lock: threading.Lock,
    estado: dict,
) -> tuple[int, int]:
    cfg = obter_config(loteria_id)
    sessao = requests.Session()
    atualizados = 0
    falhas = 0
    for concurso in concursos:
        if delay > 0:
            time.sleep(delay + random.random() * delay)
        ordem = buscar_ordem(sessao, loteria_id, concurso)
        gravou = False
        if ordem is None:
            falhas += 1
        else:
            with lock:
                cur = cn.cursor()
                # confere se as dezenas batem com o banco antes de gravar
                cur.execute(
                    f"SELECT {', '.join(cfg.colunas)} FROM {cfg.tabela} WHERE Concurso = ?",
                    (concurso,),
                )
                row = cur.fetchone()
                if row is not None and set(int(x) for x in row) == set(ordem):
                    cur.execute(
                        f"UPDATE {cfg.tabela} SET Ordem_Sorteio = ? "
                        "WHERE Concurso = ? AND Ordem_Sorteio IS NULL",
                        (serializar_ordem(ordem, cfg.m), concurso),
                    )
                    cn.commit()
                    atualizados += 1
                    gravou = True
                else:
                    falhas += 1
                cur.close()
        with lock:
            estado["feitos"] += 1
            if gravou:
                estado["ok"] += 1
            else:
                estado["falhas"] += 1
            if estado["feitos"] % 100 == 0 or estado["feitos"] == estado["total"]:
                print(
                    f"[{loteria_id}] {estado['feitos']}/{estado['total']} "
                    f"(ok={estado['ok']}, falhas={estado['falhas']})",
                    flush=True,
                )
    return atualizados, falhas


def executar_backfill(
    loterias: list[str],
    *,
    limite: int | None = None,
    workers: int = 4,
    delay: float = 0.05,
    dry_run: bool = False,
    conn=None,
) -> dict[str, dict[str, int]]:
    fechar = False
    if conn is None:
        conn = _conectar()
        fechar = True
    lock = threading.Lock()
    resumo: dict[str, dict[str, int]] = {}
    try:
        cur = conn.cursor()
        for loteria_id in loterias:
            cfg = obter_config(loteria_id)
            cur.execute(
                f"SELECT Concurso FROM {cfg.tabela} "
                "WHERE Ordem_Sorteio IS NULL ORDER BY Concurso DESC"
            )
            pendentes = [int(r[0]) for r in cur.fetchall()]
            if limite is not None:
                pendentes = pendentes[:limite]
            if dry_run or not pendentes:
                resumo[loteria_id] = {"pendentes": len(pendentes), "atualizados": 0, "falhas": 0}
                print(f"[{loteria_id}] pendentes={len(pendentes)} (dry-run/sem ação)", flush=True)
                continue
            estado = {
                "feitos": 0,
                "total": len(pendentes),
                "ok": 0,
                "falhas": 0,
            }
            # divide em blocos contíguos para paralelizar mantendo sessão por worker
            n_workers = max(1, min(workers, len(pendentes)))
            blocos = [pendentes[i::n_workers] for i in range(n_workers)]
            atualizados_total = 0
            falhas_total = 0
            with cf.ThreadPoolExecutor(max_workers=n_workers) as ex:
                futuros = [
                    ex.submit(
                        _trabalhador,
                        conn,
                        loteria_id,
                        bloco,
                        delay=delay,
                        lock=lock,
                        estado=estado,
                    )
                    for bloco in blocos
                    if bloco
                ]
                for fut in cf.as_completed(futuros):
                    ok, fal = fut.result()
                    atualizados_total += ok
                    falhas_total += fal
            resumo[loteria_id] = {
                "pendentes": len(pendentes),
                "atualizados": atualizados_total,
                "falhas": falhas_total,
            }
            print(
                f"[{loteria_id}] fim: {atualizados_total} atualizados, {falhas_total} falhas "
                f"de {len(pendentes)} pendentes",
                flush=True,
            )
        cur.close()
    finally:
        if fechar:
            conn.close()
    return resumo


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Backfill de Ordem_Sorteio via API da Caixa")
    parser.add_argument("--loterias", default="megasena,lotofacil,diadesorte")
    parser.add_argument("--limite", type=int, default=None)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--delay", type=float, default=0.05)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    loterias = [x.strip().lower() for x in args.loterias.split(",") if x.strip()]
    resumo = executar_backfill(
        loterias,
        limite=args.limite,
        workers=args.workers,
        delay=args.delay,
        dry_run=args.dry_run,
    )
    print(resumo)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
