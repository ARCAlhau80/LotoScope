/**
 * Normalização e classificação de um pedido de fechamento na tupla canônica
 * (v′, k′, m′, t′) com suporte a fixos e excluídos.
 *
 * Base canônica: um design depende apenas de (v′, k′, m′, t′), não de cada
 * combinação de fixos/excluídos. Dois pedidos que produzem a mesma tupla
 * reusam o mesmo design (remapeando pontos 1..v′ para as dezenas reais).
 *
 * Regimes (ordem de teste, D1 do RESPOSTA-FABLE-motor-covering.md):
 *  R0 impossivel      : t′ > min(k′,m′) ou k′ > v′ ou m′ > v′
 *  R1 fixos_bastam    : t′ <= 0                          → 1 aposta (fixos dão t)
 *  R2 trivial         : t′ <= k′ + m′ − v′               → 1 aposta (pigeonhole)
 *  R3 turan           : t′ == m′                         → cobertura completa
 *  R4 cover           : t′ == k′ (e k′ <= m′)            → C(v′,k′,t′)
 *  R5 lotto_direto    : k′ <= v′/2 ou alvos <= 4e6       → L(v′,k′,m′,t′) direto
 *  R6 lotto_dual      : k′ > v′/2                        → L via complementos
 *  R7 offline_only    : v′ > 30                          → só registro
 */

import { limiteInferiorCobertura, limiteInferiorLottoDesign, nCombinacoes } from '../fechamento-combinatorio';

export interface TuplaCanonica {
  /** Tamanho do universo reduzido: v − |F| − |X| */
  v: number;
  /** Dezenas por aposta reduzidas: k − |F| */
  k: number;
  /** Sorteadas reduzidas: m − |F| */
  m: number;
  /** Alvo reduzido: t − |F| */
  t: number;
  /** Dezenas reais do universo reduzido (após remover fixos e excluídos) */
  universo: number[];
  /** Fixos originais */
  fixos: number[];
  /** Excluídos originais */
  excluidos: number[];
}

export type Regime =
  | 'impossivel'
  | 'fixos_bastam'
  | 'trivial'
  | 'turan'
  | 'cover'
  | 'lotto_direto'
  | 'lotto_dual'
  | 'offline_only';

/**
 * Normaliza um pedido para a tupla canônica.
 *
 * @param v total de dezenas da loteria (ex.: 25 LF, 60 MS)
 * @param m dezenas sorteadas por concurso (ex.: 15 LF, 6 MS)
 * @param universo dezenas reais do universo (default 1..v)
 * @param fixos dezenas que entram em todas as apostas
 * @param excluidos dezenas que não entram em nenhuma aposta
 * @param k dezenas por aposta
 * @param t piso de acertos desejado
 * @param garantiaCondicional quando true, considera que todos os fixos saem;
 *   nesse caso reduz m e t pelos fixos. Sem essa condição, o pior caso é o
 *   sorteio não conter nenhum fixo, então m e t não são reduzidos.
 */
export function canonizar(
  v: number,
  m: number,
  universo: number[],
  fixos: number[],
  excluidos: number[],
  k: number,
  t: number,
  garantiaCondicional = false,
): TuplaCanonica {
  const fixosSet = new Set(fixos);
  const excluidosSet = new Set(excluidos);
  const u = (universo ?? Array.from({ length: v }, (_, i) => i + 1))
    .filter(n => !fixosSet.has(n) && !excluidosSet.has(n))
    .sort((a, b) => a - b);

  const vDash = u.length;
  const kDash = k - fixos.length;
  const reducao = garantiaCondicional ? fixos.length : 0;
  const mDash = m - reducao;
  const tDash = t - reducao;

  return { v: vDash, k: kDash, m: mDash, t: tDash, universo: u, fixos, excluidos };
}

/** Classifica a tupla canônica em exatamente um regime (ordem R0..R7). */
export function classificar(tc: TuplaCanonica): Regime {
  const { v, k, m, t } = tc;

  // Parâmetros estruturais inválidos.
  if (k > v || m > v || k < 0 || m < 0) return 'impossivel';
  // R1: os próprios fixos já garantem t
  if (t <= 0) return 'fixos_bastam';
  // R0: piso maior que o sorteio ou que a aposta não pode ser garantido.
  if (t > Math.min(k, m)) return 'impossivel';
  // R2: pigeonhole — qualquer aposta garante t
  if (t <= k + m - v) return 'trivial';
  // R3: t == m  →  todo m-subconjunto deve estar dentro de um bloco (Turán)
  if (t === m) return 'turan';
  // R4: t == k  →  bloco dentro do sorteio (cover clássico)
  if (t === k && k <= m) return 'cover';
  // R7: máscaras de 30 bits no TS; Mega-Sena (v=60) só pelo registro.
  // Só entra aqui se não for cover/turan/trivial/fixos_bastam: para v > 30
  // não se constrói em tempo real, só se usa design do registro.
  if (v > 30) return 'offline_only';
  // R5/R6: lotto
  if (k <= v / 2 || nCombinacoes(v, m) <= 4_000_000) return 'lotto_direto';
  return 'lotto_dual';
}

/** Uma aposta válida para regimes fixos_bastam e trivial. */
export function apostaTrivial(tc: TuplaCanonica, seed: number): number[] {
  const { fixos, universo, k } = tc;
  // `universo` já exclui fixos e excluídos, e `k` já é o k reduzido
  // (k original - fixos.length). Basta completar as `k` posições restantes.
  const precisam = Math.max(0, k);
  // Qualquer aposta serve: escolhemos as primeiras `precisam` do universo ordenado.
  // (seed não altera a validade; é aceita para futura escolha aleatória.)
  const extras = universo.slice(0, precisam);
  return [...fixos, ...extras].sort((a, b) => a - b);
}

/**
 * Limite inferior do regime real (para a guarda de "limite prático").
 * Usa o LB do regime classificado, não sempre o de covering.
 */
export function limiteInferior(tc: TuplaCanonica, regime: Regime): number {
  const { v, k, m, t } = tc;
  if (regime === 'fixos_bastam' || regime === 'trivial') return 1;
  if (regime === 'cover') return limiteInferiorCobertura(v, k, t);
  if (regime === 'lotto_direto' || regime === 'lotto_dual') return limiteInferiorLottoDesign(v, k, m, t);
  if (regime === 'turan') return nCombinacoes(v, k); // cobertura completa: C(v′,k′)
  // offline_only (v′ > 30): não há construtor de lotto no request (máscaras de
  // 30 bits), então o fallback é o covering C(v′,k′,t′). O LB de Schönheim é
  // válido para a cobertura e impede gerar volumes economicamente inviáveis
  // (ex.: Mega-Sena t=5, +Milionária v=50). Antes devolvia 0 e desligava a trava.
  if (regime === 'offline_only') {
    if (t > 0 && t <= k && t <= v) return limiteInferiorCobertura(v, k, t);
    return 0;
  }
  return 0;
}

/**
 * Casos com t_dual = 1 (seção 4.8): o dual é L(v, k_d, m_d, 1) com
 * k_d = v − k e m_d = v − m. O mínimo é exato:
 *   r = floor(m / (v − k)) + 1
 * Devolve null quando não se aplica (t_dual !== 1).
 */
export function blocosDualT1(v: number, k: number, m: number, t: number): number | null {
  const base = k + m - v;
  if (t - base !== 1) return null;
  const kd = v - k;
  if (kd <= 0) return null;
  return Math.floor(m / kd) + 1;
}

/**
 * Constrói o design ótimo de blocos de tamanho k quando t_dual = 1 (sem busca).
 * Cada aposta B_i = universo \ A_i, com A_i janelas cíclicas disjuntas de
 * tamanho v − k que ladrilham o ciclo.
 */
export function designDualT1(v: number, k: number, m: number): number[][] {
  const kd = v - k;
  const r = Math.floor(m / kd) + 1;
  const blocos: number[][] = [];
  for (let i = 0; i < r; i++) {
    const a = new Set<number>();
    for (let j = 0; j < kd; j++) a.add((i * kd + j) % v);
    const b: number[] = [];
    for (let p = 0; p < v; p++) if (!a.has(p)) b.push(p + 1);
    blocos.push(b);
  }
  return blocos;
}
