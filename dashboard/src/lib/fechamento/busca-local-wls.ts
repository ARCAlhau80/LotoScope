/**
 * Busca local ponderada (estilo wls / breakout weights) para coverings C(v,k,t).
 *
 * Estratégia:
 *  - parte de um covering válido (ex.: guloso);
 *  - remove apostas redundantes;
 *  - tenta reduzir o número de blocos: retira um bloco, deixa seus t-subconjuntos
 *    descobertos e repara a cobertura trocando um bloco existente por outro que
 *    compartilha t−1 pontos com um alvo aberto;
 *  - alvos que permanecem descobertos ganham peso (breakout), empurrando a busca
 *    para fora de mínimos locais;
 *  - aceita a redução apenas se a cobertura volta a 100% (verificação final).
 *
 * É uma versão autocontida e determinística (seed) para uso interativo em
 * instâncias pequenas/médias (C(v,t) até ~50.000).
 */

export interface WlsCoveringOptions {
  universo: number[];
  k: number;
  t: number;
  blocos: number[][];
  maxIteracoes?: number;
  limiteTempoMs?: number;
  seed?: number;
}

export interface WlsCoveringResult {
  blocos: number[][];
  blocosIniciais: number;
  blocosFinais: number;
  coberta: boolean;
  subconjuntosTotal: number;
  subconjuntosCobertos: number;
  reducoes: number;
  movimentos: number;
  tempoMs: number;
}

function criarBinom(n: number, kMax: number): number[][] {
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

function rankSorted(c: number[], n: number, binom: number[][]): number {
  const k = c.length;
  let s = 0;
  for (let i = 0; i < k; i++) s += binom[n - c[i]][k - i] ?? 0;
  return (binom[n][k] ?? 0) - 1 - s;
}

function alvosDoBloco(bloco: number[], t: number, v: number, binom: number[][]): number[] {
  const out: number[] = [];
  const atual: number[] = [];
  const rec = (inicio: number, resto: number): void => {
    if (resto === 0) {
      out.push(rankSorted(atual, v, binom));
      return;
    }
    for (let i = inicio; i <= bloco.length - resto; i++) {
      atual.push(bloco[i]);
      rec(i + 1, resto - 1);
      atual.pop();
    }
  };
  rec(0, t);
  return out;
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

function validarBlocos(blocos: number[][], pos: Map<number, number>, k: number, v: number): number[][] {
  const out: number[][] = [];
  const vistos = new Set<string>();
  for (const b of blocos) {
    if (b.length !== k || new Set(b).size !== k) continue;
    const p = b.map(n => pos.get(n)).filter((x): x is number => x !== undefined).sort((a, c) => a - c);
    if (p.length !== k || p[0] < 1 || p[k - 1] > v) continue;
    const chave = p.join(',');
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push(p);
  }
  return out;
}

export function otimizarCoveringWLS(opts: WlsCoveringOptions): WlsCoveringResult {
  const inicio = Date.now();
  const {
    universo,
    k,
    t,
    blocos: blocosEntrada,
    maxIteracoes = 8000,
    limiteTempoMs = 10_000,
    seed = 7,
  } = opts;
  const u = [...new Set(universo)].filter(n => Number.isInteger(n)).sort((a, b) => a - b);
  const v = u.length;
  if (k < t || t < 1 || k > v) throw new Error('Deve valer 1 <= t <= k <= v.');
  const totalT = criarBinom(v, t)[v][t];
  if (totalT > 60_000) {
    throw new Error(`WLS suportado até 60.000 t-subconjuntos (aqui C(${v},${t})=${totalT.toLocaleString('pt-BR')}).`);
  }
  const alvosPorBlocoCount = criarBinom(k, t)[k][t];
  if (alvosPorBlocoCount > 500) {
    throw new Error(`C(${k},${t})=${alvosPorBlocoCount} alvos por bloco é grande demais para a busca local interativa.`);
  }
  const binom = criarBinom(v, Math.max(k, t));
  const pos = new Map<number, number>();
  u.forEach((n, i) => pos.set(n, i + 1));
  const rng = mulberry32(seed);

  let blocos = validarBlocos(blocosEntrada, pos, k, v);
  const blocosIniciais = blocos.length;
  if (blocos.length === 0) {
    return {
      blocos: [],
      blocosIniciais: 0,
      blocosFinais: 0,
      coberta: false,
      subconjuntosTotal: totalT,
      subconjuntosCobertos: 0,
      reducoes: 0,
      movimentos: 0,
      tempoMs: Date.now() - inicio,
    };
  }

  let alvos = blocos.map(b => alvosDoBloco(b, t, v, binom));
  let cnt = new Uint16Array(totalT);
  const contar = (lista: number[], delta: number): void => {
    for (const r of lista) cnt[r] = Math.max(0, cnt[r] + delta);
  };
  for (const lista of alvos) contar(lista, 1);
  let cobertos = 0;
  for (let i = 0; i < totalT; i++) if (cnt[i] > 0) cobertos++;

  // 1) Poda de blocos redundantes.
  let alterou = true;
  while (alterou) {
    alterou = false;
    for (let bi = 0; bi < blocos.length; bi++) {
      const exclusivo = alvos[bi].some(r => cnt[r] === 1);
      if (!exclusivo) {
        contar(alvos[bi], -1);
        blocos.splice(bi, 1);
        alvos.splice(bi, 1);
        alterou = true;
        break;
      }
    }
  }
  // Lista dos alvos (combinações ordenadas 1..v) indexada pelo rank lexicográfico.
  const alvosLista: number[][] = [];
  {
    const atual: number[] = [];
    const rec = (inicio: number, resto: number): void => {
      if (resto === 0) {
        alvosLista.push([...atual]);
        return;
      }
      for (let x = inicio; x <= v - resto + 1; x++) {
        atual.push(x);
        rec(x + 1, resto - 1);
        atual.pop();
      }
    };
    rec(1, t);
  }
  const weights = new Float32Array(totalT).fill(1);
  let movimentos = 0;
  let reducoes = 0;

  const tempoEsgotado = (): boolean => Date.now() - inicio > limiteTempoMs;
  const alvosCobertosCalc = (): number => {
    let c = 0;
    for (let i = 0; i < totalT; i++) if (cnt[i] > 0) c++;
    return c;
  };
  cobertos = alvosCobertosCalc();

  // 2) Tenta retirar blocos um a um, reparando por trocas ponderadas.
  while (cobertos === totalT && blocos.length > 1 && !tempoEsgotado()) {
    // Ordena candidatos a remoção pelo menor número de alvos exclusivos.
    const candidatos = blocos
      .map((_, i) => ({ i, unicos: alvos[i].filter(r => cnt[r] === 1).length }))
      .sort((a, b) => a.unicos - b.unicos || a.i - b.i)
      .slice(0, Math.min(blocos.length, 12));

    let reduziu = false;
    for (const cand of candidatos) {
      if (tempoEsgotado()) break;
      const baseBlocos = blocos.map(b => [...b]);
      const baseAlvos = alvos.map(a => [...a]);
      const baseCnt = cnt.slice();
      const removido = baseBlocos[cand.i];
      const removidosAlvos = baseAlvos[cand.i];
      const b2 = baseBlocos.filter((_, idx) => idx !== cand.i);
      const a2 = baseAlvos.filter((_, idx) => idx !== cand.i);
      const c2 = baseCnt.slice();
      for (const r of removidosAlvos) c2[r] = Math.max(0, c2[r] - 1);
      const abertos = new Set<number>();
      for (const r of removidosAlvos) if (c2[r] === 0) abertos.add(r);
      if (abertos.size === 0) {
        // bloco era redundante
        blocos = b2; alvos = a2; cnt = c2; reducoes++; reduziu = true; break;
      }
      let iter = 0;
      const maxIter = Math.max(500, Math.min(maxIteracoes, 3000));
      while (abertos.size > 0 && iter < maxIter && !tempoEsgotado()) {
        iter++;
        // Escolhe um alvo aberto (aleatório).
        const listaAbertos = [...abertos];
        const alvo = listaAbertos[Math.floor(rng() * listaAbertos.length)];
        const U = alvosLista[alvo] ?? [];
        const USet = new Set(U);
        let melhor: { bi: number; novo: number[]; score: number; novosAlvos: number[] } | null = null;
        for (let bi = 0; bi < b2.length; bi++) {
          const B = b2[bi];
          let inter = 0;
          for (const x of B) if (USet.has(x)) inter++;
          if (inter !== t - 1) continue;
          const falta = U.find(x => !B.includes(x));
          if (falta === undefined) continue;
          for (const sai of B) {
            if (USet.has(sai)) continue;
            const novo = B.filter(x => x !== sai);
            novo.push(falta);
            novo.sort((a, c) => a - c);
            const novosAlvos = alvosDoBloco(novo, t, v, binom);
            let score = 0;
            const novosSet = new Set(novosAlvos);
            const antigosSet = new Set(a2[bi]);
            for (const r of novosAlvos) {
              if (!antigosSet.has(r) && c2[r] === 0) score += weights[r];
            }
            for (const r of a2[bi]) {
              if (!novosSet.has(r) && c2[r] === 1) score -= weights[r];
            }
            if (!melhor || score > melhor.score) {
              melhor = { bi, novo, score, novosAlvos };
            }
          }
        }
        if (!melhor) {
          // Sem bloco compartilhando t−1: aumenta pesos dos abertos e sai.
          for (const r of abertos) weights[r] += 1;
          break;
        }
        // Aplica a troca (mesmo que score <= 0 de vez em quando para escapar).
        if (melhor.score < 0 && rng() > 0.15) {
          for (const r of abertos) weights[r] += 0.5;
          continue;
        }
        const { bi, novo, novosAlvos } = melhor;
        for (const r of a2[bi]) {
          c2[r] = Math.max(0, c2[r] - 1);
          if (c2[r] === 0) abertos.add(r);
        }
        for (const r of novosAlvos) {
          if (c2[r] === 0) abertos.delete(r);
          c2[r] = Math.min(65535, c2[r] + 1);
        }
        b2[bi] = novo;
        a2[bi] = novosAlvos;
        movimentos++;
        if (iter % 25 === 0) {
          for (const r of abertos) weights[r] += 1;
        }
      }
      if (abertos.size === 0) {
        blocos = b2; alvos = a2; cnt = c2; reducoes++; reduziu = true;
        cobertos = alvosCobertosCalc();
        break;
      }
      // Falhou: descarta alterações e tenta próximo candidato.
    }
    if (!reduziu) break;
  }

  // Recalcula cobertos finais
  let cobertosFinal = 0;
  for (let i = 0; i < totalT; i++) if (cnt[i] > 0) cobertosFinal++;
  const outBlocks = blocos.map(b => b.map(p => u[p - 1]).sort((a, c) => a - c));
  return {
    blocos: outBlocks,
    blocosIniciais,
    blocosFinais: outBlocks.length,
    coberta: cobertosFinal === totalT,
    subconjuntosTotal: totalT,
    subconjuntosCobertos: cobertosFinal,
    reducoes,
    movimentos,
    tempoMs: Date.now() - inicio,
  };
}
