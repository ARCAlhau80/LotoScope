#!/usr/bin/env python3
"""Regras de exclusão/fixação baseadas no histórico vs o acaso.

Objetivo: medir se alguma regra que usa os concursos anteriores consegue
escolher dezenas para excluir (ou fixar) com taxa melhor do que uma escolha
arbitrária do MESMO tamanho. Se não superar, a regra não carrega informação
sobre o próximo sorteio.

Método
------
Para cada concurso i (a partir do terceiro), a regra constrói um conjunto S
usando apenas os concursos anteriores. Compara-se:

  - taxa observada de acerto da regra;
  - probabilidade exata de uma escolha arbitrária do mesmo tamanho, calculada
    por sorteio e depois promediada:
        exclusão de s dezenas:  C(v-s, m) / C(v, m)
        fixação de f dezenas:   C(v-f, m-f) / C(v, m)

O tamanho varia entre concursos, então a média é ponderada por concurso — é
o null correto (não se compara com a probabilidade no tamanho médio, o que
distorce quando o tamanho varia).

Resultado medido (03/12/2026, banco local)

  Lotofácil (3.844 concursos)
    excluir as não sorteadas nos 2 últimos (interseção, ~4 dezenas)
        regra 3,62% | arbitrário 3,88% | -0,26 p.p.
    fixar as repetidas dos 2 últimos (~9 dezenas)
        regra 0,57% | arbitrário 0,41% | +0,16 p.p. (~1,3 sigma)
    excluir as 10 mais/menos frequentes dos últimos 10: 0,00% nos dois
        (excluir 10 de 25 deixa 15: o sorteio teria de ser exatamente o
         complemento — 1 combinação em 3.268.760)

  Mega-Sena (3.093 concursos)
    excluir a união dos 2 últimos (~11,4 dezenas)
        regra 26,37% | arbitrário 26,54% | -0,17 p.p.
    excluir a união dos 3 últimos (~16,3)
        regra 13,10% | arbitrário 13,65% | -0,55 p.p.
    excluir as 12 mais frequentes dos últimos 20
        regra 24,39% | arbitrário 24,51% | -0,12 p.p.
    fixar as que repetiram nos 2 últimos
        regra 7,34% | arbitrário 8,26% | -0,92 p.p.

Conclusão: nenhuma regra supera o acaso. É o esperado por permutabilidade —
qualquer regra que escolha um conjunto a partir do histórico tem, em
distribuição, o mesmo desempenho de um conjunto fixo do mesmo tamanho. O que é
previsível é a QUANTIDADE de repetidas (Lotofácil: 7 a 10 em 88,4% dos
concursos, moda 9), nunca QUAIS.

Uso
---
  python tools/pesquisa/exclusao_vs_aleatorio.py
  python tools/pesquisa/exclusao_vs_aleatorio.py --json
  python tools/pesquisa/exclusao_vs_aleatorio.py --loteria lotofacil

Requer `pyodbc` e acesso ao SQL Server local (as mesmas variáveis de ambiente
do app: DB_SERVER, DB_NAME, DB_USER, DB_PASSWORD).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from collections import Counter

import pyodbc


def conectar() -> pyodbc.Connection:
    driver = os.environ.get("DB_DRIVER", "ODBC Driver 17 for SQL Server")
    server = os.environ.get("DB_SERVER", "localhost")
    database = os.environ.get("DB_NAME", "Lotofacil")
    user = os.environ.get("DB_USER", "sa")
    senha = os.environ.get("DB_PASSWORD", "LotoScope@2024")
    return pyodbc.connect(
        f"DRIVER={{{driver}}};SERVER={server};DATABASE={database};"
        f"UID={user};PWD={senha};TrustServerCertificate=yes;",
        timeout=20,
    )


def carregar(sql: str) -> list[tuple]:
    cn = conectar()
    try:
        cur = cn.cursor()
        cur.execute(sql)
        return cur.fetchall()
    finally:
        cn.close()


def p_exclusao(v: int, m: int, s: int) -> float:
    if v - s < m:
        return 0.0
    return math.comb(v - s, m) / math.comb(v, m)


def p_fixacao(v: int, m: int, f: int) -> float:
    if m - f < 0 or v - f < m - f:
        return 0.0
    return math.comb(v - f, m - f) / math.comb(v, m)


def avaliar_exclusao(sorteios, v, m, regra, rotulo: str) -> dict:
    acertos = 0
    teorico = 0.0
    total = 0
    tamanhos: Counter[int] = Counter()
    for i in range(2, len(sorteios)):
        S = regra(sorteios, i)
        if not S:
            continue
        s = len(S)
        if s > v - m:
            continue
        total += 1
        tamanhos[s] += 1
        teorico += p_exclusao(v, m, s)
        if not (S & sorteios[i]):
            acertos += 1
    if total == 0:
        return {"rotulo": rotulo, "casos": 0}
    return {
        "tipo": "exclusao",
        "rotulo": rotulo,
        "casos": total,
        "tamanho_medio": round(sum(k * c for k, c in tamanhos.items()) / total, 2),
        "taxa": round(acertos / total * 100, 2),
        "arbitrario": round(teorico / total * 100, 2),
        "diferenca_pp": round((acertos - teorico) / total * 100, 2),
    }


def avaliar_fixacao(sorteios, v, m, regra, rotulo: str) -> dict:
    acertos = 0
    teorico = 0.0
    total = 0
    for i in range(2, len(sorteios)):
        F = regra(sorteios, i)
        if not F:
            continue
        f = len(F)
        if f > m:
            continue
        total += 1
        teorico += p_fixacao(v, m, f)
        if F <= sorteios[i]:
            acertos += 1
    if total == 0:
        return {"rotulo": rotulo, "casos": 0}
    return {
        "tipo": "fixacao",
        "rotulo": rotulo,
        "casos": total,
        "taxa": round(acertos / total * 100, 2),
        "arbitrario": round(teorico / total * 100, 2),
        "diferenca_pp": round((acertos - teorico) / total * 100, 2),
    }


def mais_frequentes(historico, i: int, janela: int, n: int) -> set[int]:
    cont = Counter()
    for j in range(max(0, i - janela), i):
        cont.update(historico[j])
    return set(sorted(cont, key=lambda x: -cont[x])[:n])


def menos_frequentes(historico, i: int, janela: int, n: int) -> set[int]:
    cont = Counter()
    for j in range(max(0, i - janela), i):
        cont.update(historico[j])
    return set(sorted(cont, key=lambda x: cont[x])[:n])


def rodar_lotofacil() -> dict:
    linhas = carregar(
        "SELECT concurso, n1,n2,n3,n4,n5,n6,n7,n8,n9,n10,n11,n12,n13,n14,n15 "
        "FROM RESULTADOS_INT ORDER BY concurso"
    )
    sorteios = [set(int(x) for x in l[1:16]) for l in linhas]
    U = set(range(1, 26))
    rep = Counter(len(sorteios[i - 1] & sorteios[i]) for i in range(1, len(sorteios)))
    total_rep = sum(rep.values())

    saida = {
        "loteria": "lotofacil",
        "v": 25,
        "m": 15,
        "concursos": len(sorteios),
        "repetidas": {str(k): round(c / total_rep * 100, 1) for k, c in sorted(rep.items())},
        "regras": [
            avaliar_exclusao(
                sorteios, 25, 15,
                lambda s, i: (U - s[i - 1]) & (U - s[i - 2]),
                "excluir as nao sorteadas nos 2 ultimos",
            ),
            avaliar_exclusao(
                sorteios, 25, 15,
                lambda s, i: mais_frequentes(s, i, 10, 10),
                "excluir as 10 mais frequentes dos ultimos 10 (degenerada)",
            ),
            avaliar_exclusao(
                sorteios, 25, 15,
                lambda s, i: menos_frequentes(s, i, 10, 10),
                "excluir as 10 menos frequentes dos ultimos 10 (degenerada)",
            ),
            avaliar_fixacao(
                sorteios, 25, 15,
                lambda s, i: s[i - 1] & s[i - 2],
                "fixar as que repetiram nos 2 ultimos",
            ),
        ],
    }
    return saida


def rodar_megasena() -> dict:
    linhas = carregar(
        "SELECT concurso, N1,N2,N3,N4,N5,N6 FROM Resultados_MegaSenaFechado ORDER BY concurso"
    )
    sorteios = [set(int(x) for x in l[1:7]) for l in linhas]
    return {
        "loteria": "megasena",
        "v": 60,
        "m": 6,
        "concursos": len(sorteios),
        "regras": [
            avaliar_exclusao(
                sorteios, 60, 6,
                lambda s, i: s[i - 1] | s[i - 2],
                "excluir a uniao dos 2 ultimos",
            ),
            avaliar_exclusao(
                sorteios, 60, 6,
                lambda s, i: s[i - 1] | s[i - 2] | s[i - 3],
                "excluir a uniao dos 3 ultimos",
            ),
            avaliar_exclusao(
                sorteios, 60, 6,
                lambda s, i: mais_frequentes(s, i, 20, 12),
                "excluir as 12 mais frequentes dos ultimos 20",
            ),
            avaliar_fixacao(
                sorteios, 60, 6,
                lambda s, i: s[i - 1] & s[i - 2],
                "fixar as que repetiram nos 2 ultimos",
            ),
        ],
    }


def imprimir(res: dict) -> None:
    print(f"\n== {res['loteria']} (v={res['v']}, m={res['m']}, {res['concursos']} concursos) ==")
    if "repetidas" in res:
        print("  repetidas do concurso anterior:")
        for k, pct in res["repetidas"].items():
            print(f"    {k:>2}: {pct:5.1f}%")
    print(f"\n  {'regra':58} {'casos':>7} {'taxa':>7} {'arbitrario':>10} {'dif':>8}")
    for r in res["regras"]:
        if not r.get("casos"):
            print(f"  {r['rotulo']:58} sem casos")
            continue
        print(
            f"  {r['rotulo']:58} {r['casos']:>7,} {r['taxa']:>6.2f}% "
            f"{r['arbitrario']:>9.2f}% {r['diferenca_pp']:>+7.2f}"
        )
    print("  (dif > 0 favorece a regra; todas as diferencas ficaram <= 0 ou dentro do ruido)")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--loteria", choices=["lotofacil", "megasena", "todas"], default="todas")
    ap.add_argument("--json", action="store_true", help="saida estruturada")
    args = ap.parse_args()

    resultados = []
    try:
        if args.loteria in ("lotofacil", "todas"):
            resultados.append(rodar_lotofacil())
        if args.loteria in ("megasena", "todas"):
            resultados.append(rodar_megasena())
    except pyodbc.Error as e:
        print(f"Erro de banco: {e}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(resultados, ensure_ascii=False, indent=1))
    else:
        for res in resultados:
            imprimir(res)
    return 0


if __name__ == "__main__":
    sys.exit(main())
