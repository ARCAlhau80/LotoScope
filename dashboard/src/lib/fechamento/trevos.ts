/**
 * Camada de trevos da +Milionária.
 *
 * Uma aposta da +Milionária é (k dezenas de 1..50) + 2 trevos de 1..6, e o
 * sorteio é (6 dezenas + 2 trevos). O fechamento de dezenas garante t acertos
 * nas dezenas; para garantir também s trevos no MESMO bilhete, o design de
 * dezenas é multiplicado (produto cartesiano) por um covering de trevos
 * C(total, porAposta, s):
 *
 *   s = 0 → 1 par  : sem garantia de trevos (fator 1×)
 *   s = 1 → 3 pares: {1,2},{3,4},{5,6}; todo par sorteado toca >= 1 (fator 3×)
 *   s = 2 → 15 pares: todos os C(6,2) pares; acerta os 2 trevos (fator 15×)
 *
 * O produto é somável porque as duas dimensões são independentes: para
 * qualquer sorteio existe um bloco de dezenas com >= t acertos e um par de
 * trevos com >= s acertos, e o produto contém o bilhete que combina os dois.
 */

export interface CoberturaTrevosResult {
  /** Menor, entre todos os sorteios possíveis de trevos, do maior acerto de trevo. */
  piso: number;
  alvos: number;
  cobertos: number;
  coberta: boolean;
  garantiaPercentual: number;
}

export interface TrevosInfo {
  totalTrevos: number;
  porAposta: number;
  alvo: number;
  /** Quantidade de blocos de trevos no covering (fator multiplicador). */
  blocos: number;
  /** Sinônimo explícito de `blocos`: cada bloco de dezenas vira `fator` apostas. */
  fator: number;
  piso: number;
  coberto: boolean;
  garantiaPercentual: number;
  alvos: number;
  cobertos: number;
  fonte: string;
}

/** Todos os r-subsets de 1..n em ordem lexicográfica. */
function combinacoesDe(n: number, r: number): number[][] {
  const out: number[][] = [];
  const atual: number[] = [];
  const rec = (inicio: number, resto: number): void => {
    if (resto === 0) {
      out.push([...atual]);
      return;
    }
    for (let i = inicio; i <= n - resto + 1; i++) {
      atual.push(i);
      rec(i + 1, resto - 1);
      atual.pop();
    }
  };
  rec(1, r);
  return out;
}

/**
 * Covering mínimo de trevos da +Milionária: blocos de `porAposta` trevos
 * (default 2 de 6) que garantem pelo menos `alvo` trevos acertados em todo
 * sorteio de `porAposta` trevos.
 *
 * Para 6 trevos / aposta de 2:
 *  - alvo 0: 1 bloco qualquer (sem garantia);
 *  - alvo 1: 3 pares disjuntos (ótimo: ⌈6/2⌉);
 *  - alvo 2: todos os C(6,2) = 15 pares (único jeito de conter o par sorteado).
 */
export function blocosTrevos(total: number, porAposta: number, alvo: number): number[][] {
  if (!Number.isInteger(total) || total < 1) throw new Error(`Total de trevos inválido: ${total}`);
  if (!Number.isInteger(porAposta) || porAposta < 1 || porAposta > total) {
    throw new Error(`Trevos por aposta inválido: ${porAposta} (total ${total})`);
  }
  if (!Number.isInteger(alvo) || alvo < 0) throw new Error(`Alvo de trevos inválido: ${alvo}`);
  if (alvo > porAposta) {
    throw new Error(`Alvo de trevos ${alvo} maior que os ${porAposta} trevos da aposta.`);
  }
  if (alvo === 0) {
    return [Array.from({ length: porAposta }, (_, i) => i + 1)];
  }
  if (total === 6 && porAposta === 2) {
    if (alvo === 1) return [[1, 2], [3, 4], [5, 6]];
    return combinacoesDe(6, 2); // alvo === 2
  }
  if (alvo === porAposta) return combinacoesDe(total, porAposta);
  if (alvo === 1) {
    // Partição em grupos de `porAposta` cobrindo todos os trevos: todo trevo
    // sorteado cai em algum bloco (garante >= 1 acerto).
    const blocos: number[][] = [];
    for (let i = 1; i <= total; i += porAposta) {
      const bloco: number[] = [];
      for (let j = 0; j < porAposta; j++) bloco.push(((i - 1 + j) % total) + 1);
      blocos.push(bloco.sort((a, b) => a - b));
    }
    return blocos;
  }
  // Caso genérico (não usado hoje): aproximação por todos os blocos possíveis.
  // Garante o alvo, embora não seja mínimo — verificação exaustiva confirma.
  return combinacoesDe(total, porAposta);
}

/**
 * Verificação EXAUSTIVA da garantia de trevos: percorre todos os
 * C(total, porAposta) sorteios possíveis de trevos e mede o pior caso do
 * maior acerto entre as apostas.
 */
export function verificarCoberturaTrevos(
  trevosPorAposta: number[][],
  total: number = 6,
  porAposta: number = 2,
  alvo: number = 1,
): CoberturaTrevosResult {
  const sorteios = combinacoesDe(total, porAposta);
  const alvos = sorteios.length;
  if (alvos === 0) {
    return { piso: 0, alvos: 0, cobertos: 0, coberta: false, garantiaPercentual: 0 };
  }
  const validos = trevosPorAposta.filter(t =>
    Array.isArray(t)
    && t.length === porAposta
    && new Set(t).size === porAposta
    && t.every(n => Number.isInteger(n) && n >= 1 && n <= total),
  );
  if (validos.length === 0) {
    return { piso: 0, alvos, cobertos: 0, coberta: false, garantiaPercentual: 0 };
  }
  let piso = Number.POSITIVE_INFINITY;
  let cobertos = 0;
  for (const sorteio of sorteios) {
    const draw = new Set(sorteio);
    let melhor = 0;
    for (const aposta of validos) {
      let hits = 0;
      for (const t of aposta) if (draw.has(t)) hits++;
      if (hits > melhor) {
        melhor = hits;
        if (melhor === porAposta) break;
      }
    }
    if (melhor < piso) piso = melhor;
    if (melhor >= alvo) cobertos++;
  }
  const garantia = (cobertos / alvos) * 100;
  return {
    piso: Number.isFinite(piso) ? piso : 0,
    alvos,
    cobertos,
    coberta: cobertos === alvos,
    garantiaPercentual: Math.round(garantia * 10000) / 10000,
  };
}

/**
 * Produto cartesiano dezenas × trevos: para cada bloco de dezenas cria uma
 * aposta para cada bloco de trevos. A saída mantém as duas listas alinhadas
 * (`apostas[i]` usa `trevos[i]`) e determinística: dezena externa, trevo interno.
 */
export function expandirComTrevos(
  blocosDezenas: number[][],
  blocosDeTrevos: number[][],
): { apostas: number[][]; trevos: number[][] } {
  const apostas: number[][] = [];
  const trevos: number[][] = [];
  for (const dezenas of blocosDezenas) {
    for (const trevo of blocosDeTrevos) {
      apostas.push([...dezenas]);
      trevos.push([...trevo]);
    }
  }
  return { apostas, trevos };
}

/** Resumo da garantia de trevos para a resposta da API/UI. */
export function montarTrevosInfo(args: {
  totalTrevos: number;
  porAposta: number;
  alvo: number;
  blocos: number;
  trevos: number[][];
}): TrevosInfo {
  const { totalTrevos, porAposta, alvo, blocos, trevos } = args;
  const ver = verificarCoberturaTrevos(trevos, totalTrevos, porAposta, alvo);
  return {
    totalTrevos,
    porAposta,
    alvo,
    blocos,
    fator: blocos,
    piso: ver.piso,
    coberto: ver.coberta,
    garantiaPercentual: ver.garantiaPercentual,
    alvos: ver.alvos,
    cobertos: ver.cobertos,
    fonte: `produto C(${totalTrevos},${porAposta},${alvo}) · ${blocos} par(es) de trevos`,
  };
}
