from .config_base import LotteryConfig, LotteryRegistry


CONFIG_LOTECA = LotteryConfig(
    id="loteca",
    nome_jogo="Loteca",
    total_numeros=14,
    numeros_por_jogo=14,
    numero_minimo=1,
    colunas_resultado=[f"J{i}" for i in range(1, 15)],
    tabela_resultados="Resultados_Loteca",
    tabela_combinacoes="COMBIN_LOTECA",
    db_name="LOTOFACIL",
)

LotteryRegistry.registrar(CONFIG_LOTECA)
