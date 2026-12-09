#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Runner de atualização da Loteca (tarefa agendada do Windows).

Cria a tabela Resultados_Loteca se não existir e grava os concursos novos a
partir da API pública da Caixa. Sem concurso novo, sai em silêncio.

Uso manual:  .venv\\Scripts\\python.exe atualizar_loteca_auto.py
"""

import argparse
import datetime
import os
import sys
import time
import traceback

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

LOG = os.path.join(ROOT, "atualizacao_auto_loteca.log")


def log(msg: str) -> None:
    line = f"[{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def main() -> int:
    from shared.loterias.atualizador_loteca import AtualizadorLoteca

    parser = argparse.ArgumentParser(description="Atualiza Resultados_Loteca a partir da Caixa.")
    parser.add_argument("--ultimos", type=int, default=0,
                        help="Atualiza apenas os últimos N concursos (ex.: 10). 0 = a partir do último no banco.")
    parser.add_argument("--from", dest="desde", type=int, default=0,
                        help="Concurso inicial do backfill (ex.: 1).")
    parser.add_argument("--to", dest="ate", type=int, default=0,
                        help="Concurso final do backfill (ex.: 1286).")
    parser.add_argument("--delay", type=float, default=0.35,
                        help="Pausa entre requisições (segundos) para não bloquear na Caixa.")
    args = parser.parse_args()

    log("=== Início da atualização automática (Loteca) ===")
    atualizador = AtualizadorLoteca()
    try:
        atualizador.criar_tabela()
    except Exception as e:
        log(f"⚠️ Não foi possível criar/verificar a tabela: {e}")

    if args.desde > 0 and args.ate >= args.desde:
        total = 0
        for c in range(args.desde, args.ate + 1):
            if atualizador.atualizar_concurso_individual(c):
                total += 1
            time.sleep(max(0.0, args.delay))
        log(f"Fim: {total} concurso(s) atualizado(s) (backfill {args.desde}..{args.ate}).")
        return 0

    if args.ultimos > 0:
        ultimo_api = atualizador.obter_ultimo_concurso_api()
        if not ultimo_api:
            log("❌ Não foi possível obter o último concurso da API.")
            return 1
        inicio = max(1, ultimo_api - args.ultimos + 1)
        total = 0
        for c in range(inicio, ultimo_api + 1):
            if atualizador.atualizar_concurso_individual(c):
                total += 1
            time.sleep(max(0.0, args.delay))
        log(f"Fim: {total} concurso(s) atualizado(s) (janela {inicio}..{ultimo_api}).")
        return 0

    atualizados = atualizador.atualizar_completo(qtde_por_vez=5)
    log(f"Fim: {atualizados} concurso(s) atualizado(s).")
    if atualizados == 0:
        log("Nenhum concurso novo — base já está em dia.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        traceback.print_exc()
        log("ERRO:\n" + traceback.format_exc())
        sys.exit(1)
