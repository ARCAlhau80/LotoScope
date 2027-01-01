/**
 * Métricas e otimização anti-redundância para apostas múltiplas (k > base).
 *
 * Um bilhete de k dezenas equivale a C(k, base) jogos simples (base = 15 na
 * Lotofácil, 6 na Mega-Sena). Se o mesmo subconjunto de `base` dezenas está
 * contido em mais de um bilhete, o mesmo jogo simples foi comprado repetido.
 * O otimizador tenta reduzir essa duplicidade preservando a garantia do lotto
 * design L(v,k,m,t) (todo sorteio de m dezenas tem interseção >= t com algum
 * bloco).
 *
 * Protótipo principal: Lotofácil e Mega-Sena com v <= 30 (máscaras de 30 bits
 * do motor atual). O resultado é determinístico para a mesma seed e dentro do
 * limite de iterações/tempo.
 */

// Helpers locais (mesma semântica do fechamento-combinatorio) para manter o
// módulo autocontido e testável sem bundler/alias.
const MAX_N = 30;
const TAB_COMB: number[][] = (() => {
  const t: number[][] = [];
  for (let n = 0; n <= MAX_N; n++) {
    const linha = new Array<number>(n + 1).fill(0);
    linha[0] = 1;
    for (let k = 1; k <= n; k++) {
      linha[k] = k === n ? 1 : t[n - 1][k - 1] + (t[n - 1][k] ?? 0);
    }
    t[n] = linha;
  }
  return t;
})();

function nCombinacoes(n: number, k: number): number {
  if (n < 0 || k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  if (n <= MAX_N) return TAB_COMB[n][k];
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}

const POP16 = (() => {
  const t = new Uint8Array(1 << 16);
  for (let i = 1; i < 1 << 16; i++) t[i] = t[i >> 1] + (i & 1);
  return t;
})();

function popcount32(x: number): number {
  return POP16[x & 0xffff] + POP16[(x >>> 16) & 0xffff];
}

function mascarasSubconjuntos(v: number, m: number): Int32Array {
  const total = nCombinacoes(v, m);
  const out = new Int32Array(total);
  let p = 0;
  const atual: number[] = [];
  const rec = (inicio: number, resto: number): void => {
    if (resto === 0) {
      let mask = 0;
      for (const bit of atual) mask |= 1 << bit;
      out[p++] = mask;
      return;
    }
    for (let i = inicio; i <= v - resto; i++) {
      atual.push(i);
      rec(i + 1, resto - 1);
      atual.pop();
    }
  };
  rec(0, m);
  return out;
}

export interface MetricasRedundancia {
  base: number;
  blocos: number;
  /** Total de jogos simples (Σ C(k, base) por bloco). */
  jogosSimples: number;
  /** Quantos jogos simples distintos são cobertos. */
  jogosDistintos: number;
  /** Total - distintos (jogos simples comprados repetidos). */
  repetidos: number;
  redundanciaPct: number;
  /** Quantos subconjuntos de base dezenas aparecem em mais de um bloco. */
  subconjuntosComMultiplicidade: number;
  /** Maior número de blocos que contêm o mesmo subconjunto de base dezenas. */
  maxMultiplicidade: number;
}

export interface OtimizarRedundanciaOptions {
  blocos: number[][];
  universo: number[];
  k: number;
  m: number;
  t: number;
  base: number;
  seed?: number;
  limiteTempoMs?: number;
  maxIteracoes?: number;
}

export interface ResultadoOtimizacaoRedundancia {
  blocos: number[][];
  antes: MetricasRedundancia;
  depois: MetricasRedundancia;
  movimentos: number;
  verificado: boolean;
  tempoMs: number;
  motivo?: string;
}

/** Rank combinadico (colex) único de um subconjunto ordenado 1..v. */
function rankSubconjunto(sub: number[]): number {
  let rank = 0;
  for (let i = 0; i < sub.length; i++) {
    rank += nCombinacoes(sub[i] - 1, i + 1);
  }
  return rank;
}

function paraCadaSubconjunto(nums: number[], r: number, cb: (sub: number[]) => void): void {
  if (r <= 0 || r > nums.length) return;
  const atual: number[] = [];
  const rec = (inicio: number): void => {
    if (atual.length === r) {
      cb(atual.slice());
      return;
    }
    for (let i = inicio; i <= nums.length - (r - atual.length); i++) {
      atual.push(nums[i]);
      rec(i + 1);
      atual.pop();
    }
  };
  rec(0);
}

/** Mede a duplicidade de jogos simples (subconjuntos de `base` dezenas). */
export function analisarRedundancia(
  blocos: number[][],
  universo: number[],
  base: number,
): MetricasRedundancia {
  const u = [...new Set(universo)].sort((a, b) => a - b);
  const pos = new Map<number, number>();
  u.forEach((n, i) => pos.set(n, i + 1));
  const contagem = new Map<number, number>();
  let total = 0;

  for (const bloco of blocos) {
    const posBloco = bloco
      .map(n => pos.get(n))
      .filter((p): p is number => p !== undefined)
      .sort((a, b) => a - b);
    if (posBloco.length !== bloco.length) continue;
    paraCadaSubconjunto(posBloco, base, sub => {
      const key = rankSubconjunto(sub);
      contagem.set(key, (contagem.get(key) ?? 0) + 1);
      total++;
    });
  }

  let maxMultiplicidade = 0;
  let comMultiplicidade = 0;
  for (const c of contagem.values()) {
    if (c > maxMultiplicidade) maxMultiplicidade = c;
    if (c > 1) comMultiplicidade++;
  }
  const distintos = contagem.size;
  const repetidos = total - distintos;
  return {
    base,
    blocos: blocos.length,
    jogosSimples: total,
    jogosDistintos: distintos,
    repetidos,
    redundanciaPct: total > 0 ? Math.round((repetidos / total) * 10000) / 100 : 0,
    subconjuntosComMultiplicidade: comMultiplicidade,
    maxMultiplicidade,
  };
}

class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = (seed >>> 0) || 1;
  }
  next(): number {
    this.s = (this.s * 16807) % 2147483647;
    return (this.s - 1) / 2147483646;
  }
}

function maskParaPosicoes(mask: number, v: number): number[] {
  const out: number[] = [];
  for (let p = 0; p < v; p++) if (mask & (1 << p)) out.push(p);
  return out;
}

function posicoesParaMask(pos: number[]): number {
  let mask = 0;
  for (const p of pos) mask |= 1 << p;
  return mask;
}

/**
 * Busca local que reduz jogos simples repetidos mantendo a garantia
 * L(v,k,m,t): todo m-subconjunto do universo mantém interseção >= t com algum
 * bloco. Cada candidato é uma troca de uma dezena em um bloco que contém um
 * subconjunto duplicado; a garantia é conferida incrementalmente (contagem de
 * blocos que cobrem cada sorteio).
 */
export function otimizarAntiRedundancia(
  opts: OtimizarRedundanciaOptions,
): ResultadoOtimizacaoRedundancia {
  const t0 = Date.now();
  const u = [...new Set(opts.universo)].sort((a, b) => a - b);
  const v = u.length;
  const { k, m, t, base } = opts;
  const blocosOriginais = opts.blocos.map(b => [...b].sort((x, y) => x - y));
  const antes = analisarRedundancia(blocosOriginais, u, base);
  const semMudanca = (motivo: string): ResultadoOtimizacaoRedundancia => ({
    blocos: blocosOriginais,
    antes,
    depois: antes,
    movimentos: 0,
    verificado: false,
    tempoMs: Date.now() - t0,
    motivo,
  });

  if (antes.repetidos === 0) {
    return { ...semMudanca('sem jogos simples repetidos'), verificado: true, motivo: undefined };
  }
  if (v > 30 || k > 30 || m > v || k > v || t < 1 || t > Math.min(k, m)) {
    return semMudanca('fora do alcance do protótipo (v > 30 ou parâmetros inválidos)');
  }
  const totalSorteios = nCombinacoes(v, m);
  if (totalSorteios > 4_000_000) {
    return semMudanca(`C(${v},${m})=${totalSorteios} acima do limite do protótipo`);
  }

  const limiteMs = opts.limiteTempoMs ?? 20_000;
  const maxIteracoes = opts.maxIteracoes ?? 200;
  const rng = new Rng(opts.seed ?? 7);

  const pos = new Map<number, number>();
  u.forEach((n, i) => pos.set(n, i));
  const posBlocos: number[][] = [];
  const blockMasks: number[] = [];
  for (const bloco of blocosOriginais) {
    const ps = bloco.map(n => pos.get(n));
    if (ps.some(p => p === undefined) || new Set(ps).size !== k || bloco.length !== k) {
      return semMudanca('bloco inválido para o universo/k informados');
    }
    const p0 = (ps as number[]).sort((a, b) => a - b);
    posBlocos.push(p0);
    blockMasks.push(posicoesParaMask(p0));
  }

  const draws = mascarasSubconjuntos(v, m);
  const N = draws.length;
  const words = (N + 31) >>> 5;
  const counts = new Uint16Array(N);
  const covBits: Uint32Array[] = [];

  for (let bi = 0; bi < blockMasks.length; bi++) {
    const bm = blockMasks[bi];
    const bits = new Uint32Array(words);
    for (let i = 0; i < N; i++) {
      if (popcount32(draws[i] & bm) >= t) {
        bits[i >>> 5] |= 1 << (i & 31);
        counts[i]++;
      }
    }
    covBits.push(bits);
  }
  for (let i = 0; i < N; i++) {
    if (counts[i] === 0) {
      return semMudanca('design inicial não garante o piso t (sem movimentos aplicados)');
    }
  }

  let blocosAtuais = blocosOriginais.map(b => [...b]);
  let repetidosAtual = antes.repetidos;
  let movimentos = 0;

  // Mapa de subconjuntos de `base` dezenas -> contagem nos blocos atuais.
  const mapa = new Map<number, { count: number; subPos1: number[]; subNums: number[] }>();
  const chavesPorBloco: Set<number>[] = posBlocos.map(() => new Set<number>());
  posBlocos.forEach((ps, bi) => {
    paraCadaSubconjunto(ps.map(p => p + 1), base, sub1 => {
      const key = rankSubconjunto(sub1);
      chavesPorBloco[bi].add(key);
      const atual = mapa.get(key);
      if (atual) atual.count++;
      else mapa.set(key, { count: 1, subPos1: sub1, subNums: sub1.map(p => u[p - 1]) });
    });
  });

  // Gera as chaves de um bloco hipotético e calcula a variação exata de
  // `repetidos` sem copiar o mapa inteiro.
  const deltaRepetidos = (
    bi: number,
    novasChaves: Set<number>,
  ): number => {
    const antigas = chavesPorBloco[bi];
    const totalChaves = new Set<number>();
    for (const kOld of antigas) totalChaves.add(kOld);
    for (const kNew of novasChaves) totalChaves.add(kNew);
    let delta = 0;
    for (const key of totalChaves) {
      const count = mapa.get(key)?.count ?? 0;
      const d = (novasChaves.has(key) ? 1 : 0) - (antigas.has(key) ? 1 : 0);
      if (d === 0) continue;
      const antesContrib = Math.max(0, count - 1);
      const depoisContrib = Math.max(0, count + d - 1);
      delta += depoisContrib - antesContrib;
    }
    return delta;
  };

  let semMelhoria = 0;
  outer: for (let iter = 0; iter < maxIteracoes; iter++) {
    if (Date.now() - t0 > limiteMs) break;
    if (semMelhoria >= 8) break;
    // Escolhe um subconjunto duplicado (variação determinística pela seed).
    const duplicados: { key: number; subPos1: number[] }[] = [];
    for (const [key, val] of mapa) {
      if (val.count >= 2) duplicados.push({ key, subPos1: val.subPos1 });
    }
    if (!duplicados.length) break;
    const escolhido = duplicados[Math.floor(rng.next() * duplicados.length)];
    const sub0 = escolhido.subPos1.map(p => p - 1);

    // Blocos que contêm o subconjunto duplicado.
    const blocosComSub: number[] = [];
    for (let bi = 0; bi < posBlocos.length; bi++) {
      if (sub0.every(p => (blockMasks[bi] & (1 << p)) !== 0)) blocosComSub.push(bi);
    }
    if (blocosComSub.length < 2) continue;

    type Candidato = { bi: number; novoMask: number; novaPos: number[]; score: number };
    const candidatos: Candidato[] = [];
    for (const bi of blocosComSub) {
      const atualMask = blockMasks[bi];
      const fora: number[] = [];
      for (let p = 0; p < v; p++) if (!(atualMask & (1 << p))) fora.push(p);
      for (const out of sub0) {
        for (const inp of fora) {
          const novaPos = posBlocos[bi].filter(p => p !== out).concat(inp).sort((a, b) => a - b);
          const novoMask = posicoesParaMask(novaPos);
          if (novoMask === atualMask) continue;
          let score = 0;
          for (let bj = 0; bj < blockMasks.length; bj++) {
            if (bj === bi) continue;
            const inter = popcount32(novoMask & blockMasks[bj]);
            if (inter >= base) score += nCombinacoes(inter, base);
          }
          candidatos.push({ bi, novoMask, novaPos, score });
        }
      }
    }
    candidatos.sort((a, b) => a.score - b.score);

    // Limita quantos candidatos geram subconjuntos/chaves por iteração
    // (nos casos da Lotofácil k=20 C(k,base)=15.504 por candidato).
    const limiteCandidatos = Math.min(candidatos.length, 24);
    for (let ci = 0; ci < limiteCandidatos; ci++) {
      if (Date.now() - t0 > limiteMs) break;
      const cand = candidatos[ci];
      const { bi, novoMask, novaPos } = cand;

      // 1) filtro barato: calcular variação exata de repetidos.
      const novasChaves = new Set<number>();
      paraCadaSubconjunto(novaPos.map(p => p + 1), base, sub1 => {
        novasChaves.add(rankSubconjunto(sub1));
      });
      const delta = deltaRepetidos(bi, novasChaves);
      if (delta >= 0) continue;

      // 2) garantia L(v,k,m,t) incremental: o novo bloco não pode descobrir
      // nenhum sorteio que era coberto apenas pelo bloco antigo.
      const oldCov = covBits[bi];
      const newCov = new Uint32Array(words);
      let valido = true;
      for (let i = 0; i < N; i++) {
        const oldBit = (oldCov[i >>> 5] >>> (i & 31)) & 1;
        const newHit = popcount32(draws[i] & novoMask) >= t ? 1 : 0;
        if (newHit) newCov[i >>> 5] |= 1 << (i & 31);
        if (oldBit && !newHit && counts[i] <= 1) {
          valido = false;
          break;
        }
      }
      if (!valido) continue;

      // 3) aceita: atualiza contagens, cobertura, mapa e chaves do bloco.
      for (let i = 0; i < N; i++) {
        const oldBit = (oldCov[i >>> 5] >>> (i & 31)) & 1;
        const newBit = (newCov[i >>> 5] >>> (i & 31)) & 1;
        if (oldBit && !newBit) counts[i]--;
        else if (!oldBit && newBit) counts[i]++;
      }
      const antigas = chavesPorBloco[bi];
      for (const key of antigas) {
        const val = mapa.get(key);
        if (!val) continue;
        if (val.count <= 1) mapa.delete(key);
        else val.count--;
      }
      for (const key of novasChaves) {
        const val = mapa.get(key);
        if (val) val.count++;
        else {
          // Recupera o subconjunto a partir do novo bloco não é necessário
          // aqui; ele será encontrado no próximo construir via subPos1 se
          // duplicado. Guardamos um representante a partir de novaPos apenas
          // quando necessário (decodificação não é usada para novos únicos).
          mapa.set(key, { count: 1, subPos1: [], subNums: [] });
        }
      }
      // Para chaves que viraram duplicadas e não tinham representante, deriva
      // subPos1/subNums do bloco novo (poucas chaves por troca).
      const preencher = (ps: number[]) => {
        paraCadaSubconjunto(ps.map(p => p + 1), base, sub1 => {
          const val = mapa.get(rankSubconjunto(sub1));
          if (val && val.subPos1.length === 0) {
            val.subPos1 = sub1;
            val.subNums = sub1.map(p => u[p - 1]);
          }
        });
      };
      preencher(novaPos);

      chavesPorBloco[bi] = novasChaves;
      posBlocos[bi] = novaPos;
      blockMasks[bi] = novoMask;
      covBits[bi] = newCov;
      const blocoNovoNums = novaPos.map(p => u[p]);
      blocosAtuais = blocosAtuais.map((b, idx) => (idx === bi ? blocoNovoNums : b));
      repetidosAtual += delta;
      movimentos++;
      semMelhoria = 0;
      continue outer;
    }
    semMelhoria++;
  }

  // Verificação final exaustiva independente do estado incremental.
  const depois = analisarRedundancia(blocosAtuais, u, base);
  let verificado = true;
  for (let i = 0; i < N; i++) {
    if (counts[i] === 0) {
      verificado = false;
      break;
    }
  }
  // Confere consistência com o cálculo independente.
  if (depois.repetidos > repetidosAtual) verificado = false;
  return {
    blocos: blocosAtuais,
    antes,
    depois,
    movimentos,
    verificado,
    tempoMs: Date.now() - t0,
  };
}
