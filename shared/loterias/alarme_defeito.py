"""Alarme de defeito em resultados de loteria.

Cobre o que o documento RESULTADOS_3_MODALIDADES chama de alarme de defeito:
resultado impossível (quantidade errada, duplicados, fora do intervalo,
repetição idêntica de um sorteio anterior) e bola/dígito esquecido
(frequência anormalmente baixa em uma janela, com p-valor binomial).

Uso típico:
    alertas = verificar_resultado(numeros, cfg=config, historico=anteriores)
"""
from __future__ import annotations

import argparse
import math
from dataclasses import dataclass, field
from typing import Any, Iterable, Sequence


@dataclass(frozen=True)
class Alerta:
    codigo: str
    severidade: str  # 'erro' (resultado impossível) ou 'alerta' (anomalia estatística)
    mensagem: str
    detalhes: dict[str, Any] = field(default_factory=dict)

    def para_dict(self) -> dict[str, Any]:
        return {
            "codigo": self.codigo,
            "severidade": self.severidade,
            "mensagem": self.mensagem,
            "detalhes": self.detalhes,
        }


def _params(cfg: Any, total_numeros: int | None, numeros_por_jogo: int | None, numero_minimo: int | None):
    if cfg is not None:
        total = getattr(cfg, "total_numeros", total_numeros)
        por_jogo = getattr(cfg, "numeros_por_jogo", numeros_por_jogo)
        minimo = getattr(cfg, "numero_minimo", numero_minimo) or 1
        return int(total), int(por_jogo), int(minimo)
    if total_numeros is None or numeros_por_jogo is None:
        raise ValueError("Informe cfg ou total_numeros + numeros_por_jogo")
    return int(total_numeros), int(numeros_por_jogo), int(numero_minimo or 1)


def _p_binomial_cauda_inferior(k: int, n: int, p: float) -> float:
    """P(X <= k) para X ~ Binomial(n, p)."""
    if k < 0:
        return 0.0
    total = 0.0
    for i in range(0, min(k, n) + 1):
        total += math.comb(n, i) * (p ** i) * ((1 - p) ** (n - i))
    return min(1.0, total)


def _limite_binomial(n: int, p: float, limiar: float) -> int:
    """Maior k tal que P(X <= k) < limiar (para varrer rápido)."""
    p0 = (1 - p) ** n
    cdf = p0
    k_max = -1
    if cdf < limiar:
        k_max = 0
    # acumula iterativamente: P(k) a partir de P(k-1)
    prob = p0
    for k in range(1, n + 1):
        prob = prob * ((n - k + 1) / k) * (p / (1 - p)) if p < 1 else 0.0
        cdf += prob
        if cdf < limiar:
            k_max = k
        else:
            break
    return k_max


def verificar_resultado_basico(
    numeros: Sequence[int],
    *,
    cfg: Any = None,
    total_numeros: int | None = None,
    numeros_por_jogo: int | None = None,
    numero_minimo: int | None = None,
) -> list[Alerta]:
    """Checa se o resultado é fisicamente possível (sem histórico)."""
    total, por_jogo, minimo = _params(cfg, total_numeros, numeros_por_jogo, numero_minimo)
    maximo = minimo + total - 1
    alertas: list[Alerta] = []
    try:
        nums = [int(n) for n in numeros]
    except (TypeError, ValueError):
        return [Alerta("nao_inteiro", "erro", f"Resultado com valor não inteiro: {numeros!r}")]
    if len(nums) != por_jogo:
        alertas.append(Alerta(
            "quantidade_invalida", "erro",
            f"Resultado com {len(nums)} dezenas (esperado {por_jogo})",
            {"quantidade": len(nums), "esperado": por_jogo},
        ))
    if len(set(nums)) != len(nums):
        repetidos = sorted({n for n in nums if nums.count(n) > 1})
        alertas.append(Alerta(
            "duplicado", "erro",
            f"Dezenas duplicadas no resultado: {repetidos}",
            {"repetidos": repetidos},
        ))
    fora = sorted(n for n in nums if n < minimo or n > maximo)
    if fora:
        alertas.append(Alerta(
            "fora_do_intervalo", "erro",
            f"Dezenas fora do intervalo {minimo}..{maximo}: {fora}",
            {"fora": fora},
        ))
    return alertas


def verificar_resultado(
    numeros: Sequence[int],
    *,
    cfg: Any = None,
    total_numeros: int | None = None,
    numeros_por_jogo: int | None = None,
    numero_minimo: int | None = None,
    historico: Iterable[Sequence[int]] | None = None,
    janela: int = 100,
    janela_digitos: int = 50,
    limiar: float = 1e-4,
) -> list[Alerta]:
    """Valida resultado e (se houver histórico) procura bola/dígito esquecido."""
    total, por_jogo, minimo = _params(cfg, total_numeros, numeros_por_jogo, numero_minimo)
    maximo = minimo + total - 1
    alertas = verificar_resultado_basico(
        numeros, cfg=cfg, total_numeros=total, numeros_por_jogo=por_jogo, numero_minimo=minimo
    )
    if any(a.severidade == "erro" for a in alertas) or historico is None:
        return alertas

    hist = [tuple(sorted(int(x) for x in draw)) for draw in historico]
    atual = tuple(sorted(int(x) for x in numeros))
    if any(atual == anterior for anterior in hist):
        alertas.append(Alerta(
            "repeticao_identica", "erro",
            "Resultado idêntico a um concurso anterior (probabilidade ínfima em sorteio honesto)",
            {},
        ))

    if len(hist) >= janela and janela > 0:
        recentes = hist[-janela:]
        contagem = {n: 0 for n in range(minimo, maximo + 1)}
        for draw in recentes:
            for n in draw:
                if n in contagem:
                    contagem[n] += 1
        p_num = por_jogo / total
        k_limite = _limite_binomial(janela, p_num, limiar)
        for n, c in contagem.items():
            if c <= k_limite:
                p = _p_binomial_cauda_inferior(c, janela, p_num)
                alertas.append(Alerta(
                    "bola_esquecida", "alerta",
                    f"Dezena {n} saiu só {c}x nos últimos {janela} concursos (esperado {janela * p_num:.1f}; p={p:.2e})",
                    {"numero": n, "contagem": c, "janela": janela, "esperado": janela * p_num, "p": p},
                ))

    if len(hist) >= janela_digitos and janela_digitos > 0:
        recentes = hist[-janela_digitos:]
        digitos = {}
        for d in range(10):
            qtd_universo = sum(1 for n in range(minimo, maximo + 1) if n % 10 == d)
            # probabilidade de um sorteio NÃO ter nenhuma dezena com esse final
            if total - qtd_universo >= por_jogo and total > 0:
                prob_sem_digito = math.comb(total - qtd_universo, por_jogo) / math.comb(total, por_jogo)
            else:
                prob_sem_digito = 0.0
            digitos[d] = prob_sem_digito
        for d, prob_sem_digito in digitos.items():
            if prob_sem_digito <= 0:
                continue
            apareceu = sum(1 for draw in recentes if any(n % 10 == d for n in draw))
            if apareceu == 0:
                p = min(1.0, prob_sem_digito ** janela_digitos)
                if p < limiar:
                    alertas.append(Alerta(
                        "digito_ausente", "alerta",
                        f"Nenhuma dezena com final {d} em {janela_digitos} concursos (p≈{p:.2e})",
                        {"digito": d, "janela": janela_digitos, "p": p},
                    ))
    return alertas


def varrer_historico(
    concursos: Sequence[tuple[int, Sequence[int]]],
    *,
    total_numeros: int,
    numeros_por_jogo: int,
    numero_minimo: int = 1,
    janela: int = 100,
    janela_digitos: int = 50,
    limiar: float = 1e-4,
) -> list[dict[str, Any]]:
    """Varre uma sequência ordenada (concurso, numeros) e devolve alertas com concurso."""
    saida: list[dict[str, Any]] = []
    historico: list[tuple[int, ...]] = []
    for concurso, numeros in concursos:
        alertas = verificar_resultado(
            numeros,
            total_numeros=total_numeros,
            numeros_por_jogo=numeros_por_jogo,
            numero_minimo=numero_minimo,
            historico=historico,
            janela=janela,
            janela_digitos=janela_digitos,
            limiar=limiar,
        )
        for a in alertas:
            item = a.para_dict()
            item["concurso"] = int(concurso)
            saida.append(item)
        try:
            historico.append(tuple(sorted(int(x) for x in numeros)))
        except (TypeError, ValueError):
            pass
    return saida


def main(argv: list[str] | None = None) -> int:
    from . import __file__ as _  # noqa: F401  (mantém import relativo seguro)
    from tools.benchmark.config import obter_config
    from tools.benchmark.dados import carregar_resultados

    parser = argparse.ArgumentParser(description="Alarme de defeito — varredura histórica")
    parser.add_argument("--loterias", default="megasena,lotofacil,diadesorte")
    parser.add_argument("--janela", type=int, default=100)
    parser.add_argument("--janela-digitos", type=int, default=50)
    parser.add_argument("--limiar", type=float, default=1e-4)
    args = parser.parse_args(argv)

    import json

    resultado: dict[str, Any] = {}
    for lid in [x.strip().lower() for x in args.loterias.split(",") if x.strip()]:
        cfg = obter_config(lid)
        concursos = carregar_resultados(lid)
        itens = [(c.concurso, c.numeros) for c in concursos]
        alertas = varrer_historico(
            itens,
            total_numeros=cfg.v,
            numeros_por_jogo=cfg.m,
            numero_minimo=cfg.numero_minimo,
            janela=args.janela,
            janela_digitos=args.janela_digitos,
            limiar=args.limiar,
        )
        por_codigo: dict[str, int] = {}
        for a in alertas:
            por_codigo[a["codigo"]] = por_codigo.get(a["codigo"], 0) + 1
        resultado[lid] = {"total_alertas": len(alertas), "por_codigo": por_codigo, "alertas": alertas[-50:]}
        print(f"[{lid}] {len(alertas)} alerta(s): {por_codigo}")
    print(json.dumps(resultado, ensure_ascii=False, indent=2)[:2000])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
