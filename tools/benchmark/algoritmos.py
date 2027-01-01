"""Algoritmos candidatos e referências do benchmark (previsão walk-forward).

Cada algoritmo de dezenas recebe o contexto com TODO o histórico, mas só pode
consultar posições < i (concursos anteriores ao alvo). O contrato devolve uma
lista de jogos (cada jogo = lista ordenada de `m` dezenas); algoritmos de
múltiplos jogos têm os acertos médios por concurso (como no documento).
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Callable

import numpy as np

from .config import LoteriaConfig
from .dados import Concurso


class Contexto:
    """Estruturas incrementais para consulta eficiente do passado (< i)."""

    def __init__(self, cfg: LoteriaConfig, concursos: list[Concurso]):
        self.cfg = cfg
        self.concursos = concursos
        self.n = len(concursos)
        self.v = cfg.v
        self.m = cfg.m
        self.minimo = cfg.numero_minimo
        self.maximo = cfg.numero_maximo

        self.numeros: list[tuple[int, ...]] = [tuple(sorted(c.numeros)) for c in concursos]
        self.ordens: list[tuple[int, ...] | None] = [c.ordem for c in concursos]
        self.meses: list[int | None] = [c.mes_sorte for c in concursos]
        self.datas = [c.data for c in concursos]

        # presença: P[i, num] = 1 se num saiu no concurso i (índice 0..n-1)
        P = np.zeros((self.n, self.v + 1), dtype=np.int8)
        for i, nums in enumerate(self.numeros):
            for x in nums:
                if self.minimo <= x <= self.maximo:
                    P[i, x] = 1
        self.P = P

        # cum[i] = contagem de cada dezena nos concursos 0..i-1
        self.cum = np.zeros((self.n + 1, self.v + 1), dtype=np.int32)
        for i in range(self.n):
            self.cum[i + 1] = self.cum[i] + P[i]

        # ultimo[i] = última posição < i em que cada dezena saiu (-1 se nunca)
        self.ultimo = np.full((self.n + 1, self.v + 1), -1, dtype=np.int32)
        for i in range(1, self.n + 1):
            self.ultimo[i] = self.ultimo[i - 1]
            for x in self.numeros[i - 1]:
                if self.minimo <= x <= self.maximo:
                    self.ultimo[i][x] = i - 1

        self._par_i = 0
        self._par = np.zeros((self.v + 1, self.v + 1), dtype=np.int32)
        self._dot: np.ndarray | None = None

    # --- consultas seguras (somente passado < i) -------------------------
    def contagem(self, i: int) -> np.ndarray:
        return self.cum[i]

    def contagem_janela(self, i: int, janela: int) -> np.ndarray:
        inicio = max(0, i - janela)
        return self.cum[i] - self.cum[inicio]

    def atraso(self, i: int, num: int) -> int:
        ult = int(self.ultimo[i][num])
        if ult < 0:
            return i
        return i - 1 - ult

    def pares_ate(self, i: int) -> np.ndarray:
        """Matriz simétrica (v+1 x v+1) de coocorrência de pares em 0..i-1."""
        if i < self._par_i:
            self._par_i = 0
            self._par = np.zeros((self.v + 1, self.v + 1), dtype=np.int32)
        while self._par_i < i:
            nums = [x for x in self.numeros[self._par_i] if self.minimo <= x <= self.maximo]
            for a_idx in range(len(nums)):
                a = nums[a_idx]
                for b_idx in range(a_idx + 1, len(nums)):
                    b = nums[b_idx]
                    self._par[a, b] += 1
                    self._par[b, a] += 1
            self._par_i += 1
        return self._par

    def matriz_dot(self) -> np.ndarray:
        if self._dot is None:
            F = self.P.astype(np.float32)
            self._dot = F @ F.T
        return self._dot

    def tem_ordem(self, i: int) -> bool:
        return any(self.ordens[t] is not None for t in range(i))


def _top_por_score(score: np.ndarray, m: int, minimo: int, maximo: int) -> list[int]:
    """Maiores scores; empate pela dezena menor."""
    candidatos = list(range(minimo, maximo + 1))
    candidatos.sort(key=lambda x: (-float(score[x]), x))
    return sorted(candidatos[:m])


def alg_acaso(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    pool = list(range(ctx.minimo, ctx.maximo + 1))
    return [sorted(rng.sample(pool, ctx.m))]


def alg_quentes_tudo(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    cont = ctx.contagem(i).astype(float)
    return [_top_por_score(cont, ctx.m, ctx.minimo, ctx.maximo)]


def alg_frias_50(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    if i == 0:
        return alg_acaso(ctx, i, rng)
    cont = ctx.contagem_janela(i, 50).astype(float)
    score = -cont
    return [_top_por_score(score, ctx.m, ctx.minimo, ctx.maximo)]


def alg_atrasadas(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    score = np.zeros(ctx.v + 1, dtype=float)
    for num in range(ctx.minimo, ctx.maximo + 1):
        score[num] = ctx.atraso(i, num)
    return [_top_por_score(score, ctx.m, ctx.minimo, ctx.maximo)]


def alg_repetidas(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    if i == 0:
        return alg_acaso(ctx, i, rng)
    return [list(ctx.numeros[i - 1])]


def alg_plackett_luce(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    """Força de cada bola pela ordem de saída quando disponível.

    Sem ordem histórica (coluna ainda não preenchida), cai na frequência
    longa — o próprio documento observa que "na prática, joga as mais
    frequentes no longo prazo". Quando há ordem, usa peso (m - posição).
    """
    if i == 0:
        return alg_acaso(ctx, i, rng)
    forte = np.zeros(ctx.v + 1, dtype=float)
    tem_ordem = False
    for t in range(i):
        ordem = ctx.ordens[t]
        if ordem is not None:
            tem_ordem = True
            for pos, num in enumerate(ordem):
                if ctx.minimo <= num <= ctx.maximo:
                    forte[num] += ctx.m - pos
        else:
            peso_medio = (ctx.m + 1) / 2.0
            for num in ctx.numeros[t]:
                if ctx.minimo <= num <= ctx.maximo:
                    forte[num] += peso_medio
    if not tem_ordem:
        forte = ctx.contagem(i).astype(float)
        return [_top_por_score(forte, ctx.m, ctx.minimo, ctx.maximo)]

    cont = ctx.contagem(i).astype(float)
    candidatos = list(range(ctx.minimo, ctx.maximo + 1))
    candidatos.sort(key=lambda x: (-float(forte[x]), -float(cont[x]), x))
    return [sorted(candidatos[: ctx.m])]


def alg_nota_de_pares(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    """Versão simplificada da 'nota de pares': até 10 jogos guiados pelos pares
    que mais saíram acima do esperado no histórico anterior.

    Para cada um dos pares de maior excesso, completa o jogo com as dezenas de
    maior afinidade de par (S[a] + S[b] + 0.1 * soma dos excessos do número),
    desempatando por frequência e depois pela menor dezena.
    """
    if i < 2:
        return alg_quentes_tudo(ctx, i, rng)
    cfg = ctx.cfg
    v, m = ctx.v, ctx.m
    n = i
    mat = ctx.pares_ate(i).astype(float)
    p_par = (m * (m - 1)) / (v * (v - 1)) if v > 1 else 0.0
    esperado = n * p_par
    if esperado <= 0:
        return alg_quentes_tudo(ctx, i, rng)

    a_idx, b_idx = np.triu_indices(v + 1, k=1)
    mascara = (
        (a_idx >= ctx.minimo) & (a_idx <= ctx.maximo)
        & (b_idx >= ctx.minimo) & (b_idx <= ctx.maximo)
    )
    pares_a = a_idx[mascara]
    pares_b = b_idx[mascara]
    if len(pares_a) == 0:
        return alg_quentes_tudo(ctx, i, rng)
    vals = (mat[pares_a, pares_b] - esperado) / np.sqrt(max(esperado, 1e-9))

    qtd_jogos = min(10, len(vals))
    idx_top = np.argsort(-vals, kind="stable")[:qtd_jogos]

    S = np.zeros((v + 1, v + 1), dtype=float)
    S[pares_a, pares_b] = vals
    S[pares_b, pares_a] = vals
    freq = ctx.contagem(i).astype(float)
    rowsum = S.sum(axis=1)
    universo = list(range(ctx.minimo, ctx.maximo + 1))

    jogos: list[list[int]] = []
    for indice in idx_top:
        a, b = int(pares_a[indice]), int(pares_b[indice])
        if a == b:
            continue
        score = S[a] + S[b] + 0.1 * rowsum
        candidatos = [x for x in universo if x != a and x != b]
        faltam = min(m - 2, len(candidatos))
        if faltam > 0:
            arr = np.array(candidatos, dtype=int)
            ordem = np.lexsort((arr, -freq[arr], -score[arr]))[:faltam]
            escolhidos = [int(arr[i]) for i in ordem]
        else:
            escolhidos = []
        jogos.append(sorted({a, b, *escolhidos}))

    vistos: set[tuple[int, ...]] = set()
    unicos: list[list[int]] = []
    for j in jogos:
        chave = tuple(j)
        if len(chave) == m and chave not in vistos:
            vistos.add(chave)
            unicos.append(j)
    return unicos or alg_quentes_tudo(ctx, i, rng)


def _raiz(n: int) -> int:
    return 1 + (n - 1) % 9


def alg_familia_atrasada_raiz(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    """Grupo de mesma raiz (soma dos algarismos) há mais tempo sem sair.

    Na Lotofácil o grupo só conta como 'saiu' quando sai completo (como no
    documento); nas demais, qualquer dezena do grupo presente no sorteio.
    """
    if i == 0:
        return alg_acaso(ctx, i, rng)
    grupos: dict[int, list[int]] = {}
    for num in range(ctx.minimo, ctx.maximo + 1):
        grupos.setdefault(_raiz(num), []).append(num)

    usa_completo = ctx.v == 25
    atraso_grupo: dict[int, int] = {}
    for g, nums in grupos.items():
        conjunto = set(nums)
        ultimo = -1
        for t in range(i - 1, -1, -1):
            presentes = set(ctx.numeros[t])
            saiu = conjunto.issubset(presentes) if usa_completo else bool(conjunto & presentes)
            if saiu:
                ultimo = t
                break
        atraso_grupo[g] = (i - 1 - ultimo) if ultimo >= 0 else i

    ordem_grupos = sorted(grupos.keys(), key=lambda g: (-atraso_grupo[g], g))
    ordenadas: list[int] = []
    for g in ordem_grupos:
        nums = sorted(
            grupos[g],
            key=lambda x: (-ctx.atraso(i, x), x),
        )
        ordenadas.extend(nums)
    return [sorted(ordenadas[: ctx.m])]


def _casos_parecidos(ctx: Contexto, i: int, rng: random.Random, w: int) -> list[list[int]]:
    if i <= w:
        return alg_quentes_tudo(ctx, i, rng)
    G = ctx.matriz_dot()
    m_len = i - w
    sim = np.zeros(m_len, dtype=np.float32)
    for t in range(w):
        sim += G[t : t + m_len, i - w + t]
    K = min(20, m_len)
    ordem = np.lexsort((-np.arange(m_len), -sim))[:K]
    contagem = np.zeros(ctx.v + 1, dtype=float)
    for k in ordem:
        j = int(k) + w  # sorteio seguinte ao trecho parecido
        for num in ctx.numeros[j]:
            if ctx.minimo <= num <= ctx.maximo:
                contagem[num] += 1
    freq = ctx.contagem(i).astype(float)
    candidatos = list(range(ctx.minimo, ctx.maximo + 1))
    candidatos.sort(key=lambda x: (-float(contagem[x]), -float(freq[x]), x))
    return [sorted(candidatos[: ctx.m])]


def alg_casos_parecidos_2(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    return _casos_parecidos(ctx, i, rng, 2)


def alg_casos_parecidos_3(ctx: Contexto, i: int, rng: random.Random) -> list[list[int]]:
    return _casos_parecidos(ctx, i, rng, 3)


# --- Mês da Sorte (Dia de Sorte) ------------------------------------------

def _meses_validos_ate(ctx: Contexto, i: int) -> list[int]:
    return [m for m in ctx.meses[:i] if m is not None and 1 <= m <= 12]


def mes_acaso(ctx: Contexto, i: int, rng: random.Random) -> int:
    return rng.randint(1, 12)


def mes_quentes_tudo(ctx: Contexto, i: int, rng: random.Random) -> int:
    meses = _meses_validos_ate(ctx, i)
    if not meses:
        return rng.randint(1, 12)
    cont = {m: 0 for m in range(1, 13)}
    for m in meses:
        cont[m] += 1
    return max(range(1, 13), key=lambda m: (cont[m], -m))


def mes_frias_100(ctx: Contexto, i: int, rng: random.Random) -> int:
    meses = _meses_validos_ate(ctx, i)[-100:]
    if not meses:
        return rng.randint(1, 12)
    cont = {m: 0 for m in range(1, 13)}
    for m in meses:
        cont[m] += 1
    return min(range(1, 13), key=lambda m: (cont[m], m))


def mes_repetir_o_ultimo(ctx: Contexto, i: int, rng: random.Random) -> int:
    meses = _meses_validos_ate(ctx, i)
    if not meses:
        return rng.randint(1, 12)
    return meses[-1]


def mes_markov_1(ctx: Contexto, i: int, rng: random.Random) -> int:
    pares = list(zip(ctx.meses[:i], ctx.meses[1:i]))
    pares = [(a, b) for a, b in pares if a is not None and b is not None and 1 <= a <= 12 and 1 <= b <= 12]
    if not pares:
        return mes_quentes_tudo(ctx, i, rng)
    ultimo = pares[-1][0]
    cont = {m: 0 for m in range(1, 13)}
    for a, b in pares:
        if a == ultimo:
            cont[b] += 1
    if sum(cont.values()) == 0:
        return mes_quentes_tudo(ctx, i, rng)
    return max(range(1, 13), key=lambda m: (cont[m], -m))


# --- Registro --------------------------------------------------------------

@dataclass(frozen=True)
class Algoritmo:
    id: str
    nome: str
    familia: str
    descricao: str
    fn: Callable[[Contexto, int, random.Random], list[list[int]]]
    usa_ordem: bool = False
    observacao: str = ""


@dataclass(frozen=True)
class AlgoritmoMes:
    id: str
    nome: str
    descricao: str
    fn: Callable[[Contexto, int, random.Random], int]


ALGORITMOS: list[Algoritmo] = [
    Algoritmo(
        id="acaso",
        nome="Acaso (referência)",
        familia="Acaso (referência)",
        descricao="Sorteio uniforme com semente determinística por concurso",
        fn=alg_acaso,
    ),
    Algoritmo(
        id="quentes_tudo",
        nome="Quentes de todo o histórico",
        familia="Frequência: quentes e frias",
        descricao="As mais sorteadas de todo o histórico",
        fn=alg_quentes_tudo,
    ),
    Algoritmo(
        id="frias_50",
        nome="Frias dos últimos 50",
        familia="Frequência: quentes e frias",
        descricao="As menos sorteadas dos últimos 50 concursos",
        fn=alg_frias_50,
    ),
    Algoritmo(
        id="atrasadas",
        nome="Atrasadas",
        familia="Atraso",
        descricao="As dezenas há mais tempo sem sair",
        fn=alg_atrasadas,
    ),
    Algoritmo(
        id="repetidas",
        nome="Repetir o último jogo",
        familia="Ligação com os sorteios anteriores",
        descricao="Repete exatamente as dezenas do último concurso",
        fn=alg_repetidas,
    ),
    Algoritmo(
        id="modelo_plackett_luce",
        nome="Plackett–Luce",
        familia="Modelos que aprendem com o histórico",
        descricao="Força de cada bola pela ordem em que saem do globo (sem ordem: frequência longa)",
        fn=alg_plackett_luce,
        usa_ordem=True,
        observacao="Candidato mais forte do documento, porém não comprovado (p ~5,5% na simulação).",
    ),
    Algoritmo(
        id="nota_de_pares",
        nome="Nota de pares (simplificada)",
        familia="Estatística formal",
        descricao="10 jogos guiados pelos pares que mais saíram acima do esperado",
        fn=alg_nota_de_pares,
        observacao="Versão simplificada da regra de pares (ING15/PRO12).",
    ),
    Algoritmo(
        id="familia_atrasada_raiz",
        nome="Família atrasada (raiz)",
        familia="Atraso",
        descricao="Grupo de mesma raiz (soma dos algarismos) há mais tempo sem sair",
        fn=alg_familia_atrasada_raiz,
        observacao="Na Lotofácil o grupo conta como 'saiu' só quando sai completo.",
    ),
    Algoritmo(
        id="casos_parecidos_2",
        nome="Casos parecidos (2 últimos)",
        familia="Ligação com os sorteios anteriores",
        descricao="O que saiu depois dos 20 trechos passados mais parecidos com os 2 últimos concursos",
        fn=alg_casos_parecidos_2,
        observacao="Aproximação: agrega os 20 análogos mais próximos.",
    ),
    Algoritmo(
        id="casos_parecidos_3",
        nome="Casos parecidos (3 últimos)",
        familia="Ligação com os sorteios anteriores",
        descricao="O que saiu depois dos 20 trechos passados mais parecidos com os 3 últimos concursos",
        fn=alg_casos_parecidos_3,
        observacao="Aproximação: agrega os 20 análogos mais próximos.",
    ),
]

ALGORITMOS_MES: list[AlgoritmoMes] = [
    AlgoritmoMes("mes_acaso", "Mês ao acaso (referência)", "Mês uniforme (referência)", mes_acaso),
    AlgoritmoMes("mes_quentes_tudo", "Quentes de todo o histórico", "O mês mais sorteado do histórico", mes_quentes_tudo),
    AlgoritmoMes("mes_frias_100", "Frias dos últimos 100", "O mês menos sorteado nos últimos 100 concursos", mes_frias_100),
    AlgoritmoMes("mes_repetir_o_ultimo", "Repetir o último", "O último mês sorteado", mes_repetir_o_ultimo),
    AlgoritmoMes("mes_markov_1", "Markov de 1ª ordem", "O mês que mais saiu depois do último mês", mes_markov_1),
]
