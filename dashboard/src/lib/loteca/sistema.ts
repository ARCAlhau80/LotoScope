import {
  construirEspaco,
  enumerarBola,
  enumerarPontos,
  pontoDoIndice,
  type EspacoLoteca,
} from './espaco';
import { contarDuplosTriplos, custoBilhete, normalizarRestricao, PRECO_SIMPLES } from './regras';
import type { Prognostico, RestricaoJogo, SistemaLoteca, VolanteLoteca } from './tipos';
import { JOGOS_LOTECA, PROGNOSTICOS } from './tipos';
import { verificarSistema } from './verificar';

export interface GerarSistemaOpts {
  /** 14 conjuntos de prognósticos permitidos (1, 2 ou 3 por jogo). */
  palpites: RestricaoJogo[];
  /** Acertos garantidos (14, 13, 12, ...). */
  garantia: number;
  seed?: number;
  /** Teto de apostas simples (0 = sem teto explícito). */
  maxApostas?: number;
  limiteTempoMs?: number;
  /** Acima disto o espaço é grande demais para enumerar no request. */
  limiteEspaco?: number;
}

export interface ResultadoGeracao {
  sistema: SistemaLoteca;
  /** Apostas simples que existem no espaço (o "integral"). */
  integral: { totalApostas: number; custo: number };
  aviso?: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizarPalpites(palpites: unknown): RestricaoJogo[] {
  const arr = Array.isArray(palpites) ? palpites : [];
  return Array.from({ length: JOGOS_LOTECA }, (_, i) => normalizarRestricao(arr[i] ?? '1'));
}

/**
 * Gera um sistema reduzido para a Loteca.
 *
 * Modelo: `palpites[i]` é o conjunto de resultados aceitos no jogo i. O espaço é
 * o produto cartesiano desses conjuntos. O sistema é um conjunto de apostas
 * simples tal que TODO ponto do espaço fica a ≤ (14 − garantia) de alguma
 * aposta — isto é, garante `garantia` acertos SE os jogos de conjunto unitário
 * estiverem certos (garantia condicional).
 */
export function gerarSistema(opts: GerarSistemaOpts): ResultadoGeracao {
  const palpites = normalizarPalpites(opts.palpites);
  const garantia = Math.trunc(opts.garantia);
  if (garantia < 1 || garantia > JOGOS_LOTECA) {
    throw new Error(`Garantia deve estar entre 1 e ${JOGOS_LOTECA}.`);
  }

  const e = construirEspaco(palpites);
  const raio = JOGOS_LOTECA - garantia;

  const totalIntegral = e.total;
  const integral = { totalApostas: totalIntegral, custo: totalIntegral * PRECO_SIMPLES };

  const finalizar = (apostas: Prognostico[][], aviso?: string): ResultadoGeracao => {
    const ver = verificarSistema(apostas, garantia, palpites, { espaco: e });
    const volantes = empacotar(apostas, palpites);
    return {
      sistema: {
        apostas,
        garantia,
        // Só é incondicional se todos os 14 jogos forem triplos (cobrem 1/X/2).
        condicional: !palpites.every(o => o.length === 3),
        jogosLivres: e.livres.map(i => i + 1),
        totalApostas: apostas.length,
        custo: apostas.length * PRECO_SIMPLES,
        cobertura: {
          cobertos: ver.cobertos,
          total: ver.total,
          completo: ver.completo,
          piorAcertos: ver.piorAcertos,
        },
        verificado: ver.verificado && ver.completo,
        volantes,
      },
      integral,
      aviso,
    };
  };

  if (raio < 0) {
    throw new Error(`Garantia ${garantia} exige raio negativo (14 − ${garantia} < 0).`);
  }
  if (e.livres.length === 0) {
    return finalizar([pontoDoIndice(e, 0)], 'Todos os 14 jogos estão fixos: 1 aposta determina o resultado.');
  }
  // Com raio >= nº de jogos livres, qualquer aposta simples cobre o espaço.
  if (raio >= e.livres.length) {
    return finalizar(
      [pontoDoIndice(e, 0)],
      `Com ${e.livres.length} jogo(s) livre(s) e raio ${raio}, 1 aposta já garante ${garantia} acerto(s).`,
    );
  }

  const limiteEspaco = opts.limiteEspaco ?? 400_000;
  if (e.total > limiteEspaco) {
    const cotaInferior = Math.ceil(e.total / tamanhoBolaAproximado(e, raio));
    throw new Error(
      `O espaço tem ${e.total.toLocaleString('pt-BR')} combinações — acima do limite de ${limiteEspaco.toLocaleString('pt-BR')}. ` +
      `Reduza o número de duplos/triplos (hoje ${e.livres.length} jogos livres) ou baixe a garantia. ` +
      `Estimativa de mínimo: ~${cotaInferior.toLocaleString('pt-BR')} apostas simples.`,
    );
  }

  const pontos = enumerarPontos(e, limiteEspaco);
  const t0 = Date.now();
  const limiteTempo = opts.limiteTempoMs ?? 15_000;
  const maxApostas = opts.maxApostas && opts.maxApostas > 0
    ? Math.min(opts.maxApostas, e.total)
    : Math.min(20_000, e.total);

  const rng = mulberry32((opts.seed ?? 7) >>> 0);

  // Pool de candidatos: todos em espaços pequenos; amostra nos grandes.
  const poolSize = Math.min(e.total, e.total <= 30_000 ? e.total : 6_000);
  const pool: number[] = [];
  if (poolSize === e.total) {
    for (let i = 0; i < e.total; i++) pool.push(i);
  } else {
    const vistos = new Set<number>();
    while (pool.length < poolSize) {
      const i = Math.floor(rng() * e.total);
      if (!vistos.has(i)) { vistos.add(i); pool.push(i); }
    }
  }

  const coberto = new Uint8Array(e.total);
  let restantes = e.total;
  const escolhidas: Prognostico[][] = [];

  const amostraPorIteracao = Math.min(pool.length, 400);

  while (restantes > 0 && escolhidas.length < maxApostas) {
    if (Date.now() - t0 > limiteTempo) break;

    // Sorteia candidatos e mede o ganho de cada um.
    let melhorIdx = -1;
    let melhorGanho = 0;
    for (let k = 0; k < amostraPorIteracao; k++) {
      const pi = pool[Math.floor(rng() * pool.length)];
      const ponto = pontos[pi];
      let ganho = 0;
      enumerarBola(e, ponto, raio, idx => { if (!coberto[idx]) ganho++; });
      if (ganho > melhorGanho) {
        melhorGanho = ganho;
        melhorIdx = pi;
      }
    }

    if (melhorIdx < 0 || melhorGanho === 0) break;

    const ponto = pontos[melhorIdx];
    escolhidas.push(ponto);
    enumerarBola(e, ponto, raio, idx => {
      if (!coberto[idx]) { coberto[idx] = 1; restantes--; }
    });
  }

  // Poda de apostas redundantes (só quando a cobertura fechou).
  let apostas = escolhidas;
  if (restantes === 0) {
    apostas = podar(apostas, e, raio);
  }

  if (restantes > 0) {
    const pct = ((1 - restantes / e.total) * 100).toFixed(2);
    return finalizar(
      apostas,
      `Não foi possível fechar a garantia ${garantia} dentro do limite (${apostas.length} apostas, ${pct}% coberto). ` +
      'Reduza os duplos/triplos, baixe a garantia ou aumente maxApostas.',
    );
  }

  return finalizar(apostas);
}

function podar(apostas: Prognostico[][], e: EspacoLoteca, raio: number): Prognostico[][] {
  if (apostas.length <= 1) return apostas;
  const contagem = new Uint32Array(e.total);
  for (const ap of apostas) {
    enumerarBola(e, ap, raio, idx => { contagem[idx]++; });
  }
  const mantidas: Prognostico[][] = [];
  for (let k = apostas.length - 1; k >= 0; k--) {
    const ap = apostas[k];
    let removivel = true;
    enumerarBola(e, ap, raio, idx => {
      if (removivel && contagem[idx] < 2) removivel = false;
    });
    if (removivel) {
      enumerarBola(e, ap, raio, idx => { contagem[idx]--; });
    } else {
      mantidas.push(ap);
    }
  }
  return mantidas.reverse();
}

function tamanhoBolaAproximado(e: EspacoLoteca, raio: number): number {
  // Aproximação: soma sobre subconjuntos de posições livres de tamanho ≤ raio
  // do produto de (tamanho−1). Usa a média para não explodir.
  const f = e.livres.length;
  let acc = 1;
  let comb = 1;
  let soma = 0;
  let mediaAlt = 0;
  for (const i of e.livres) mediaAlt += e.tamanhos[i] - 1;
  mediaAlt = f > 0 ? mediaAlt / f : 0;
  for (let k = 0; k <= Math.min(raio, f) && k <= 6; k++) {
    if (k > 0) {
      comb = (comb * (f - k + 1)) / k;
      acc = Math.pow(mediaAlt, k);
    }
    soma += comb * acc;
  }
  return Math.max(1, Math.round(soma));
}

/**
 * Empacota apostas simples em volantes com duplos/triplos — mesmo custo, menos
 * volantes para preencher. Cada volante é um subcubo maximal das apostas.
 */
export function empacotar(apostas: Prognostico[][], opcoes: RestricaoJogo[]): VolanteLoteca[] {
  if (!apostas.length) return [];
  const e = construirEspaco(opcoes);
  const disponiveis = new Set(apostas.map(a => a.join('')));
  const volantes: VolanteLoteca[] = [];

  const chave = (p: Prognostico[]) => p.join('');

  while (disponiveis.size > 0) {
    const seedKey = disponiveis.values().next().value as string;
    const seed = seedKey.split('') as Prognostico[];
    const livres = new Set<number>();

    let mudou = true;
    while (mudou) {
      mudou = false;
      for (const i of e.livres) {
        if (livres.has(i)) continue;
        const posicoes = [...livres, i];
        const combos: string[] = [];
        let ok = true;

        const expandir = (k: number, atual: Prognostico[]): void => {
          if (!ok) return;
          if (k === posicoes.length) {
            const key = chave(atual);
            if (!disponiveis.has(key)) { ok = false; return; }
            combos.push(key);
            return;
          }
          const pos = posicoes[k];
          for (const v of e.opcoes[pos]) {
            const prox = atual.slice();
            prox[pos] = v;
            expandir(k + 1, prox);
          }
        };
        expandir(0, seed.slice());

        if (ok) {
          livres.add(i);
          for (const c of combos) disponiveis.delete(c);
          mudou = true;
        }
      }
    }

    disponiveis.delete(seedKey);
    const palpites: RestricaoJogo[] = e.opcoes.map((op, i) => (livres.has(i) ? [...op] : [seed[i]]));
    const { duplos, triplos } = contarDuplosTriplos(palpites);
    volantes.push({
      palpites,
      duplos,
      triplos,
      apostasSimples: Math.pow(2, duplos) * Math.pow(3, triplos),
    });
  }

  return volantes;
}

/** Normaliza e valida a entrada vinda da API. */
export function prepararPalpites(palpites: unknown): RestricaoJogo[] {
  return normalizarPalpites(palpites);
}

export { PROGNOSTICOS };
