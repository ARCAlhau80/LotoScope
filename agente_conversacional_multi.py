#!/usr/bin/env python3
# -*- coding: utf-8 -*-

"""Agente conversacional multi-perspectiva do LotoScope (dados reais apenas).

Todas as respostas são calculadas a partir de `contexto['dados_historicos']`
(lista de sorteios; cada item pode ser {'numeros': [...]}, {'dezenas': [...]}
ou uma lista de inteiros). Sem dados, o agente declara a ausência em vez de
inventar números, correlações ou confiança.

Aviso: em loterias de sorteio honesto, frequência/atraso/correlação não
aumentam a chance de acerto. Este módulo é exploratório e não substitui o
benchmark walk-forward nem a garantia do fechamento.
"""
from __future__ import annotations

import random
from collections import Counter, deque
from datetime import datetime
from itertools import combinations
from typing import Any, Dict, List


def _extrair_sorteios(dados: Any) -> List[List[int]]:
    """Normaliza dados_historicos em lista de listas de inteiros."""
    if not dados:
        return []
    if isinstance(dados, dict):
        for chave in ("dados_historicos", "historico", "resultados", "sorteios"):
            if chave in dados:
                return _extrair_sorteios(dados[chave])
        return []
    if not isinstance(dados, (list, tuple)):
        return []
    sorteios: List[List[int]] = []
    for item in dados:
        nums: Any = None
        if isinstance(item, dict):
            for chave in ("numeros", "dezenas", "listaDezenas"):
                if item.get(chave):
                    nums = item[chave]
                    break
            if nums is None:
                # colunas N1..Nn
                cand = [v for k, v in item.items() if str(k).upper().startswith("N") and str(k)[1:].isdigit()]
                if cand:
                    nums = cand
        elif isinstance(item, (list, tuple, set)):
            nums = list(item)
        if not nums:
            continue
        try:
            limpos = [int(x) for x in nums]
        except (TypeError, ValueError):
            continue
        if limpos:
            sorteios.append(sorted(limpos))
    return sorteios


class AgenteBase:
    def __init__(self, nome: str, especialidade: str, personalidade: str):
        self.nome = nome
        self.especialidade = especialidade
        self.personalidade = personalidade
        self.memoria_conversa: deque = deque(maxlen=50)
        self.conhecimento: Dict[str, Any] = {}
        self.confianca = 0.0
        self.historico_decisoes: List[Dict[str, Any]] = []

    def processar_entrada(self, mensagem: str, contexto: Dict[str, Any]) -> str:
        raise NotImplementedError

    def tomar_decisao(self, dados: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def atualizar_conhecimento(self, novos_dados: Dict[str, Any]):
        self.conhecimento.update(novos_dados)

    def registrar_decisao(self, decisao: Dict[str, Any]):
        self.historico_decisoes.append(
            {"timestamp": datetime.now(), "decisao": decisao, "confianca": self.confianca}
        )


class AgenteEstatistico(AgenteBase):
    """Análise estatística descritiva calculada sobre dados reais."""

    def __init__(self):
        super().__init__(
            nome="Dr. Stats",
            especialidade="Análise Estatística",
            personalidade="Analítico, preciso, baseado em dados",
        )
        self.padroes_conhecidos = {"frequencias": {}, "correlacoes": {}, "tendencias": {}, "ciclos": {}}

    def processar_entrada(self, mensagem: str, contexto: Dict[str, Any]) -> str:
        msg = mensagem.lower()
        sorteios = _extrair_sorteios(contexto.get("dados_historicos"))
        if not sorteios:
            return (
                "Preciso de `contexto['dados_historicos']` (sorteios reais) para calcular qualquer "
                "estatística. Não gero números nem métricas sem dados."
            )
        if any(p in msg for p in ("frequência", "frequencia", "quantas vezes", "estatística", "estatistica")):
            return self._analisar_frequencias(contexto)
        if any(p in msg for p in ("correlação", "correlacao", "relação", "relacao", "juntos", "pares")):
            return self._analisar_correlacoes(contexto)
        if any(p in msg for p in ("tendência", "tendencia", "padrão", "padrao", "evolução", "evolucao")):
            return self._analisar_tendencias(contexto)
        return self._analise_geral(contexto)

    def _analisar_frequencias(self, contexto: Dict[str, Any]) -> str:
        sorteios = _extrair_sorteios(contexto.get("dados_historicos"))
        cont = Counter(n for s in sorteios for n in s)
        n = len(sorteios)
        if not cont:
            return "Dados históricos sem dezenas válidas."
        ordenado = sorted(cont.items(), key=lambda kv: (-kv[1], kv[0]))
        mais = ordenado[:5]
        menos = sorted(cont.items(), key=lambda kv: (kv[1], kv[0]))[:5]
        valores = list(cont.values())
        media = sum(valores) / len(valores)
        var = sum((v - media) ** 2 for v in valores) / len(valores)
        dp = var ** 0.5
        cv = (dp / media * 100) if media else 0.0
        return (
            f"**ANÁLISE DE FREQUÊNCIAS** (Dr. Stats) — {n} sorteios, {len(cont)} dezenas distintas\n\n"
            f"Mais frequentes: {', '.join(f'{k} ({v}x)' for k, v in mais)}\n"
            f"Menos frequentes: {', '.join(f'{k} ({v}x)' for k, v in menos)}\n\n"
            f"Média por dezena: {media:.2f} · desvio padrão: {dp:.2f} · coeficiente de variação: {cv:.1f}%\n\n"
            "Leitura honesta: em sorteio uniforme as frequências oscilam por ruído amostral; "
            "o benchmark walk-forward do LotoScope não encontrou vantagem preditiva significativa "
            "em regras de quentes/frias."
        )

    def _analisar_correlacoes(self, contexto: Dict[str, Any]) -> str:
        sorteios = _extrair_sorteios(contexto.get("dados_historicos"))
        n = len(sorteios)
        if n < 5:
            return "Amostra insuficiente para analisar pares (mínimo 5 sorteios reais)."
        freq = Counter(x for s in sorteios for x in s)
        pares = Counter()
        for s in sorteios:
            for a, b in combinations(sorted(set(s)), 2):
                pares[(a, b)] += 1
        if not pares:
            return "Sem pares de dezenas nos dados fornecidos."
        lifts = []
        for (a, b), obs in pares.items():
            esperado = (freq[a] * freq[b]) / n
            if esperado > 0:
                lifts.append((obs / esperado, obs, esperado, a, b))
        lifts.sort(key=lambda x: -x[0])
        top_pos = lifts[:3]
        top_neg = sorted(lifts, key=lambda x: x[0])[:3]
        linhas_pos = "; ".join(
            f"{a}-{b}: obs {obs}, esperado {esp:.1f}, razão {lift:.2f}"
            for lift, obs, esp, a, b in top_pos
        )
        linhas_neg = "; ".join(
            f"{a}-{b}: obs {obs}, esperado {esp:.1f}, razão {lift:.2f}"
            for lift, obs, esp, a, b in top_neg
        )
        return (
            f"**ANÁLISE DE COOCORRÊNCIA DE PARES** (Dr. Stats) — {n} sorteios\n\n"
            f"Maiores razões observado/esperado: {linhas_pos}\n"
            f"Menores razões: {linhas_neg}\n\n"
            "Leitura honesta: são muitos pares testados ao mesmo tempo; extremos aparecem por "
            "comparação múltipla. O benchmark não confirmou vantagem preditiva em pares."
        )

    def _analisar_tendencias(self, contexto: Dict[str, Any]) -> str:
        sorteios = _extrair_sorteios(contexto.get("dados_historicos"))
        n = len(sorteios)
        if n < 4:
            return "Amostra insuficiente para tendência (mínimo 4 sorteios reais)."
        meio = n // 2
        c1 = Counter(x for s in sorteios[:meio] for x in s)
        c2 = Counter(x for s in sorteios[meio:] for x in s)
        nums = sorted(set(c1) | set(c2))
        difs = [(c2[x] / (n - meio) - c1[x] / meio, x, c1[x], c2[x]) for x in nums]
        difs.sort(key=lambda t: -t[0])
        altas = difs[:3]
        baixas = list(reversed(difs[-3:]))
        fmt = lambda arr: ", ".join(
            f"{x} ({a}x→{b}x, {d:+.1%}/sorteio)" for d, x, a, b in arr
        )
        return (
            f"**TENDÊNCIA 1ª vs 2ª METADE** (Dr. Stats) — {meio} + {n - meio} sorteios\n\n"
            f"Em alta na 2ª metade: {fmt(altas)}\n"
            f"Em baixa na 2ª metade: {fmt(baixas)}\n\n"
            "Leitura honesta: diferenças entre metades são esperadas por flutuação; "
            "o teste de persistência do benchmark mostra que o topo de uma metade não repete na outra."
        )

    def _analise_geral(self, contexto: Dict[str, Any]) -> str:
        sorteios = _extrair_sorteios(contexto.get("dados_historicos"))
        if not sorteios:
            return (
                "**VISÃO ESTATÍSTICA GERAL** (Dr. Stats)\n\n"
                "Posso calcular frequências, coocorrência de pares e tendências, mas preciso de "
                "`dados_historicos` reais. Nenhuma métrica é fabricada."
            )
        dezenas = sorted({x for s in sorteios for x in s})
        return (
            "**VISÃO ESTATÍSTICA GERAL** (Dr. Stats)\n\n"
            f"Base recebida: {len(sorteios)} sorteios reais, {len(dezenas)} dezenas distintas "
            f"(de {dezenas[0]} a {dezenas[-1]}).\n\n"
            "Posso analisar: frequências, pares (coocorrência) e tendência entre metades. "
            "Aviso: sorteios honestos são aproximadamente uniformes; trate qualquer padrão como exploratório."
        )

    def tomar_decisao(self, dados: Dict[str, Any]) -> Dict[str, Any]:
        sorteios = _extrair_sorteios(dados)
        if not sorteios:
            decisao = {
                "tipo": "analise_estatistica",
                "numeros_recomendados": [],
                "confianca_estatistica": None,
                "metodo": "indisponivel",
                "justificativa": "Sem dados históricos fornecidos; nenhuma recomendação fabricada.",
            }
            self.registrar_decisao(decisao)
            return decisao
        cont = Counter(n for s in sorteios for n in s)
        k = len(sorteios[0]) if sorteios else 15
        top = sorted(cont.items(), key=lambda kv: (-kv[1], kv[0]))[:k]
        decisao = {
            "tipo": "analise_estatistica",
            "numeros_recomendados": sorted(n for n, _ in top),
            "confianca_estatistica": None,
            "metodo": "frequencia_historica_exploratoria",
            "justificativa": "Dezenas mais frequentes no histórico; sem vantagem preditiva comprovada.",
        }
        self.registrar_decisao(decisao)
        return decisao


class AgentePadroes(AgenteBase):
    """Padrões estruturais medidos nos dados reais (sem invenção)."""

    def __init__(self):
        super().__init__(
            nome="Pattern",
            especialidade="Detecção de Padrões",
            personalidade="Observador, objetivo, baseado em dados",
        )

    def processar_entrada(self, mensagem: str, contexto: Dict[str, Any]) -> str:
        msg = mensagem.lower()
        sorteios = _extrair_sorteios(contexto.get("dados_historicos"))
        if not sorteios:
            return (
                "Preciso de `contexto['dados_historicos']` reais para medir padrões estruturais. "
                "Sem dados, não afirmo padrões."
            )
        if any(p in msg for p in ("padrão", "padrao", "sequência", "sequencia", "ordem", "consecutiv")):
            return self._detectar_padroes_sequenciais(contexto, sorteios)
        if any(p in msg for p in ("ciclo", "período", "periodo", "temporal")):
            return self._detectar_padroes_temporais(contexto, sorteios)
        if any(p in msg for p in ("primo", "par", "ímpar", "impar", "soma", "faixa")):
            return self._detectar_padroes_matematicos(contexto, sorteios)
        return self._visao_geral_padroes(contexto, sorteios)

    def _detectar_padroes_sequenciais(self, contexto: Dict[str, Any], sorteios: List[List[int]]) -> str:
        n = len(sorteios)
        pares_seguidos = 0
        trios_seguidos = 0
        for s in sorteios:
            ords = sorted(set(s))
            seq = set(ords)
            has_pair = any(x + 1 in seq for x in seq)
            has_trio = any(x + 1 in seq and x + 2 in seq for x in seq)
            pares_seguidos += int(has_pair)
            trios_seguidos += int(has_trio)
        return (
            f"**PADRÕES SEQUENCIAIS** (Pattern) — {n} sorteios reais\n\n"
            f"Sorteios com ao menos um par consecutivo: {pares_seguidos}/{n} ({pares_seguidos / n:.1%})\n"
            f"Sorteios com ao menos três dezenas seguidas: {trios_seguidos}/{n} ({trios_seguidos / n:.1%})\n\n"
            "Leitura honesta: a frequência de sequências depende do tamanho do jogo e do universo; "
            "não há vantagem preditiva comprovada em filtros de forma."
        )

    def _detectar_padroes_temporais(self, contexto: Dict[str, Any], sorteios: List[List[int]]) -> str:
        n = len(sorteios)
        if n < 3:
            return "Amostra insuficiente para padrão temporal."
        repeticoes = [len(set(sorteios[i]) & set(sorteios[i - 1])) for i in range(1, n)]
        media = sum(repeticoes) / len(repeticoes)
        return (
            f"**REPETIÇÃO DO CONCURSO ANTERIOR** (Pattern) — {n} sorteios reais\n\n"
            f"Média de dezenas repetidas do anterior: {media:.2f} "
            f"(faixa {min(repeticoes)}–{max(repeticoes)})\n\n"
            "Leitura honesta: a quantidade de repetidas é previsível pela hipergeométrica; "
            "quais dezenas repetem não é (confirmado nas auditorias do LotoScope)."
        )

    def _detectar_padroes_matematicos(self, contexto: Dict[str, Any], sorteios: List[List[int]]) -> str:
        n = len(sorteios)
        somas = [sum(s) for s in sorteios]
        pares = [sum(1 for x in s if x % 2 == 0) for s in sorteios]
        primos_set = {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97}
        primos = [sum(1 for x in s if x in primos_set) for s in sorteios]
        return (
            f"**PADRÕES NUMÉRICOS** (Pattern) — {n} sorteios reais\n\n"
            f"Soma média: {sum(somas) / n:.1f} (faixa {min(somas)}–{max(somas)})\n"
            f"Pares por sorteio: média {sum(pares) / n:.2f} · Primos por sorteio: média {sum(primos) / n:.2f}\n\n"
            "Leitura honesta: esses valores seguem a composição esperada do sorteio uniforme; "
            "filtros de soma/paridade não aumentaram a chance nos testes do benchmark."
        )

    def _visao_geral_padroes(self, contexto: Dict[str, Any], sorteios: List[List[int]]) -> str:
        return (
            f"**PADRÕES ESTRUTURAIS** (Pattern) — {len(sorteios)} sorteios reais\n\n"
            "Disponível: sequências/consecutivas, repetição do concurso anterior e composição "
            "(soma, pares, primos). Todos medidos dos dados recebidos, sem números inventados."
        )

    def tomar_decisao(self, dados: Dict[str, Any]) -> Dict[str, Any]:
        decisao = {
            "tipo": "padroes",
            "numeros_padrao": [],
            "confianca_estatistica": None,
            "metodo": "estrutural_exploratorio",
            "justificativa": "Padrões estruturais não indicam dezenas específicas com vantagem comprovada.",
        }
        self.registrar_decisao(decisao)
        return decisao


class AgenteIntuicao(AgenteBase):
    """Perspectiva 'intuitiva' sem dados fabricados: declara limite estatístico."""

    def __init__(self):
        super().__init__(
            nome="Mystic",
            especialidade="Leitura Simbólica (não preditiva)",
            personalidade="Cética e transparente",
        )

    def processar_entrada(self, mensagem: str, contexto: Dict[str, Any]) -> str:
        return (
            "**LEITURA SIMBÓLICA** (Mystic)\n\n"
            "Não há evidência de que energia, numerologia ou intuição prevejam sorteios. "
            "O LotoScope não fabrica números nem 'confiança' para essas práticas. "
            "Para apostas, use garantia combinatória (fechamento) e as alavancas reais: "
            "evitar jogos populares e escolher concursos com prêmio acumulado."
        )

    def tomar_decisao(self, dados: Dict[str, Any]) -> Dict[str, Any]:
        decisao = {
            "tipo": "simbolico_nao_preditivo",
            "numeros_energia": [],
            "confianca_estatistica": None,
            "metodo": "sem_evidencia",
            "justificativa": "Sem suporte estatístico; nenhum número recomendado.",
        }
        self.registrar_decisao(decisao)
        return decisao


class CoordenadorAgentes:
    """Coordena os agentes; só consolida números quando há cálculo real."""

    def __init__(self):
        self.agentes = {
            "stats": AgenteEstatistico(),
            "pattern": AgentePadroes(),
            "mystic": AgenteIntuicao(),
        }
        self.historico_conversa: List[Dict[str, Any]] = []
        self.contexto_global: Dict[str, Any] = {}
        self.modo_consenso = False

    def processar_pergunta(self, pergunta: str, usuario_contexto: Dict[str, Any] | None = None) -> str:
        contexto = dict(self.contexto_global)
        if usuario_contexto:
            contexto.update(usuario_contexto)
        self.historico_conversa.append(
            {"timestamp": datetime.now(), "pergunta": pergunta, "usuario": "Humano"}
        )
        agente_principal = self._determinar_agente_principal(pergunta)
        if self.modo_consenso or "todos" in pergunta.lower():
            return self._consultar_todos_agentes(pergunta, contexto)
        resposta = self.agentes[agente_principal].processar_entrada(pergunta, contexto)
        # registra a decisão calculada (sem dados, os agentes devolvem recomendação vazia)
        self.agentes[agente_principal].tomar_decisao(contexto)
        self.historico_conversa.append(
            {"timestamp": datetime.now(), "resposta": resposta, "agente": self.agentes[agente_principal].nome}
        )
        return resposta

    def _determinar_agente_principal(self, pergunta: str) -> str:
        p = pergunta.lower()
        keywords = {
            "stats": ["estatística", "estatistica", "frequência", "frequencia", "probabilidade", "dados", "análise", "analise", "média", "media"],
            "pattern": ["padrão", "padrao", "sequência", "sequencia", "ciclo", "primo", "par", "ímpar", "impar", "soma"],
            "mystic": ["intuição", "intuicao", "feeling", "sorte", "energia", "vibração", "vibracao", "numerologia"],
        }
        scores = {ag: sum(1 for pal in pals if pal in p) for ag, pals in keywords.items()}
        return max(scores.items(), key=lambda x: x[1])[0] if max(scores.values()) > 0 else "stats"

    def _consultar_todos_agentes(self, pergunta: str, contexto: Dict[str, Any]) -> str:
        respostas = []
        for agente in self.agentes.values():
            try:
                respostas.append(f"\n{agente.processar_entrada(pergunta, contexto)}\n{'=' * 60}")
            except Exception as exc:  # pragma: no cover - proteção de UI
                respostas.append(f"\n{agente.nome} não pôde responder: {exc}")
        return (
            f"**CONSULTA MULTI-AGENTE**\n\n*Pergunta: \"{pergunta}\"*\n"
            f"{''.join(respostas)}\n\n**CONSENSO:**\n{self._gerar_consenso()}\n\n"
            f"*Consulta realizada em {datetime.now().strftime('%H:%M:%S')}*"
        )

    def _gerar_consenso(self) -> str:
        decisoes = [
            ag.historico_decisoes[-1]["decisao"]
            for ag in self.agentes.values()
            if ag.historico_decisoes
        ]
        if not decisoes:
            return "Nenhuma decisão foi tomada pelos agentes (forneça dados_historicos para análise real)."
        todos = []
        for d in decisoes:
            todos.extend(d.get("numeros_recomendados", []))
        if not todos:
            return "Nenhum agente recomendou números (sem dados ou sem suporte estatístico)."
        cont = Counter(todos)
        top = sorted(cont.items(), key=lambda kv: (-kv[1], kv[0]))
        numeros = [str(n) for n, _ in top[:7]]
        return (
            f"Números calculados (frequência histórica exploratória): {', '.join(numeros)}\n"
            "Sem vantagem preditiva comprovada; use como apoio, nunca como garantia."
        )

    def alternar_modo_consenso(self):
        self.modo_consenso = not self.modo_consenso
        return f"Modo consenso {'ATIVADO' if self.modo_consenso else 'DESATIVADO'}"

    def obter_status_agentes(self) -> str:
        linhas = [f"**STATUS DOS AGENTES** - {datetime.now().strftime('%H:%M:%S')}\n"]
        for ag in self.agentes.values():
            ultima = ag.historico_decisoes[-1]["timestamp"].strftime("%H:%M:%S") if ag.historico_decisoes else "Nenhuma"
            linhas.append(
                f"**{ag.nome}** ({ag.especialidade}) · decisões: {len(ag.historico_decisoes)} · última: {ultima}"
            )
        linhas.append(
            f"Modo consenso: {'ativo' if self.modo_consenso else 'individual'} · "
            f"conversas: {len(self.historico_conversa)} · agentes: {len(self.agentes)}"
        )
        return "\n".join(linhas)


def main():
    coordenador = CoordenadorAgentes()
    print("SISTEMA CONVERSACIONAL MULTI-AGENTE (dados reais apenas)")
    print("Para análises reais, passe dados_historicos via código; sem dados o agente avisa.")
    print("Comandos: 'todos', 'consenso', 'status', 'sair'")
    while True:
        try:
            entrada = input("\nVocê: ").strip()
            if entrada.lower() in ["sair", "exit", "quit"]:
                print("Até logo!")
                break
            if entrada.lower() == "consenso":
                print(coordenador.alternar_modo_consenso())
                continue
            if entrada.lower() == "status":
                print(coordenador.obter_status_agentes())
                continue
            if not entrada:
                continue
            print(f"\n{coordenador.processar_pergunta(entrada)}")
        except KeyboardInterrupt:
            print("\nSistema interrompido.")
            break
        except Exception as exc:
            print(f"Erro no sistema: {exc}")


if __name__ == "__main__":
    main()
