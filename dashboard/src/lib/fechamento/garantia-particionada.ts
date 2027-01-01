/**
 * Garantia particionada por grupos disjuntos.
 *
 * Divide as dezenas disponíveis (universo − excluídos − fixos) em grupos
 * disjuntos e aplica um covering ótimo/registrado em cada grupo. Quando há
 * fixos, eles entram em TODAS as apostas e a garantia é condicional a todos os
 * fixos serem sorteados (o alvo efetivo cai para t−f e cada aposta livre usa
 * k−f dezenas).
 *
 * A probabilidade da condição é calculada de forma exata:
 *   - se 2·(t−f) > (m−f), no máximo um grupo pode atingir o alvo e as
 *     probabilidades somam (caso aditivo);
 *   - caso contrário, usa DP de convolução sobre os grupos para calcular a
 *     união exata (evita contar duas vezes grupos atingidos no mesmo sorteio).
 *
 * O planejador escolhe os tamanhos dos grupos (catálogo de coverings) para
 * maximizar a probabilidade de garantia sob orçamento de apostas e universo
 * disponível.
 */

import { buscarCover, listarCovers } from './covers';
import { nCombinacoes } from '../fechamento-combinatorio';

export interface GrupoGarantia {
  v: number;
  apostas: number;
  probabilidade: number;
  probabilidadePct: number;
  limiteInferior: number | null;
  fonte: string;
  dezenas: number[];
  blocos: number[][];
}

export interface PlanoGarantiaParticionada {
  grupos: Array<{
    v: number;
    apostas: number;
    probabilidade: number;
    probabilidadePct: number;
    limiteInferior: number | null;
    fonte: string;
  }>;
  totalApostas: number;
  totalDezenas: number;
  dezenasNaoUsadas: number;
  probabilidadeGarantia: number;
  probabilidadeGarantiaPct: number;
  probabilidadeFixosPct: number;
  fixosCount: number;
  kEfetivo: number;
  tEfetivo: number;
  aditiva: boolean;
  sobraApostas: number;
  condicao: string;
}

export interface GarantiaParticionadaOptions {
  loteria: string;
  k: number;
  t: number;
  dezenasSorteadas: number;
  totalNumeros: number;
  maxApostas: number;
  universo: number[];
  excluidos?: number[];
  fixos?: number[];
}

/** P(exatamente/ao menos t de m sorteadas caírem dentro de um grupo fixo de v). */
export function probabilidadeGrupo(totalNumeros: number, dezenasSorteadas: number, v: number, t: number): number {
  if (v < t || t < 0 || totalNumeros < dezenasSorteadas) return 0;
  const denom = nCombinacoes(totalNumeros, dezenasSorteadas);
  if (denom <= 0) return 0;
  let num = 0;
  for (let h = t; h <= Math.min(v, dezenasSorteadas); h++) {
    const fora = dezenasSorteadas - h;
    if (fora > totalNumeros - v) continue;
    num += nCombinacoes(v, h) * nCombinacoes(totalNumeros - v, fora);
  }
  return num / denom;
}

/** Probabilidade de todos os f fixos serem sorteados. */
export function probabilidadeTodosFixos(totalNumeros: number, dezenasSorteadas: number, f: number): number {
  if (f <= 0) return 1;
  if (f > dezenasSorteadas || totalNumeros < dezenasSorteadas) return 0;
  const denom = nCombinacoes(totalNumeros, dezenasSorteadas);
  if (denom <= 0) return 0;
  if (dezenasSorteadas - f > totalNumeros - f) return 0;
  return nCombinacoes(totalNumeros - f, dezenasSorteadas - f) / denom;
}

/**
 * P(algum dos grupos disjuntos de tamanhos `vs` receber >= threshold das
 * `m` dezenas sorteadas de um universo de `N` dezenas), sem supor que os
 * eventos sejam disjuntos. Calcula a complementar via convolução exata.
 */
export function probabilidadeUniaoGrupos(
  vs: number[],
  N: number,
  m: number,
  threshold: number,
): number {
  if (vs.length === 0 || threshold <= 0) return 0;
  const total = nCombinacoes(N, m);
  if (total <= 0) return 0;
  // dp[s] = soma dos produtos de C(v_i, h_i) com h_i < threshold e Σh_i=s.
  let dp = new Array<number>(m + 1).fill(0);
  dp[0] = 1;
  let usado = 0;
  for (const v of vs) {
    const next = new Array<number>(m + 1).fill(0);
    const maxH = Math.min(v, threshold - 1, m);
    for (let s = 0; s <= m; s++) {
      if (dp[s] === 0) continue;
      for (let h = 0; h <= maxH && s + h <= m; h++) {
        next[s + h] += dp[s] * nCombinacoes(v, h);
      }
    }
    dp = next;
    usado += v;
  }
  const fora = N - usado;
  if (fora < 0) return 0;
  let semGarantia = 0;
  for (let s = 0; s <= m; s++) {
    const restante = m - s;
    if (restante > fora) continue;
    semGarantia += dp[s] * nCombinacoes(fora, restante);
  }
  return Math.max(0, Math.min(1, 1 - semGarantia / total));
}

interface CatalogoItem {
  v: number;
  custo: number;
  prob: number;
  limiteInferior: number | null;
  fonte: string;
}

/** Blocos de um covering trivial C(v,k,1): cobre todos os pontos com blocos de k. */
export function construirCoverT1(v: number, k: number): number[][] {
  if (v <= 0) return [];
  if (k < 1) throw new Error('k deve ser >= 1.');
  if (k >= v) return [Array.from({ length: v }, (_, i) => i + 1)];
  const blocos: number[][] = [];
  for (let inicio = 0; inicio < v; inicio += k) {
    const fim = Math.min(v, inicio + k);
    let ini = fim - k;
    if (ini < 0) ini = 0;
    blocos.push(Array.from({ length: k }, (_, j) => ini + j + 1));
    if (fim >= v) break;
  }
  return blocos;
}

/** Junta os coverings do registro por (loteria,k,t), mantendo o menor custo por v. */
export function catalogoCoverings(loteria: string, k: number, t: number): CatalogoItem[] {
  const porV = new Map<number, CatalogoItem>();
  for (const c of listarCovers(loteria)) {
    if (c.k !== k || c.t !== t) continue;
    const custo = c.blocos?.length ?? 0;
    if (custo <= 0 || c.v < k) continue;
    const atual = porV.get(c.v);
    const item: CatalogoItem = {
      v: c.v,
      custo,
      prob: 0,
      limiteInferior: c.limiteInferior ?? null,
      fonte: c.fonte ?? 'registro local',
    };
    if (!atual || item.custo < atual.custo) porV.set(c.v, item);
  }
  if (t === 1) {
    // Para t=1 o custo de C(v,k,1) é ceil(v/k) e o template é construído localmente.
    for (let v = k; v <= 100; v++) {
      const custo = Math.ceil(v / k);
      const atual = porV.get(v);
      const item: CatalogoItem = {
        v,
        custo,
        prob: 0,
        limiteInferior: custo,
        fonte: `construção trivial C(v,${k},1)`,
      };
      if (!atual || custo < atual.custo) porV.set(v, item);
    }
  }
  return [...porV.values()].sort((a, b) => a.v - b.v);
}

function descreverCondicao(
  f: number,
  t: number,
  m: number,
  threshold: number,
  mEfetivo: number,
): string {
  if (f >= t) {
    return `Todos os ${f} fixo(s) sorteados — os próprios fixos já garantem ${t} acerto(s) em qualquer aposta.`;
  }
  if (f > 0) {
    return (
      `Todos os ${f} fixo(s) sorteados E pelo menos ${threshold} das ${mEfetivo} dezenas restantes ` +
      `caírem em um mesmo grupo → ${t} acerto(s) garantido(s) em pelo menos uma aposta.`
    );
  }
  return (
    `Pelo menos ${threshold} das ${m} dezenas sorteadas caírem em um mesmo grupo → ` +
    `${t} acerto(s) garantido(s) em pelo menos uma aposta.`
  );
}

function montarResultadoPlano(args: {
  grupos: Array<{ v: number; apostas: number; probabilidade: number; limiteInferior: number | null; fonte: string }>;
  maxApostas: number;
  universoDisponivel: number;
  fixosCount: number;
  k: number;
  t: number;
  m: number;
  pFixos: number;
  pCondicional: number;
  aditiva: boolean;
  threshold: number;
  mEfetivo: number;
}): PlanoGarantiaParticionada {
  const totalApostas = args.grupos.reduce((s, g) => s + g.apostas, 0);
  const totalGruposV = args.grupos.reduce((s, g) => s + g.v, 0);
  const pTotal = Math.max(0, Math.min(1, args.pFixos * args.pCondicional));
  return {
    grupos: args.grupos.map(g => ({ ...g, probabilidadePct: g.probabilidade * 100 })),
    totalApostas,
    totalDezenas: args.fixosCount + totalGruposV,
    dezenasNaoUsadas: args.universoDisponivel - totalGruposV,
    probabilidadeGarantia: pTotal,
    probabilidadeGarantiaPct: pTotal * 100,
    probabilidadeFixosPct: args.pFixos * 100,
    fixosCount: args.fixosCount,
    kEfetivo: args.k - args.fixosCount,
    tEfetivo: args.t - args.fixosCount,
    aditiva: args.aditiva,
    sobraApostas: args.maxApostas - totalApostas,
    condicao: descreverCondicao(args.fixosCount, args.t, args.m, args.threshold, args.mEfetivo),
  };
}

export function planejarGarantiaParticionada(opts: {
  loteria: string;
  k: number;
  t: number;
  dezenasSorteadas: number;
  totalNumeros: number;
  maxApostas: number;
  universoDisponivel: number;
  fixos?: number[];
}): PlanoGarantiaParticionada {
  const {
    loteria,
    k,
    t,
    dezenasSorteadas: m,
    totalNumeros: N,
    maxApostas,
    universoDisponivel: U,
  } = opts;
  const f = opts.fixos?.length ?? 0;
  if (maxApostas < 1) throw new Error('Informe um orçamento de apostas >= 1.');
  if (f > k) throw new Error(`Não é possível fixar ${f} dezena(s) em aposta de ${k}.`);
  if (f > m) throw new Error(`Não é possível fixar ${f} dezena(s) em sorteio de ${m}.`);

  const pFixos = probabilidadeTodosFixos(N, m, f);
  if (pFixos <= 0) throw new Error('Condição dos fixos impossível para esta loteria.');

  // Fixos já garantem t se todos saírem: 1 aposta basta.
  if (f >= t) {
    const kEfetivo = k - f;
    if (U < kEfetivo) {
      throw new Error(`Sobram ${U} dezena(s) livres, insuficiente para completar ${kEfetivo} posição(ões) por aposta.`);
    }
    const g = {
      v: kEfetivo,
      apostas: 1,
      probabilidade: pFixos,
      limiteInferior: null,
      fonte: 'fixos já garantem t acertos',
    };
    return montarResultadoPlano({
      grupos: [g],
      maxApostas,
      universoDisponivel: U,
      fixosCount: f,
      k,
      t,
      m,
      pFixos,
      pCondicional: 1,
      aditiva: false,
      threshold: 0,
      mEfetivo: m - f,
    });
  }

  const kEfetivo = k - f;
  const tEfetivo = t - f;
  const mEfetivo = m - f;
  const NFree = N - f;
  if (kEfetivo < tEfetivo || tEfetivo < 1) {
    throw new Error(`Fixos=${f} deixam k′=${kEfetivo} e t′=${tEfetivo} inviáveis.`);
  }

  const catalogo = catalogoCoverings(loteria, kEfetivo, tEfetivo)
    .filter(it => it.v <= U && it.custo <= maxApostas)
    .map(it => ({
      ...it,
      prob: probabilidadeGrupo(NFree, mEfetivo, it.v, tEfetivo),
    }))
    .filter(it => it.prob > 0);
  if (catalogo.length === 0) {
    throw new Error(
      `Não há coverings C(v,${kEfetivo},${tEfetivo}) no registro para ${loteria} dentro do orçamento (${maxApostas}) e do universo disponível (${U} dezenas).`,
    );
  }

  const B = Math.trunc(maxApostas);
  const Uint = Math.trunc(U);
  const aditiva = 2 * tEfetivo > mEfetivo;
  let ids: number[] = [];

  if (tEfetivo === 1) {
    // Pelo menos 1 sorteada na união dos grupos: maximiza a união de dezenas.
    const alcanca: boolean[][] = Array.from({ length: B + 1 }, () => new Array<boolean>(Uint + 1).fill(false));
    const escolha: Array<Int16Array> = Array.from({ length: B + 1 }, () => new Int16Array(Uint + 1).fill(-1));
    alcanca[0][0] = true;
    for (let b = 0; b <= B; b++) {
      for (let u = 0; u <= Uint; u++) {
        if (!alcanca[b][u]) continue;
        for (let i = 0; i < catalogo.length; i++) {
          const it = catalogo[i];
          if (b + it.custo > B || u + it.v > Uint) continue;
          if (!alcanca[b + it.custo][u + it.v]) {
            alcanca[b + it.custo][u + it.v] = true;
            escolha[b + it.custo][u + it.v] = i;
          }
        }
      }
    }
    let melhorB = 0;
    let melhorU = 0;
    for (let b = 0; b <= B; b++) {
      for (let u = 0; u <= Uint; u++) {
        if (!alcanca[b][u]) continue;
        if (u > melhorU || (u === melhorU && (b < melhorB || melhorB === 0))) {
          melhorU = u;
          melhorB = b;
        }
      }
    }
    let b = melhorB;
    let u = melhorU;
    while (b > 0 || u > 0) {
      const idx = escolha[b][u];
      if (idx < 0) break;
      const it = catalogo[idx];
      ids.push(idx);
      b -= it.custo;
      u -= it.v;
    }
    ids.sort((a, c) => catalogo[c].v - catalogo[a].v);
    const grupos = ids.map(i => {
      const it = catalogo[i];
      const probFinal = pFixos * probabilidadeGrupo(NFree, mEfetivo, it.v, 1);
      return { v: it.v, apostas: it.custo, probabilidade: probFinal, limiteInferior: it.limiteInferior, fonte: it.fonte };
    });
    const vs = grupos.map(g => g.v);
    const pCond = probabilidadeUniaoGrupos(vs, NFree, mEfetivo, 1);
    return montarResultadoPlano({
      grupos,
      maxApostas,
      universoDisponivel: U,
      fixosCount: f,
      k,
      t,
      m,
      pFixos,
      pCondicional: pCond,
      aditiva: false,
      threshold: 1,
      mEfetivo,
    });
  }

  if (aditiva) {
    // Eventos mutuamente exclusivos: soma exata das probabilidades por grupo.
    const dp: Float64Array[] = Array.from({ length: B + 1 }, () => new Float64Array(Uint + 1).fill(-1));
    const escolha: Array<Int16Array> = Array.from({ length: B + 1 }, () => new Int16Array(Uint + 1).fill(-1));
    dp[0][0] = 0;
    for (let b = 0; b <= B; b++) {
      for (let u = 0; u <= Uint; u++) {
        const atual = dp[b][u];
        if (atual < 0) continue;
        for (let i = 0; i < catalogo.length; i++) {
          const it = catalogo[i];
          if (b + it.custo > B || u + it.v > Uint) continue;
          const val = atual + it.prob;
          const nb = b + it.custo;
          const nu = u + it.v;
          if (val > dp[nb][nu] + 1e-15) {
            dp[nb][nu] = val;
            escolha[nb][nu] = i;
          }
        }
      }
    }
    let melhorVal = -1;
    let melhorB = 0;
    let melhorU = 0;
    for (let b = 0; b <= B; b++) {
      for (let u = 0; u <= Uint; u++) {
        const val = dp[b][u];
        if (val < 0) continue;
        if (
          val > melhorVal + 1e-15
          || (Math.abs(val - melhorVal) <= 1e-15 && (b < melhorB || (b === melhorB && u > melhorU)))
        ) {
          melhorVal = val;
          melhorB = b;
          melhorU = u;
        }
      }
    }
    if (melhorVal <= 0) throw new Error('Nenhuma partição viável encontrada com esse orçamento.');
    let b = melhorB;
    let u = melhorU;
    while (b > 0 || u > 0) {
      const idx = escolha[b][u];
      if (idx < 0) break;
      const it = catalogo[idx];
      ids.push(idx);
      b -= it.custo;
      u -= it.v;
    }
    ids.sort((a, c) => catalogo[c].v - catalogo[a].v);
    const grupos = ids.map(i => {
      const it = catalogo[i];
      return {
        v: it.v,
        apostas: it.custo,
        probabilidade: pFixos * it.prob,
        limiteInferior: it.limiteInferior,
        fonte: it.fonte,
      };
    });
    const pCond = grupos.reduce((s, g) => s + probabilidadeGrupo(NFree, mEfetivo, g.v, tEfetivo), 0);
    return montarResultadoPlano({
      grupos,
      maxApostas,
      universoDisponivel: U,
      fixosCount: f,
      k,
      t,
      m,
      pFixos,
      pCondicional: pCond,
      aditiva: true,
      threshold: tEfetivo,
      mEfetivo,
    });
  }

  // Caso não aditivo: enumera multisetas viáveis (poucas centenas/milhares)
  // e calcula a união exata por convolução.
  let melhor: { p: number; custo: number; universo: number; ids: number[] } = {
    p: -1,
    custo: 0,
    universo: 0,
    ids: [],
  };
  const escolhidos: number[] = [];
  const vs: number[] = [];
  const rec = (inicio: number, custo: number, universoUsado: number): void => {
    if (escolhidos.length > 0) {
      const pCond = probabilidadeUniaoGrupos(vs, NFree, mEfetivo, tEfetivo);
      const p = pFixos * pCond;
      if (
        p > melhor.p + 1e-15
        || (Math.abs(p - melhor.p) <= 1e-15 && (
          custo < melhor.custo || (custo === melhor.custo && universoUsado > melhor.universo)
        ))
      ) {
        melhor = { p, custo, universo: universoUsado, ids: [...escolhidos] };
      }
    }
    for (let i = inicio; i < catalogo.length; i++) {
      const it = catalogo[i];
      if (custo + it.custo > B || universoUsado + it.v > Uint) continue;
      escolhidos.push(i);
      vs.push(it.v);
      rec(i, custo + it.custo, universoUsado + it.v);
      vs.pop();
      escolhidos.pop();
    }
  };
  rec(0, 0, 0);
  if (melhor.p < 0) throw new Error('Nenhuma partição viável encontrada com esse orçamento.');
  ids = melhor.ids.sort((a, c) => catalogo[c].v - catalogo[a].v);
  const grupos = ids.map(i => {
    const it = catalogo[i];
    return {
      v: it.v,
      apostas: it.custo,
      probabilidade: pFixos * probabilidadeGrupo(NFree, mEfetivo, it.v, tEfetivo),
      limiteInferior: it.limiteInferior,
      fonte: it.fonte,
    };
  });
  const pCond = probabilidadeUniaoGrupos(grupos.map(g => g.v), NFree, mEfetivo, tEfetivo);
  return montarResultadoPlano({
    grupos,
    maxApostas,
    universoDisponivel: U,
    fixosCount: f,
    k,
    t,
    m,
    pFixos,
    pCondicional: pCond,
    aditiva: false,
    threshold: tEfetivo,
    mEfetivo,
  });
}

/** Planeja e materializa as apostas reais, mapeando cada covering para seu grupo. */
export function gerarGarantiaParticionada(opts: GarantiaParticionadaOptions): {
  plano: PlanoGarantiaParticionada;
  grupos: GrupoGarantia[];
  apostas: number[][];
  tempoMs: number;
} {
  const inicio = Date.now();
  const { loteria, k, t, dezenasSorteadas, totalNumeros, maxApostas, universo } = opts;
  const universoSet = new Set(universo);
  const fixos = [...new Set(opts.fixos ?? [])].filter(n => Number.isInteger(n)).sort((a, b) => a - b);
  for (const n of fixos) {
    if (!universoSet.has(n)) throw new Error(`Dezena fixa ${n} não pertence ao universo da loteria.`);
  }
  const fixosSet = new Set(fixos);
  const excluidosSet = new Set([
    ...(opts.excluidos ?? []).filter(n => !fixosSet.has(n)),
  ]);
  const disponiveis = [...universoSet]
    .filter(n => !fixosSet.has(n) && !excluidosSet.has(n))
    .sort((a, b) => a - b);

  const plano = planejarGarantiaParticionada({
    loteria,
    k,
    t,
    dezenasSorteadas,
    totalNumeros,
    maxApostas,
    universoDisponivel: disponiveis.length,
    fixos,
  });

  const f = fixos.length;
  const kEfetivo = k - f;
  const tEfetivo = t - f;
  const grupos: GrupoGarantia[] = [];
  const apostas: number[][] = [];
  let cursor = 0;

  for (const g of plano.grupos) {
    const dezenas = g.v > 0 ? disponiveis.slice(cursor, cursor + g.v) : [];
    cursor += g.v;
    if (dezenas.length !== g.v) throw new Error('Dezenas disponíveis insuficientes para o grupo planejado.');
    let blocosLivres: number[][];
    if (tEfetivo <= 0 || g.fonte === 'fixos já garantem t acertos') {
      blocosLivres = g.v > 0 ? [Array.from({ length: g.v }, (_, i) => i + 1)] : [[]];
    } else if (tEfetivo === 1) {
      blocosLivres = construirCoverT1(g.v, kEfetivo);
    } else {
      const cover = buscarCover(loteria, g.v, kEfetivo, tEfetivo);
      if (!cover || cover.blocos.length !== g.apostas) {
        throw new Error(`Covering C(${g.v},${kEfetivo},${tEfetivo}) do registro não encontrado ou com tamanho divergente.`);
      }
      blocosLivres = cover.blocos;
    }
    const blocosFinais = blocosLivres.map(b =>
      [...fixos, ...b.map(p => dezenas[p - 1])].filter(n => n !== undefined).sort((x, y) => x - y),
    );
    for (const b of blocosFinais) {
      if (b.length !== k || new Set(b).size !== k) {
        throw new Error(`Bloco inválido gerado no grupo C(${g.v},${kEfetivo},${tEfetivo}).`);
      }
    }
    grupos.push({
      ...g,
      probabilidadePct: g.probabilidade * 100,
      dezenas,
      blocos: blocosFinais,
    });
    apostas.push(...blocosFinais);
  }
  return { plano, grupos, apostas, tempoMs: Date.now() - inicio };
}
