"""CLI do benchmark: roda as 3 modalidades e gera JSON + relatório Markdown.

Uso:
    python -m tools.benchmark.run
    python -m tools.benchmark.run --simulacoes 5000 --out dados/benchmark-loterias.json
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from typing import Any

from .config import LOTERIAS, obter_config
from .dados import carregar_resultados
from .metricas import avaliar_loteria, avaliar_regularidade
from .posicional import avaliar_supersete

LOTERIAS_PADRAO = [
    "megasena",
    "lotofacil",
    "diadesorte",
    "quina",
    "lotomania",
    "duplasena",
    "timemania",
    "maismilionaria",
    "supersete",
]


def _remover_internos(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _remover_internos(v) for k, v in obj.items() if not str(k).startswith("_")}
    if isinstance(obj, list):
        return [_remover_internos(v) for v in obj]
    return obj


def executar_benchmark(
    *,
    loterias: list[str] | None = None,
    simulacoes: int = 2000,
    seed: int = 7,
    inicio: dict[str, int] | None = None,
    json_dir: str | None = None,
) -> dict:
    loterias = loterias or LOTERIAS_PADRAO
    resultados: dict[str, dict] = {}
    erros: dict[str, str] = {}
    inicio = inicio or {}

    for lid in loterias:
        cfg = obter_config(lid)
        caminho_json = os.path.join(json_dir, f"{lid}.json") if json_dir else None
        if json_dir and not os.path.exists(caminho_json):
            erros[lid] = f"JSON não encontrado: {caminho_json}"
            continue
        try:
            concursos = carregar_resultados(lid, fonte="sql", caminho=caminho_json)
            if not concursos:
                erros[lid] = "Sem resultados"
                continue
            if cfg.posicional:
                resultados[lid] = avaliar_supersete(
                    cfg,
                    concursos,
                    inicio=inicio.get(lid),
                    seed=seed,
                    simulacoes=simulacoes,
                )
                resultados[lid]["ordem_sorteio_disponivel"] = 0
            else:
                resultados[lid] = avaliar_loteria(
                    cfg,
                    concursos,
                    inicio=inicio.get(lid),
                    seed=seed,
                    simulacoes=simulacoes,
                )
                resultados[lid]["ordem_sorteio_disponivel"] = sum(
                    1 for c in concursos if getattr(c, "ordem", None) is not None
                )
            resultados[lid]["total_concursos"] = len(concursos)
            resultados[lid]["primeiro_concurso"] = concursos[0].concurso
        except Exception as exc:  # uma modalidade quebrada não derruba as outras
            erros[lid] = f"{type(exc).__name__}: {exc}"

    regularidade = avaliar_regularidade(resultados, simulacoes=simulacoes, seed=seed)
    doc = {
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "protocolo": {
            "tipo": "walk-forward",
            "seed": seed,
            "simulacoes_nulo": simulacoes,
            "correcao_multipla": "Holm-Bonferroni",
            "metrica": "acertos médios por concurso (média dos jogos quando o método gera vários)",
            "nulo": "sorteio honesto hipergeométrico; nulo correlacionado via normal multivariada",
        },
        "notas": [
            "Os números valem para o histórico disponível; só concursos futuros confirmam qualquer vantagem.",
            "Plackett–Luce usa a ordem de saída quando Ordem_Sorteio está preenchida; caso contrário cai na frequência longa.",
            "nota_de_pares e casos_parecidos são versões simplificadas; ver campo observacao de cada método.",
            "Retorno por real não é calculado porque o banco local não guarda os valores de prêmio por faixa.",
            "Dupla Sena: avaliado o 1º sorteio (N1..N6) por concurso; o 2º sorteio não entra neste ranking.",
            "Mais Milionária: avaliadas apenas as 6 dezenas; os 2 trevos não entram neste ranking.",
            "Super Sete: avaliador posicional próprio (7 colunas de dígitos 0-9; acaso = 0,7 acertos por jogo).",
            "Quina/Lotomania/Timemania: dezenas e prêmios seguem as regras da Caixa; Timemania ignora o time do coração.",
        ],
        "fora_do_escopo": {
            "federal": "Sem tabela de resultados no banco local (Resultados_Federal ausente).",
            "loteca": "Loteria esportiva (1/X/2) com módulo e backtest próprios em dashboard/src/lib/loteca; não usa o harness de dezenas.",
        },
        "loterias": resultados,
        "regularidade": regularidade,
        "erros": erros,
    }
    return _remover_internos(doc)


def _fmt_selo(p_holm: float, z: float) -> str:
    if p_holm < 0.05 and z > 0:
        return "significativo (Holm)"
    return "—"


def gerar_markdown(doc: dict) -> str:
    linhas: list[str] = []
    linhas.append("# Relatório do benchmark — 3 modalidades\n")
    linhas.append(f"Gerado em {doc['gerado_em']} · seed {doc['protocolo']['seed']} · "
                  f"{doc['protocolo']['simulacoes_nulo']} simulações de nulo\n")
    linhas.append("Protocolo: previsão walk-forward (só histórico anterior), acertos médios por concurso, "
                  "z contra o acaso (hipergeométrico), metades, correção de Holm-Bonferroni e simulação "
                  "do nulo correlacionado. Nenhum número aqui prova vantagem futura.\n")

    for lid, res in doc.get("loterias", {}).items():
        linhas.append(f"\n## {res['nome']}\n")
        if res.get("tipo") == "posicional":
            sufixo = "loteria posicional (colunas independentes de dígitos 0-9)"
        else:
            sufixo = (f"ordem de sorteio disponível em {res.get('ordem_sorteio_disponivel', 0)} de "
                      f"{res.get('total_concursos', 0)} concursos")
        linhas.append(f"Concursos previstos: **{res['concursos_previstos']}** "
                      f"({res['primeiro_concurso_previsto']} a {res['ultimo_concurso']}) · "
                      f"esperado pelo acaso: **{res['acaso']}** acertos por concurso · {sufixo}.\n")
        linhas.append("\n| Lugar | Método | Família | Acertos | z | p Holm | 1ª metade | 2ª metade | Selo |"
                      "\n|---:|---|---|---:|---:|---:|---:|---:|---|")
        for pos, alg in enumerate(res["algoritmos"], start=1):
            linhas.append(
                f"| {pos} | `{alg['id']}` | {alg['familia']} | {alg['acertos']:.3f} | "
                f"{alg['z']:+.2f} | {alg['p_holm']:.3f} | {alg['metade1']['acertos']:.3f} | "
                f"{alg['metade2']['acertos']:.3f} | {_fmt_selo(alg['p_holm'], alg['z'])} |"
            )
        mz = res.get("melhor_z", {})
        linhas.append(f"\n- Maior z: `{mz.get('id')}` (z = {mz.get('z')}). "
                      f"p simulado do melhor entre {len(res['algoritmos'])}: {res.get('p_melhor_simulado')}.")
        pers = res.get("persistencia_top10", {})
        linhas.append(f"- Persistência (topo da 1ª metade na 2ª): acertos {pers.get('acertos_metade2')} "
                      f"(z = {pers.get('z')}, p = {pers.get('p')}).")
        if "mes_da_sorte" in res:
            mes = res["mes_da_sorte"]
            linhas.append(f"\n### Mês da Sorte ({mes['total_previstos']} concursos · acaso {mes['acaso_taxa'] * 100:.1f}%)\n")
            linhas.append("\n| Lugar | Método | Acertos | Taxa | z | p Holm |\n|---:|---|---:|---:|---:|---:|")
            for pos, alg in enumerate(mes["algoritmos"], start=1):
                linhas.append(
                    f"| {pos} | `{alg['id']}` | {alg['acertos']} | {alg['taxa'] * 100:.2f}% | "
                    f"{alg['z']:+.2f} | {alg['p_holm']:.3f} |"
                )

    reg = doc.get("regularidade", {})
    if reg.get("ranking"):
        linhas.append("\n## Regularidade nas três modalidades\n")
        linhas.append("Soma dos z dividida por √3 para os algoritmos em comum.\n")
        lot_ids = reg.get("loterias", [])
        linhas.append("\n| Lugar | Método | " + " | ".join(f"z {lid}" for lid in lot_ids) + " | z somado |")
        linhas.append("|---:|---|" + "---:|" * (len(lot_ids) + 1))
        for pos, item in enumerate(reg["ranking"], start=1):
            zs = " | ".join(f"{item['z_por_loteria'][lid]:+.2f}" for lid in lot_ids)
            linhas.append(f"| {pos} | `{item['id']}` | {zs} | {item['z_somado']:+.2f} |")
        linhas.append(f"\np simulado do melhor entre os {len(reg['ranking'])} comuns: "
                      f"**{reg.get('p_melhor_simulado')}**.\n")

    linhas.append("\n## Leitura\n")
    significativos = []
    for lid, res in doc.get("loterias", {}).items():
        for alg in res["algoritmos"]:
            if alg["p_holm"] < 0.05 and alg["z"] > 0:
                significativos.append(f"{lid}/{alg['id']} (z={alg['z']})")
    if significativos:
        linhas.append("- Após Holm-Bonferroni, alguma(s) combinação(ões) ficaram abaixo de 5%: "
                      + ", ".join(significativos) + ". Validar em concursos futuros antes de qualquer conclusão.")
    else:
        linhas.append("- **Nenhum método supera o acaso após a correção de Holm-Bonferroni** nas três modalidades. "
                      "É o esperado em sorteios honestos e confirma as auditorias já existentes no LotoScope.")
    for lid, res in doc.get("loterias", {}).items():
        if res.get("p_melhor_simulado", 1.0) < 0.05:
            mz = res.get("melhor_z", {})
            linhas.append(
                f"- Em **{res['nome']}**, o p simulado do melhor entre {len(res.get('algoritmos', []))} "
                f"foi {res.get('p_melhor_simulado')} para `{mz.get('id')}` (z={mz.get('z')}); após Holm "
                f"na modalidade o p fica acima de 5%. Trate como sinal fraco a acompanhar em concursos futuros."
            )
    reg_p = (doc.get("regularidade") or {}).get("p_melhor_simulado")
    if reg_p is not None and reg_p < 0.05:
        melhor_reg = (doc.get("regularidade") or {}).get("melhor_id")
        linhas.append(f"- A regularidade entre as três modalidades teve p simulado {reg_p} para `{melhor_reg}`. "
                      "Como o algoritmo foi destacado depois de ver os placares, isso é uma hipótese a acompanhar "
                      "nos próximos concursos — não uma prova de vantagem.")
    linhas.append("- As diferenças de centésimos observadas no placar são compatíveis com ruído de amostragem; "
                  "o que muda o resultado de verdade está fora da escolha de dezenas: evitar jogos populares, "
                  "escolher concursos acumulados, espalhar dezenas entre bilhetes e usar fechamento com garantia.")
    if doc.get("erros"):
        linhas.append(f"\n## Erros na execução\n")
        for lid, msg in doc["erros"].items():
            linhas.append(f"- {lid}: {msg}")
    if doc.get("notas"):
        linhas.append("\n## Notas e limitações\n")
        for nota in doc["notas"]:
            linhas.append(f"- {nota}")
    if doc.get("fora_do_escopo"):
        linhas.append("\n## Fora do escopo do harness\n")
        for lid, motivo in doc["fora_do_escopo"].items():
            linhas.append(f"- **{lid}**: {motivo}")
    linhas.append("\n## Como reproduzir\n")
    linhas.append("```powershell\n.venv\\Scripts\\python -m tools.benchmark.run --simulacoes 2000\n```\n")
    return "\n".join(linhas)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Benchmark walk-forward de 3 modalidades")
    parser.add_argument("--loterias", default=",".join(LOTERIAS_PADRAO),
                        help="lista separada por vírgula (megasena,lotofacil,diadesorte)")
    parser.add_argument("--simulacoes", type=int, default=2000)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--inicio-megasena", type=int, default=None)
    parser.add_argument("--inicio-lotofacil", type=int, default=None)
    parser.add_argument("--inicio-diadesorte", type=int, default=None)
    parser.add_argument("--json-dir", default=None, help="diretório com {loteria}.json para rodar offline")
    parser.add_argument("--out", default=os.path.join("dados", "benchmark-loterias.json"))
    parser.add_argument("--relatorio", default="RELATORIO-BENCHMARK.md")
    args = parser.parse_args(argv)

    loterias = [x.strip().lower() for x in args.loterias.split(",") if x.strip()]
    inicio = {}
    for lid, valor in (
        ("megasena", args.inicio_megasena),
        ("lotofacil", args.inicio_lotofacil),
        ("diadesorte", args.inicio_diadesorte),
    ):
        if valor is not None:
            inicio[lid] = valor

    doc = executar_benchmark(
        loterias=loterias,
        simulacoes=args.simulacoes,
        seed=args.seed,
        inicio=inicio,
        json_dir=args.json_dir,
    )

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=2)
    with open(args.relatorio, "w", encoding="utf-8") as fh:
        fh.write(gerar_markdown(doc))

    print(f"OK: {args.out}")
    print(f"OK: {args.relatorio}")
    for lid, res in doc.get("loterias", {}).items():
        print(f"  {lid}: {res['concursos_previstos']} previstos | melhor z {res['melhor_z']['z']} "
              f"({res['melhor_z']['id']}) | p simulado {res['p_melhor_simulado']}")
    for lid, msg in doc.get("erros", {}).items():
        print(f"  ERRO {lid}: {msg}")
    return 0 if not doc.get("erros") or doc.get("loterias") else 1


if __name__ == "__main__":
    raise SystemExit(main())
