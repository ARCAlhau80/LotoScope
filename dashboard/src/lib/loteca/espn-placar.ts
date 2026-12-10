import { pontuarNome } from './nomes';
import { derivarPrognostico } from './regras';
import type { ConcursoLoteca, JogoLoteca, SituacaoJogo } from './tipos';

/**
 * Placar parcial da Loteca via ESPN.
 *
 * Durante a janela de execução do concurso (jogos já começaram, apuração
 * oficial ainda não publicada), a Caixa não expõe o resultado por jogo de
 * forma confiável. O scoreboard público da ESPN já é usado no projeto para a
 * classificação e devolve placar + situação (`pre`/`in`/`post`) por partida.
 *
 * O resultado OFICIAL (Caixa) continua sendo a fonte de verdade: aqui só
 * preenchemos jogos que ainda não têm resultado, sem tocar em `finalizado`
 * nem em `premios`.
 */

const ENDPOINT = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard';
/** Similaridade mínima por time para aceitar um evento do scoreboard. */
const LIMIAR_TIME = 0.55;
const SB_TTL_MS = 60 * 1000;
const ENRIQUECER_TTL_MS = 60 * 1000;
const ENRIQUECER_TTL_FECHADO_MS = 5 * 60 * 1000;

export interface EventoPlacarESPN {
  id: string;
  /** Data do evento (yyyy-mm-dd, em UTC como a ESPN devolve). */
  data: string | null;
  casa: string;
  fora: string;
  golCasa: number | null;
  golFora: number | null;
  situacao: SituacaoJogo;
  minuto: string | null;
}

interface CacheSimples<T> {
  at: number;
  data: T;
}

const sbCache = new Map<string, CacheSimples<EventoPlacarESPN[]>>();
const enrichCache = new Map<number, CacheSimples<ConcursoLoteca> & { ttl: number }>();

export function limparCachePlacarESPN(): void {
  sbCache.clear();
  enrichCache.clear();
}

export function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseGol(valor: unknown): number | null {
  if (valor == null) return null;
  const s = String(valor).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseScoreboardESPN(json: any): EventoPlacarESPN[] {
  const eventos: any[] = Array.isArray(json?.events) ? json.events : [];
  const saida: EventoPlacarESPN[] = [];

  for (const e of eventos) {
    const comp = Array.isArray(e?.competitions) ? e.competitions[0] : null;
    const competidores: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
    const casa = competidores.find((c) => c?.homeAway === 'home');
    const fora = competidores.find((c) => c?.homeAway === 'away');
    if (!casa?.team || !fora?.team) continue;

    const estado = String(e?.status?.type?.state ?? '');
    const completo = Boolean(e?.status?.type?.completed) || estado === 'post';
    const situacao: SituacaoJogo = completo ? 'encerrado' : estado === 'in' ? 'em_andamento' : 'agendado';

    saida.push({
      id: String(e?.id ?? ''),
      data: e?.date ? String(e.date).slice(0, 10) : null,
      casa: String(casa.team.displayName ?? casa.team.name ?? '').trim(),
      fora: String(fora.team.displayName ?? fora.team.name ?? '').trim(),
      golCasa: situacao === 'agendado' ? null : parseGol(casa.score),
      golFora: situacao === 'agendado' ? null : parseGol(fora.score),
      situacao,
      minuto: e?.status?.displayClock == null ? null : String(e.status.displayClock),
    });
  }
  return saida;
}

function diaMs(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number);
  return Date.UTC(a || 1970, (m || 1) - 1, d || 1);
}

function adicionarDia(iso: string, dias: number): string {
  return new Date(diaMs(iso) + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Casa um jogo da Loteca com um evento do scoreboard (nome dos times + data). */
export function casarEvento(
  jogo: Pick<JogoLoteca, 'mandante' | 'visitante' | 'data'>,
  eventos: EventoPlacarESPN[],
): EventoPlacarESPN | null {
  let melhor: { evento: EventoPlacarESPN; total: number; pior: number } | null = null;

  for (const evento of eventos) {
    if (jogo.data && evento.data) {
      const diferenca = Math.abs(diaMs(evento.data) - diaMs(jogo.data)) / 86_400_000;
      if (diferenca > 1.5) continue;
    }
    // A ordem mandante/visitante do evento pode estar invertida em relação à Caixa.
    for (const orientacao of [
      { casa: evento.casa, fora: evento.fora },
      { casa: evento.fora, fora: evento.casa },
    ]) {
      const scoreCasa = pontuarNome(jogo.mandante, orientacao.casa);
      const scoreFora = pontuarNome(jogo.visitante, orientacao.fora);
      if (scoreCasa < LIMIAR_TIME || scoreFora < LIMIAR_TIME) continue;
      const total = scoreCasa + scoreFora;
      const pior = Math.min(scoreCasa, scoreFora);
      if (!melhor || total > melhor.total || (total === melhor.total && pior > melhor.pior)) {
        melhor = { evento, total, pior };
      }
    }
  }

  return melhor?.evento ?? null;
}

/** Concurso cuja janela de realização já começou e ainda não foi finalizado. */
export function concursoEmExecucao(concurso: ConcursoLoteca, hoje = hojeIso()): boolean {
  if (concurso.finalizado) return false;
  const datas = concurso.jogos
    .map((j) => j.data)
    .filter((d): d is string => Boolean(d))
    .sort();
  const inicio = concurso.dataInicioRealizacaoJogos ?? datas[0] ?? concurso.data;
  return Boolean(inicio && inicio <= hoje);
}

/** Dias de scoreboard a consultar: jogos já iniciados (+1 dia por fuso) até hoje. */
export function datasParaConsulta(concurso: ConcursoLoteca, hoje = hojeIso()): string[] {
  const base = concurso.jogos.map((j) => j.data).filter((d): d is string => Boolean(d) && (d as string) <= hoje);

  if (!base.length) {
    const inicio = concurso.dataInicioRealizacaoJogos ?? concurso.data;
    if (inicio && inicio <= hoje) base.push(inicio);
  }

  const set = new Set<string>();
  for (const dia of base) {
    set.add(dia);
    set.add(adicionarDia(dia, 1));
  }
  return [...set].sort();
}

/** Aplica os eventos ao concurso sem alterar o resultado oficial já existente. */
export function aplicarEventosESPN(concurso: ConcursoLoteca, eventos: EventoPlacarESPN[]): ConcursoLoteca {
  if (concurso.finalizado) return concurso;

  let encontrados = 0;
  const jogos = concurso.jogos.map((jogo) => {
    if (jogo.resultado) return jogo; // resultado oficial tem prioridade
    const evento = casarEvento(jogo, eventos);
    if (!evento) return jogo;

    encontrados++;
    return {
      ...jogo,
      golCasa: evento.golCasa,
      golFora: evento.golFora,
      situacao: evento.situacao,
      minuto: evento.minuto,
      // Jogo em andamento mostra o placar, mas não fecha o 1/X/2.
      resultado: evento.situacao === 'encerrado' ? derivarPrognostico(evento.golCasa, evento.golFora) : null,
    };
  });

  if (!encontrados) return concurso;

  return {
    ...concurso,
    jogos,
    parcial: true,
    jogosEncerrados: jogos.filter((j) => j.resultado != null).length,
    jogosAoVivo: jogos.filter((j) => j.situacao === 'em_andamento').length,
  };
}

async function fetchScoreboardDia(dia: string, refresh = false): Promise<EventoPlacarESPN[]> {
  const agora = Date.now();
  if (!refresh) {
    const hit = sbCache.get(dia);
    if (hit && agora - hit.at < SB_TTL_MS) return hit.data;
  }

  const param = dia.replace(/-/g, ''); // ESPN espera YYYYMMDD
  const res = await fetch(`${ENDPOINT}?dates=${param}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; LotoScope/1.0)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`ESPN respondeu HTTP ${res.status} para ${dia}`);

  const data = parseScoreboardESPN(await res.json());
  sbCache.set(dia, { at: agora, data });
  return data;
}

export interface OpcoesPlacarESPN {
  refresh?: boolean;
  hoje?: string;
}

/**
 * Enriquecimento principal: busca o scoreboard das datas do concurso e devolve
 * o concurso com placar parcial por jogo. Nunca lança — em falha da ESPN,
 * devolve o concurso original.
 */
export async function enriquecerComPlacarESPN(
  concurso: ConcursoLoteca,
  opts?: OpcoesPlacarESPN,
): Promise<ConcursoLoteca> {
  const hoje = opts?.hoje ?? hojeIso();
  if (!concursoEmExecucao(concurso, hoje)) return concurso;

  const agora = Date.now();
  if (!opts?.refresh) {
    const hit = enrichCache.get(concurso.concurso);
    if (hit && agora - hit.at < hit.ttl) return hit.data;
  }

  const datas = datasParaConsulta(concurso, hoje);
  if (!datas.length) return concurso;

  try {
    const blocos = await Promise.allSettled(datas.map((d) => fetchScoreboardDia(d, opts?.refresh)));
    const eventos = blocos.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const saida = aplicarEventosESPN(concurso, eventos);
    if (saida.parcial) {
      const fechado = (saida.jogosEncerrados ?? 0) >= saida.jogos.length;
      enrichCache.set(concurso.concurso, {
        at: agora,
        data: saida,
        ttl: fechado ? ENRIQUECER_TTL_FECHADO_MS : ENRIQUECER_TTL_MS,
      });
    }
    return saida;
  } catch {
    return concurso;
  }
}
