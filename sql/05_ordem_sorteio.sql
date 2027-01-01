-- 05_ordem_sorteio.sql
-- Persiste a ordem de saída das dezenas (dezenasSorteadasOrdemSorteio da API
-- da Caixa) para habilitar Plackett-Luce e métodos baseados em ordem.
-- Idempotente: só adiciona a coluna se ainda não existir.

IF COL_LENGTH('dbo.Resultados_INT', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_INT ADD Ordem_Sorteio NVARCHAR(200) NULL;

IF COL_LENGTH('dbo.Resultados_MegaSenaFechado', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_MegaSenaFechado ADD Ordem_Sorteio NVARCHAR(120) NULL;

IF COL_LENGTH('dbo.Resultados_DiaDeSorte', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_DiaDeSorte ADD Ordem_Sorteio NVARCHAR(120) NULL;

IF COL_LENGTH('dbo.Resultados_Quina', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_Quina ADD Ordem_Sorteio NVARCHAR(120) NULL;

IF COL_LENGTH('dbo.Resultados_Lotomania', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_Lotomania ADD Ordem_Sorteio NVARCHAR(160) NULL;

IF COL_LENGTH('dbo.Resultados_DuplaSena', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_DuplaSena ADD Ordem_Sorteio NVARCHAR(120) NULL;

IF COL_LENGTH('dbo.Resultados_Timemania', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_Timemania ADD Ordem_Sorteio NVARCHAR(120) NULL;

IF COL_LENGTH('dbo.Resultados_MaisMilionaria', 'Ordem_Sorteio') IS NULL
    ALTER TABLE dbo.Resultados_MaisMilionaria ADD Ordem_Sorteio NVARCHAR(120) NULL;
