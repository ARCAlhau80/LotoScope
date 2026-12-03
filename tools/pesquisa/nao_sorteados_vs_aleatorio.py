"""Os 10 nao sorteados: quantos voltam e da para escolher quais?

Hipotese do usuario: dos 10 que nao sairam no concurso t, 6 saem em t+1
(e 4 ficam de fora). Isso e o valor esperado (10 x 15/25). O que importa e se
ALGO da informacao permite escolher QUAIS 6.

Testes:
  1. distribuicao de |N ∩ D(t+1)| contra a hipergeometrica teorica
     Hypergeom(N=25, K=10, n=15), media 6;
  2. taxa de retorno de cada dezena dentro de N (deve ser 15/25 = 60%);
  3. regras que escolhem 6 das 10 (frequencia, atraso, etc.) contra o
     baseline aleatorio de 3,6 acertos (6 x 0,6).

Se as regras nao superarem 3,6, nao ha ganho em escolher quais.

Resultado medido (03/12/2026, 3.844 concursos)

  1. quantos dos 10 voltam — observado vs hipergeometrica:
       3: 1,69% x 1,67% | 4: 8,35% x 8,77% | 5: 22,01% x 23,15%
       6: 32,50% x 32,15% | 7: 24,46% x 23,62% | 8: 9,37% x 8,86%
       media 6,026 (teoria 6,000)
     A distribuicao e exatamente a hipergeometrica: nao ha vies no conjunto.

  2. taxa de retorno de cada dezena dentro dos nao sorteados:
       57,00% a 62,81%, media 60,30%, desvio 1,46 p.p.
     O erro-padrao por dezena e ~1,25 p.p.; a faixa e ruido de amostragem.

  3. escolher 6 das 10 (baseline aleatorio = 3,60 acertos):
       frequentes 3,615 | raros 3,628 | atrasados 3,637
     Diferencas de 0,015 a 0,037 acerto por concurso, dentro do ruido
     (erro-padrao ~0,018) e sem valor economico.

Conclusao: a hipotese "6 dos 10 voltam" esta certa como EXPECTATIVA, mas nao
diz quais. Nenhuma regra escolhe melhor que o acaso, e nenhuma melhora a
garantia combinatoria de um fechamento.
"""
from __future__ import annotations

import math
import os
from collections import Counter

import pyodbc


def conectar():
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


def carregar():
    cn = conectar()
    try:
        cur = cn.cursor()
        cur.execute(
            "SELECT concurso, n1,n2,n3,n4,n5,n6,n7,n8,n9,n10,n11,n12,n13,n14,n15 "
            "FROM RESULTADOS_INT ORDER BY concurso"
        )
        linhas = cur.fetchall()
    finally:
        cn.close()
    return [set(int(x) for x in l[1:16]) for l in linhas]


def hipergeom(v, k_especiais, n_sorteio, x):
    return math.comb(k_especiais, x) * math.comb(v - k_especiais, n_sorteio - x) / math.comb(v, n_sorteio)


def main():
    sorteios = carregar()
    U = set(range(1, 26))
    print(f"Lotofacil: {len(sorteios)} concursos")

    # ---- 1) quantos dos 10 nao sorteados voltam ----
    obs = Counter()
    retornos_por_dezena = Counter()
    total_dezenas = 0
    for i in range(1, len(sorteios)):
        N = U - sorteios[i - 1]
        voltaram = N & sorteios[i]
        obs[len(voltaram)] += 1
        for n in N:
            total_dezenas += 1
            if n in sorteios[i]:
                retornos_por_dezena[n] += 1

    total = sum(obs.values())
    print("\n== quantos dos 10 nao sorteados voltam ==")
    print(f"  {'x':>2} {'observado':>10} {'teoria':>9}")
    media_obs = 0.0
    for x in range(0, 11):
        p_obs = obs[x] / total * 100
        p_teo = hipergeom(25, 10, 15, x) * 100
        media_obs += x * obs[x] / total
        print(f"  {x:>2} {p_obs:>9.2f}% {p_teo:>8.2f}%")
    print(f"  media observada: {media_obs:.3f} (teoria 6.000)")

    # ---- 2) taxa de retorno por dezena ----
    print("\n== taxa de retorno das dezenas nao sorteadas (esperado 60,0%) ==")
    taxas = []
    for n in range(1, 26):
        base = sum(1 for i in range(1, len(sorteios)) if n not in sorteios[i - 1])
        taxa = retornos_por_dezena[n] / base * 100 if base else 0
        taxas.append(taxa)
    print(f"  min {min(taxas):.2f}% | max {max(taxas):.2f}% | media {sum(taxas)/len(taxas):.2f}%")
    print(f"  desvio das taxas: {(sum((t-sum(taxas)/len(taxas))**2 for t in taxas)/len(taxas))**0.5:.2f} p.p.")

    # ---- 3) escolher 6 das 10 ----
    def obter(historico, i, n, criterio):
        """historico: lista de sets; i: indice do proximo sorteio; n: quantos."""
        N = U - historico[i - 1]
        if criterio == "frequentes":
            cont = Counter()
            for j in range(max(0, i - 10), i):
                cont.update(historico[j] & N)
            return set(sorted(N, key=lambda x: -cont[x])[:n])
        if criterio == "raros":
            cont = Counter()
            for j in range(max(0, i - 10), i):
                cont.update(historico[j] & N)
            return set(sorted(N, key=lambda x: cont[x])[:n])
        if criterio == "atrasados":
            gap = {}
            for x in N:
                g = 0
                j = i - 1
                while j >= 0 and x not in historico[j]:
                    g += 1
                    j -= 1
                gap[x] = g
            return set(sorted(N, key=lambda x: -gap[x])[:n])
        raise ValueError(criterio)

    print("\n== escolher 6 das 10 para 'voltar' ==")
    print(f"  baseline aleatorio esperado: {6 * 0.6:.2f} acertos por concurso")
    for criterio in ("frequentes", "raros", "atrasados"):
        acertos = 0
        casos = 0
        for i in range(11, len(sorteios)):
            escolhidos = obter(sorteios, i, 6, criterio)
            acertos += len(escolhidos & sorteios[i])
            casos += 1
        print(f"  {criterio:12}: {acertos/casos:.3f} acertos por concurso (n={casos})")


if __name__ == "__main__":
    main()
