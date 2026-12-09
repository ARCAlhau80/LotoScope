import { montarOdds, normalizarNomeTime, type OddsJogo } from './odds';
import type { JogoLoteca } from './tipos';

/**
 * Odds reais de mercado via The Odds API (https://the-odds-api.com).
 *
 * Configuração (env):
 *   LOTECA_ODDS_API_KEY=...
 *   LOTECA_ODDS_SPORTS=soccer_brazil_campeonato,soccer_epl,...
 *
 * Sem chave, o dash usa o modelo estatístico (odds.ts). A integração é opcional.
 */

const BASE = 'https://api.the-odds-api.com/v4/sports';

const SPORTS_PADRAO = [
  'soccer_brazil_campeonato',
  'soccer_brazil_serie_b',
  'soccer_epl',
  'soccer_spain_la_liga',
  'soccer_italy_serie_a',
  'soccer_germany_bundesliga',
  'soccer_france_ligue_one',
  'soccer_uefa_champs_league',
  'soccer_uefa_europa_league',
  'soccer_portugal_primeira_liga',
  'soccer_netherlands_eredivisie',
  'soccer_argentina_primera_division',
];

interface EventoOdds {
  home: string;
  away: string;
  probCasa: number;
  probEmpate: number;
  probFora: number;
}

function tokens(nome: string): string[] {
  return normalizarNomeTime(nome).split(' ').filter(t => t.length >= 3);
}

function casarTime(a: string, b: string): boolean {
  const na = normalizarNomeTime(a);
  const nb = normalizarNomeTime(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return false;
  const setB = new Set(tb);
  const inter = ta.filter(t => setB.has(t)).length;
  return inter / Math.min(ta.length, tb.length) >= 0.6;
}

function nomeEhEmpate(nome: string): boolean {
  const n = normalizarNomeTime(nome);
  return n === 'DRAW' || n === 'TIE' || n === 'EMPATE' || n === 'X';
}

async function fetchSport(sport: string, apiKey: string): Promise<any[]> {
  const url = `${BASE}/${sport}/odds?apiKey=${encodeURIComponent(apiKey)}&regions=eu&markets=h2h&oddsFormat=decimal`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error('Chave da The Odds API inválida ou sem permissão.');
    return [];
  }
  const json = await res.json();
  return Array.isArray(json) ? json : [];
}

function extrairEventos(events: any[]): EventoOdds[] {
  const saida: EventoOdds[] = [];
  for (const ev of events) {
    const home = String(ev?.home_team ?? '');
    const away = String(ev?.away_team ?? '');
    if (!home || !away) continue;
    let somaCasa = 0;
    let somaEmpate = 0;
    let somaFora = 0;
    let n = 0;
    for (const bm of Array.isArray(ev?.bookmakers) ? ev.bookmakers : []) {
      for (const mk of Array.isArray(bm?.markets) ? bm.markets : []) {
        if (mk?.key !== 'h2h') continue;
        let c = 0;
        let e = 0;
        let f = 0;
        let achou = false;
        for (const oc of Array.isArray(mk?.outcomes) ? mk.outcomes : []) {
          const price = Number(oc?.price);
          if (!Number.isFinite(price) || price <= 1) continue;
          const prob = 1 / price;
          const nome = String(oc?.name ?? '');
          if (nomeEhEmpate(nome)) { e = prob; achou = true; }
          else if (casarTime(nome, home)) { c = prob; achou = true; }
          else if (casarTime(nome, away)) { f = prob; achou = true; }
        }
        if (achou && c > 0 && e > 0 && f > 0) {
          somaCasa += c;
          somaEmpate += e;
          somaFora += f;
          n++;
        }
      }
    }
    if (n > 0) {
      const total = somaCasa + somaEmpate + somaFora;
      saida.push({
        home,
        away,
        probCasa: somaCasa / total,
        probEmpate: somaEmpate / total,
        probFora: somaFora / total,
      });
    }
  }
  return saida;
}

/** Busca odds de mercado e casa com os 14 jogos. null quando indisponível. */
export async function obterOddsMercado(jogos: JogoLoteca[]): Promise<Record<number, OddsJogo> | null> {
  const apiKey = process.env.LOTECA_ODDS_API_KEY;
  if (!apiKey) return null;

  const sports = (process.env.LOTECA_ODDS_SPORTS || SPORTS_PADRAO.join(','))
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  const eventos: EventoOdds[] = [];
  for (const sport of sports) {
    try {
      const evs = await fetchSport(sport, apiKey);
      eventos.push(...extrairEventos(evs));
    } catch (e) {
      // Chave inválida: aborta (não adianta tentar os outros esportes).
      if (e instanceof Error && e.message.includes('Chave')) throw e;
    }
  }
  if (!eventos.length) return null;

  const saida: Record<number, OddsJogo> = {};
  for (const j of jogos) {
    const ev = eventos.find(e => casarTime(e.home, j.mandante) && casarTime(e.away, j.visitante));
    if (ev) {
      saida[j.sequencial] = montarOdds(
        { casa: ev.probCasa, empate: ev.probEmpate, fora: ev.probFora },
        'mercado',
      );
    }
  }
  return Object.keys(saida).length > 0 ? saida : null;
}
