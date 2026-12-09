import sys
sys.path.insert(0, '.')

# Garante UTF-8 no console (os atualizadores usam emojis nos logs).
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from shared.loterias.atualizador_lotofacil import AtualizadorLotofacil
from shared.loterias.atualizador_megasena import AtualizadorMegaSena
from shared.loterias.atualizador_quina import AtualizadorQuina
from shared.loterias.atualizador_duplasena import AtualizadorDuplaSena
from shared.loterias.atualizador_lotomania import AtualizadorLotomania
from shared.loterias.atualizador_diadesorte import AtualizadorDiaDeSorte
from shared.loterias.atualizador_timemania import AtualizadorTimemania
from shared.loterias.atualizador_supersete import AtualizadorSuperSete
from shared.loterias.atualizador_milionaria import AtualizadorMilionaria
from shared.loterias.atualizador_loteca import AtualizadorLoteca
from shared.loterias.atualizador_loteca_classificacao import AtualizadorClassificacaoLoteca

loterias = [
    ("Lotofácil", AtualizadorLotofacil),
    ("Mega-Sena", AtualizadorMegaSena),
    ("Quina", AtualizadorQuina),
    ("Dupla Sena", AtualizadorDuplaSena),
    ("Lotomania", AtualizadorLotomania),
    ("Dia de Sorte", AtualizadorDiaDeSorte),
    ("Timemania", AtualizadorTimemania),
    ("Super Sete", AtualizadorSuperSete),
    ("Mais Milionária", AtualizadorMilionaria),
    ("Loteca", AtualizadorLoteca),
]

for nome, cls in loterias:
    try:
        print(f"\n=== Atualizando {nome} ===")
        inst = cls()
        # Loteca: garante a tabela Resultados_Loteca antes de consultar o MAX.
        if hasattr(inst, "criar_tabela"):
            try:
                inst.criar_tabela()
            except Exception as e:
                print(f"Aviso ao criar tabela {nome}: {e}")
        inst.atualizar_completo(qtde_por_vez=5)
        print(f"OK: {nome}")
    except Exception as e:
        print(f"Erro na {nome}: {e}")

# Classificação formal da Loteca (tabela Classificacao_Loteca)
try:
    print("\n=== Atualizando Classificação (Loteca) ===")
    classificacao = AtualizadorClassificacaoLoteca()
    classificacao.criar_tabela()
    classificacao.atualizar()
    print("OK: Classificação Loteca")
except Exception as e:
    print(f"Erro na Classificação Loteca: {e}")

print("\n=== Fim da atualização ===")
