# LotoScope 🎯

Sistema científico em Python para análise e geração de combinações otimizadas para **Lotofácil** (loteria brasileira).

## 🚀 Destaques

- **2 Jackpots validados** (15 acertos): Concursos 3474 e 3610 — casos pontuais observados no histórico, não uma vantagem estatística esperada
- **Pool 23 Híbrido**: estratégia de exclusão com 21% de taxa de jackpot em backtest próprio (vs 15% dos métodos tradicionais); trate como hipótese/estudo de caso, não como garantia
- **ROI +118.6% APENAS quando acerta o jackpot**: resultado condicional a um evento raro; a expectativa de longo prazo é negativa (retorno por real abaixo de 1, como em qualquer loteria)
- **Benchmark walk-forward honesto** ([RELATORIO-BENCHMARK.md](RELATORIO-BENCHMARK.md)): 10 algoritmos em Mega-Sena, Lotofácil, Dia de Sorte, Quina, Lotomania, Dupla Sena, Timemania, +Milionária e Super Sete (posicional), com z contra o acaso, metades, correção de Holm e simulação de nulo — nenhum supera o acaso após correção; o documento de pesquisa confirma que o ganho real vem de evitar jogos populares, escolher concursos acumulados, espalhar dezenas e usar fechamento com garantia
- **15 algoritmos de Machine Learning** integrados (avaliados em walk-forward: AUC ≈ 0,5, sem ganho preditivo relevante)

## 📋 Funcionalidades Principais

| Opção | Funcionalidade |
|-------|----------------|
| 22 → 6 | Sistema C1/C2 Complementar |
| 22 → 7 | Filtro Noneto |
| 7.13 | Heatmap Número × Posição |
| 23 | Simple Checker (verificar apostas) |
| 7.12 → 10 | Regras de Associação v2.0 |
| **31** | **Pool 23 Híbrido (BREAKTHROUGH!)** |

## 🛠️ Stack Técnica

- **Python** 3.11+
- **SQL Server** (localhost)
- **Flask** (interface web)
- **scikit-learn** (ML)

## 📦 Instalação

```bash
# Clone o repositório
git clone https://github.com/SEU_USUARIO/LotoScope.git
cd LotoScope

# Instale as dependências
pip install -r requirements.txt

# Configure a conexão com SQL Server no arquivo de configuração
```

## 🎮 Como Usar

```powershell
cd lotofacil_lite/interfaces
python super_menu.py
```

## 📊 Estratégias Validadas

### Pool 23 Híbrido (Opção 31) ⭐⭐⭐
- Exclui 2 números usando análise híbrida (mediana + tendência descendente)
- **7 níveis de filtro**: Level 2 para jackpot, Level 6 para ROI consistente
- Jackpot validado no concurso 3610

### Sistema C1/C2 Complementar
- Núcleo comum de 17 números entre duas combinações
- Divergentes C1: [1, 3, 4] | Divergentes C2: [15, 17, 18]

## 📖 Documentação

- [QUICK_START_IA.md](QUICK_START_IA.md) - Início rápido
- [CONTEXTO_MASTER_IA.md](CONTEXTO_MASTER_IA.md) - Documentação completa
- [REFERENCIA_TECNICA_IA.md](REFERENCIA_TECNICA_IA.md) - Referência técnica

## ⚠️ Aviso Legal

Este projeto é apenas para fins educacionais e de pesquisa. Jogos de loteria envolvem risco financeiro. Jogue com responsabilidade.

## 📜 Licença

MIT License - veja [LICENSE](LICENSE) para detalhes.

---
*Desenvolvido com 🎲 e Python*
