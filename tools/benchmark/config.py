"""Configuração das modalidades cobertas pelo benchmark."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class LoteriaConfig:
    id: str
    nome: str
    tabela: str
    total_numeros: int
    numeros_por_jogo: int
    numero_minimo: int
    colunas: tuple[str, ...]
    data_col: str
    ordem_col: str
    min_historicos: int
    preco: float
    faixas_premiadas: tuple[int, ...]
    mes_sorte_col: str | None = None
    posicional: bool = False

    @property
    def v(self) -> int:
        return self.total_numeros

    @property
    def m(self) -> int:
        return self.numeros_por_jogo

    @property
    def numero_maximo(self) -> int:
        return self.numero_minimo + self.total_numeros - 1

    def esperado(self) -> float:
        """Acertos médios esperados de um jogo de `m` dezenas contra m sorteadas."""
        return self.m * self.m / self.v

    def variancia_um(self) -> float:
        """Variância do número de acertos de um jogo fixo (hipergeométrica)."""
        p = self.m / self.v
        return self.m * p * (1 - p) * (self.v - self.m) / (self.v - 1)


LOTERIAS: dict[str, LoteriaConfig] = {
    "lotofacil": LoteriaConfig(
        id="lotofacil",
        nome="Lotofácil",
        tabela="Resultados_INT",
        total_numeros=25,
        numeros_por_jogo=15,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 16)),
        data_col="Data_Sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=1000,
        preco=3.50,
        faixas_premiadas=(11, 12, 13, 14, 15),
    ),
    "megasena": LoteriaConfig(
        id="megasena",
        nome="Mega-Sena",
        tabela="Resultados_MegaSenaFechado",
        total_numeros=60,
        numeros_por_jogo=6,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 7)),
        data_col="data_sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=1000,
        preco=6.00,
        faixas_premiadas=(4, 5, 6),
    ),
    "diadesorte": LoteriaConfig(
        id="diadesorte",
        nome="Dia de Sorte",
        tabela="Resultados_DiaDeSorte",
        total_numeros=31,
        numeros_por_jogo=7,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 8)),
        data_col="Data_Sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=500,
        preco=2.50,
        faixas_premiadas=(4, 5, 6, 7),
        mes_sorte_col="Mes_Sorte",
    ),

    "quina": LoteriaConfig(
        id="quina",
        nome="Quina",
        tabela="Resultados_Quina",
        total_numeros=80,
        numeros_por_jogo=5,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 6)),
        data_col="data_sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=1000,
        preco=3.00,
        faixas_premiadas=(3, 4, 5),
    ),
    "lotomania": LoteriaConfig(
        id="lotomania",
        nome="Lotomania",
        tabela="Resultados_Lotomania",
        total_numeros=100,
        numeros_por_jogo=20,
        numero_minimo=0,
        colunas=tuple(f"N{i}" for i in range(1, 21)),
        data_col="data_sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=1000,
        preco=3.00,
        faixas_premiadas=(15, 16, 17, 18, 19, 20),
    ),
    "duplasena": LoteriaConfig(
        id="duplasena",
        nome="Dupla Sena",
        tabela="Resultados_DuplaSena",
        total_numeros=50,
        numeros_por_jogo=6,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 7)),
        data_col="data_sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=500,
        preco=3.00,
        faixas_premiadas=(4, 5, 6),
    ),
    "timemania": LoteriaConfig(
        id="timemania",
        nome="Timemania",
        tabela="Resultados_Timemania",
        total_numeros=80,
        numeros_por_jogo=7,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 8)),
        data_col="Data_Sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=300,
        preco=3.50,
        faixas_premiadas=(3, 4, 5, 6, 7),
    ),
    "maismilionaria": LoteriaConfig(
        id="maismilionaria",
        nome="Mais Milionária",
        tabela="Resultados_MaisMilionaria",
        total_numeros=50,
        numeros_por_jogo=6,
        numero_minimo=1,
        colunas=tuple(f"N{i}" for i in range(1, 7)),
        data_col="Data_Sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=150,
        preco=6.00,
        faixas_premiadas=(4, 5, 6),
    ),
    "supersete": LoteriaConfig(
        id="supersete",
        nome="Super Sete",
        tabela="Resultados_SuperSete",
        total_numeros=10,
        numeros_por_jogo=7,
        numero_minimo=0,
        colunas=tuple(f"N{i}" for i in range(1, 8)),
        data_col="Data_Sorteio",
        ordem_col="Ordem_Sorteio",
        min_historicos=200,
        preco=3.00,
        faixas_premiadas=(3, 4, 5, 6, 7),
        posicional=True,
    ),
}

ALIAS_LOTERIAS = {
    "lotofácil": "lotofacil",
    "mega-sena": "megasena",
    "mega": "megasena",
    "dia de sorte": "diadesorte",
    "dia-de-sorte": "diadesorte",
    "dupla sena": "duplasena",
    "dupla-sena": "duplasena",
    "timemania": "timemania",
    "time mania": "timemania",
    "+milionaria": "maismilionaria",
    "mais milionaria": "maismilionaria",
    "mais milionária": "maismilionaria",
    "super sete": "supersete",
    "super-sete": "supersete",
}


def obter_config(loteria_id: str) -> LoteriaConfig:
    chave = loteria_id.strip().lower()
    chave = ALIAS_LOTERIAS.get(chave, chave)
    if chave not in LOTERIAS:
        raise KeyError(f"Loteria desconhecida no benchmark: {loteria_id}")
    return LOTERIAS[chave]
