/**
 * Valor esperado / acumulado do próximo concurso.
 *
 * O documento RESULTADOS_3_MODALIDADES mostra que escolher concursos com
 * prêmio acumulado reduz a perda esperada (na Mega, ~51% vs ~69%), embora a
 * chance de acerto seja a mesma. Aqui calculamos uma aproximação conservadora
 * considerando APENAS o prêmio máximo estimado (as faixas menores não são
 * modeladas por falta de dados de rateio no banco local).
 */

export interface ParametrosValorEsperado {
  totalNumeros: number;
  numerosPorJogo: number;
  valorPremioEstimado: number;
  custoAposta: number;
}

export interface ResultadoValorEsperado {
  probabilidadeMaxima: number;
  valorEsperadoPremioMaximo: number;
  retornoPorReal: number;
  perdaEsperadaPct: number;
  custoAposta: number;
  valorPremioEstimado: number;
  observacao: string;
}

export function combinacoes(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let kk = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= kk; i++) {
    res = (res * (n - kk + i)) / i;
  }
  return Math.round(res);
}

/** P(acertar todos os m sorteados) numa aposta simples de m dezenas. */
export function probabilidadeAcertoMaximo(totalNumeros: number, numerosPorJogo: number): number {
  const total = combinacoes(totalNumeros, numerosPorJogo);
  return total > 0 ? 1 / total : 0;
}

export function calcularValorEsperado(p: ParametrosValorEsperado): ResultadoValorEsperado {
  const prob = probabilidadeAcertoMaximo(p.totalNumeros, p.numerosPorJogo);
  const valorEsperado = prob * Math.max(0, p.valorPremioEstimado);
  const retornoPorReal = p.custoAposta > 0 ? valorEsperado / p.custoAposta : 0;
  const perdaEsperadaPct = Math.max(0, 1 - retornoPorReal);
  return {
    probabilidadeMaxima: prob,
    valorEsperadoPremioMaximo: valorEsperado,
    retornoPorReal,
    perdaEsperadaPct,
    custoAposta: p.custoAposta,
    valorPremioEstimado: p.valorPremioEstimado,
    observacao:
      'Aproximação conservadora: considera só o prêmio máximo estimado; ' +
      'as faixas menores (que devolvem parte do valor) não estão incluídas.',
  };
}

export interface MetaConcursoCaixa {
  premioEstimadoProximo: number | null;
  acumuladoProximo: number | null;
  concursoAtual: number | null;
  dataProximo: string | null;
}

/** Extrai os campos de prêmio do próximo concurso do JSON da API da Caixa. */
export function extrairMetaCaixa(json: Record<string, unknown>): MetaConcursoCaixa {
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const premio = num(json.valorEstimadoProximoConcurso);
  const acumulado = num(json.valorAcumuladoProximoConcurso) ?? num(json.acumuladoProximoConcurso);
  const concurso = num(json.numero) ?? num(json.numeroConcursoNext);
  return {
    premioEstimadoProximo: premio,
    acumuladoProximo: acumulado,
    concursoAtual: num(json.numero) ?? null,
    dataProximo: typeof json.dataProximoConcurso === 'string'
      ? json.dataProximoConcurso
      : (typeof json.dataApuracao === 'string' ? json.dataApuracao : null),
  };
}
