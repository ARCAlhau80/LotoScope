#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Runner de atualização da classificação formal da Loteca.

Cria a tabela Classificacao_Loteca se não existir e grava a tabela de pontos
das ligas configuradas (ESPN). Sem dados novos, apenas re-grava.

Uso manual:  .venv\\Scripts\\python.exe atualizar_loteca_classificacao_auto.py
"""

import datetime
import os
import sys
import traceback

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

LOG = os.path.join(ROOT, "atualizacao_auto_loteca_classificacao.log")


def log(msg: str) -> None:
    line = f"[{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def main() -> int:
    from shared.loterias.atualizador_loteca_classificacao import (
        AtualizadorClassificacaoLoteca,
        LIGAS_PADRAO,
    )

    temporada = os.getenv("LOTECA_CLASSIFICACAO_TEMPORADA") or datetime.date.today().strftime("%Y")
    ligas_env = os.getenv("LOTECA_CLASSIFICACAO_LIGAS")
    ligas = [s.strip() for s in ligas_env.split(",") if s.strip()] if ligas_env else LIGAS_PADRAO

    log("=== Início da atualização da classificação (Loteca) ===")
    atualizador = AtualizadorClassificacaoLoteca()
    try:
        atualizador.criar_tabela()
    except Exception as e:
        log(f"⚠️ Não foi possível criar/verificar a tabela: {e}")
    total = atualizador.atualizar(temporada=temporada, ligas=ligas)
    log(f"Fim: {total} linha(s) atualizada(s).")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        traceback.print_exc()
        log("ERRO:\n" + traceback.format_exc())
        sys.exit(1)
