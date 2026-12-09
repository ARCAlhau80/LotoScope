import sql from 'mssql';
import { getLotteryConfig, type LotteryConfig } from './lottery-config';
import type { ClassificacaoTime, ConcursoLoteca, JogoLoteca, Prognostico } from './loteca/tipos';

const DB_CONFIG: sql.config = {
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'Lotofacil',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'LotoScope@2024',
  options: {
    trustServerCertificate: true,
    connectTimeout: 15000,
  },
};

let pool: sql.ConnectionPool | null = null;

async function getPool(): Promise<sql.ConnectionPool> {
  if (!pool) {
    pool = await sql.connect(DB_CONFIG);
  }
  return pool;
}

export interface Resultado {
  concurso: number;
  numeros: number[];
  trevos?: number[];
  /** Mês da Sorte sorteado (1-12) — Dia de Sorte. */
  mes_sorte?: number;
  data?: string | null;
}

function normalizarDataISO(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export async function carregarResultados(lotteryId?: string): Promise<Resultado[]> {
  const cfg = lotteryId ? getLotteryConfig(lotteryId) : getLotteryConfig('lotofacil');
  const p = await getPool();
  const dateCol = cfg.data_col;
  const mesCol = cfg.mes_sorte_col;
  const cols = [...cfg.colunas_resultado];
  if (cfg.trevos_cols) cols.push(...cfg.trevos_cols);
  if (dateCol && !cols.includes(dateCol)) cols.unshift(dateCol);
  if (mesCol && !cols.includes(mesCol)) cols.push(mesCol);

  const montarQuery = (colunas: string[]) => colunas.length > 0
    ? `SELECT Concurso,${colunas.join(',')} FROM ${cfg.tabela_resultados} ORDER BY Concurso`
    : `SELECT * FROM ${cfg.tabela_resultados} ORDER BY Concurso`;

  let recordset: Record<string, unknown>[];
  try {
    recordset = (await p.request().query(montarQuery(cols))).recordset;
  } catch (error) {
    // Banco ainda sem a coluna do Mês da Sorte: segue sem o bônus em vez de
    // derrubar todo o dashboard. Rode a migração/backfill para habilitar.
    if (!mesCol) throw error;
    console.warn(`[database] Coluna ${mesCol} ausente em ${cfg.tabela_resultados}; recarregando sem Mês da Sorte.`);
    recordset = (await p.request().query(montarQuery(cols.filter(c => c !== mesCol)))).recordset;
  }

  if (recordset.length === 0) return [];

  const trevosSet = new Set(cfg.trevos_cols ?? []);
  const keys = Object.keys(recordset[0]).filter(k => k !== 'Concurso' && k !== dateCol && k !== mesCol && !trevosSet.has(k));
  const trevoKeys = cfg.trevos_cols ?? [];
  return recordset.map((r: Record<string, unknown>) => ({
    concurso: Number(r.Concurso),
    numeros: keys.map(k => Number(r[k])).filter(n => !isNaN(n)),
    ...(trevoKeys.length > 0 ? { trevos: trevoKeys.map(k => Number(r[k])).filter(n => !isNaN(n)) } : {}),
    ...(mesCol && r[mesCol] != null && !isNaN(Number(r[mesCol])) ? { mes_sorte: Number(r[mesCol]) } : {}),
    data: dateCol ? normalizarDataISO(r[dateCol]) : null,
  }));
}

export async function carregarResultadosPorConfig(cfg: LotteryConfig): Promise<Resultado[]> {
  return carregarResultados(cfg.id);
}

export interface ResultadoLotecaDb {
  concurso: number;
  data: string | null;
  resultados: Prognostico[];
}

/**
 * Resultado 1/X/2 de um concurso da Loteca na tabela Resultados_Loteca.
 * Serve de fallback do conferidor quando a API da Caixa está bloqueada.
 */
export async function carregarResultadoLotecaDb(concurso: number): Promise<ResultadoLotecaDb | null> {
  try {
    const p = await getPool();
    const jCols = Array.from({ length: 14 }, (_, i) => `J${i + 1}`).join(', ');
    const rs = (await p.request()
      .input('concurso', sql.Int, concurso)
      .query(`SELECT Concurso, Data_Sorteio, ${jCols} FROM Resultados_Loteca WHERE Concurso = @concurso`)).recordset;
    if (!rs.length) return null;
    const r: any = rs[0];
    const resultados: Prognostico[] = [];
    for (let i = 1; i <= 14; i++) {
      const v = String(r[`J${i}`] ?? '').toUpperCase();
      if (v !== '1' && v !== 'X' && v !== '2') return null;
      resultados.push(v as Prognostico);
    }
    return {
      concurso: Number(r.Concurso),
      data: r.Data_Sorteio ? normalizarDataISO(r.Data_Sorteio) : null,
      resultados,
    };
  } catch {
    return null;
  }
}

/**
 * Classificação formal da Loteca (tabela Classificacao_Loteca).
 * Retorna [] quando a tabela ainda não existe — o chamador cai na fonte ESPN.
 */
const J_COLS_LOTECA = Array.from({ length: 14 }, (_, i) => `J${i + 1}`).join(', ');

function mapearConcursoLoteca(r: any): ConcursoLoteca | null {
  const concurso = Number(r?.Concurso ?? 0);
  if (!concurso) return null;

  const resultados: Prognostico[] = [];
  for (let i = 1; i <= 14; i++) {
    const v = String(r[`J${i}`] ?? '').toUpperCase();
    if (v !== '1' && v !== 'X' && v !== '2') return null;
    resultados.push(v as Prognostico);
  }

  let jogos: JogoLoteca[] = [];
  try {
    const arr = JSON.parse(String(r?.Equipes_JSON ?? '[]'));
    if (Array.isArray(arr) && arr.length === 14) {
      jogos = arr.map((g: any, i: number) => ({
        sequencial: Number(g?.sequencial ?? i + 1),
        mandante: String(g?.mandante ?? ''),
        visitante: String(g?.visitante ?? ''),
        campeonato: String(g?.campeonato ?? ''),
        data: g?.data ? normalizarDataISO(g.data) : null,
        golCasa: g?.golCasa == null ? null : Number(g.golCasa),
        golFora: g?.golFora == null ? null : Number(g.golFora),
        resultado: resultados[i] ?? null,
        sorteado: false,
      })).sort((a, b) => a.sequencial - b.sequencial);
    }
  } catch {
    /* sem JSON de equipes */
  }

  if (jogos.length !== 14) {
    jogos = Array.from({ length: 14 }, (_, i) => ({
      sequencial: i + 1,
      mandante: '',
      visitante: '',
      campeonato: '',
      data: null,
      golCasa: null,
      golFora: null,
      resultado: resultados[i],
      sorteado: false,
    }));
  }

  try {
    const s = JSON.parse(String(r?.Sorteado_JSON ?? '[]'));
    if (Array.isArray(s)) jogos.forEach((j, i) => { j.sorteado = Number(s[i] ?? 0) === 1; });
  } catch {
    /* opcional */
  }

  return {
    concurso,
    data: r?.Data_Sorteio ? normalizarDataISO(r.Data_Sorteio) : null,
    concursoProximo: null,
    dataProximo: null,
    jogos,
    resultados,
    finalizado: true,
    premios: [],
    origem: 'db',
  };
}

/** Concurso da Loteca completo (com equipes) a partir do banco. */
export async function carregarConcursoLotecaDb(concurso: number): Promise<ConcursoLoteca | null> {
  try {
    const p = await getPool();
    const rs = (await p.request()
      .input('concurso', sql.Int, concurso)
      .query(`SELECT Concurso, Data_Sorteio, ${J_COLS_LOTECA}, Equipes_JSON, Sorteado_JSON
              FROM Resultados_Loteca WHERE Concurso = @concurso`)).recordset;
    return rs.length ? mapearConcursoLoteca(rs[0]) : null;
  } catch {
    return null;
  }
}

/** Últimos N concursos finalizados no banco (ordem crescente). */
export async function carregarHistoricoLotecaDb(limite = 50): Promise<ConcursoLoteca[]> {
  try {
    const p = await getPool();
    const lim = Math.max(1, Math.min(1000, Math.trunc(limite) || 50));
    const rs = (await p.request()
      .query(`SELECT TOP ${lim} Concurso, Data_Sorteio, ${J_COLS_LOTECA}, Equipes_JSON, Sorteado_JSON
              FROM Resultados_Loteca ORDER BY Concurso DESC`)).recordset;
    return (rs as any[])
      .map(mapearConcursoLoteca)
      .filter((c): c is ConcursoLoteca => c !== null)
      .sort((a, b) => a.concurso - b.concurso);
  } catch {
    return [];
  }
}

export async function contarResultadosLotecaDb(): Promise<number> {
  try {
    const p = await getPool();
    const rs = (await p.request().query('SELECT COUNT(*) AS n FROM Resultados_Loteca')).recordset;
    return Number((rs[0] as any)?.n ?? 0);
  } catch {
    return 0;
  }
}

/** Grava/atualiza um concurso da Loteca no banco (usado pela sincronização). */
export async function salvarConcursoLotecaDb(c: ConcursoLoteca): Promise<boolean> {
  try {
    const p = await getPool();
    const equipes = JSON.stringify(c.jogos.map(j => ({
      sequencial: j.sequencial,
      mandante: j.mandante,
      visitante: j.visitante,
      campeonato: j.campeonato,
      data: j.data,
      golCasa: j.golCasa,
      golFora: j.golFora,
    })));
    const sorteados = JSON.stringify(c.jogos.map(j => (j.sorteado ? 1 : 0)));

    const req = p.request()
      .input('concurso', sql.Int, c.concurso)
      .input('data', sql.VarChar(10), c.data ?? null)
      .input('equipes', sql.NVarChar(sql.MAX), equipes)
      .input('sorteados', sql.NVarChar(sql.MAX), sorteados);
    for (let i = 1; i <= 14; i++) {
      req.input(`J${i}`, sql.VarChar(1), c.resultados[i - 1] ?? null);
    }

    const sets = [
      'Data_Sorteio = @data',
      ...Array.from({ length: 14 }, (_, i) => `J${i + 1} = @J${i + 1}`),
      'Equipes_JSON = @equipes',
      'Sorteado_JSON = @sorteados',
      'DataGeracao = GETDATE()',
    ].join(', ');

    const upd = await req.query(`UPDATE Resultados_Loteca SET ${sets} WHERE Concurso = @concurso`);
    if (upd.rowsAffected[0] === 0) {
      const cols = ['Concurso', 'Data_Sorteio', ...Array.from({ length: 14 }, (_, i) => `J${i + 1}`), 'Equipes_JSON', 'Sorteado_JSON'];
      const vals = ['@concurso', '@data', ...Array.from({ length: 14 }, (_, i) => `@J${i + 1}`), '@equipes', '@sorteados'];
      const req2 = p.request()
        .input('concurso', sql.Int, c.concurso)
        .input('data', sql.VarChar(10), c.data ?? null)
        .input('equipes', sql.NVarChar(sql.MAX), equipes)
        .input('sorteados', sql.NVarChar(sql.MAX), sorteados);
      for (let i = 1; i <= 14; i++) req2.input(`J${i}`, sql.VarChar(1), c.resultados[i - 1] ?? null);
      await req2.query(`INSERT INTO Resultados_Loteca (${cols.join(', ')}) VALUES (${vals.join(', ')})`);
    }
    return true;
  } catch {
    return false;
  }
}

export async function carregarClassificacaoLotecaDb(temporada?: string): Promise<ClassificacaoTime[]> {
  try {
    const p = await getPool();
    const req = p.request();
    let where = '';
    if (temporada) {
      req.input('temporada', sql.VarChar(20), temporada);
      where = 'WHERE Temporada = @temporada';
    }
    const rs = (await req.query(
      `SELECT Temporada, Liga, Time, TimeNormalizado, Posicao, Pontos, Jogos, Vitorias, Empates, Derrotas,
              GolsPro, GolsContra, SaldoGols, Aproveitamento, Fonte
       FROM Classificacao_Loteca
       ${where}
       ORDER BY Liga, Posicao`,
    )).recordset;

    return (rs as any[]).map(r => ({
      time: String(r.Time ?? ''),
      timeNormalizado: String(r.TimeNormalizado ?? ''),
      liga: String(r.Liga ?? ''),
      temporada: String(r.Temporada ?? ''),
      posicao: Number(r.Posicao ?? 0),
      pontos: Number(r.Pontos ?? 0),
      jogos: Number(r.Jogos ?? 0),
      vitorias: Number(r.Vitorias ?? 0),
      empates: Number(r.Empates ?? 0),
      derrotas: Number(r.Derrotas ?? 0),
      golsPro: Number(r.GolsPro ?? 0),
      golsContra: Number(r.GolsContra ?? 0),
      saldo: Number(r.SaldoGols ?? 0),
      aproveitamento: Number(r.Aproveitamento ?? 0),
      fonte: String(r.Fonte ?? 'DB'),
    })).filter(t => t.time);
  } catch {
    return [];
  }
}

export async function carregarResultado(lotteryId?: string, concurso?: number): Promise<Resultado | null> {
  const resultados = await carregarResultados(lotteryId);
  if (resultados.length === 0) return null;
  if (concurso === undefined) return resultados[resultados.length - 1];
  return resultados.find(r => r.concurso === concurso) ?? null;
}

export interface RankingCombinacaoItem {
  id: number;
  numeros: number[];
  acertos_11: number;
  acertos_12: number;
  acertos_13: number;
  acertos_14: number;
  atraso_11: number;
  atraso_12: number;
  atraso_13: number;
  atraso_14: number;
  score: number;
}

export type RankingPerfil = 'foco11' | 'equilibrado' | 'altovalor';

const PESOS_RANKING: Record<RankingPerfil, { freq: number[]; atraso: number[] }> = {
  foco11: {
    freq: [1.0, 0.25, 0.05, 0.01],
    atraso: [1.0, 0.3, 0.1, 0.05],
  },
  equilibrado: {
    freq: [1.0, 1.0, 1.0, 1.0],
    atraso: [1.0, 1.0, 1.0, 1.0],
  },
  altovalor: {
    freq: [0.3, 1.0, 5.0, 20.0],
    atraso: [0.3, 1.0, 5.0, 20.0],
  },
};

export async function carregarRankingCombinacoes(
  perfil: RankingPerfil = 'altovalor',
  top: number = 20,
  loteriaId: string = 'lotofacil'
): Promise<RankingCombinacaoItem[]> {
  const cfg = getLotteryConfig(loteriaId);
  const pesos = PESOS_RANKING[perfil];
  const p = await getPool();

  const maxResult = await p.request()
    .query(`SELECT MAX(UltimoConcursoAtualizado) AS ultimo FROM ${cfg.tabela_combinacoes}`);
  const ultimo = Number(maxResult.recordset[0]?.ultimo ?? 0);
  if (!ultimo) return [];

  const cols = cfg.colunas_resultado.join(',');
  // Query simplificada: sem CTEs de media, ordenacao direta por score bruto.
  // Muito mais rapida (~1-2s vs >15s). O score e relativo, nao normalizado.
  const query = `
    SELECT TOP (@topParam)
      ID,
      ${cols},
      Acertos_11, Acertos_12, Acertos_13, Acertos_14,
      @ultimoParam - Ultimo_Acertos_11 AS a11,
      @ultimoParam - Ultimo_Acertos_12 AS a12,
      @ultimoParam - Ultimo_Acertos_13 AS a13,
      @ultimoParam - Ultimo_Acertos_14 AS a14,
      (
        Acertos_11 * @w11f + Acertos_12 * @w12f + Acertos_13 * @w13f + Acertos_14 * @w14f +
        (@ultimoParam - Ultimo_Acertos_11) * @w11a + (@ultimoParam - Ultimo_Acertos_12) * @w12a +
        (@ultimoParam - Ultimo_Acertos_13) * @w13a + (@ultimoParam - Ultimo_Acertos_14) * @w14a
      ) AS score
    FROM ${cfg.tabela_combinacoes}
    ORDER BY score DESC
  `;

  const result = await p.request()
    .input('ultimoParam', sql.Int, ultimo)
    .input('topParam', sql.Int, Math.max(1, top))
    .input('w11f', sql.Float, pesos.freq[0])
    .input('w12f', sql.Float, pesos.freq[1])
    .input('w13f', sql.Float, pesos.freq[2])
    .input('w14f', sql.Float, pesos.freq[3])
    .input('w11a', sql.Float, pesos.atraso[0])
    .input('w12a', sql.Float, pesos.atraso[1])
    .input('w13a', sql.Float, pesos.atraso[2])
    .input('w14a', sql.Float, pesos.atraso[3])
    .query(query);

  const numCols = cfg.colunas_resultado;
  return result.recordset.map((r: Record<string, number>) => ({
    id: Number(r.ID),
    numeros: numCols.map(k => Number(r[k])),
    acertos_11: Number(r.Acertos_11),
    acertos_12: Number(r.Acertos_12),
    acertos_13: Number(r.Acertos_13),
    acertos_14: Number(r.Acertos_14),
    atraso_11: Number(r.a11),
    atraso_12: Number(r.a12),
    atraso_13: Number(r.a13),
    atraso_14: Number(r.a14),
    score: Number(r.score),
  }));
}
