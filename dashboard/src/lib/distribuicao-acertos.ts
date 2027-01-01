import { nCombinacoes } from './fechamento-combinatorio';

/**
 * Distribuição teórica de acertos de um conjunto de apostas.
 *
 * Calcula, para cada h, a probabilidade de **pelo menos uma aposta** acertar
 * h ou mais dezenas, assumindo que o sorteio é uniforme no universo efetivo.
 *
 * Condicional a fixos: se `condicional` e há fixos, o sorteio é modelado como
 * "todos os fixos saem" + `m − fixos` dezenas livres; os acertos dos fixos são
 * somados. Excluídos já devem vir removidos do `universo`.
 *
 * Para universos pequenos enumera todos os sorteios (exato). Para universos
 * grandes usa amostragem uniforme e marca `metodo: 'amostrado'`.
 */
export interface DistribuicaoAcertosLinha {
  /** Número de acertos h (a linha é P(≥ h)). */
  acertos: number;
  /** Probabilidade condicional de pelo menos uma aposta acertar ≥ h. */
  probabilidade: number;
  /** true quando todos os sorteios (ou toda a amostra) atingem ≥ h. */
  garantido: boolean;
}

export interface DistribuicaoAcertosResultado {
  linhas: DistribuicaoAcertosLinha[];
  /** Total de sorteios possíveis no universo efetivo. */
  totalSorteios: number;
  metodo: 'exato' | 'amostrado';
  /** Tamanho da amostra quando `metodo = amostrado`. */
  amostra?: number;
  /** Maior h com probabilidade 100% (na enumeração/amostra). */
  piso: number;
  maxAcertos: number;
}

export interface DistribuicaoAcertosOptions {
  apostas: number[][];
  /** Universo efetivo (pode incluir os excluídos; eles são removidos aqui). */
  universo: number[];
  /** Dezenas excluídas (ausentes no sorteio condicional). */
  excluidos?: number[];
  fixos?: number[];
  k: number;
  m: number;
  /** Quando true e há fixos, assume que todos os fixos foram sorteados. */
  condicional?: boolean;
  limiteExato?: number;
  amostra?: number;
  seed?: number;
}

const LIMITE_EXATO_PADRAO = 1_000_000;
const AMOSTRA_PADRAO = 200_000;

/** Rank lexicográfico de uma combinação JÁ ordenada, 1-based. */
function rankSorted(comb: number[], n: number): number {
  const k = comb.length;
  const total = nCombinacoes(n, k);
  let s = 0;
  for (let i = 0; i < k; i++) {
    s += nCombinacoes(n - comb[i], k - i);
  }
  return total - 1 - s;
}

/** Percorre todas as combinações de `itens` de tamanho `size` (índices). */
function forEachCombination(
  n: number,
  size: number,
  cb: (idx: number[]) => void,
): void {
  if (size < 0 || size > n) return;
  const idx = new Array<number>(size);
  const rec = (start: number, depth: number): void => {
    if (depth === size) {
      cb(idx);
      return;
    }
    const limite = n - (size - depth);
    for (let i = start; i <= limite; i++) {
      idx[depth] = i;
      rec(i + 1, depth + 1);
    }
  };
  rec(0, 0);
}

/** Verifica se algum subconjunto de tamanho `size` de `arr` está em `set`. */
function contemSubconjunto(
  set: Set<number>,
  arr: number[],
  size: number,
  n: number,
): boolean {
  if (size > arr.length) return false;
  const idx = new Array<number>(size);
  let achou = false;
  const rec = (start: number, depth: number): void => {
    if (achou) return;
    if (depth === size) {
      if (set.has(rankSorted(idx, n))) achou = true;
      return;
    }
    const limite = arr.length - (size - depth);
    for (let i = start; i <= limite; i++) {
      idx[depth] = arr[i];
      rec(i + 1, depth + 1);
      if (achou) return;
    }
  };
  rec(0, 0);
  return achou;
}

function rng32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function calcularDistribuicaoAcertos(
  opts: DistribuicaoAcertosOptions,
): DistribuicaoAcertosResultado | null {
  const apostas = opts.apostas.filter(a => Array.isArray(a) && a.length > 0);
  if (!apostas.length) return null;

  const excluidosSet = new Set(opts.excluidos ?? []);
  const universo = [...new Set(opts.universo)]
    .filter(n => !excluidosSet.has(n))
    .sort((a, b) => a - b);
  const fixos = [...new Set(opts.fixos ?? [])];
  const condicional = Boolean(opts.condicional && fixos.length > 0);
  const fixosSet = new Set(fixos);
  const livres = condicional ? universo.filter(n => !fixosSet.has(n)) : universo;
  const mDraw = condicional ? opts.m - fixos.length : opts.m;
  if (mDraw <= 0 || mDraw > livres.length) return null;

  const n = livres.length;
  const pos = new Map<number, number>();
  livres.forEach((num, i) => pos.set(num, i));

  const maxAcertos = Math.min(opts.k, opts.m);
  const apostasLivres = apostas.map(aposta => {
    const fHits = condicional
      ? aposta.reduce((acc, num) => acc + (fixosSet.has(num) ? 1 : 0), 0)
      : 0;
    const free = condicional
      ? aposta.filter(num => !fixosSet.has(num))
      : aposta;
    return { fHits, free };
  });
  // A representação por todos os j-subconjuntos cresce como 2^|aposta livre|.
  // Para apostas grandes (ex.: Lotomania k=50) isso estoura a memória; nesse
  // caso calculamos a interseção diretamente sobre cada sorteio sorteado.
  const maiorAposta = apostasLivres.reduce((mx, a) => Math.max(mx, a.free.length), 0);
  const usarGrupos = maiorAposta <= 22;

  interface Grupo {
    fHits: number;
    sets: Map<number, Set<number>>;
    maxJ: number;
  }
  const grupos = new Map<number, Grupo>();
  const apostasDiretas: { fHits: number; pos: Set<number> }[] = [];

  for (const { fHits, free } of apostasLivres) {
    if (free.length === 0) {
      // aposta só de fixos: contribui apenas com fHits
      if (usarGrupos) {
        if (!grupos.has(fHits)) grupos.set(fHits, { fHits, sets: new Map(), maxJ: 0 });
      } else {
        apostasDiretas.push({ fHits, pos: new Set() });
      }
      continue;
    }
    const freeIdx: number[] = [];
    let valida = true;
    for (const num of free) {
      const p = pos.get(num);
      if (p === undefined) {
        valida = false;
        break;
      }
      freeIdx.push(p);
    }
    if (!valida) continue;
    freeIdx.sort((a, b) => a - b);
    const free1 = freeIdx.map(i => i + 1);

    if (!usarGrupos) {
      apostasDiretas.push({ fHits, pos: new Set(free1) });
      continue;
    }

    let grupo = grupos.get(fHits);
    if (!grupo) {
      grupo = { fHits, sets: new Map(), maxJ: 0 };
      grupos.set(fHits, grupo);
    }
    for (let j = 1; j <= free1.length; j++) {
      let set = grupo.sets.get(j);
      if (!set) {
        set = new Set<number>();
        grupo.sets.set(j, set);
      }
      forEachCombination(free1.length, j, idx => {
        set!.add(rankSorted(idx.map(i => free1[i]), n));
      });
      grupo.maxJ = Math.max(grupo.maxJ, j);
    }
  }

  if (usarGrupos && !grupos.size) return null;
  if (!usarGrupos && !apostasDiretas.length) return null;

  const hitParaDesenho = usarGrupos
    ? (draw1: number[]): number => {
        let melhor = 0;
        for (const grupo of grupos.values()) {
          if (grupo.fHits + grupo.maxJ <= melhor) continue;
          let local = grupo.fHits;
          for (let j = Math.min(grupo.maxJ, draw1.length); j >= 1; j--) {
            const set = grupo.sets.get(j);
            if (set && contemSubconjunto(set, draw1, j, n)) {
              local = grupo.fHits + j;
              break;
            }
          }
          if (local > melhor) melhor = local;
        }
        return melhor;
      }
    : (draw1: number[]): number => {
        let melhor = 0;
        for (const aposta of apostasDiretas) {
          let local = aposta.fHits;
          for (const p of draw1) {
            if (aposta.pos.has(p)) local++;
          }
          if (local > melhor) melhor = local;
          if (melhor >= maxAcertos) break;
        }
        return melhor;
      };

  const totalSorteios = nCombinacoes(n, mDraw);
  if (totalSorteios <= 0) return null;
  const limiteExato = Math.max(1, opts.limiteExato ?? LIMITE_EXATO_PADRAO);
  const exato = totalSorteios <= limiteExato;
  const amostra = exato
    ? totalSorteios
    : Math.min(totalSorteios, Math.max(1, opts.amostra ?? AMOSTRA_PADRAO));

  const contagem = new Array<number>(maxAcertos + 1).fill(0);
  const contar = (draw1: number[]): void => {
    const h = hitParaDesenho(draw1);
    if (h <= maxAcertos) contagem[h]++;
  };

  if (exato) {
    forEachCombination(n, mDraw, idx => {
      contar(idx.map(i => i + 1));
    });
  } else {
    const rnd = rng32(opts.seed ?? 7);
    for (let s = 0; s < amostra; s++) {
      const pool = Array.from({ length: n }, (_, i) => i);
      const escolhidos: number[] = [];
      for (let j = 0; j < mDraw; j++) {
        const r = j + Math.floor(rnd() * (pool.length - j));
        [pool[j], pool[r]] = [pool[r], pool[j]];
        escolhidos.push(pool[j]);
      }
      escolhidos.sort((a, b) => a - b);
      contar(escolhidos.map(i => i + 1));
    }
  }

  const linhas: DistribuicaoAcertosLinha[] = [];
  let piso = 0;
  for (let h = 1; h <= maxAcertos; h++) {
    let c = 0;
    for (let x = h; x <= maxAcertos; x++) c += contagem[x];
    const probabilidade = c / amostra;
    const garantido = c === amostra;
    if (garantido) piso = h;
    linhas.push({ acertos: h, probabilidade, garantido });
  }

  return {
    linhas,
    totalSorteios,
    metodo: exato ? 'exato' : 'amostrado',
    ...(exato ? {} : { amostra }),
    piso,
    maxAcertos,
  };
}
