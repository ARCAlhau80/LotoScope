"""Benchmark walk-forward de algoritmos de dezenas e Mês da Sorte.

Núcleo em Python consumido pelo dashboard via `dados/benchmark-loterias.json`.
Reproduz o protocolo do documento `RESULTADOS_3_MODALIDADES.md`:
  - previsão só com o histórico anterior ao concurso (walk-forward);
  - acertos médios por concurso comparados ao acaso (hipergeométrico);
  - z, metades, correção de Holm e simulação do nulo correlacionado.
"""
