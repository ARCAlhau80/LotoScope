import type { ClassificacaoTime, ConcursoLoteca, JogoLoteca, OddsJogo, ProbabilidadeJogo } from './tipos';

/**
 * Odds / probabilidades 1/X/2 por jogo da Loteca.
 *
 * Duas fontes:
 *  - 'modelo': modelo de força (Poisson) estimado a partir do histórico de
 *    concursos da própria Caixa, opcionalmente misturado com a classificação
 *    formal (pontos por jogo). Funciona sem chave de API.
 *  - 'mercado': odds reais de casas de aposta (The Odds API), quando há chave.
 */

export type { OddsJogo, ProbabilidadeJogo } from './tipos';
export { normalizarNomeTime } from './nomes';

interface TimeModelo {
  /** Total (casa + fora) — mais estável para o ataque/defesa. */
  jogos: number;
  gp: number;
  gc: number;
  casaJ: number;
  casaGP: number;
  casaGC: number;
  foraJ: number;
  foraGP: number;
  foraGC: number;
}

export interface ModeloLoteca {
  times: Map<string, TimeModelo>;
  mediaCasa: number;
  mediaFora: number;
  jogos: number;
}

const MEDIA_CASA_PADRAO = 1.45;
const MEDIA_FORA_PADRAO = 1.10;

export interface OpcoesModelo {
  /** Data de referência (normalmente a data do concurso alvo). */
  dataReferencia?: string | null;
  /** Meia-vida do decaimento em dias. 90 = um jogo de 3 meses atrás vale metade. */
  meiaVidaDias?: number;
}

export function construirModelo(concursos: ConcursoLoteca[], opts?: OpcoesModelo): ModeloLoteca {
  const times = new Map<string, TimeModelo>();
  let golsCasa = 0;
  let golsFora = 0;
  let jogos = 0;

  const meiaVida = Math.max(1, opts?.meiaVidaDias ?? 90);
  const refMs = opts?.dataReferencia ? Date.parse(opts.dataReferencia) : NaN;

  const get = (nome: string): TimeModelo => {
    let t = times.get(nome);
    if (!t) {
      t = { jogos: 0, gp: 0, gc: 0, casaJ: 0, casaGP: 0, casaGC: 0, foraJ: 0, foraGP: 0, foraGC: 0 };
      times.set(nome, t);
    }
    return t;
  };

  for (const c of concursos) {
    if (!c.finalizado || c.jogos.length !== 14) continue;

    // Peso por recência: jogos recentes pesam mais que jogos antigos.
    let peso = 1;
    if (Number.isFinite(refMs) && c.data) {
      const cMs = Date.parse(c.data);
      if (Number.isFinite(cMs)) {
        const dias = Math.max(0, (refMs - cMs) / 86_400_000);
        peso = Math.pow(0.5, dias / meiaVida);
      }
    }
    if (peso <= 1e-4) continue;

    for (const j of c.jogos) {
      if (j.golCasa == null || j.golFora == null) continue;
      const h = get(j.mandante);
      const a = get(j.visitante);
      h.jogos += peso;
      h.gp += peso * j.golCasa;
      h.gc += peso * j.golFora;
      h.casaJ += peso;
      h.casaGP += peso * j.golCasa;
      h.casaGC += peso * j.golFora;
      a.jogos += peso;
      a.gp += peso * j.golFora;
      a.gc += peso * j.golCasa;
      a.foraJ += peso;
      a.foraGP += peso * j.golFora;
      a.foraGC += peso * j.golCasa;
      golsCasa += peso * j.golCasa;
      golsFora += peso * j.golFora;
      jogos += peso;
    }
  }

  return {
    times,
    mediaCasa: jogos > 0 ? golsCasa / jogos : MEDIA_CASA_PADRAO,
    mediaFora: jogos > 0 ? golsFora / jogos : MEDIA_FORA_PADRAO,
    jogos,
  };
}

function poisson(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logp = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i++) logp -= Math.log(i);
  return Math.exp(logp);
}

function clamp(x: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, x));
}

/** Probabilidades 1/X/2 de um confronto. */
export function preverJogo(m: ModeloLoteca, mandante: string, visitante: string): ProbabilidadeJogo & { neutro: boolean } {
  const h = m.times.get(mandante);
  const a = m.times.get(visitante);
  const mediaCasa = m.mediaCasa > 0.1 ? m.mediaCasa : MEDIA_CASA_PADRAO;
  const mediaFora = m.mediaFora > 0.1 ? m.mediaFora : MEDIA_FORA_PADRAO;

  // Encolhimento bayesiano: amostras pequenas puxam para a média da liga.
  const SHRINK = 3;
  const taxa = (gols: number, jogos: number, media: number): number => {
    if (jogos <= 0 || media <= 0) return 1;
    return ((gols + SHRINK * media) / (jogos + SHRINK)) / media;
  };

  const mediaGeral = (mediaCasa + mediaFora) / 2;
  const fatorCasa = mediaGeral > 0 ? mediaCasa / mediaGeral : 1;
  const fatorFora = mediaGeral > 0 ? mediaFora / mediaGeral : 1;

  const jogosH = h?.jogos ?? 0;
  const jogosA = a?.jogos ?? 0;
  const neutro = jogosH === 0 && jogosA === 0;

  const atkH = taxa(h?.gp ?? 0, jogosH, mediaGeral);
  const defH = taxa(h?.gc ?? 0, jogosH, mediaGeral);
  const atkA = taxa(a?.gp ?? 0, jogosA, mediaGeral);
  const defA = taxa(a?.gc ?? 0, jogosA, mediaGeral);

  const lambdaCasa = clamp(mediaGeral * atkH * defA * fatorCasa, 0.15, 4.5);
  const lambdaFora = clamp(mediaGeral * atkA * defH * fatorFora, 0.15, 4.5);

  const MAX = 10;
  let pCasa = 0;
  let pEmpate = 0;
  let pFora = 0;
  for (let i = 0; i <= MAX; i++) {
    const pi = poisson(i, lambdaCasa);
    for (let j = 0; j <= MAX; j++) {
      const p = pi * poisson(j, lambdaFora);
      if (i > j) pCasa += p;
      else if (i === j) pEmpate += p;
      else pFora += p;
    }
  }
  const total = pCasa + pEmpate + pFora;
  return {
    casa: pCasa / total,
    empate: pEmpate / total,
    fora: pFora / total,
    neutro,
  };
}

export function montarOdds(p: ProbabilidadeJogo, fonte: 'modelo' | 'mercado', neutro = false): OddsJogo {
  const casa = Math.max(1e-6, p.casa);
  const empate = Math.max(1e-6, p.empate);
  const fora = Math.max(1e-6, p.fora);
  const favorito = casa >= empate && casa >= fora ? '1' : empate >= fora ? 'X' : '2';
  return {
    casa,
    empate,
    fora,
    fonte,
    oddCasa: 1 / casa,
    oddEmpate: 1 / empate,
    oddFora: 1 / fora,
    favorito,
    ...(neutro ? { neutro: true } : {}),
  };
}

/**
 * Força a partir da classificação formal: aproveitamento (pontos/jogos) / 3.
 * 0 = lanterna, 1 = campanha perfeita. Sem dados → 0.5 (neutro).
 */
export function forcaClassificacao(t?: ClassificacaoTime | null): number {
  if (!t || !Number.isFinite(t.jogos) || t.jogos <= 0) return 0.5;
  return Math.max(0.05, Math.min(0.98, t.aproveitamento / 3));
}

/**
 * Mistura a probabilidade do modelo de gols com uma probabilidade derivada da
 * classificação formal (modelo logístico 1/X/2). `peso` é o quanto a
 * classificação entra (0 = só gols, 1 = só classificação).
 */
export function misturarComClassificacao(
  p: ProbabilidadeJogo,
  forcaCasa: number,
  forcaFora: number,
  peso = 0.4,
): ProbabilidadeJogo {
  const ESCALA = 2.0;
  const VANTAGEM_CASA = 0.30;
  const BASE_EMPATE = 0.15;
  const sh = ESCALA * (forcaCasa - forcaFora) + VANTAGEM_CASA;
  const sa = ESCALA * (forcaFora - forcaCasa);
  const sd = BASE_EMPATE;
  const eh = Math.exp(sh);
  const ed = Math.exp(sd);
  const ea = Math.exp(sa);
  const soma = eh + ed + ea;
  const pc = eh / soma;
  const pe = ed / soma;
  const pf = ea / soma;
  const w = Math.max(0, Math.min(1, peso));
  const casa = (1 - w) * p.casa + w * pc;
  const empate = (1 - w) * p.empate + w * pe;
  const fora = (1 - w) * p.fora + w * pf;
  const total = casa + empate + fora;
  return { casa: casa / total, empate: empate / total, fora: fora / total };
}

export interface ForcasJogo {
  casa: number;
  fora: number;
}

export interface OddsModeloOpts {
  /** Força (0..1) dos dois times, quando a classificação formal está disponível. */
  forcas?: (jogo: JogoLoteca) => ForcasJogo | null;
  /** Peso da classificação no blend (default 0.4). */
  pesoClassificacao?: number;
}

/** Odds do modelo para os 14 jogos de um concurso. */
export function oddsModeloParaJogos(
  concursos: ConcursoLoteca[],
  jogos: JogoLoteca[],
  dataAlvo?: string | null,
  opts?: OddsModeloOpts,
): Record<number, OddsJogo> {
  // Para concursos passados, usa apenas dados anteriores (sem lookahead).
  const historico = dataAlvo
    ? concursos.filter(c => c.data && c.data < dataAlvo)
    : concursos;
  // Sem data alvo, ancora na observação mais recente do histórico.
  const referencia = dataAlvo
    ?? historico.reduce<string | null>((max, c) => (c.data && (!max || c.data > max) ? c.data : max), null);
  const modelo = construirModelo(historico, {
    dataReferencia: referencia,
    meiaVidaDias: 75,
  });
  const peso = opts?.pesoClassificacao ?? 0.4;
  const saida: Record<number, OddsJogo> = {};
  for (const j of jogos) {
    const p = preverJogo(modelo, j.mandante, j.visitante);
    const forcas = opts?.forcas?.(j) ?? null;
    const pf = forcas ? misturarComClassificacao(p, forcas.casa, forcas.fora, peso) : p;
    saida[j.sequencial] = montarOdds(pf, 'modelo', p.neutro);
  }
  return saida;
}
