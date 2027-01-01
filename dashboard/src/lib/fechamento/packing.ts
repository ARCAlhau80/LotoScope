/**
 * Gerador de packing (empacotamento) por orçamento de apostas.
 *
 * Diferente de um covering C(v,k,t) — que busca cobrir TODOS os t-subconjuntos
 * do universo — o packing busca maximizar os t-subconjuntos DISTINTOS cobertos
 * pelas apostas dentro de um teto `maxApostas`. Quando o orçamento é pequeno
 * diante de C(v,t), o resultado ideal é um t-packing: duas apostas não repetem
 * o mesmo t-subconjunto (ex.: 4-packing na Mega-Sena: nenhum quarteto repetido).
 *
 * Adaptação a fixos/excluídos:
 * - excluídos saem do universo;
 * - fixos entram em TODAS as apostas, e os t-subconjuntos que os contêm também
 *   participam da contagem (o ganho de cada candidato é medido sobre o universo
 *   efetivo, não só sobre as dezenas livres).
 *
 * O algoritmo é guloso com pool amostrado: a cada passo escolhe, entre uma
 * amostra do pool, o candidato que acrescenta mais t-subconjuntos ainda não
 * cobertos. É determinístico para a mesma seed.
 */

import { gerarApostasCandidatas, nCombinacoes } from '../fechamento-combinatorio';

export interface PackingOptions {
  universo: number[];
  fixos?: number[];
  excluidos?: number[];
  k: number;
  t?: number;
  maxApostas: number;
  seed?: number;
  candidatosPool?: number;
  amostraPorPasso?: number;
  limiteTempoMs?: number;
  /** Desempata ganhos iguais preferindo dezenas menos usadas (default true). */
  equilibrarFrequencia?: boolean;
  /**
   * Apostas já existentes (ex.: núcleo de um modo híbrido). Elas entram no
   * resultado e seus t-subconjuntos já contam como cobertos; o orçamento
   * `maxApostas` é o total final (iniciais + novas).
   */
  apostasIniciais?: number[][];
}

export interface PackingMetrics {
  universoEfetivo: number[];
  fixos: number[];
  excluidos: number[];
  k: number;
  t: number;
  blocos: number;
  subconjuntosPorAposta: number;
  subconjuntosUnicos: number;
  subconjuntosPossiveis: number;
  ocorrencias: number;
  repetidos: number;
  maxMultiplicidade: number;
  coberturaPct: number;
  frequenciaMin: number;
  frequenciaMax: number;
  frequenciaMedia: number;
  /** Coeficiente de variação das frequências (menor = mais equilibrado). */
  frequenciaCV: number;
  sobreposicaoMedia: number;
  sobreposicaoMax: number;
  /** Distribuição de pares de apostas pela quantidade de dezenas em comum. */
  distribuicaoSobreposicao: Record<number, number>;
}

export interface PackingResult {
  apostas: number[][];
  metricas: PackingMetrics;
  tempoMs: number;
}

function tabelaBinom(n: number, kMax: number): number[][] {
  const tab: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const linha = new Array<number>(kMax + 1).fill(0);
    linha[0] = 1;
    for (let j = 1; j <= Math.min(i, kMax); j++) {
      linha[j] = j === i ? 1 : (tab[i - 1][j - 1] ?? 0) + (tab[i - 1][j] ?? 0);
    }
    tab.push(linha);
  }
  return tab;
}

/** Rank lexicográfico contíguo (0 .. C(n,k)-1) de combinação ordenada 1..n. */
function rankLexSorted(c: number[], n: number, binom: number[][]): number {
  const k = c.length;
  let s = 0;
  for (let i = 0; i < k; i++) s += binom[n - c[i]][k - i] ?? 0;
  return (binom[n][k] ?? 0) - 1 - s;
}

/** Ranks de todos os r-subconjuntos de uma aposta (posições 1..v). */
function ranksDaAposta(
  aposta: number[],
  pos: Map<number, number>,
  v: number,
  r: number,
  binom: number[][],
): Int32Array {
  const a = aposta
    .map(n => pos.get(n))
    .filter((p): p is number => p !== undefined)
    .sort((x, y) => x - y);
  const out: number[] = [];
  const atual: number[] = [];
  const rec = (inicio: number, resto: number): void => {
    if (resto === 0) {
      out.push(rankLexSorted(atual, v, binom));
      return;
    }
    for (let i = inicio; i <= a.length - resto; i++) {
      atual.push(a[i]);
      rec(i + 1, resto - 1);
      atual.pop();
    }
  };
  rec(0, r);
  return Int32Array.from(out);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizarUniversoPacking(
  universo: number[],
  fixos: number[] = [],
  excluidos: number[] = [],
): { universoEfetivo: number[]; fixosValidos: number[]; excluidosValidos: number[] } {
  const u = [...new Set(universo)].filter(n => Number.isInteger(n)).sort((a, b) => a - b);
  const uSet = new Set(u);
  const fixosValidos = [...new Set(fixos)]
    .filter(n => Number.isInteger(n) && uSet.has(n))
    .sort((a, b) => a - b);
  const fixosSet = new Set(fixosValidos);
  // Fixo vence exclusão (mesma regra do fechamento canônico).
  const excluidosValidos = [...new Set(excluidos)]
    .filter(n => Number.isInteger(n) && uSet.has(n) && !fixosSet.has(n))
    .sort((a, b) => a - b);
  const excluidosSet = new Set(excluidosValidos);
  const universoEfetivo = u.filter(n => !excluidosSet.has(n));
  return { universoEfetivo, fixosValidos, excluidosValidos };
}

/** Mede a multiplicidade de t-subconjuntos e a distribuição das dezenas. */
/** Métricas de sobreposição entre pares de apostas (interseção de dezenas). */
export function analisarSobreposicaoApostas(
  apostas: number[][],
  k: number,
): { sobreposicaoMedia: number; sobreposicaoMax: number; distribuicaoSobreposicao: Record<number, number> } {
  const dist: Record<number, number> = {};
  for (let i = 0; i <= k; i++) dist[i] = 0;
  const n = apostas.length;
  // Para conjuntos muito grandes, amostra os primeiros 1200 blocos para manter custo baixo.
  const limite = Math.min(n, 1200);
  let soma = 0;
  let pares = 0;
  let max = 0;
  for (let i = 0; i < limite; i++) {
    const setI = new Set(apostas[i] ?? []);
    for (let j = i + 1; j < limite; j++) {
      let inter = 0;
      for (const x of apostas[j] ?? []) if (setI.has(x)) inter++;
      dist[inter] = (dist[inter] ?? 0) + 1;
      soma += inter;
      pares++;
      if (inter > max) max = inter;
    }
  }
  return {
    sobreposicaoMedia: pares > 0 ? soma / pares : 0,
    sobreposicaoMax: max,
    distribuicaoSobreposicao: dist,
  };
}

export function analisarPacking(
  apostas: number[][],
  universo: number[],
  fixos: number[],
  excluidos: number[],
  k: number,
  t: number,
): PackingMetrics {
  const { universoEfetivo, fixosValidos, excluidosValidos } = normalizarUniversoPacking(universo, fixos, excluidos);
  const v = universoEfetivo.length;
  const pos = new Map<number, number>();
  universoEfetivo.forEach((n, i) => pos.set(n, i + 1));
  const binom = tabelaBinom(v, Math.max(t, k));
  const totalT = v >= t ? nCombinacoes(v, t) : 0;
  const contagem = new Uint32Array(Math.max(0, totalT));
  let ocorrencias = 0;
  for (const aposta of apostas) {
    for (const r of ranksDaAposta(aposta, pos, v, t, binom)) {
      contagem[r]++;
      ocorrencias++;
    }
  }
  let unicos = 0;
  let maxMult = 0;
  for (let i = 0; i < contagem.length; i++) {
    const c = contagem[i];
    if (c > 0) {
      unicos++;
      if (c > maxMult) maxMult = c;
    }
  }
  const freq = new Map<number, number>();
  for (const n of universoEfetivo) freq.set(n, 0);
  for (const aposta of apostas) {
    for (const n of aposta) {
      if (freq.has(n)) freq.set(n, (freq.get(n) ?? 0) + 1);
    }
  }
  const freqs = [...freq.values()];
  const freqMin = freqs.length ? Math.min(...freqs) : 0;
  const freqMax = freqs.length ? Math.max(...freqs) : 0;
  const freqMedia = freqs.length ? freqs.reduce((a, b) => a + b, 0) / freqs.length : 0;
  const varFreq = freqs.length
    ? freqs.reduce((s, f) => s + (f - freqMedia) ** 2, 0) / freqs.length
    : 0;
  const freqCV = freqMedia > 0 ? Math.sqrt(varFreq) / freqMedia : 0;
  const sobreposicao = analisarSobreposicaoApostas(apostas, k);
  const porAposta = k >= t ? nCombinacoes(k, t) : 0;
  return {
    universoEfetivo,
    fixos: fixosValidos,
    excluidos: excluidosValidos,
    k,
    t,
    blocos: apostas.length,
    subconjuntosPorAposta: porAposta,
    subconjuntosUnicos: unicos,
    subconjuntosPossiveis: totalT,
    ocorrencias,
    repetidos: ocorrencias - unicos,
    maxMultiplicidade: maxMult,
    coberturaPct: totalT > 0 ? (unicos / totalT) * 100 : 0,
    frequenciaMin: freqMin,
    frequenciaMax: freqMax,
    frequenciaMedia: freqMedia,
    frequenciaCV: freqCV,
    sobreposicaoMedia: sobreposicao.sobreposicaoMedia,
    sobreposicaoMax: sobreposicao.sobreposicaoMax,
    distribuicaoSobreposicao: sobreposicao.distribuicaoSobreposicao,
  };
}

/**
 * Gera até `maxApostas` apostas de `k` dezenas maximizando os t-subconjuntos
 * distintos cobertos no universo disponível (universo − excluídos).
 */
export function gerarPacking(opts: PackingOptions): PackingResult {
  const inicio = Date.now();
  const {
    universo,
    fixos: fixosInformados = [],
    excluidos: excluidosInformados = [],
    k,
    t = 4,
    maxApostas,
    seed = 7,
    candidatosPool = 5000,
    amostraPorPasso = 500,
    limiteTempoMs = 0,
    equilibrarFrequencia = true,
    apostasIniciais = [],
  } = opts;

  const kk = Math.trunc(k);
  const tt = Math.trunc(t);
  const orcamento = Math.trunc(maxApostas);
  if (kk < 1) throw new Error('k deve ser >= 1.');
  if (tt < 1 || tt > kk) throw new Error(`t inválido: deve valer 1 <= t <= k (t=${tt}, k=${kk}).`);
  if (!Number.isFinite(orcamento) || orcamento < 1) {
    throw new Error('Informe um limite de apostas (maxApostas) >= 1 para o packing.');
  }

  const { universoEfetivo, fixosValidos, excluidosValidos } = normalizarUniversoPacking(
    universo,
    fixosInformados,
    excluidosInformados,
  );
  const v = universoEfetivo.length;
  if (v < kk) throw new Error(`Universo efetivo (${v}) menor que k=${kk}.`);
  if (fixosValidos.length > kk) {
    throw new Error(`Não é possível fixar ${fixosValidos.length} dezena(s) em aposta de ${kk}.`);
  }

  const binom = tabelaBinom(v, Math.max(tt, kk));
  const totalT = nCombinacoes(v, tt);
  const subPorAposta = nCombinacoes(kk, tt);
  // Proteções de memória/tempo para dimensões fora do uso interativo.
  if (totalT > 5_000_000) {
    throw new Error(`Universo grande demais para packing com t=${tt} (C(${v},${tt}) = ${totalT.toLocaleString('pt-BR')} subconjuntos).`);
  }
  if (subPorAposta > 5000) {
    throw new Error(`k=${kk} com t=${tt} gera ${subPorAposta.toLocaleString('pt-BR')} subconjuntos por aposta; acima do limite do packing interativo.`);
  }

  const fixosSet = new Set(fixosValidos);
  const livres = universoEfetivo.filter(n => !fixosSet.has(n));
  const kLivre = kk - fixosValidos.length;

  let pool: number[][];
  if (kLivre === 0) {
    pool = [[...fixosValidos]];
  } else {
    const totalComb = nCombinacoes(livres.length, kLivre);
    if (totalComb <= 0) throw new Error('Não há combinações possíveis com o universo e os fixos informados.');
    const poolDesejado = Math.min(
      totalComb,
      Math.max(candidatosPool, Math.min(orcamento * 2 + 64, 20_000)),
    );
    const combos = gerarApostasCandidatas({
      universo: livres,
      k: kLivre,
      limite: poolDesejado,
      seed,
    });
    pool = combos.map(c => [...fixosValidos, ...c].sort((a, b) => a - b));
  }
  if (pool.length === 0) {
    return {
      apostas: [],
      metricas: analisarPacking([], universo, fixosValidos, excluidosValidos, kk, tt),
      tempoMs: Date.now() - inicio,
    };
  }

  const uSet = new Set(universoEfetivo);
  const iniciais: number[][] = [];
  const chavesIniciais = new Set<string>();
  for (const bloco of apostasIniciais) {
    const ordenado = [...bloco].sort((a, b) => a - b);
    if (ordenado.length !== kk || new Set(ordenado).size !== kk) continue;
    if (!ordenado.every(n => uSet.has(n))) continue;
    const chave = ordenado.join(',');
    if (chavesIniciais.has(chave)) continue;
    chavesIniciais.add(chave);
    iniciais.push(ordenado);
  }

  const pos = new Map<number, number>();
  universoEfetivo.forEach((n, i) => pos.set(n, i + 1));
  const ranks = pool.map(a => ranksDaAposta(a, pos, v, tt, binom));
  const coberta = new Uint8Array(totalT);
  let cobertos = 0;
  for (const bloco of iniciais) {
    for (const r of ranksDaAposta(bloco, pos, v, tt, binom)) {
      if (!coberta[r]) {
        coberta[r] = 1;
        cobertos++;
      }
    }
  }
  const escolhidas: number[][] = [...iniciais];
  const restantes = pool
    .map((_, i) => i)
    .filter(i => !chavesIniciais.has(pool[i].join(',')));
  const uso = new Map<number, number>();
  for (const n of universoEfetivo) uso.set(n, 0);
  for (const bloco of escolhidas) {
    for (const n of bloco) uso.set(n, (uso.get(n) ?? 0) + 1);
  }
  const penalidadeFreq = (ci: number): number => {
    if (!equilibrarFrequencia) return 0;
    let soma = 0;
    for (const n of pool[ci]) soma += uso.get(n) ?? 0;
    return soma;
  };
  const rng = mulberry32(seed);
  const amostraSize = Math.max(1, Math.min(Math.trunc(amostraPorPasso) || 500, restantes.length));

  while (escolhidas.length < orcamento && restantes.length > 0) {
    if (limiteTempoMs > 0 && Date.now() - inicio > limiteTempoMs) break;
    const nAmostra = Math.min(amostraSize, restantes.length);
    // Fisher-Yates parcial nos primeiros nAmostra de `restantes`.
    for (let i = 0; i < nAmostra; i++) {
      const j = i + Math.floor(rng() * (restantes.length - i));
      if (j !== i) {
        const tmp = restantes[i];
        restantes[i] = restantes[j];
        restantes[j] = tmp;
      }
    }
    const avaliar = (ci: number): number => {
      let ganho = 0;
      for (const r of ranks[ci]) if (!coberta[r]) ganho++;
      return ganho;
    };
    let melhorIdx = restantes[0];
    let melhorGanho = -1;
    let melhorPenal = Number.POSITIVE_INFINITY;
    for (let i = 0; i < nAmostra; i++) {
      const ci = restantes[i];
      const g = avaliar(ci);
      if (g > melhorGanho) {
        melhorGanho = g;
        melhorIdx = ci;
        melhorPenal = g > 0 ? penalidadeFreq(ci) : 0;
      } else if (g === melhorGanho && g > 0) {
        const p = penalidadeFreq(ci);
        if (p < melhorPenal) {
          melhorPenal = p;
          melhorIdx = ci;
        }
      }
    }
    // Se a amostra não achou ganho, varre o restante antes de concluir que
    // não há mais t-subconjuntos novos alcançáveis.
    if (melhorGanho <= 0 && restantes.length > nAmostra) {
      for (let i = nAmostra; i < restantes.length; i++) {
        const ci = restantes[i];
        const g = avaliar(ci);
        if (g > melhorGanho) {
          melhorGanho = g;
          melhorIdx = ci;
          if (g === subPorAposta) break;
        }
      }
    }
    if (melhorGanho <= 0) {
      // Cobertura de t-subconjuntos saturada: completa o orçamento com
      // candidatos distintos restantes, se houver.
      const usados = new Set(escolhidas);
      for (const ci of restantes) {
        if (escolhidas.length >= orcamento) break;
        const aposta = pool[ci];
        if (!usados.has(aposta)) {
          usados.add(aposta);
          escolhidas.push(aposta);
        }
      }
      break;
    }
    const aposta = pool[melhorIdx];
    escolhidas.push(aposta);
    for (const n of aposta) uso.set(n, (uso.get(n) ?? 0) + 1);
    for (const r of ranks[melhorIdx]) {
      if (!coberta[r]) {
        coberta[r] = 1;
        cobertos++;
      }
    }
    const idxRest = restantes.indexOf(melhorIdx);
    if (idxRest >= 0) {
      restantes[idxRest] = restantes[restantes.length - 1];
      restantes.pop();
    }
    if (cobertos >= totalT) {
      const usados = new Set(escolhidas);
      for (const ci of restantes) {
        if (escolhidas.length >= orcamento) break;
        const aposta = pool[ci];
        if (!usados.has(aposta)) {
          usados.add(aposta);
          escolhidas.push(aposta);
        }
      }
      break;
    }
  }

  return {
    apostas: escolhidas,
    metricas: analisarPacking(escolhidas, universo, fixosValidos, excluidosValidos, kk, tt),
    tempoMs: Date.now() - inicio,
  };
}
