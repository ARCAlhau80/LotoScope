import { normalizarNomeTime, pontuarNome } from './nomes';
import { forcaClassificacao, type ForcasJogo } from './odds';
import type { ClassificacaoTime, JogoLoteca } from './tipos';

/**
 * Classificação formal (tabela de pontos) por liga/temporada.
 *
 * Fonte padrão: ESPN (`site.web.api.espn.com`), pública e sem chave, testada
 * para Brasileirão (bra.1/bra.2), Premier League, La Liga, Serie A, Bundesliga,
 * Ligue 1, Primeira Liga, Eredivisie, Argentina e Champions.
 */

export const LIGAS_PADRAO = [
  'bra.1',
  'bra.2',
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'por.1',
  'ned.1',
  'arg.1',
  'uefa.champions',
] as const;

export function temporadaPadrao(data?: string | null): string {
  if (data) {
    const y = Number(String(data).slice(0, 4));
    if (Number.isInteger(y) && y > 1900) return String(y);
  }
  return String(new Date().getFullYear());
}

function parseStats(stats: any[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const s of Array.isArray(stats) ? stats : []) {
    const v = Number(s?.value ?? s?.displayValue);
    if (Number.isFinite(v)) m[String(s?.name ?? '')] = v;
  }
  return m;
}

export function parseClassificacaoESPN(json: any, liga: string, temporada: string): ClassificacaoTime[] {
  const entries: any[] = json?.children?.[0]?.standings?.entries
    ?? json?.standings?.entries
    ?? (Array.isArray(json?.children) ? json.children.flatMap((c: any) => c?.standings?.entries ?? []) : []);
  const saida: ClassificacaoTime[] = [];
  for (const e of entries) {
    const time = String(e?.team?.displayName ?? e?.team?.name ?? '').trim();
    if (!time) continue;
    const st = parseStats(e?.stats);
    const jogos = st.gamesPlayed ?? 0;
    const pontos = st.points ?? 0;
    saida.push({
      time,
      timeNormalizado: normalizarNomeTime(time),
      liga,
      temporada,
      posicao: st.rank ?? 0,
      pontos,
      jogos,
      vitorias: st.wins ?? 0,
      empates: st.ties ?? 0,
      derrotas: st.losses ?? 0,
      golsPro: st.pointsFor ?? 0,
      golsContra: st.pointsAgainst ?? 0,
      saldo: st.pointDifferential ?? 0,
      aproveitamento: jogos > 0 ? pontos / jogos : 0,
      fonte: 'ESPN',
    });
  }
  return saida;
}

const cache = new Map<string, { at: number; data: ClassificacaoTime[] }>();
const TTL_MS = 60 * 60 * 1000;

export interface OpcoesClassificacaoESPN {
  ligas?: string[];
  temporada?: string;
  refresh?: boolean;
}

export async function fetchClassificacaoESPN(opts?: OpcoesClassificacaoESPN): Promise<ClassificacaoTime[]> {
  const ligas = (opts?.ligas && opts.ligas.length > 0 ? opts.ligas : [...LIGAS_PADRAO]);
  const temporada = opts?.temporada ?? temporadaPadrao();
  const chave = `${temporada}|${ligas.join(',')}`;
  const agora = Date.now();
  if (!opts?.refresh) {
    const hit = cache.get(chave);
    if (hit && agora - hit.at < TTL_MS) return hit.data;
  }

  const saida: ClassificacaoTime[] = [];
  await Promise.all(ligas.map(async liga => {
    try {
      const url = `https://site.web.api.espn.com/apis/v2/sports/soccer/${liga}/standings?season=${encodeURIComponent(temporada)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LotoScope/1.0)', Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = await res.json();
      saida.push(...parseClassificacaoESPN(json, liga, temporada));
    } catch {
      /* liga indisponível: ignora */
    }
  }));

  cache.set(chave, { at: agora, data: saida });
  return saida;
}

export interface ConfrontoClassificacao {
  casa: ClassificacaoTime;
  fora: ClassificacaoTime;
  forcaCasa: number;
  forcaFora: number;
  /** Pontuação do casamento de nomes (para diagnóstico). */
  score: number;
}

/**
 * Casa o confronto com a classificação. Usa a pontuação de nomes e prefere
 * dois times da mesma liga (desempata "ATLETICO" → Athletico-PR × Atlético de Madrid).
 */
export function resolverConfronto(jogo: JogoLoteca, times: ClassificacaoTime[]): ConfrontoClassificacao | null {
  if (!times.length) return null;
  const candidatosCasa = times.filter(t => pontuarNome(jogo.mandante, t.time) >= 0.6);
  const candidatosFora = times.filter(t => pontuarNome(jogo.visitante, t.time) >= 0.6);
  if (!candidatosCasa.length || !candidatosFora.length) return null;

  let melhor: { c: ClassificacaoTime; f: ClassificacaoTime; score: number } | null = null;
  for (const c of candidatosCasa) {
    for (const f of candidatosFora) {
      const score = pontuarNome(jogo.mandante, c.time)
        + pontuarNome(jogo.visitante, f.time)
        + (c.liga === f.liga ? 0.5 : 0);
      if (!melhor || score > melhor.score) melhor = { c, f, score };
    }
  }
  if (!melhor) return null;
  return {
    casa: melhor.c,
    fora: melhor.f,
    forcaCasa: forcaClassificacao(melhor.c),
    forcaFora: forcaClassificacao(melhor.f),
    score: melhor.score,
  };
}

/** Forças (0..1) do confronto para o blend do modelo. */
export function forcasDoConfronto(jogo: JogoLoteca, times: ClassificacaoTime[]): ForcasJogo | null {
  const r = resolverConfronto(jogo, times);
  return r ? { casa: r.forcaCasa, fora: r.forcaFora } : null;
}

/** Índice por nome normalizado (útil na UI). */
export function indexarPorNome(times: ClassificacaoTime[]): Map<string, ClassificacaoTime[]> {
  const m = new Map<string, ClassificacaoTime[]>();
  for (const t of times) {
    const arr = m.get(t.timeNormalizado) ?? [];
    arr.push(t);
    m.set(t.timeNormalizado, arr);
  }
  return m;
}
