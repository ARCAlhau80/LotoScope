import { NextRequest, NextResponse } from 'next/server';
import {
  gerarFechamentoComRestricoes,
  gerarFechamentoComWheel,
  buscarWheel,
  buscaLocalSimulatedAnnealing,
  verificarCobertura,
  relatorioCusto,
  cacheObter,
  cacheSalvar,
  gerarChaveCache,
  nCombinacoes,
  removerApostasRedundantes,
  apostaSatisfazRepetidas,
  limiteInferiorCobertura,
  backtestFechamento,
  mapearCoverConhecido,
  maxApostasIlimitado,
  permutarCoverParaFiltros,
  completarCobertura,
  apostaSatisfazCategorias,
  apostaSatisfazFiltrosExtras,
  parseFiltrosExtras,
  normalizarFiltrosExtras,
  construirLottoDesign,
  construirLottoDesignComplemento,
  verificarLottoDesign,
  limiteInferiorLottoDesign,
  LIMITE_ALVOS_LOTTO_COMPLEMENTO,
  ordenarApostas,
  ordenarApostasComTrevos,
  type OrdenacaoApostas,
  gerarApostasCandidatas,
  custoPorAposta,
  LIMITE_POOL_CANDIDATOS_ILIMITADO,
  LIMITE_POOL_CANDIDATOS_MAX,
  type FiltrosExtras,
  type BacktestFechamentoResult,
} from '@/lib/fechamento-combinatorio';
import { getFechamentoConfig, normalizarKt, LIMITE_COBERTURA_COMPLETA, temFechamento, loteriasComFechamento } from '@/lib/fechamento/config';
import { buscarCover } from '@/lib/fechamento/covers';
import { buscarLottoDesign, mapearLottoDesign } from '@/lib/fechamento/lotto';
import {
  blocosTrevos,
  expandirComTrevos,
  montarTrevosInfo,
  type TrevosInfo,
} from '@/lib/fechamento/trevos';
import {
  otimizarAntiRedundancia,
  type MetricasRedundancia,
} from '@/lib/fechamento/redundancia';
import { canonizar, classificar, type Regime, type TuplaCanonica, apostaTrivial, limiteInferior, blocosDualT1, designDualT1 } from '@/lib/fechamento/canonico';
import { coletarCandidatos, escolher, type Candidato } from '@/lib/fechamento/selecao';
import { aplicarFiltrosSequencial, type EtapaFiltro } from '@/lib/fechamento/filtros-pos-design';
import { probabilidadeGarantia } from '@/lib/fechamento/fronteira';
import { calcularEspalhamento } from '@/lib/fechamento/espalhamento';
import { calcularDistribuicaoAcertos } from '@/lib/distribuicao-acertos';
import { carregarResultados } from '@/lib/database';
import { resolverFechamentoSolver, type CpSatFechamentoResult, type SolverFechamento } from '@/lib/cp-sat';
import { atualizarProgresso, finalizarProgresso, iniciarProgresso, type FechamentoProgresso } from '@/lib/fechamento/progresso';
import { otimizarCoveringWLS } from '@/lib/fechamento/busca-local-wls';

export const runtime = 'nodejs';
// Sem maxDuration: no dev local a requisição roda até terminar.

/**
 * Teto de sorteios possíveis que o lotto design enumera no request.
 * Acima disso a geração/verificação fica cara demais para uma chamada de API.
 */
const LIMITE_ALVOS_LOTTO = 800_000;

/** Teto de alvos por cenário na validação multicenário (proteção de tempo). */
const LIMITE_MULTICENARIO = 500_000;

/**
 * Teto de sorteios que o piso condicional enumera. Acima disso a UI mostra só o
 * alvo nominal (a enumeração aloca um Int32Array de C(n,m) posições).
 */
const LIMITE_PISO_CONDICIONAL = 1_000_000;

/** Acima disso o fechamento deixa de ser interativo (e o pool não fecha 100%). */
const LIMITE_APOSTAS_PRATICO = 50_000;
/** Custo máximo estimado (apostas × t-subconjuntos) para verificar em tempo real. */
const LIMITE_VERIFICACAO_PRATICA = 200_000_000;

// Fechamento: suporta garantia condicional aos fixos, cover conhecido
// permutado para filtros de categoria e reparo de cobertura pós-filtros.

function parseNumero(valor: unknown, padrao: number): number {
  if (valor === null || valor === undefined || valor === "") return padrao;
  const n = typeof valor === "number" ? valor : parseInt(String(valor), 10);
  return Number.isNaN(n) ? padrao : n;
}

function parseBoolean(valor: unknown, padrao: boolean): boolean {
  if (valor === null || valor === undefined) return padrao;
  if (typeof valor === "boolean") return valor;
  if (typeof valor === "number") return valor !== 0;
  const s = String(valor).toLowerCase();
  return s === "true" || s === "1";
}

function parseOrdenacaoApostas(valor: unknown): OrdenacaoApostas {
  const s = String(valor ?? '').toLowerCase();
  return s === 'soma' || s === 'menor' || s === 'maior' || s === 'sobreposicao'
    || s === 'lexicografica' || s === 'aleatoria'
    ? s
    : 'geracao';
}

function parseNumerosArray(valor: string | null): number[] {
  if (!valor) return [];
  return valor
    .split(",")
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => !Number.isNaN(n) && n > 0);
}

function parseUniverso(valor: string | null): number[] | undefined {
  if (!valor) return undefined;
  return parseNumerosArray(valor);
}

function parseFiltrosCategorias(valor: any): { numeros: number[]; min: number; max: number }[] {
  if (!valor) return [];
  try {
    const arr = Array.isArray(valor) ? valor : JSON.parse(valor);
    return arr
      .filter((f: any) => f && Array.isArray(f.numeros) && Number.isInteger(f.min) && Number.isInteger(f.max))
      .map((f: any) => ({
        numeros: f.numeros.filter((n: number) => Number.isInteger(n) && n > 0),
        min: f.min,
        max: f.max,
      }));
  } catch {
    return [];
  }
}

function montarOpcoesDoQuery(searchParams: URLSearchParams) {
  const universo = parseUniverso(searchParams.get("universo"));
  const fixos = parseNumerosArray(searchParams.get("fixos"));
  const excluidos = parseNumerosArray(searchParams.get("excluidos"));
  const k = parseNumero(searchParams.get("k"), 15);
  const t = parseNumero(searchParams.get("t"), 11);
  const maxApostas = parseNumero(searchParams.get("maxApostas"), 200);
  const seed = parseNumero(searchParams.get("seed"), 7);
  const otimizado = parseBoolean(searchParams.get("otimizado"), true);
  const candidatosPool = parseNumero(searchParams.get("candidatosPool"), 400);
  const amostraPorPasso = parseNumero(searchParams.get("amostraPorPasso"), t <= 3 ? 2000 : t === 4 ? 500 : t <= 8 ? 60 : 25);
  const maxIteracoes = parseNumero(searchParams.get("maxIteracoes"), 40);
  const buscaSeed = parseNumero(searchParams.get("buscaSeed"), seed + 1);
  const usarWheel = parseBoolean(searchParams.get("usarWheel"), true);
  const usarSimulatedAnnealing = parseBoolean(searchParams.get("usarSimulatedAnnealing"), false);
  const usarCache = parseBoolean(searchParams.get("usarCache"), true);
  return { universo, fixos, excluidos, k, t, maxApostas, seed, otimizado, candidatosPool, amostraPorPasso, maxIteracoes, buscaSeed, usarWheel, usarSimulatedAnnealing, usarCache };
}

function montarResposta(opts: any, apostas: number[][], cobertura: any, custo: any, modo: string, wheelUsado: boolean) {
  const universoEfetivo = opts.universo ?? Array.from({ length: 25 }, (_, i) => i + 1);
  return {
    sucesso: true,
    universo: universoEfetivo,
    fixos: opts.fixos,
    excluidos: opts.excluidos,
    k: opts.k,
    t: opts.t,
    modo,
    wheelUsado,
    totalApostas: apostas.length,
    apostas,
    cobertura,
    custo,
    espalhamento: calcularEspalhamento(apostas, universoEfetivo.length, Math.min(...universoEfetivo)),
  };
}

interface FiltroRepetidas {
  numeros: number[];
  min: number;
  max: number;
}

function parseFiltroRepetidas(valor: any, maxPermitido: number = 15): FiltroRepetidas | null {
  if (!valor || !Array.isArray(valor.numeros) || valor.numeros.length === 0) return null;
  const numeros = valor.numeros
    .map((n: any) => parseInt(String(n), 10))
    .filter((n: number) => Number.isInteger(n) && n > 0);
  if (!numeros.length) return null;
  const min = parseNumero(valor.min, 0);
  const max = parseNumero(valor.max, maxPermitido);
  return {
    numeros,
    min: Math.max(0, Math.min(min, max)),
    max: Math.min(maxPermitido, Math.max(min, max)),
  };
}

function aplicarFiltroRepetidas(apostas: number[][], filtro: FiltroRepetidas | null): number[][] {
  if (!filtro) return apostas;
  return apostas.filter(a => apostaSatisfazRepetidas(a, filtro.numeros, filtro.min, filtro.max));
}

/** Sobreposição média entre pares de apostas (menor = mais diversificado). */
function sobreposicaoMediaApostas(apostas: number[][]): number {
  const n = apostas.length;
  if (n < 2) return 0;
  // Para volumes muito grandes, amostra para manter o custo baixo.
  const amostra = n > 300 ? apostas.slice(0, 300) : apostas;
  const m = amostra.length;
  let soma = 0;
  let pares = 0;
  for (let i = 0; i < m; i++) {
    const set = new Set(amostra[i]);
    for (let j = i + 1; j < m; j++) {
      let inter = 0;
      for (const x of amostra[j]) if (set.has(x)) inter++;
      soma += inter;
      pares++;
    }
  }
  return pares > 0 ? soma / pares : 0;
}

function calcularCoberturaRestante(
  apostas: number[][],
  universo: number[],
  fixos: number[],
  excluidos: number[],
  k: number,
  t: number,
) {
  const universoRestante = universo.filter(n => !fixos.includes(n) && !excluidos.includes(n));
  const kRestante = k - fixos.length;
  if (kRestante < t || universoRestante.length < t) return null;
  const apostasLivres = apostas.map(a => a.filter(n => !fixos.includes(n) && !excluidos.includes(n)));
  return verificarCobertura(apostasLivres, universoRestante, kRestante, t);
}

/**
 * Piso condicional aos excluídos: mínimo de acertos que o fechamento garante
 * QUANDO a condição vale — todos os excluídos ficam de fora e, se houver fixos,
 * todos eles saem. Nesse cenário as `dezenasSorteadas - fixos` dezenas restantes
 * vêm do universo não excluído, então o pior caso real pode ser maior que o alvo
 * nominal t. Ex.: Lotofácil com 10 exclusões deixa 15 dezenas; a única aposta
 * possível acerta as 15, não 11.
 *
 * Enumera C(n, m) sorteios de forma exaustiva. Acima de LIMITE_PISO_CONDICIONAL
 * (ou quando n > 30, limite das máscaras de 32 bits) devolve null e a UI mostra
 * apenas o alvo nominal.
 */
function calcularPisoCondicional(
  apostas: number[][],
  universo: number[],
  fixos: number[],
  excluidos: number[],
  k: number,
  dezenasSorteadas: number,
): { piso: number; pisoTotal: number; alvos: number; universoEfetivo: number; m: number; completo: boolean } | null {
  const fixosSet = new Set(fixos);
  const excluidosSet = new Set(excluidos);
  const universoRestante = [...new Set(universo)]
    .filter(n => !fixosSet.has(n) && !excluidosSet.has(n))
    .sort((a, b) => a - b);
  const n = universoRestante.length;
  const kRestante = k - fixos.length;
  const m = dezenasSorteadas - fixos.length;

  // A condição "todos os excluídos ausentes" só é possível se sobrarem dezenas
  // suficientes fora dos excluídos para completar o sorteio.
  if (m < 0 || kRestante < 0 || m > n || n > 30) return null;
  if (m === 0) {
    return { piso: 0, pisoTotal: fixos.length, alvos: 1, universoEfetivo: n, m, completo: true };
  }

  const totalAlvos = nCombinacoes(n, m);
  if (totalAlvos > LIMITE_PISO_CONDICIONAL) return null;

  const livres = apostas
    .map(a => a.filter(x => !fixosSet.has(x) && !excluidosSet.has(x)))
    .filter(a => a.length === kRestante);
  if (!livres.length) return null;

  const { piso, alvos, completo } = verificarLottoDesign(livres, universoRestante, kRestante, m, 0);
  return { piso, pisoTotal: fixos.length + piso, alvos, universoEfetivo: n, m, completo };
}

interface GarantiaMulticenario {
  fixosSorteados: number;
  garantia: number | null;
  piso: number | null;
  alvos: number;
  verificado: boolean;
}

/**
 * Valida, sem alterar a geração, a garantia de cada cenário:
 * X fixos sorteados -> alvo; X-1 -> alvo-1; etc.
 *
 * Para cada quantidade f de fixos sorteados, o sorteio tem (dezenasSorteadas-f)
 * dezenas livres. A garantia total é f + piso, onde piso é a menor interseção
 * entre as apostas livres e qualquer subconjunto de tamanho m do universo livre.
 */
function calcularGarantiasMulticenario(args: {
  apostas: number[][];
  universo: number[];
  fixos: number[];
  excluidos: number[];
  k: number;
  dezenasSorteadas: number;
}): GarantiaMulticenario[] | null {
  const { apostas, universo, fixos, excluidos, k, dezenasSorteadas } = args;
  if (fixos.length === 0) return null;

  const fixosSet = new Set(fixos);
  const excluidosSet = new Set(excluidos);
  const universoRestante = universo.filter(n => !fixosSet.has(n) && !excluidosSet.has(n));
  if (universoRestante.length > 30) return null; // máscaras de 30 bits

  const kRestante = k - fixos.length;
  if (kRestante <= 0) return null;

  const livres = apostas
    .map(a => a.filter(n => !fixosSet.has(n) && !excluidosSet.has(n)))
    .filter(a => a.length === kRestante);
  if (livres.length === 0) return null;

  const linhas: GarantiaMulticenario[] = [];
  for (let f = fixos.length; f >= 0; f--) {
    const m = dezenasSorteadas - f;
    if (m < 0 || m > universoRestante.length) continue;
    if (m === 0) {
      linhas.push({ fixosSorteados: f, garantia: f, piso: 0, alvos: 1, verificado: true });
      continue;
    }
    const alvos = nCombinacoes(universoRestante.length, m);
    if (alvos > LIMITE_MULTICENARIO) {
      linhas.push({ fixosSorteados: f, garantia: null, piso: null, alvos, verificado: false });
      continue;
    }
    const { piso } = verificarLottoDesign(livres, universoRestante, kRestante, m, 0);
    linhas.push({
      fixosSorteados: f,
      garantia: Math.min(dezenasSorteadas, f + piso),
      piso,
      alvos,
      verificado: true,
    });
  }
  return linhas;
}

function calcularLimiteInferior(
  loteria: string,
  universo: number[],
  fixos: number[],
  excluidos: number[],
  k: number,
  t: number,
): number {
  const universoRestante = universo.filter(n => !fixos.includes(n) && !excluidos.includes(n));
  const kRestante = k - fixos.length;
  if (kRestante <= 0 || universoRestante.length < kRestante) return 0;
  const conhecido = buscarCover(loteria, universoRestante.length, kRestante, t);
  if (conhecido) return conhecido.limiteInferior;
  return limiteInferiorCobertura(universoRestante.length, kRestante, t);
}

function montarRespostaFinal(args: {
  loteria: string;
  universo: number[];
  fixos: number[];
  excluidos: number[];
  filtrosCategorias: any[];
  k: number;
  t: number;
  /** Quantas dezenas saem por sorteio (15 na Lotofácil, 6 na Mega-Sena). */
  dezenasSorteadas: number;
  /** Quando true, a garantia vale apenas se todos os fixos forem sorteados. */
  garantiaCondicional?: boolean;
  /** t reduzido usado na geração (t - fixos.length quando condicional). */
  tEfetivo?: number;
  /** Ordem de apresentação/exportação das apostas (não altera cobertura). */
  ordenacaoApostas?: OrdenacaoApostas;
  /** Valida a garantia para X, X-1, X-2... fixos sorteados (não altera a geração). */
  multicenario?: boolean;
  modo: string;
  wheelUsado: boolean;
  apostas: number[][];
  cobertura: any;
  coberturaRestante: any;
  limiteInferior: number;
  custo: any;
  seedUsado: number;
  seeds: number;
  filtroRepetidas: FiltroRepetidas | null;
  removidasRepetidas: number;
  /** Diagnóstico dos filtros aplicados pós-design (nome + apostas removidas). */
  filtrosAplicados?: { nome: string; removidas: number; restantes: number }[];
  aviso?: string;
  backtest?: BacktestFechamentoResult | null;
  tempoGeracaoMs?: number;
  cpSat?: (CpSatFechamentoResult & { usado: boolean }) | null;
  coverConhecido?: { v: number; k: number; t: number; blocos: number; fonte: string; limiteInferior?: number; verificado?: boolean } | null;
  lottoDesign?: {
    v: number; k: number; m: number; t: number; blocos: number;
    piso: number; pisoTotal: number; alvos: number; limiteInferior: number;
    fonte: string; verificado: boolean; tempoMs: number;
  } | null;
  lottoIgnorado?: { motivo: string } | null;
  /** Piso condicional já calculado (evita recalcular no caminho principal). */
  pisoCondicional?: {
    piso: number; pisoTotal: number; alvos: number; universoEfetivo: number; m: number; completo: boolean;
  } | null;
  otimizacao?: {
    criterio: string;
    seedsTestadas: number;
    seedEscolhida: number;
    totalApostas: number;
    cobertura: number;
    sobreposicaoMedia: number | null;
    lucroTreino: number | null;
    lucroHoldout: number | null;
    holdoutConcursos: number;
    candidatos: {
      seed: number;
      totalApostas: number;
      cobertura: number;
      sobreposicaoMedia: number | null;
      lucroTreino: number | null;
      lucroHoldout: number | null;
    }[];
  } | null;
  /** Regime de decisão aplicado (R0..R7). */
  regime?: Regime;
  /** Métrica de garantia por família (cover / lotto / trivial / completa). */
  garantia?: {
    tipo: 'cover' | 'lotto' | 'trivial' | 'completa' | 'condicional';
    ok: boolean;
    piso: number;
    alvos: number;
    falhas: number;
    /** Tupla canônica efetivamente usada. */
    tupla?: { v: number; k: number; m: number; t: number };
    /** Probabilidade de a condição valer (1 = garantia incondicional). */
    p?: number;
    /** true quando a condição é necessária. */
    condicional?: boolean;
    /** true quando o nº de apostas é provadamente mínimo (LB = blocos). */
    otimo?: boolean;
    /** blocos / limite inferior quando não é ótimo. */
    gap?: number | null;
    /** Garantia da camada de trevos (quando a loteria tem trevos). */
    trevos?: { alvo: number; piso: number; coberto: boolean } | null;
  };
  /** Pares de trevos alinhados com `apostas` (ex.: +Milionária). */
  trevos?: number[][] | null;
  /** Resumo/verificação da garantia de trevos. */
  trevosInfo?: TrevosInfo | null;
  /** Diagnóstico da otimização anti-redundância de jogos simples (k > base). */
  redundancia?: {
    antes: MetricasRedundancia;
    depois: MetricasRedundancia;
    movimentos: number;
    verificado: boolean;
    tempoMs: number;
  } | null;
}) {
  // Só faz sentido quando há exclusão: sem ela a garantia não é condicional.
  const pisoCondicional = args.pisoCondicional !== undefined
    ? args.pisoCondicional
    : args.excluidos.length > 0
      ? calcularPisoCondicional(
          args.apostas,
          args.universo,
          args.fixos,
          args.excluidos,
          args.k,
          args.dezenasSorteadas,
        )
      : null;
  // A ordem aleatória usa a seed da geração: mesma seed, mesma ordem. Os trevos
  // (quando existem) acompanham a mesma permutação para não trocar o bilhete.
  const ordenadas = ordenarApostasComTrevos(
    args.apostas,
    args.trevos ?? null,
    args.ordenacaoApostas ?? 'geracao',
    args.seedUsado,
  );
  const apostasOrdenadas = ordenadas.apostas;
  const distribuicaoAcertos = calcularDistribuicaoAcertos({
    apostas: args.apostas,
    universo: args.universo,
    excluidos: args.excluidos,
    fixos: args.fixos,
    k: args.k,
    m: args.dezenasSorteadas,
    condicional: args.garantiaCondicional ?? false,
  });
  return {
    sucesso: true,
    universo: args.universo,
    loteria: args.loteria,
    fixos: args.fixos,
    excluidos: args.excluidos,
    filtrosCategorias: args.filtrosCategorias,
    k: args.k,
    t: args.t,
    dezenasSorteadas: args.dezenasSorteadas,
    garantiaCondicional: args.garantiaCondicional ?? false,
    tEfetivo: args.tEfetivo ?? args.t,
    pisoCondicional,
    multicenario: args.multicenario
      ? calcularGarantiasMulticenario({
          apostas: args.apostas,
          universo: args.universo,
          fixos: args.fixos,
          excluidos: args.excluidos,
          k: args.k,
          dezenasSorteadas: args.dezenasSorteadas,
        })
      : null,
    modo: args.modo,
    wheelUsado: args.wheelUsado,
    totalApostas: apostasOrdenadas.length,
    apostas: apostasOrdenadas,
    espalhamento: calcularEspalhamento(
      args.apostas,
      args.universo.length,
      args.universo.length > 0 ? Math.min(...args.universo) : 1,
    ),
    trevos: ordenadas.trevos,
    trevosInfo: args.trevosInfo ?? null,
    redundancia: args.redundancia ?? null,
    cobertura: args.cobertura,
    coberturaRestante: args.coberturaRestante,
    limiteInferior: args.limiteInferior,
    eficiencia: args.limiteInferior > 0 ? apostasOrdenadas.length / args.limiteInferior : null,
    custo: args.custo,
    seedUsado: args.seedUsado,
    seedsTestadas: args.seeds,
    filtroRepetidas: args.filtroRepetidas
      ? { min: args.filtroRepetidas.min, max: args.filtroRepetidas.max, removidas: args.removidasRepetidas }
      : null,
    filtrosAplicados: args.filtrosAplicados ?? null,
    aviso: args.aviso ?? null,
    backtest: args.backtest ?? null,
    tempoGeracaoMs: args.tempoGeracaoMs ?? null,
    cpSat: args.cpSat ?? null,
    coverConhecido: args.coverConhecido ?? null,
    lottoDesign: args.lottoDesign ?? null,
    lottoIgnorado: args.lottoIgnorado ?? null,
    otimizacao: args.otimizacao ?? null,
    regime: args.regime ?? null,
    garantia: args.garantia ?? null,
    distribuicaoAcertos,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { universo, fixos, excluidos, k, t, maxApostas, seed, otimizado, candidatosPool, amostraPorPasso, maxIteracoes, buscaSeed, usarWheel, usarSimulatedAnnealing, usarCache } =
      montarOpcoesDoQuery(new URL(request.url).searchParams);

    const universoEfetivo = universo ?? Array.from({ length: 25 }, (_, i) => i + 1);
    const chaveCache = usarCache ? gerarChaveCache({ v: universoEfetivo.length, k, t, maxApostas, seed, otimizado, fixos, excluidos }) : null;
    if (chaveCache) {
      const cacheado = cacheObter(chaveCache);
      if (cacheado) {
        return NextResponse.json({
          sucesso: true,
          universo: universoEfetivo,
          fixos,
          excluidos,
          k,
          t,
          modo: 'cache',
          wheelUsado: false,
          totalApostas: cacheado.apostas.length,
          apostas: cacheado.apostas,
          cobertura: cacheado.cobertura,
          custo: relatorioCusto(cacheado.apostas, k),
        });
      }
    }

    let apostas: number[][] = [];
    let modo = '';
    let wheelUsado = false;

    if (usarWheel && !fixos.length && !excluidos.length) {
      const wheelResult = gerarFechamentoComWheel(universoEfetivo.length, k, t, maxApostas, seed);
      apostas = wheelResult.apostas;
      modo = wheelResult.modo;
      wheelUsado = wheelResult.wheelUsado;
    }

    if (!apostas.length) {
      const gerados = gerarFechamentoComRestricoes({
        universo: universoEfetivo,
        fixos,
        excluidos,
        filtrosCategorias: [],
        k, t, maxApostas, seed, otimizado, maxIteracoes, buscaSeed, candidatosPool, amostraPorPasso,
      });
      apostas = gerados;
      modo = otimizado ? 'guloso_amostrado + busca_local' : 'guloso_amostrado';
    }

    if (usarSimulatedAnnealing && apostas.length > 1) {
      apostas = buscaLocalSimulatedAnnealing({
        apostas, universo: universoEfetivo, k, t,
        maxIteracoes: 500,
        temperaturaInicial: 10,
        taxaResfriamento: 0.995,
        candidatosPool: 400,
        seed: seed + 1,
      });
      modo += ' + simulated_annealing';
    }

    const cobertura = verificarCobertura(apostas, universoEfetivo, k, t);
    const custo = relatorioCusto(apostas, k);

    if (chaveCache) {
      cacheSalvar(chaveCache, { parametros: { v: universoEfetivo.length, k, t, maxApostas, seed, otimizado }, apostas, cobertura, geradoEm: new Date().toISOString() });
    }

    return NextResponse.json({
      sucesso: true,
      universo: universoEfetivo,
      fixos,
      excluidos,
      k,
      t,
      modo,
      wheelUsado,
      totalApostas: apostas.length,
      apostas,
      cobertura,
      custo,
    });
  } catch (error: any) {
    return NextResponse.json({ sucesso: false, error: error?.message || "Erro desconhecido" }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const inicioRequisicao = Date.now();
  let progressoId: string | null = null;
  const marcar = async (
    dados: Partial<Pick<FechamentoProgresso, 'etapa' | 'mensagem' | 'atual' | 'total' | 'pct'>>,
    yieldMs = 10,
  ) => {
    if (!progressoId) return;
    atualizarProgresso(progressoId, dados);
    // Dá uma volta no event loop para a rota de progresso (GET) responder
    // antes de entrar em uma etapa síncrona pesada.
    await new Promise<void>(resolve => setTimeout(resolve, yieldMs));
  };
  try {
    const body = (await request.json()) as any;
    progressoId = typeof body?.progressoId === 'string' && body.progressoId ? body.progressoId : null;
    iniciarProgresso(progressoId, {
      etapa: 'Preparando',
      mensagem: 'Normalizando parâmetros do fechamento...',
      pct: 2,
    });
    await marcar({ etapa: 'Preparando', mensagem: 'Normalizando parâmetros do fechamento...', pct: 2 });
    const universo = Array.isArray(body.universo)
      ? body.universo.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0)
      : undefined;
    const fixos = Array.isArray(body.fixos)
      ? [...new Set<number>(body.fixos.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0))]
      : [];
    const excluidos = Array.isArray(body.excluidos)
      ? [...new Set<number>(body.excluidos.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0))]
      : [];
    const loteria = typeof body.loteria === 'string' && body.loteria ? body.loteria : 'lotofacil';
    // Sem configuração própria, getFechamentoConfig cairia em Lotofácil e
    // devolveria um fechamento de outro universo (v=25, m=15) sem avisar.
    if (!temFechamento(loteria)) {
      return NextResponse.json(
        {
          sucesso: false,
          error: `Fechamento não está disponível para "${loteria}". Loterias com fechamento: ${loteriasComFechamento().join(', ')}.`,
        },
        { status: 400 },
      );
    }
    const fcfg = getFechamentoConfig(loteria);
    // Camada de trevos (+Milionária): covering C(total, porAposta, s) em
    // produto com o covering de dezenas. Fator = nº de pares de trevos por
    // bloco de dezenas (s=0 → 1, s=1 → 3, s=2 → 15).
    const temTrevos = Boolean(fcfg.trevosTotal && fcfg.trevosPorAposta);
    const trevosAlvo = temTrevos
      ? Math.max(0, Math.min(
          fcfg.trevosAlvoMax ?? fcfg.trevosPorAposta!,
          parseNumero(body.trevosAlvo, fcfg.trevosAlvoPadrao ?? 0),
        ))
      : 0;
    const blocosTrevosFixo = temTrevos
      ? blocosTrevos(fcfg.trevosTotal!, fcfg.trevosPorAposta!, trevosAlvo)
      : null;
    const fatorTrevos = blocosTrevosFixo ? blocosTrevosFixo.length : 1;
    const expandirTrevos = (apostasDezenas: number[][]) => {
      if (!temTrevos || !blocosTrevosFixo) {
        return {
          apostas: apostasDezenas,
          trevos: null as number[][] | null,
          trevosInfo: null as TrevosInfo | null,
        };
      }
      const { apostas, trevos } = expandirComTrevos(apostasDezenas, blocosTrevosFixo);
      const trevosInfo = montarTrevosInfo({
        totalTrevos: fcfg.trevosTotal!,
        porAposta: fcfg.trevosPorAposta!,
        alvo: trevosAlvo,
        blocos: blocosTrevosFixo.length,
        trevos,
      });
      return { apostas, trevos, trevosInfo };
    };
    const avisoTrevos = (info: TrevosInfo | null): string[] => {
      if (!info) return [];
      if (info.alvo <= 0) {
        return [`Trevos: sem garantia de trevos (s=0); ${info.fator} par(es) de trevos por bloco de dezenas.`];
      }
      return [
        `Trevos: garantia de pelo menos ${info.piso} trevo(s) por sorteio (alvo s=${info.alvo}), ` +
        `verificada nos ${info.alvos} sorteios possíveis de trevos (${info.cobertos}/${info.alvos}); ` +
        `o design de dezenas foi multiplicado por ${info.fator} par(es) de trevos (produto cartesiano).`,
      ];
    };
    const rodarBacktestCandidato = (
      apostasDezenas: number[][],
      resultados: Awaited<ReturnType<typeof carregarResultados>>,
    ): BacktestFechamentoResult => {
      const ex = temTrevos ? expandirTrevos(apostasDezenas) : null;
      return backtestFechamento({
        apostas: ex ? ex.apostas : apostasDezenas,
        resultados,
        k,
        faixasPremio: fcfg.faixasPremio,
        premios: fcfg.premios,
        dezenasBase: fcfg.dezenasPorAposta,
        precoBase: fcfg.precoBase,
        ...(ex?.trevos ? { trevos: ex.trevos, premiosTrevos: fcfg.premiosTrevos } : {}),
      });
    };
    const filtrosCategorias = parseFiltrosCategorias(body.filtrosCategorias);
    // Separação de responsabilidades: a grade posicional (colunas/linhas) é
    // exclusiva do gerador diversificado. Aplicá-la a um design verificado
    // quebraria a garantia; o fechamento usa apenas fixos/excluídos globais.
    const filtrosExtrasRaw = parseFiltrosExtras(body.filtrosExtras);
    let filtrosExtras = filtrosExtrasRaw;
    let avisoFiltrosPosicionaisIgnorados: string | null = null;
    if (filtrosExtrasRaw?.linhas || filtrosExtrasRaw?.colunas) {
      const resto = { ...filtrosExtrasRaw };
      delete resto.linhas;
      delete resto.colunas;
      filtrosExtras = Object.keys(resto).length > 0 ? resto : undefined;
      avisoFiltrosPosicionaisIgnorados =
        'Filtros posicionais (colunas/linhas) são exclusivos do gerador diversificado e foram ignorados no fechamento para preservar a garantia do Lotto design.';
    }
    const kSolicitado = parseNumero(body.k, fcfg.kPadrao);
    const tSolicitado = parseNumero(body.t, fcfg.tPadrao);
    const { k, t } = normalizarKt(fcfg, kSolicitado, tSolicitado);
    const garantiaCondicional = parseBoolean(body.garantiaCondicional, false) && fixos.length > 0;
    // Condicional: "t acertos SE os f fixos saírem" => reduz o alvo para t-f.
    // Se f >= t, os próprios fixos já garantem t; usamos tEfetivo=1 como piso.
    const tEfetivo = garantiaCondicional ? Math.max(1, t - fixos.length) : t;
    const filtroRepetidas = parseFiltroRepetidas(body.repetidas, fcfg.dezenasPorAposta);
    const estrategia: 'auto' | 'cover' | 'lotto' = (() => {
      const s = String(body.estrategia ?? 'auto').toLowerCase();
      return s === 'cover' || s === 'lotto' ? s : 'auto';
    })();
    const maxApostasSolicitado = parseNumero(body.maxApostas, estrategia === 'cover' ? 200 : 0);
    // maxApostas é o teto do TOTAL de apostas (já com o produto de trevos).
    // Cada bloco de dezenas vira `fatorTrevos` apostas, então o teto do design
    // de dezenas é floor(max / fator). 0 = ilimitado.
    if (
      temTrevos
      && maxApostasSolicitado > 0
      && !maxApostasIlimitado(maxApostasSolicitado)
      && maxApostasSolicitado < fatorTrevos
    ) {
      return NextResponse.json(
        {
          sucesso: false,
          error:
            `Máx. apostas=${maxApostasSolicitado} não comporta nem um bloco de dezenas com a garantia de trevos s=${trevosAlvo} ` +
            `(cada bloco é multiplicado por ${fatorTrevos} pares de trevos). Use ao menos ${fatorTrevos} apostas ou s=0.`,
        },
        { status: 400 },
      );
    }
    const maxApostas = maxApostasSolicitado > 0 && fatorTrevos > 1
      ? Math.max(1, Math.floor(maxApostasSolicitado / fatorTrevos))
      : maxApostasSolicitado;
    const seed = parseNumero(body.seed, 7);
    const otimizado = body.otimizado !== false;
    // Lotto design: reduz apostas mantendo o piso de acertos. Default on a
    // partir de agora; estratégia 'cover' força apenas cover/wheel.
    const usarLottoDesign = parseBoolean(body.usarLottoDesign, true);
    // Filtros pós-design: gera o design primeiro e só depois aplica repetidas/
    // categorias/tela como poda, registrando quantas apostas cada filtro removeu.
    // Antes disso os filtros desligavam o Lotto design e caíam no guloso, que
    // devolvia cobertura parcial (ex.: 99,98%) sem explicar o motivo.
    const filtrosPosDesign = parseBoolean(body.filtrosPosDesign, true);
    // permitirParcial: quando false (default), devolve 422 se a cobertura final
    // não for 100% (não vende garantia inexistente — corrige L5/L9).
    const permitirParcial = parseBoolean(body.permitirParcial, false);
    const coberturaCompleta = parseBoolean(body.coberturaCompleta, false);
    const forcarLimitePratico = parseBoolean(body.forcarLimitePratico, false);
    const ordenacaoApostas = parseOrdenacaoApostas(body.ordenacaoApostas);
    const multicenario = parseBoolean(body.multicenario, false);
    const candidatosPool = parseNumero(body.candidatosPool, 400);
    const amostraPorPasso = parseNumero(body.amostraPorPasso, tEfetivo <= 3 ? 2000 : tEfetivo === 4 ? 500 : tEfetivo <= 8 ? 60 : 25);
    const maxIteracoes = parseNumero(body.maxIteracoes, 40);
    const buscaSeed = parseNumero(body.buscaSeed, 7 + 1);
    const usarWheel = parseBoolean(body.usarWheel, true);
    const usarSimulatedAnnealing = parseBoolean(body.usarSimulatedAnnealing, false);
    const usarCache = parseBoolean(body.usarCache, true);
    const otimizarRedundancia = parseBoolean(body.otimizarRedundancia, false);
    const removerRedundantes = parseBoolean(body.removerRedundantes, true);
    const priorizarPremios = parseBoolean(body.priorizarPremios, false);
    const usarCpSat = parseBoolean(body.usarCpSat, false);
    const usarWls = parseBoolean(body.usarWls, false);
    const solverBody = String(body.solver ?? 'cp_sat').toLowerCase();
    const solver: SolverFechamento = solverBody === 'scip' ? 'SCIP' : solverBody === 'cbc' ? 'CBC' : 'cp_sat';
    const cpSatTimeLimit = Math.max(1, parseNumero(body.cpSatTimeLimit, 10));
    const incluirBacktest = parseBoolean(body.incluirBacktest, false);
    const otimizarSeeds = parseBoolean(body.otimizarSeeds, false);
    const quantidadeSeeds = Math.max(2, Math.min(50, parseNumero(body.quantidadeSeeds, 20)));
    const criterioRaw = String(body.criterioOtimizacao ?? 'custo').toLowerCase();
    const criterioOtimizacao: 'custo' | 'diversidade' | 'backtest' | 'equilibrado' =
      criterioRaw === 'diversidade' || criterioRaw === 'backtest' || criterioRaw === 'equilibrado'
        ? criterioRaw
        : 'custo';
    const limiteTempoMs = Math.max(0, parseNumero(body.limiteTempoMs, 0));
    const seedsSolicitadas = Math.max(1, parseNumero(body.buscarMelhorSeed, 1));
    // "Priorizar prêmios" só faz sentido comparando pelo menos 2 seeds.
    const seedsBase = priorizarPremios ? Math.max(2, seedsSolicitadas) : seedsSolicitadas;
    // Otimização explícita testa mais seeds; fora dela mantém o teto antigo.
    const seeds = otimizarSeeds
      ? quantidadeSeeds
      : (maxApostas === 0 ? Math.min(seedsBase, 5) : seedsBase);
    const limitePorSeed = limiteTempoMs <= 0
      ? 0
      : otimizarSeeds
        ? Math.max(5_000, Math.floor(limiteTempoMs / seeds))
        : seeds > 1
          ? Math.max(15_000, Math.floor(limiteTempoMs / seeds))
          : limiteTempoMs;

    const universoEfetivo = universo?.length ? universo : Array.from({ length: fcfg.totalNumeros }, (_, i) => i + 1);
    const universoCobertura: number[] = universoEfetivo.filter((n: number) => !excluidos.includes(n));
    const universoRestante = universoEfetivo.filter((n: number) => !fixos.includes(n) && !excluidos.includes(n));
    const filtrosExtrasNorm = normalizarFiltrosExtras(filtrosExtras, fixos, excluidos, universoEfetivo);
    const temFiltrosTelaAtivos = filtrosCategorias.length > 0 || filtrosExtrasNorm !== undefined;
    const limitePorSeedEfetivo = filtrosExtrasNorm && limitePorSeed > 0
      ? Math.min(limitePorSeed, 12_000)
      : limitePorSeed;
    const aceitarFiltrosTela = (aposta: number[]) =>
      apostaSatisfazCategorias(aposta, filtrosCategorias)
      && apostaSatisfazFiltrosExtras(aposta, filtrosExtrasNorm);

    // Cobertura completa por enumeração: só faz sentido quando t = k restante.
    // Nesse caso cada aposta cobre apenas a si mesma e o fechamento completo é
    // exatamente todas as C(v,k) combinações — sem depender do pool de 20.000.
    if (coberturaCompleta) {
      const kRestante = k - fixos.length;
      const vRestante = universoRestante.length;
      if (tEfetivo !== kRestante) {
        return NextResponse.json(
          {
            sucesso: false,
            error:
              `Cobertura completa exige t = k no universo restante (aqui t=${tEfetivo} e k=${kRestante}). ` +
              'Para t < k use o fechamento normal, que tenta reduzir as apostas.',
          },
          { status: 400 },
        );
      }
      const total = vRestante >= kRestante && kRestante > 0 ? nCombinacoes(vRestante, kRestante) : 0;
      if (total <= 0) {
        return NextResponse.json(
          { sucesso: false, error: 'Universo restante insuficiente para a cobertura completa.' },
          { status: 400 },
        );
      }
      const precoAposta = custoPorAposta(k, fcfg.dezenasPorAposta, fcfg.precoBase);
      const totalFinal = total * fatorTrevos;
      if (totalFinal > LIMITE_COBERTURA_COMPLETA) {
        return NextResponse.json(
          {
            sucesso: false,
            error:
              `Cobertura completa exige C(${vRestante},${kRestante}) = ${total.toLocaleString('pt-BR')} apostas de dezenas` +
              (fatorTrevos > 1 ? ` × ${fatorTrevos} trevos = ${totalFinal.toLocaleString('pt-BR')} apostas` : '') +
              ` (R$ ${(totalFinal * precoAposta).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}), ` +
              `acima do limite de ${LIMITE_COBERTURA_COMPLETA.toLocaleString('pt-BR')}. ` +
              'Reduza o universo ou o alvo t para gerar a cobertura completa.',
          },
          { status: 400 },
        );
      }

      const combinacoesLivres = gerarApostasCandidatas({
        universo: universoRestante,
        k: kRestante,
        limite: total,
        seed,
      });
      const apostasDezenas = combinacoesLivres.map(c => [...fixos, ...c].sort((a, b) => a - b));
      const expansao = expandirTrevos(apostasDezenas);
      const apostas = expansao.apostas;
      const custo = relatorioCusto(apostas, k, fcfg.dezenasPorAposta, fcfg.precoBase);
      const cobertura = {
        coberta: true,
        tSubsetsTotal: total,
        tSubsetsCobertos: total,
        garantiaPercentual: 100,
        apostasValidas: apostas.length,
        apostasInvalidas: 0,
        totalApostas: apostas.length,
        custoEstimado: custo.custoTotal,
      };
      const avisos: string[] = [
        `Cobertura completa: C(${vRestante},${kRestante}) = ${total.toLocaleString('pt-BR')} bloco(s) de dezenas` +
        (fatorTrevos > 1 ? ` × ${fatorTrevos} trevos = ${totalFinal.toLocaleString('pt-BR')} apostas.` : '.'),
        ...avisoTrevos(expansao.trevosInfo),
      ];
      if (fixos.length > 0) {
        avisos.push(`Os ${fixos.length} fixo(s) entram em todas as apostas; a garantia total é condicional a eles.`);
      }
      if (excluidos.length > 0) {
        avisos.push(`Universo restante de ${vRestante} dezena(s), após ${excluidos.length} exclusão(ões).`);
      }
      if (filtroRepetidas || filtrosCategorias.length > 0 || filtrosExtrasNorm) {
        avisos.push('Filtros de repetidas/categorias/tela foram ignorados para preservar a cobertura completa.');
      }

      return NextResponse.json(montarRespostaFinal({
        loteria,
        universo: universoEfetivo,
        fixos,
        excluidos,
        filtrosCategorias: [],
        k,
        t,
        dezenasSorteadas: fcfg.dezenasSorteadas,
        garantiaCondicional: garantiaCondicional && fixos.length > 0,
        tEfetivo,
        ordenacaoApostas,
        multicenario,
        pisoCondicional: excluidos.length > 0
          ? {
              piso: tEfetivo,
              pisoTotal: fixos.length + tEfetivo,
              alvos: total,
              universoEfetivo: vRestante,
              m: kRestante,
              completo: true,
            }
          : null,
        modo: 'cobertura_completa',
        wheelUsado: false,
        apostas,
        trevos: expansao.trevos,
        trevosInfo: expansao.trevosInfo,
        cobertura,
        coberturaRestante: cobertura,
        limiteInferior: totalFinal,
        custo,
        seedUsado: seed,
        seeds: 1,
        filtroRepetidas: null,
        removidasRepetidas: 0,
        aviso: avisos.join(' | '),
        backtest: null,
        tempoGeracaoMs: Date.now() - inicioRequisicao,
        lottoDesign: null,
        lottoIgnorado: null,
      }));
    }

    const precisaHistorico = (priorizarPremios && seeds > 1) || incluirBacktest
      || (otimizarSeeds && (criterioOtimizacao === 'backtest' || criterioOtimizacao === 'equilibrado'));
    let resultadosHistoricos: Awaited<ReturnType<typeof carregarResultados>> | null = null;
    let avisoHistorico: string | null = null;
    if (precisaHistorico) {
      try {
        resultadosHistoricos = await carregarResultados(loteria);
        if (!resultadosHistoricos.length) {
          resultadosHistoricos = null;
          avisoHistorico = 'Não há resultados históricos para o backtest.';
        }
      } catch {
        avisoHistorico = 'Não foi possível carregar o histórico para o backtest.';
      }
    }

    // Holdout: treina/escolhe no começo e reporta o fim (20%) como fora da amostra.
    const holdoutN = resultadosHistoricos
      ? Math.max(100, Math.floor(resultadosHistoricos.length * 0.2))
      : 0;
    const resultadosTreino = resultadosHistoricos && holdoutN > 0 && holdoutN < resultadosHistoricos.length
      ? resultadosHistoricos.slice(0, -holdoutN)
      : resultadosHistoricos;
    const resultadosHoldout = resultadosHistoricos && holdoutN > 0 && holdoutN < resultadosHistoricos.length
      ? resultadosHistoricos.slice(-holdoutN)
      : [];

    // Cache só quando não há backtest/multi-seed/filtro de repetidas/condicional.
    // Cache guarda só as apostas de dezenas; com trevos (+Milionária) o
    // produto exige a camada paralela, então desliga o cache.
    const podeCache = usarCache && !temTrevos && !incluirBacktest && !priorizarPremios && seeds === 1 && !filtroRepetidas && !garantiaCondicional && !filtrosCategorias.length && !usarLottoDesign && !forcarLimitePratico;
    const chaveCache = podeCache
      ? `${loteria}_${gerarChaveCache({ v: universoEfetivo.length, k, t: tEfetivo, maxApostas, seed, otimizado, fixos, excluidos })}_r${removerRedundantes ? 1 : 0}`
      : null;

    if (chaveCache) {
      const cacheado = cacheObter(chaveCache);
      if (cacheado) {
        const coberturaRestante = calcularCoberturaRestante(cacheado.apostas, universoEfetivo, fixos, excluidos, k, tEfetivo);
        return NextResponse.json(montarRespostaFinal({
          loteria,
          universo: universoEfetivo,
          fixos,
          excluidos,
          filtrosCategorias,
          k,
          t,
          dezenasSorteadas: fcfg.dezenasSorteadas,
          garantiaCondicional,
          tEfetivo,
          ordenacaoApostas,
          multicenario,
          modo: 'cache',
          wheelUsado: false,
          apostas: cacheado.apostas,
          cobertura: garantiaCondicional ? coberturaRestante ?? cacheado.cobertura : cacheado.cobertura,
          coberturaRestante,
          limiteInferior: calcularLimiteInferior(loteria, universoEfetivo, fixos, excluidos, k, tEfetivo),
          custo: relatorioCusto(cacheado.apostas, k, fcfg.dezenasPorAposta, fcfg.precoBase),
          seedUsado: seed,
          seeds: 1,
          filtroRepetidas: null,
          removidasRepetidas: 0,
          tempoGeracaoMs: Date.now() - inicioRequisicao,
        }));
      }
    }

    // -----------------------------------------------------------------------
    // Tupla canônica + classificação (D1/D4.1). Todo pedido passa por aqui antes
    // de qualquer geração: fixos/excluídos reduzem para (v′,k′,m′,t′) e caem
    // em exatamente um regime.
    // -----------------------------------------------------------------------
    const fcfgParaCanon = getFechamentoConfig(loteria);
    const tc: TuplaCanonica = canonizar(
      fcfgParaCanon.totalNumeros,
      fcfgParaCanon.dezenasSorteadas,
      universoEfetivo,
      fixos,
      excluidos,
      k,
      t,
      garantiaCondicional,
    );
    const regime: Regime = classificar(tc);
    await marcar({
      etapa: 'Analisando perfil',
      mensagem: `Regime ${regime} · tupla C(${tc.v},${tc.k},${tc.m},${tc.t})`,
      pct: 6,
    });
    if (regime === 'impossivel') {
      return NextResponse.json(
        {
          sucesso: false,
          error: `Pedido inviável: t=${tEfetivo} > min(k′=${tc.k},m′=${tc.m}) ou k′>v′/m′>v′ no universo reduzido.`,
          regime,
        },
        { status: 400 },
      );
    }
    // R1 fixos_bastam e R2 trivial: 1 aposta, sem percorrer a cadeia de geração.
    if (regime === 'fixos_bastam' || regime === 'trivial') {
      const aposta = apostaTrivial(tc, seed).sort((a, b) => a - b);
      const expansaoTrivial = expandirTrevos([aposta]);
      const apostasTriviais = expansaoTrivial.apostas;
      const custo = relatorioCusto(apostasTriviais, k, fcfg.dezenasPorAposta, fcfg.precoBase);
      const { p: pTrivial, condicional: condTrivial } = probabilidadeGarantia(
        fcfg.totalNumeros,
        fcfg.dezenasSorteadas,
        k,
        t,
        fixos.length,
        excluidos.length,
        garantiaCondicional,
      );
      return NextResponse.json(montarRespostaFinal({
        loteria,
        universo: universoEfetivo,
        fixos,
        excluidos,
        filtrosCategorias,
        k,
        t,
        dezenasSorteadas: fcfg.dezenasSorteadas,
        garantiaCondicional,
        tEfetivo,
        ordenacaoApostas,
        multicenario,
        modo: regime === 'trivial' ? 'trivial_1_aposta' : 'fixos_bastam',
        wheelUsado: false,
        apostas: apostasTriviais,
        trevos: expansaoTrivial.trevos,
        trevosInfo: expansaoTrivial.trevosInfo,
        cobertura: { coberta: true, tSubsetsTotal: 1, tSubsetsCobertos: 1, garantiaPercentual: 100, apostasValidas: apostasTriviais.length, apostasInvalidas: 0, totalApostas: apostasTriviais.length, custoEstimado: custo.custoTotal },
        coberturaRestante: null,
        limiteInferior: limiteInferior(tc, regime) * fatorTrevos,
        custo,
        seedUsado: seed,
        seeds: 1,
        filtroRepetidas: null,
        removidasRepetidas: 0,
        aviso: [
          regime === 'trivial' ? 'Piso trivial: 1 aposta garante o alvo (pigeonhole).' : 'Os próprios fixos já garantem o alvo t.',
          ...avisoTrevos(expansaoTrivial.trevosInfo),
        ].join(' | '),
        backtest: null,
        tempoGeracaoMs: Date.now() - inicioRequisicao,
        cpSat: null,
        coverConhecido: null,
        lottoDesign: null,
        lottoIgnorado: null,
        pisoCondicional: null,
        otimizacao: null,
        regime,
        garantia: {
          tipo: 'trivial',
          ok: true,
          piso: regime === 'fixos_bastam' ? Math.max(t, fixos.length) : t,
          alvos: 1,
          falhas: 0,
          tupla: { v: tc.v, k: tc.k, m: tc.m, t: tc.t },
          p: pTrivial,
          condicional: condTrivial,
          otimo: true,
          gap: null,
          trevos: expansaoTrivial.trevosInfo
            ? {
                alvo: expansaoTrivial.trevosInfo.alvo,
                piso: expansaoTrivial.trevosInfo.piso,
                coberto: expansaoTrivial.trevosInfo.coberto,
              }
            : null,
        },
      }));
    }

    // Wheel pré-computado é determinístico; não faz sentido testar várias seeds.
    let wheelApostas: number[][] | null = null;
    let modoWheel = '';
    if (usarWheel && !fixos.length && !excluidos.length && !filtrosCategorias.length && !filtroRepetidas) {
      const wheel = buscarWheel(universoEfetivo.length, k, tEfetivo);
      if (wheel && (maxApostasIlimitado(maxApostas) || wheel.apostas.length <= maxApostas)) {
        wheelApostas = wheel.apostas;
        modoWheel = 'wheel_pre_computado';
      }
    }

    // -----------------------------------------------------------------------
    // Seleção unificada de candidatos (D4.2): trivial/dual_t1/cover/lotto do
    // registro, escolhidos por piso ≥ t → menor nº de apostas → menor preço →
    // preferir verificado. O wheel é adicionado como candidato quando aplica.
    // -----------------------------------------------------------------------
    // Com filtros pós-design (default), o design é gerado mesmo quando há
    // filtros de tela/repetidas; eles são aplicados como poda logo depois.
    const semFiltrosParaDesign = !temFiltrosTelaAtivos && !filtroRepetidas;
    const querLottoDesign = usarLottoDesign
      && estrategia !== 'cover'
      && (filtrosPosDesign || semFiltrosParaDesign);
    await marcar({
      etapa: 'Buscando design',
      mensagem: 'Procurando coverings e lotto designs no registro...',
      pct: 12,
    });
    const cands: Candidato[] = coletarCandidatos(loteria, tc, regime, universoEfetivo, seed)
      .filter(c => querLottoDesign || !['lotto_exato', 'lotto_t_maior', 'lotto_derivado', 'dual_t1'].includes(c.origem));

    // Se não há chave canônica no registro, tenta construir o lotto no request
    // reduzido. Isso é essencial para combinações com fixos/exclusões: o
    // universo (v′,k′,m′,t′) pode não ter chave própria, embora caiba no solver
    // de complementos (ex.: um fixo, LF k=15,t=12 → L(24,14,14,11)).
    const temLottoCandidato = cands.some(c =>
      c.origem === 'lotto_exato' || c.origem === 'lotto_t_maior' ||
      c.origem === 'lotto_derivado' || c.origem === 'dual_t1',
    );
    if (
      querLottoDesign
      && !temLottoCandidato
      && (filtrosPosDesign || semFiltrosParaDesign)
      && regime !== 'turan'
      && tc.v <= 30
      && tc.t > 0
      && tc.t < tc.m
      && tc.t <= tc.k
      && tc.m <= tc.v
      && tc.k <= tc.v
    ) {
      const alvosDiretos = nCombinacoes(tc.v, tc.m);
      const alvosComplemento = tc.k >= tc.m
        ? nCombinacoes(tc.v, tc.v - tc.m)
        : Number.POSITIVE_INFINITY;
      const limiteBuilder = limitePorSeedEfetivo > 0 ? limitePorSeedEfetivo : 0;
      let construido: ReturnType<typeof construirLottoDesign> | ReturnType<typeof construirLottoDesignComplemento> | null = null;
      await marcar({
        etapa: 'Construindo lotto design',
        mensagem: `Buscando L(${tc.v},${tc.k},${tc.m},${tc.t}) sob demanda (pode levar alguns segundos)...`,
        pct: 18,
      }, 250);
      if (alvosDiretos <= LIMITE_ALVOS_LOTTO) {
        construido = construirLottoDesign({
          universo: tc.universo,
          k: tc.k,
          m: tc.m,
          t: tc.t,
          seed,
          limiteTempoMs: limiteBuilder,
        });
      } else if (tc.k >= tc.m && alvosComplemento <= LIMITE_ALVOS_LOTTO_COMPLEMENTO) {
        construido = construirLottoDesignComplemento({
          universo: tc.universo,
          k: tc.k,
          m: tc.m,
          t: tc.t,
          seed,
          limiteTempoMs: limiteBuilder,
        });
      }

      if (construido?.completo && construido.blocos.length > 0) {
        // Verificação independente no domínio direto antes de aceitar como
        // candidato garantido (não confundir cobertura dual parcial com lotto).
        const verificacao = verificarLottoDesign(
          construido.blocos,
          tc.universo,
          tc.k,
          tc.m,
          tc.t,
        );
        if (verificacao.falhas === 0) {
          cands.push({
            origem: 'lotto_derivado',
            apostas: construido.blocos.map(b => [...fixos, ...b].sort((a, b) => a - b)),
            piso: fixos.length + verificacao.piso,
            verificado: true,
            fonte: `LotoScope (construtor lotto canônico, ${construido.tempoMs} ms)`,
            limiteInferior: limiteInferiorLottoDesign(tc.v, tc.k, tc.m, tc.t),
          });
        }
      }
    }

    // Wheel pré-computado (só sem fixos/excluídos/filtros) entra como candidato.
    if (wheelApostas) {
      cands.push({
        origem: 'wheel',
        apostas: wheelApostas.map(a => [...a]),
        piso: tEfetivo,
        verificado: true,
        fonte: 'wheel_pre_computado',
        limiteInferior: limiteInferior(tc, regime),
      });
    }

    const candsEstrategia = estrategia === 'lotto'
      ? cands.filter(c => c.origem !== 'cover' && c.origem !== 'wheel')
      : cands;
    const escolhido = escolher(candsEstrategia, t, maxApostas, custoPorAposta(k, fcfg.dezenasPorAposta, fcfg.precoBase));

    let coverApostas: number[][] | null = null;
    let coverInfo: { v: number; k: number; t: number; blocos: number; fonte: string; limiteInferior: number; verificado: boolean; permutado?: boolean } | null = null;
    let coverIgnorado: { v: number; k: number; t: number; blocos: number } | null = null;
    let lottoApostas: number[][] | null = null;
    let lottoInfo: {
      v: number; k: number; m: number; t: number; blocos: number;
      piso: number; pisoTotal: number; alvos: number; limiteInferior: number;
      fonte: string; verificado: boolean; tempoMs: number;
    } | null = null;
    let lottoIgnorado: { motivo: string } | null = null;
    let modoSelecao = '';

    if (escolhido) {
      const apostasEscolhidas = escolhido.apostas.map(a => [...a]);
      switch (escolhido.origem) {
        case 'cover':
          coverApostas = apostasEscolhidas;
          coverInfo = {
            v: tc.v, k: tc.k, t: tc.t,
            blocos: escolhido.apostas.length,
            fonte: escolhido.fonte,
            limiteInferior: escolhido.limiteInferior,
            verificado: escolhido.verificado,
          };
          modoSelecao = 'cover_conhecido';
          break;
        case 'lotto_exato':
        case 'lotto_t_maior':
        case 'lotto_derivado':
        case 'dual_t1': {
          // Reconstruir lottoInfo a partir do candidato (vL, kL, mL do universo reduzido)
          const vL = tc.v;
          const kL = tc.k;
          const mL = tc.m;
          const tL = tc.t;
          lottoApostas = apostasEscolhidas;
          // Registros selados e a fórmula dual_t1 já têm prova/verificação.
          // Recalcula apenas candidatos sem selo, evitando reenumerar milhões
          // de alvos em cada request.
          let pisoReal = Math.max(0, escolhido.piso - fixos.length);
          let falhas = 0;
          if (!escolhido.verificado) {
            try {
              const vr = verificarLottoDesign(apostasEscolhidas.map((a: number[]) => a.filter((n: number) => !fixos.includes(n))), universoEfetivo.filter((n: number) => !fixos.includes(n) && !excluidos.includes(n)), kL, mL, tL);
              pisoReal = vr.piso;
              falhas = vr.falhas;
            } catch { /* verificação opcional */ }
          }
          lottoInfo = {
            v: vL, k: kL, m: mL, t: tL,
            blocos: escolhido.apostas.length,
            piso: fixos.length + pisoReal,
            pisoTotal: fixos.length + pisoReal,
            alvos: nCombinacoes(vL, mL),
            limiteInferior: escolhido.limiteInferior,
            fonte: escolhido.fonte,
            verificado: escolhido.verificado,
            tempoMs: 0,
          };
          if (falhas > 0) {
            lottoIgnorado = { motivo: `lotto design com ${falhas} sorteio(s) abaixo do piso; usando cobertura` };
            lottoApostas = null;
            lottoInfo = null;
          }
          modoSelecao = 'lotto_design';
          break;
        }
        case 'trivial':
          // Já tratado antecipadamente (retorno antecipado acima).
          break;
        case 'wheel':
          modoSelecao = modoWheel;
          break;
        default:
          modoSelecao = 'guloso_amostrado';
      }
    }

    // Se não há candidato cobrindo o piso, não geramos (422 abaixo).
    if (!escolhido && !wheelApostas && !coverApostas && !lottoApostas) {
      // Ainda tentamos o guloso como fallback quando estratégia é 'cover' ou 'auto'
      // e não há design pronto (não deixa o usuário sem resposta em casos comuns).
    }

    // Sem cover/lotto conhecido, o guloso depende do pool e da verificação.
    // A verificação é feita marcando os t-subconjuntos de cada bloco (custo
    // O(apostas × C(k,t) + C(v,t))), então o antigo estimador O(apostas × C(v,t))
    // bloqueava casos perfeitamente viáveis (ex.: Lotofácil 23,15,14).
    let limitePoolForcado: number | undefined;
    let avisoLimitePratico: string | null = null;
    const vGuard = universoRestante.length;
    const kGuard = k - fixos.length;
    let minimoGuard = 0;
    let alvosGuard = 0;
    let custoVerificacaoGuard = 0;
    let minimoGuardFinal = 0;
    if (vGuard >= tEfetivo && kGuard >= tEfetivo) {
      // LB do regime real (covering para cover, volume para lotto, 1 para trivial)
      minimoGuard = limiteInferior(tc, regime);
      minimoGuardFinal = minimoGuard * fatorTrevos;
      alvosGuard = nCombinacoes(vGuard, tEfetivo);
      custoVerificacaoGuard = minimoGuard * nCombinacoes(kGuard, tEfetivo) + alvosGuard;
    }
    if (!wheelApostas && !coverApostas && !lottoApostas) {
      const excedeLimitePratico = minimoGuardFinal > LIMITE_APOSTAS_PRATICO
        || custoVerificacaoGuard > LIMITE_VERIFICACAO_PRATICA;
      const custoMinimo = minimoGuardFinal * custoPorAposta(k, fcfg.dezenasPorAposta, fcfg.precoBase);
      if (excedeLimitePratico) {
        avisoLimitePratico =
          `Limite prático ignorado: mínimo de ${minimoGuardFinal.toLocaleString('pt-BR')} aposta(s) ` +
          `(R$ ${custoMinimo.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) e ~${custoVerificacaoGuard.toLocaleString('pt-BR')} ` +
          'operações de verificação. A execução continua mesmo que demore ou não seja viável financeiramente.';
      }
      if ((forcarLimitePratico || excedeLimitePratico) && maxApostasIlimitado(maxApostas) && minimoGuard > 0) {
        limitePoolForcado = Math.min(
          LIMITE_POOL_CANDIDATOS_MAX,
          Math.max(LIMITE_POOL_CANDIDATOS_ILIMITADO, minimoGuard * 3),
        );
      }
    }

    const usarForcado = forcarLimitePratico || (
      minimoGuardFinal > LIMITE_APOSTAS_PRATICO || custoVerificacaoGuard > LIMITE_VERIFICACAO_PRATICA
    );
    const otimizadoEfetivo = usarForcado && minimoGuard > 20_000 ? false : otimizado;
    const seedsEfetivas = (wheelApostas || coverApostas || lottoApostas) ? 1 : seeds;
    // Cover verificado e sem filtros: a remoção de redundantes e a verificação
    // exaustiva são desnecessárias (e caras para t=11/12).
    const usaCoverVerificado = coverInfo?.verificado === true && fixos.length === 0 && excluidos.length === 0 && !filtroRepetidas && !temFiltrosTelaAtivos;
    type CandidatoOtimizacao = {
      seed: number;
      totalApostas: number;
      cobertura: number;
      sobreposicaoMedia: number | null;
      lucroTreino: number | null;
      lucroHoldout: number | null;
    };
    const candidatosOtimizacao: CandidatoOtimizacao[] = [];
    let melhor: {
      apostas: number[][];
      apostasBrutas: number[][];
      seed: number;
      cobertura: ReturnType<typeof verificarCobertura>;
      coberturaRestante: ReturnType<typeof verificarCobertura> | null;
      custo: ReturnType<typeof relatorioCusto>;
      backtest: BacktestFechamentoResult | null;
      sobreposicaoMedia: number | null;
      backtestTreino: BacktestFechamentoResult | null;
      backtestHoldout: BacktestFechamentoResult | null;
    } | null = null;
    const lucroDe = (bt: BacktestFechamentoResult | null): number =>
      bt ? bt.premioMedio - bt.custoTotal : Number.NEGATIVE_INFINITY;
    const precisaOverlap = otimizarSeeds && (criterioOtimizacao === 'diversidade' || criterioOtimizacao === 'equilibrado');
    const precisaBacktestOtim = otimizarSeeds &&
      (criterioOtimizacao === 'backtest' || criterioOtimizacao === 'equilibrado') &&
      Boolean(resultadosHistoricos);

    // Origem lotto do escolhido (definida dentro do loop, usada depois para pular remoção de redundantes).
    let origemLotto = false;

    await marcar({
      etapa: 'Construindo fechamento',
      mensagem: escolhido?.origem === 'cover'
        ? 'Carregando covering verificado e montando apostas...'
        : wheelApostas
          ? 'Carregando wheel pré-computado...'
          : lottoApostas
            ? 'Montando lotto design...'
            : `Executando guloso${otimizadoEfetivo ? ' + busca local' : ''} (seed 1/${seedsEfetivas})...`,
      atual: seedsEfetivas > 1 ? 1 : null,
      total: seedsEfetivas > 1 ? seedsEfetivas : null,
      pct: 34,
    }, 300);

    for (let i = 0; i < seedsEfetivas; i++) {
      const seedAtual = seed + i;
      const buscaSeedAtual = buscaSeed + i;
      if (!escolhido && !wheelApostas && !coverApostas && !lottoApostas) {
        await marcar({
          etapa: 'Construindo fechamento',
          mensagem: `Executando guloso${otimizadoEfetivo ? ' + busca local' : ''} — seed ${i + 1}/${seedsEfetivas}...`,
          atual: i + 1,
          total: seedsEfetivas,
          pct: 34 + Math.round((i / Math.max(1, seedsEfetivas)) * 20),
        }, 300);
      }

      let apostasBrutas: number[][];
      origemLotto = escolhido?.origem === 'lotto_exato' || escolhido?.origem === 'lotto_t_maior' || escolhido?.origem === 'lotto_derivado' || escolhido?.origem === 'dual_t1';
      if (escolhido) {
        apostasBrutas = escolhido.apostas.map(a => [...a]);
      } else if (wheelApostas) {
        apostasBrutas = wheelApostas.map(a => [...a]);
      } else if (coverApostas) {
        apostasBrutas = coverApostas.map(a => [...a]);
      } else if (lottoApostas) {
        apostasBrutas = lottoApostas.map(a => [...a]);
      } else {
        apostasBrutas = gerarFechamentoComRestricoes({
          universo: universoEfetivo,
          fixos,
          excluidos,
          filtrosCategorias,
          filtrosExtras: filtrosExtrasNorm,
          k, t: tEfetivo, maxApostas,
          seed: seedAtual,
          otimizado: otimizadoEfetivo,
          maxIteracoes,
          buscaSeed: buscaSeedAtual,
          candidatosPool,
          amostraPorPasso,
          limitePoolAmostrado: limitePoolForcado,
          removerRedundantes: false,
          limiteTempoMs: limitePorSeedEfetivo,
        });
      }

      let candidato = aplicarFiltroRepetidas(apostasBrutas, filtroRepetidas);
      // O lotto design é podado/verificado pela própria construção: a remoção de
      // redundantes usa a semântica de t-subconjuntos e destruiria o piso dele.
      if (removerRedundantes && candidato.length > 1 && !usaCoverVerificado && !origemLotto) {
        candidato = removerApostasRedundantes(candidato, universoEfetivo, k, tEfetivo);
      }

      if (!candidato.length) continue;

      // Cover já verificado offline: evita reenumerar C(25,t) no request
      // (t=11/12 têm milhares de apostas e a verificação custaria segundos).
      const custo = relatorioCusto(candidato, k, fcfg.dezenasPorAposta, fcfg.precoBase);
      const coberturaFull = usaCoverVerificado
        ? {
            coberta: true,
            tSubsetsTotal: nCombinacoes(universoCobertura.length, tEfetivo),
            tSubsetsCobertos: nCombinacoes(universoCobertura.length, tEfetivo),
            garantiaPercentual: 100,
            apostasValidas: candidato.length,
            apostasInvalidas: 0,
            totalApostas: candidato.length,
            custoEstimado: custo.custoTotal,
          }
        : garantiaCondicional
          ? null
          : verificarCobertura(candidato, universoCobertura, k, tEfetivo, fcfg.dezenasPorAposta, fcfg.precoBase);
      // Sem fixos/excluídos, a cobertura do restante é idêntica à cobertura plena.
      const coberturaRestante = fixos.length === 0 && excluidos.length === 0
        ? coberturaFull
        : calcularCoberturaRestante(candidato, universoEfetivo, fixos, excluidos, k, tEfetivo);
      // Na garantia condicional, a métrica válida é a do universo restante
      // (t-f subconjuntos cobertos por apostas de k-f dezenas).
      const cobertura = (garantiaCondicional ? coberturaRestante : coberturaFull) ?? coberturaRestante ?? coberturaFull!;
      const coberturaA = coberturaRestante?.garantiaPercentual ?? cobertura.garantiaPercentual;
      const sobreposicaoMedia = precisaOverlap
        ? Math.max(0, sobreposicaoMediaApostas(candidato) - fixos.length)
        : null;
      const backtest = priorizarPremios && resultadosHistoricos
        ? rodarBacktestCandidato(candidato, resultadosHistoricos)
        : null;
      const backtestTreino = precisaBacktestOtim && resultadosTreino
        ? rodarBacktestCandidato(candidato, resultadosTreino)
        : null;
      const backtestHoldout = precisaBacktestOtim && resultadosHoldout.length > 0
        ? rodarBacktestCandidato(candidato, resultadosHoldout)
        : null;

      const candidatoInfo = {
        apostas: candidato,
        apostasBrutas,
        seed: seedAtual,
        cobertura,
        coberturaRestante,
        custo,
        backtest,
        sobreposicaoMedia,
        backtestTreino,
        backtestHoldout,
      };

      if (otimizarSeeds) {
        candidatosOtimizacao.push({
          seed: seedAtual,
          totalApostas: candidato.length,
          cobertura: coberturaA,
          sobreposicaoMedia,
          lucroTreino: backtestTreino ? lucroDe(backtestTreino) : null,
          lucroHoldout: backtestHoldout ? lucroDe(backtestHoldout) : null,
        });
      }

      if (!melhor) {
        melhor = candidatoInfo;
        continue;
      }

      const coberturaB = melhor.coberturaRestante?.garantiaPercentual ?? melhor.cobertura.garantiaPercentual;
      let melhorCandidato = false;
      if (coberturaA > coberturaB + 1e-9) {
        melhorCandidato = true;
      } else if (Math.abs(coberturaA - coberturaB) <= 1e-9) {
        if (otimizarSeeds) {
          if (candidato.length !== melhor.apostas.length) {
            melhorCandidato = candidato.length < melhor.apostas.length;
          } else if (criterioOtimizacao === 'diversidade' || criterioOtimizacao === 'equilibrado') {
            const ovA = sobreposicaoMedia ?? 0;
            const ovB = melhor.sobreposicaoMedia ?? 0;
            if (Math.abs(ovA - ovB) > 1e-9) {
              melhorCandidato = ovA < ovB;
            } else if (criterioOtimizacao === 'equilibrado') {
              const lucroA = lucroDe(backtestTreino);
              const lucroB = lucroDe(melhor.backtestTreino);
              if (Math.abs(lucroA - lucroB) > 1e-9) melhorCandidato = lucroA > lucroB;
            }
          } else if (criterioOtimizacao === 'backtest') {
            const lucroA = lucroDe(backtestTreino);
            const lucroB = lucroDe(melhor.backtestTreino);
            if (Math.abs(lucroA - lucroB) > 1e-9) melhorCandidato = lucroA > lucroB;
          }
        } else if (priorizarPremios && backtest && melhor.backtest) {
          const lucroA = lucroDe(backtest);
          const lucroB = lucroDe(melhor.backtest);
          if (Math.abs(lucroA - lucroB) > 1e-9) melhorCandidato = lucroA > lucroB;
          else melhorCandidato = candidato.length < melhor.apostas.length;
        } else {
          melhorCandidato = candidato.length < melhor.apostas.length;
        }
      }
      if (melhorCandidato) melhor = candidatoInfo;
    }
    if (!melhor) {
      throw new Error('Não foi possível gerar apostas com os filtros informados. Reduza as restrições.');
    }

    await marcar({
      etapa: 'Refinando solução',
      mensagem: 'Avaliando busca local/WLS e remoção de redundâncias...',
      pct: 56,
    });

    // WLS opcional (estilo wls/breakout weights): tenta reduzir o número de
    // blocos preservando 100% da cobertura, só aceitando se a verificação passar.
    let wlsInfo: { iniciais: number; finais: number; movimentos: number; tempoMs: number } | null = null;
    if (
      usarWls
      && !wheelApostas && !coverApostas && !origemLotto
      && !filtroRepetidas && !temFiltrosTelaAtivos && !garantiaCondicional
      && tEfetivo <= 5
    ) {
      try {
        const fixosSetWls = new Set(fixos);
        const excluidosSetWls = new Set(excluidos);
        const kRestanteWls = k - fixos.length;
        const livresWls = melhor.apostas
          .map(a => a.filter(n => !fixosSetWls.has(n) && !excluidosSetWls.has(n)))
          .filter(a => a.length === kRestanteWls);
        if (kRestanteWls >= tEfetivo && universoRestante.length >= kRestanteWls && livresWls.length > 0) {
          const wls = otimizarCoveringWLS({
            universo: universoRestante,
            k: kRestanteWls,
            t: tEfetivo,
            blocos: livresWls,
            maxIteracoes: 6000,
            limiteTempoMs: limitePorSeedEfetivo > 0
              ? Math.max(500, Math.min(8000, limitePorSeedEfetivo))
              : 0,
            seed,
          });
          if (wls.coberta && wls.blocos.length < melhor.apostas.length) {
            const mapeadas = wls.blocos.map(b => [...fixos, ...b].sort((x, y) => x - y));
            const cobWls = verificarCobertura(mapeadas, universoCobertura, k, tEfetivo, fcfg.dezenasPorAposta, fcfg.precoBase);
            if (cobWls.coberta) {
              melhor.apostas = mapeadas;
              melhor.apostasBrutas = mapeadas;
              melhor.cobertura = cobWls;
              melhor.custo = relatorioCusto(mapeadas, k, fcfg.dezenasPorAposta, fcfg.precoBase);
              wlsInfo = {
                iniciais: wls.blocosIniciais,
                finais: wls.blocosFinais,
                movimentos: wls.movimentos,
                tempoMs: wls.tempoMs,
              };
            }
          }
        }
      } catch {
        // Dimensões fora do limite do WLS interativo: mantém a solução heurística.
      }
    }

    const candidatosOrdenados = [...candidatosOtimizacao].sort((a, b) => {
      if (a.cobertura !== b.cobertura) return b.cobertura - a.cobertura;
      if (a.totalApostas !== b.totalApostas) return a.totalApostas - b.totalApostas;
      if (criterioOtimizacao === 'diversidade' || criterioOtimizacao === 'equilibrado') {
        const ovA = a.sobreposicaoMedia ?? 0;
        const ovB = b.sobreposicaoMedia ?? 0;
        if (Math.abs(ovA - ovB) > 1e-9) return ovA - ovB;
      }
      if (criterioOtimizacao === 'backtest' || criterioOtimizacao === 'equilibrado') {
        const lA = a.lucroTreino ?? Number.NEGATIVE_INFINITY;
        const lB = b.lucroTreino ?? Number.NEGATIVE_INFINITY;
        if (Math.abs(lA - lB) > 1e-9) return lB - lA;
      }
      return a.seed - b.seed;
    }).slice(0, 10);
    const otimizacao = otimizarSeeds
      ? {
          criterio: criterioOtimizacao,
          seedsTestadas: seedsEfetivas,
          seedEscolhida: melhor.seed,
          totalApostas: melhor.apostas.length,
          cobertura: melhor.coberturaRestante?.garantiaPercentual ?? melhor.cobertura.garantiaPercentual,
          sobreposicaoMedia: melhor.sobreposicaoMedia,
          lucroTreino: melhor.backtestTreino ? lucroDe(melhor.backtestTreino) : null,
          lucroHoldout: melhor.backtestHoldout ? lucroDe(melhor.backtestHoldout) : null,
          holdoutConcursos: resultadosHoldout.length,
          candidatos: candidatosOrdenados,
        }
      : null;

    // CP-SAT: tenta reduzir o número de apostas a partir da solução heurística.
    // Roda sobre o universo restante (sem fixos/excluídos) e só substitui se
    // devolver uma solução válida com MENOS apostas e cobertura de 100%.
    let apostasBrutasFinal = melhor.apostasBrutas;
    let cpSatInfo: (CpSatFechamentoResult & { usado: boolean }) | null = null;
    const limiteInferiorSolver = calcularLimiteInferior(loteria, universoEfetivo, fixos, excluidos, k, tEfetivo);
    if (usarCpSat && !wheelApostas && !coverApostas && tEfetivo <= 5 && !temFiltrosTelaAtivos) {
      const fixosSet = new Set<number>(fixos);
      const excluidosSet = new Set<number>(excluidos);
      const universoRestante: number[] = universoEfetivo.filter((n: number) => !fixosSet.has(n) && !excluidosSet.has(n));
      const kRestante = k - fixos.length;
      const totalAlvosSolver = nCombinacoes(universoRestante.length, tEfetivo);
      const extras = apostasBrutasFinal
        .map(a => a.filter(n => !fixosSet.has(n) && !excluidosSet.has(n)))
        .filter(a => a.length === kRestante);
      if (totalAlvosSolver <= 200_000 && kRestante >= tEfetivo && universoRestante.length >= kRestante && extras.length > 1 && extras.length > limiteInferiorSolver) {
        const pool = tEfetivo <= 3 ? Math.max(500, extras.length + 200) : tEfetivo === 4 ? 400 : 300;
        await marcar({
          etapa: 'Solver CP-SAT',
          mensagem: `Otimizando com ${solver.toUpperCase()} (limite ${cpSatTimeLimit}s, 4 threads)...`,
          pct: 62,
        });
        const cp = await resolverFechamentoSolver({
          universo: universoRestante,
          k: kRestante,
          t: tEfetivo,
          extras,
          seed,
          pool,
          timeLimit: cpSatTimeLimit,
          threads: 4,
          maxApostas: maxApostas > 0 ? maxApostas : 0,
          upperBound: extras.length - 1,
          solver,
        });
        if (cp) {
          await marcar({
            etapa: 'Solver CP-SAT',
            mensagem: `Solver retornou ${cp.status}${cp.objective != null ? ` · ${cp.objective} aposta(s)` : ''}.`,
            pct: 68,
          });
          let usado = false;
          if (cp.bets.length > 0 && cp.bets.length < apostasBrutasFinal.length) {
            const apostasCp = cp.bets.map(b => [...fixos, ...b].sort((a, b) => a - b));
            const betsValidas = cp.bets.every(b =>
              b.length === kRestante
              && new Set(b).size === kRestante
              && b.every(n => universoRestante.includes(n))
            );
            const coberturaCp = verificarCobertura(apostasCp, universoCobertura, k, tEfetivo);
            const filtrosCpOk = apostasCp.every(a => aceitarFiltrosTela(a));
            if (betsValidas && coberturaCp.coberta && filtrosCpOk) {
              apostasBrutasFinal = apostasCp;
              usado = true;
            }
          }
          cpSatInfo = { ...cp, usado };
        }
      }
    }

    // -----------------------------------------------------------------------
    // Filtros PÓS-DESIGN: o design já foi gerado/validado; agora os filtros de
    // tela são aplicados em sequência sobre as apostas prontas, registrando
    // quantas cada um removeu. Antes disso os filtros desligavam o Lotto design
    // e caíam no guloso, devolvendo cobertura parcial sem dizer o motivo.
    // -----------------------------------------------------------------------
    await marcar({
      etapa: 'Filtros e redundância',
      mensagem: 'Aplicando filtros pós-design e removendo apostas redundantes...',
      pct: 72,
    });
    const etapasFiltro: EtapaFiltro[] = [];
    if (filtroRepetidas) {
      etapasFiltro.push({
        nome: `Repetidas do último concurso (${filtroRepetidas.min}-${filtroRepetidas.max})`,
        aceita: (a) => apostaSatisfazRepetidas(a, filtroRepetidas.numeros, filtroRepetidas.min, filtroRepetidas.max),
      });
    }
    if (filtrosCategorias.length) {
      etapasFiltro.push({
        nome: 'Filtros de categoria',
        aceita: (a) => apostaSatisfazCategorias(a, filtrosCategorias),
      });
    }
    if (filtrosExtrasNorm) {
      etapasFiltro.push({
        nome: 'Filtros da tela (comparativo/repetidos)',
        aceita: (a) => apostaSatisfazFiltrosExtras(a, filtrosExtrasNorm),
      });
    }

    const filtragem = aplicarFiltrosSequencial(apostasBrutasFinal, etapasFiltro);
    const removidasRepetidas = filtragem.etapas
      .filter(e => e.nome.startsWith('Repetidas'))
      .reduce((s, e) => s + e.removidas, 0);
    // Design podado: apostas removidas pelos filtros invalidam o piso declarado
    // do design; a garantia passa a depender da cobertura recalculada abaixo.
    const designPodado = origemLotto && filtragem.etapas.some(e => e.removidas > 0);

    let modoReparo = false;
    let reparoAdicionadas = 0;
    let apostas = filtragem.apostas;

    if (filtragem.vazioEm) {
      throw new Error(
        `O filtro "${filtragem.vazioEm}" removeu todas as ${apostasBrutasFinal.length} aposta(s) do fechamento. ` +
        'Relaxe a faixa desse filtro (ou desligue-o) para sobrar ao menos uma aposta.',
      );
    }

    // Redundantes: preserva a cobertura de t-subconjuntos. Pulado no lotto, cuja
    // remoção usa a semântica de t-subconjuntos e destruiria o piso do design.
    if (removerRedundantes && apostas.length > 1 && !origemLotto) {
      apostas = removerApostasRedundantes(apostas, universoEfetivo, k, tEfetivo);
    }

    // Reparo: a poda pode ter descoberto t-subconjuntos. Recompomos a cobertura
    // com blocos que ainda satisfaçam TODOS os filtros.
    // O reparo por t-subconjuntos é para cobertura clássica. Num lotto design
    // (mesmo podado) ele é o modelo errado e explode o número de apostas sem
    // garantir 100% (alguns t-subconjuntos ficam inalcançáveis sob o filtro).
    // O piso do design podado é re-verificado depois, em verificarLottoDesign.
    if (
      !usaCoverVerificado
      && !origemLotto
      && apostas.length
      && tEfetivo <= 10
      && (filtragem.etapas.some(e => e.removidas > 0) || filtrosCategorias.length > 0 || filtrosExtrasNorm)
    ) {
      const aceitarReparo = (a: number[]) => {
        if (filtroRepetidas && !apostaSatisfazRepetidas(a, filtroRepetidas.numeros, filtroRepetidas.min, filtroRepetidas.max)) return false;
        if (filtrosCategorias.length && !apostaSatisfazCategorias(a, filtrosCategorias)) return false;
        if (!apostaSatisfazFiltrosExtras(a, filtrosExtrasNorm)) return false;
        return true;
      };
      const livres = apostas.map(a => a.filter(n => !fixos.includes(n) && !excluidos.includes(n)));
      const reparado = completarCobertura({
        apostas: livres,
        universo: universoRestante,
        k: k - fixos.length,
        t: tEfetivo,
        maxApostas: maxApostasIlimitado(maxApostas) ? 0 : Math.max(maxApostas, apostas.length),
        seed,
        candidatosPool: 5000,
        aceitarBloco: (a) => aceitarReparo([...fixos, ...a]),
        limiteTempoMs: limitePorSeedEfetivo > 0
          ? Math.max(2000, Math.min(8000, limitePorSeedEfetivo))
          : 0,
      });
      if (reparado.length > apostas.length) {
        const antes = apostas.length;
        apostas = reparado.map(a => [...fixos, ...a].sort((a, b) => a - b));
        modoReparo = true;
        reparoAdicionadas = apostas.length - antes;
      }
    }
    if (!apostas.length) {
      throw new Error('Nenhuma aposta sobrou após os filtros. Reduza as restrições.');
    }

    let modo = modoSelecao || (lottoApostas
      ? 'lotto_design'
      : coverApostas
        ? 'cover_conhecido'
        : wheelApostas
          ? modoWheel
          : (otimizadoEfetivo ? 'guloso_amostrado + busca_local' : 'guloso_amostrado'));
    if (removerRedundantes && !origemLotto && escolhido?.origem !== 'cover' && escolhido?.origem !== 'wheel') modo += ' + remocao_redundantes';
    if (!wheelApostas && seedsEfetivas > 1) modo += ' + multi_seed';
    if (filtroRepetidas) modo += ' + filtro_repetidas';
    if (cpSatInfo?.usado) modo += ' + cp_sat';
    if (modoReparo) modo += ' + reparo_cobertura';
    if (garantiaCondicional) modo += ' + garantia_condicional';
    if (filtrosExtrasNorm) modo += ' + filtros_tela';

    if (usarSimulatedAnnealing && apostas.length > 1) {
      apostas = buscaLocalSimulatedAnnealing({
        apostas, universo: universoEfetivo, k, t: tEfetivo,
        maxIteracoes: 500,
        temperaturaInicial: 10,
        taxaResfriamento: 0.995,
        candidatosPool: 400,
        seed: buscaSeed,
        aceitarBloco: filtrosCategorias.length || filtrosExtrasNorm
          ? (a) => apostaSatisfazCategorias(a, filtrosCategorias) && apostaSatisfazFiltrosExtras(a, filtrosExtrasNorm)
          : undefined,
      });
      modo += ' + simulated_annealing';
    }

    // Otimização anti-redundância para apostas múltiplas (k > aposta simples):
    // reduz jogos simples repetidos mantendo a garantia do lotto design.
    // Protótipo restrito a Lotofácil/Mega-Sena, sem fixos e universo <= 30.
    type RedundanciaInfo = {
      antes: MetricasRedundancia;
      depois: MetricasRedundancia;
      movimentos: number;
      verificado: boolean;
      tempoMs: number;
    };
    let redundanciaInfo: RedundanciaInfo | null = null;
    let avisoRedundancia: string | null = null;
    const podeOtimizarRedundancia = otimizarRedundancia
      && (loteria === 'lotofacil' || loteria === 'megasena')
      && k > fcfg.dezenasPorAposta
      && fixos.length === 0
      && universoRestante.length <= 30
      && (origemLotto || Boolean(lottoInfo));
    if (podeOtimizarRedundancia) {
      const resRed = otimizarAntiRedundancia({
        blocos: apostas,
        universo: universoRestante,
        k,
        m: fcfg.dezenasSorteadas,
        t: tEfetivo,
        base: fcfg.dezenasPorAposta,
        seed,
        limiteTempoMs: limitePorSeedEfetivo > 0
          ? Math.min(20_000, Math.max(2_000, limitePorSeedEfetivo))
          : 0,
        maxIteracoes: 200,
      });
      redundanciaInfo = {
        antes: resRed.antes,
        depois: resRed.depois,
        movimentos: resRed.movimentos,
        verificado: resRed.verificado,
        tempoMs: resRed.tempoMs,
      };
      if (resRed.verificado && resRed.depois.repetidos < resRed.antes.repetidos) {
        apostas = resRed.blocos;
        avisoRedundancia =
          `Otimização anti-redundância (k=${k} > base ${fcfg.dezenasPorAposta}): jogos simples repetidos ` +
          `${resRed.antes.repetidos} → ${resRed.depois.repetidos} ` +
          `(distintos ${resRed.antes.jogosDistintos} → ${resRed.depois.jogosDistintos}; ` +
          `${resRed.movimentos} troca(s) de bloco; garantia preservada).`;
      } else if (resRed.motivo) {
        avisoRedundancia = `Otimização anti-redundância não aplicada: ${resRed.motivo}.`;
      } else {
        avisoRedundancia =
          `Otimização anti-redundância: nenhuma troca que reduza os ${resRed.antes.repetidos} jogo(s) simples repetido(s).`;
      }
    }

    await marcar({
      etapa: 'Verificando cobertura',
      mensagem: 'Conferindo cobertura de t-subconjuntos e garantia condicional...',
      pct: 80,
    }, 250);
    // A verificação plena custa apostas × C(k,t): só calcula quando é a métrica
    // que será exibida (sem garantia condicional, ou sem cobertura do restante).
    const coberturaRestante = calcularCoberturaRestante(apostas, universoEfetivo, fixos, excluidos, k, tEfetivo);
    const coberturaFull = garantiaCondicional && coberturaRestante
      ? null
      : verificarCobertura(apostas, universoCobertura, k, tEfetivo, fcfg.dezenasPorAposta, fcfg.precoBase);
    const cobertura = (garantiaCondicional ? coberturaRestante : coberturaFull) ?? coberturaRestante ?? coberturaFull!;

    // Design podado pelos filtros: recalcula o piso REAL das apostas restantes
    // sobre o universo residual (mesma varredura C(v′,m′) do Lotto design).
    // Não usamos cobertura de t-subconjuntos: um lotto design nunca cobre todos
    // os t-subconjuntos, e filtros de aposta podem tornar alguns inalcançáveis.
    // O que interessa é o pior caso de acertos em um sorteio de m dezenas.
    let pisoPodado: number | null = null;
    if (designPodado && origemLotto) {
      try {
        const kRest = k - fixos.length;
        const mLivres = fcfg.dezenasSorteadas - fixos.length;
        const livres = apostas
          .map(a => a.filter(n => !fixos.includes(n) && !excluidos.includes(n)))
          .filter(a => a.length === kRest);
        const alvosPodado = mLivres > 0 ? nCombinacoes(universoRestante.length, mLivres) : 0;
        if (
          livres.length
          && mLivres > 0
          && mLivres <= universoRestante.length
          && universoRestante.length <= 30
          && alvosPodado <= 2_000_000
        ) {
          const vr = verificarLottoDesign(livres, universoRestante, kRest, mLivres, 0);
          pisoPodado = fixos.length + vr.piso;
          if (lottoInfo) {
            lottoInfo = {
              ...lottoInfo,
              v: universoRestante.length,
              k: kRest,
              m: mLivres,
              blocos: apostas.length,
              piso: vr.piso,
              pisoTotal: fixos.length + vr.piso,
              alvos: vr.alvos,
              fonte: `${lottoInfo.fonte} (podado por filtros)`,
              verificado: true,
            };
          }
        }
      } catch { /* mantém o piso declarado */ }
    }

    // 422 quando não há garantia de 100% e o usuário não permitiu parcial (corrige L5/L9).
    // Para lotto design a garantia é o piso de acertos (piso >= t), não a
    // cobertura de t-subconjuntos; o `escolher` já filtra piso >= t.
    const ehLotto = escolhido?.origem === 'lotto_exato' || escolhido?.origem === 'lotto_t_maior' || escolhido?.origem === 'lotto_derivado' || escolhido?.origem === 'dual_t1' || Boolean(lottoInfo);
    const coberturaPct = cobertura?.garantiaPercentual ?? 0;
    // Camada de trevos (+Milionária): expande o design de dezenas em produto
    // com o covering de trevos ANTES de custo/resposta. A cobertura de dezenas
    // já foi verificada acima sobre os blocos únicos; a camada paralela é
    // verificada exaustivamente em `expandirTrevos` (15 sorteios de trevos).
    const apostasDezenasFinal = apostas;
    const expansaoFinal = expandirTrevos(apostasDezenasFinal);
    apostas = expansaoFinal.apostas;
    if (lottoInfo) lottoInfo = { ...lottoInfo, blocos: apostas.length };
    const custo = relatorioCusto(apostas, k, fcfg.dezenasPorAposta, fcfg.precoBase);
    if (cobertura) cobertura.custoEstimado = custo.custoTotal;
    if (coberturaRestante) coberturaRestante.custoEstimado = custo.custoTotal;
    if (!permitirParcial && !ehLotto && coberturaPct < 100) {
      const diagnosticoFiltros = filtragem.etapas.length > 0
        ? ' Filtros pós-design: ' + filtragem.etapas
            .map(e => `${e.nome} -${e.removidas} (restam ${e.restantes})`)
            .join(' · ') + '.'
        : '';
      const mensagemParcial = (querLottoDesign
        ? `Cobertura de t-subconjuntos parcial: ${coberturaPct.toFixed(2)}% (alvo 100%). O piso Lotto de ${tEfetivo} acerto(s) em todos os sorteios não foi verificado.`
        : `Cobertura de t-subconjuntos parcial: ${coberturaPct.toFixed(2)}% (alvo 100%). A garantia de ${tEfetivo} acerto(s) para todos os sorteios não foi confirmada.`)
        + diagnosticoFiltros;
      const distribuicaoAcertos = calcularDistribuicaoAcertos({
        apostas,
        universo: universoEfetivo,
        excluidos,
        fixos,
        k,
        m: fcfg.dezenasSorteadas,
        condicional: garantiaCondicional,
      });
      return NextResponse.json(
        {
          sucesso: false,
          parcial: true,
          error: mensagemParcial,
          regime,
          garantiaParcial: coberturaPct,
          metricaParcial: 'covering_t_subsets',
          lottoPisoVerificado: false,
          // Disponibiliza as apostas geradas mesmo quando não satisfazem a
          // garantia. O cliente deve mostrá-las com o aviso e nunca rotulá-las
          // como fechamento garantido.
          apostas,
          trevos: expansaoFinal.trevos,
          trevosInfo: expansaoFinal.trevosInfo,
          redundancia: redundanciaInfo,
          totalApostas: apostas.length,
          cobertura,
          coberturaRestante,
          distribuicaoAcertos,
          custo,
          modo,
          seedUsado: melhor.seed,
          t,
          tEfetivo,
          garantiaCondicional,
          filtrosAplicados: filtragem.etapas,
          // Sem garantia confirmada: informa a tupla e a condição, mas não
          // rotula como garantia.
          tupla: { v: tc.v, k: tc.k, m: tc.m, t: tc.t },
          p: probabilidadeGarantia(
            fcfg.totalNumeros,
            fcfg.dezenasSorteadas,
            k,
            t,
            fixos.length,
            excluidos.length,
            garantiaCondicional,
          ).p,
        },
        { status: 422 },
      );
    }
    const lbBase = escolhido?.limiteInferior ?? lottoInfo?.limiteInferior ?? calcularLimiteInferior(loteria, universoEfetivo, fixos, excluidos, k, tEfetivo);
    // O produto com trevos multiplica também o limite inferior (o covering de
    // trevos usado é o mínimo para o alvo escolhido).
    const lbRegime = lbBase * fatorTrevos;
    // Piso real quando a exclusão se confirma: o universo encolhe e o pior caso
    // pode garantir mais acertos do que o alvo nominal t.
    const pisoCondicional = excluidos.length > 0
      ? calcularPisoCondicional(apostas, universoEfetivo, fixos, excluidos, k, fcfg.dezenasSorteadas)
      : null;

    let backtestFinal: BacktestFechamentoResult | null = null;
    if (resultadosHistoricos && (incluirBacktest || priorizarPremios)) {
      backtestFinal = rodarBacktestCandidato(apostasDezenasFinal, resultadosHistoricos);
    }

    const avisos: string[] = [];
    if (avisoFiltrosPosicionaisIgnorados) avisos.push(avisoFiltrosPosicionaisIgnorados);
    if (avisoRedundancia) avisos.push(avisoRedundancia);
    if (wlsInfo) {
      avisos.push(
        `Busca local WLS: ${wlsInfo.iniciais} → ${wlsInfo.finais} bloco(s) ` +
        `(${wlsInfo.movimentos} troca(s), ${wlsInfo.tempoMs} ms, cobertura 100% verificada).`,
      );
    }
    avisos.push(...avisoTrevos(expansaoFinal.trevosInfo));
    if (avisoLimitePratico) avisos.push(avisoLimitePratico);
    if (forcarLimitePratico) {
      avisos.push(
        'Modo forçado: os limites práticos de apostas/verificação foram ' +
        'ignorados; a geração pode demorar e a cobertura pode ficar parcial. Use ' +
        '"Baixar .txt" para exportar.',
      );
    }
    if (avisoHistorico) avisos.push(avisoHistorico);
    if (garantiaCondicional) {
      if (lottoInfo) {
        avisos.push(
          `Garantia CONDICIONAL: ${lottoInfo.pisoTotal} acertos valem apenas se os ${fixos.length} fixos forem sorteados. ` +
          `O design verifica C(${lottoInfo.v},${lottoInfo.m}) = ${lottoInfo.alvos.toLocaleString('pt-BR')} sorteios do universo restante. ` +
          'Se algum fixo não sair, não há garantia.',
        );
      } else {
        avisos.push(`Garantia CONDICIONAL: ${t} acertos valem apenas se os ${fixos.length} fixos forem sorteados. A cobertura verifica C(${universoRestante.length},${k - fixos.length},${tEfetivo}) = ${coberturaRestante?.tSubsetsTotal ?? 0} alvos. Se algum fixo não sair, não há garantia.`);
      }
      if (fixos.length >= t) {
        avisos.push(`Com ${fixos.length} fixos ≥ t=${t}, os próprios fixos já garantem ${t} acertos se todos saírem; o cover reduzido cobre ${tEfetivo} acerto(s) adicional(is) por segurança.`);
      }
    }
    if (excluidos.length > 0) {
      const pisoTxt = pisoCondicional
        ? ` Piso real quando a condição vale: ${pisoCondicional.pisoTotal} acerto(s)${pisoCondicional.pisoTotal > t ? ` (maior que o alvo t=${t}, porque o universo efetivo tem só ${pisoCondicional.universoEfetivo} dezena(s))` : ''}.`
        : '';
      avisos.push(
        `Garantia condicional aos excluídos: a garantia de ${t} acerto(s) pressupõe que os ${excluidos.length} excluído(s) não sejam sorteados ` +
        `(universo efetivo de ${universoRestante.length} dezena(s)). Se algum excluído sair, a garantia pode não valer.` +
        pisoTxt,
      );
    }
    if (coverInfo) {
      const tipo = coverInfo.verificado
        ? 'verificada'
        : coverInfo.blocos === coverInfo.limiteInferior
          ? 'ótima (provada)'
          : 'conhecida';
      avisos.push(`Cobertura ${tipo}${coverInfo.permutado ? ' (permutada para os filtros)' : ''}: ${coverInfo.blocos} blocos para C(${coverInfo.v},${coverInfo.k},${coverInfo.t}) · ${coverInfo.fonte}.`);
    }
    if (lottoInfo) {
      const designMaisForte = lottoInfo.t > tEfetivo;
      avisos.push(
        `Lotto design L(${lottoInfo.v},${lottoInfo.k},${lottoInfo.m},${lottoInfo.t}): ${lottoInfo.blocos} apostas. ` +
        `Piso garantido de ${lottoInfo.pisoTotal} acerto(s)${fixos.length ? ` (${fixos.length} fixos + ${lottoInfo.piso})` : ''} ` +
        `para qualquer um dos ${lottoInfo.alvos.toLocaleString('pt-BR')} sorteios possíveis` +
        `${excluidos.length > 0 ? ` do universo sem os ${excluidos.length} excluído(s) — garantia condicional: se alguma excluída sair, não há garantia` : ''}` +
        `${lottoInfo.verificado ? ', verificado exaustivamente' : ''}. ` +
        `O cover equivalente C(${lottoInfo.v},${lottoInfo.k},${lottoInfo.t}) exigiria a cobertura de todo t-subconjunto, que é uma exigência mais forte que o sorteio real.` +
        `${designMaisForte ? ` Design mais forte reaproveitado: garante ${lottoInfo.pisoTotal} acerto(s) mesmo com alvo t=${t}; reduzir o alvo não aumenta o custo.` : ''}`,
      );
    }
    if (usarLottoDesign && lottoIgnorado) {
      avisos.push(`Lotto design não usado: ${lottoIgnorado.motivo}.`);
    }
    if (maxApostas === 0 && !coverInfo && !lottoInfo) {
      avisos.push(
        `Máx. apostas=0: sem limite de apostas, mas o pool de candidatos é limitado a ` +
        `${LIMITE_POOL_CANDIDATOS_ILIMITADO.toLocaleString('pt-BR')}.`,
      );
    }
    if (fcfg.avisoVolume && !coverInfo && maxApostas === 0 && universoEfetivo.length >= 40) avisos.push(fcfg.avisoVolume);
    // Diagnóstico dos filtros pós-design: quantas apostas cada um removeu.
    if (filtragem.etapas.length > 0) {
      const detalhe = filtragem.etapas
        .map(e => `${e.nome}: -${e.removidas} (restam ${e.restantes})`)
        .join(' · ');
      avisos.push(`Filtros pós-design aplicados sobre ${apostasBrutasFinal.length} aposta(s): ${detalhe}.`);
    }
    if (designPodado) {
      const pisoTxt = pisoPodado !== null
        ? `Piso re-verificado por força bruta sobre os ${lottoInfo?.alvos?.toLocaleString('pt-BR') ?? 'C(v′,m′)'} sorteios restantes: ${pisoPodado} acerto(s)`
        : 'Piso não re-verificado (universo grande demais para varredura no request)';
      const perda = pisoPodado !== null && pisoPodado < t
        ? ` Os filtros reduziram o piso abaixo do alvo t=${t}.`
        : '';
      avisos.push(
        `O Lotto design foi podado pelos filtros. ${pisoTxt}.${perda} ` +
        'Isso é diferente de cobertura de t-subconjuntos: um lotto design nunca cobre todos os t-subconjuntos.',
      );
    }
    if (modoReparo) {
      avisos.push(`Reparo de cobertura: +${reparoAdicionadas} aposta(s) válidas para restaurar 100% dos t-subconjuntos.`);
    }
    if (filtrosExtrasNorm) {
      const partes: string[] = [];
      if (filtrosExtrasNorm.colunas) partes.push('colunas posicionais');
      if (filtrosExtrasNorm.linhas) partes.push('linhas posicionais');
      if (filtrosExtrasNorm.comparativo) partes.push('comparativo');
      if (filtrosExtrasNorm.repetidos3) partes.push('repetidos dos 3 sorteios');
      if (partes.length > 0) avisos.push(`Filtros da tela aplicados: ${partes.join(', ')}.`);
    }
    // No lotto design a cobertura de t-subconjuntos não é 100% por construção:
    // a garantia é sobre os sorteios possíveis, não sobre os t-subconjuntos.
    if (coberturaRestante && !coberturaRestante.coberta && !lottoInfo) {
      if (maxApostasIlimitado(maxApostas)) {
        const kRem = k - fixos.length;
        const vRem = universoRestante.length;
        const minimoCompleto = kRem === tEfetivo && vRem >= tEfetivo
          ? nCombinacoes(vRem, tEfetivo)
          : null;
        avisos.push(
          `Cobertura parcial: no modo 0 (sem limite) a geração encerra ao cobrir todos os t-subconjuntos ` +
          `ou ao esgotar o pool de ${LIMITE_POOL_CANDIDATOS_ILIMITADO.toLocaleString('pt-BR')} candidatos. ` +
          `Nesta geração: ${coberturaRestante.tSubsetsCobertos.toLocaleString('pt-BR')}/` +
          `${coberturaRestante.tSubsetsTotal.toLocaleString('pt-BR')} ` +
          `(${coberturaRestante.garantiaPercentual.toFixed(2)}%).` +
          (minimoCompleto !== null
            ? ` Com t=k=${kRem}, a cobertura completa exige C(${vRem},${tEfetivo}) = ` +
              `${minimoCompleto.toLocaleString('pt-BR')} apostas — não há redução.`
            : '') +
          ' Reduza o universo (fixos/excluídos) ou o alvo t para buscar 100%.',
        );
      } else {
        avisos.push('A cobertura do universo restante não ficou em 100%. Reduza filtros ou aumente o limite de apostas.');
      }
      if (filtrosExtrasNorm) {
        avisos.push('Os filtros da tela restringem a composição das apostas; alguns t-subconjuntos podem ser inalcançáveis com eles.');
      }
    }
    if (!wheelApostas && seedsEfetivas > 1 && !otimizarSeeds) {
      avisos.push(`Foram testadas ${seedsEfetivas} seed(s); o tempo limite foi dividido entre elas.`);
    }
    if (otimizarSeeds) {
      if (wheelApostas || coverApostas) {
        avisos.push('Otimização de seeds não se aplica: cover/wheel determinístico.');
      } else if (criterioOtimizacao === 'backtest' || criterioOtimizacao === 'equilibrado') {
        if (!resultadosHistoricos) {
          avisos.push('Sem histórico para o backtest; a otimização usou apenas nº de apostas/sobreposição.');
        } else {
          avisos.push(`Otimização de seeds: ${seedsEfetivas} testados · treino ${resultadosTreino?.length ?? 0} concursos · holdout ${resultadosHoldout.length} concursos.`);
        }
      } else {
        avisos.push(`Otimização de seeds: ${seedsEfetivas} testados (critério ${criterioOtimizacao}).`);
      }
    }
    if (cpSatInfo) {
      const rotuloSolver = cpSatInfo.solver === 'cp_sat' ? 'CP-SAT' : cpSatInfo.solver;
      if (cpSatInfo.usado) {
        avisos.push(`${rotuloSolver} reduziu de ${melhor.apostasBrutas.length} para ${apostasBrutasFinal.length} aposta(s) (status ${cpSatInfo.status}).`);
      } else if (cpSatInfo.error) {
        avisos.push(`${rotuloSolver} indisponível/não melhorou: ${cpSatInfo.error}`);
      } else if (cpSatInfo.status === 'UNKNOWN') {
        avisos.push(`${rotuloSolver} atingiu o limite de ${cpSatTimeLimit}s sem melhorar (UNKNOWN); heurístico mantido.`);
      } else if (cpSatInfo.status === 'INFEASIBLE') {
        avisos.push(`${rotuloSolver} não encontrou solução com menos apostas (INFEASIBLE); heurístico mantido.`);
      } else {
        avisos.push(`${rotuloSolver} não melhorou a solução (status ${cpSatInfo.status}).`);
      }
    }

    if (chaveCache) {
      cacheSalvar(chaveCache, {
        parametros: { v: universoEfetivo.length, k, t: tEfetivo, maxApostas, seed, otimizado },
        apostas,
        cobertura,
        geradoEm: new Date().toISOString(),
      });
    }

    // Contrato L1: sempre informar a tupla, a probabilidade da condição e se o
    // número de apostas é provadamente mínimo.
    const { p: probCondicao, condicional: garantiaEhCondicional } = probabilidadeGarantia(
      fcfg.totalNumeros,
      fcfg.dezenasSorteadas,
      k,
      t,
      fixos.length,
      excluidos.length,
      garantiaCondicional,
    );
    // Trivial/fixos_bastam retornam antes; aqui só resta prova por construção
    // (dual_t1) ou por LB = blocos.
    const otimoPorConstrucao = escolhido?.origem === 'dual_t1';
    const otimo = otimoPorConstrucao || (lbRegime > 0 && apostas.length === lbRegime);
    const gap = otimo || lbRegime <= 0 ? null : Math.round((apostas.length / lbRegime) * 100) / 100;
    const tuplaFinal = { v: tc.v, k: tc.k, m: tc.m, t: tc.t };

    await marcar({
      etapa: 'Finalizando',
      mensagem: multicenario
        ? 'Calculando garantia multicenário e distribuição de acertos...'
        : 'Calculando distribuição de acertos e montando resposta...',
      pct: 90,
    }, 300);
    const respostaFinal = montarRespostaFinal({
      loteria,
      universo: universoEfetivo,
      fixos,
      excluidos,
      filtrosCategorias,
      k,
      t,
      dezenasSorteadas: fcfg.dezenasSorteadas,
      garantiaCondicional,
      tEfetivo,
      ordenacaoApostas,
      multicenario,
      modo,
      wheelUsado: Boolean(wheelApostas),
      regime,
      garantia: escolhido
        ? {
            tipo: escolhido.origem === 'cover' ? 'cover' : escolhido.origem === 'trivial' ? 'trivial' : 'lotto',
            // Poda por filtros: vale o piso re-verificado, não o declarado.
            ok: (pisoPodado ?? escolhido.piso) >= t,
            piso: pisoPodado ?? escolhido.piso,
            alvos: pisoPodado !== null && lottoInfo ? lottoInfo.alvos : nCombinacoes(tc.v, tc.m),
            falhas: 0,
            tupla: tuplaFinal,
            p: probCondicao,
            condicional: garantiaEhCondicional,
            otimo,
            gap,
            trevos: expansaoFinal.trevosInfo
              ? {
                  alvo: expansaoFinal.trevosInfo.alvo,
                  piso: expansaoFinal.trevosInfo.piso,
                  coberto: expansaoFinal.trevosInfo.coberto,
                }
              : null,
          }
        : lottoInfo
          ? {
              tipo: 'lotto',
              ok: lottoInfo.piso >= tEfetivo,
              piso: lottoInfo.pisoTotal,
              alvos: lottoInfo.alvos,
              falhas: 0,
              tupla: tuplaFinal,
              p: probCondicao,
              condicional: garantiaEhCondicional,
              otimo,
              gap,
              trevos: expansaoFinal.trevosInfo
                ? {
                    alvo: expansaoFinal.trevosInfo.alvo,
                    piso: expansaoFinal.trevosInfo.piso,
                    coberto: expansaoFinal.trevosInfo.coberto,
                  }
                : null,
            }
          : undefined,
      apostas,
      trevos: expansaoFinal.trevos,
      trevosInfo: expansaoFinal.trevosInfo,
      redundancia: redundanciaInfo,
      cobertura,
      coberturaRestante,
      limiteInferior: lbRegime,
      custo,
      seedUsado: melhor.seed,
      seeds: seedsEfetivas,
      filtroRepetidas,
      removidasRepetidas,
      filtrosAplicados: etapasFiltro.length > 0 ? filtragem.etapas : undefined,
      aviso: avisos.length ? avisos.join(' | ') : undefined,
      backtest: backtestFinal,
      tempoGeracaoMs: Date.now() - inicioRequisicao,
      cpSat: cpSatInfo,
      coverConhecido: coverInfo,
      lottoDesign: lottoInfo,
      lottoIgnorado,
      pisoCondicional,
      otimizacao,
    });
    finalizarProgresso(progressoId, {
      status: 'concluido',
      etapa: 'Concluído',
      mensagem: 'Fechamento concluído.',
      resumo: { modo, totalApostas: apostas.length, tempoMs: Date.now() - inicioRequisicao },
    });
    return NextResponse.json(respostaFinal);
  } catch (error: any) {
    finalizarProgresso(progressoId, {
      status: 'erro',
      etapa: 'Erro',
      erro: error?.message || 'Erro desconhecido',
    });
    return NextResponse.json({ sucesso: false, error: error?.message || "Erro desconhecido" }, { status: 400 });
  }
}
