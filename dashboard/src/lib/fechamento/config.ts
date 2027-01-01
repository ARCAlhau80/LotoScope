export interface FechamentoConfig {
  id: string;
  nome: string;
  totalNumeros: number;
  kPadrao: number;
  tPadrao: number;
  kMin: number;
  kMax: number;
  tMax: number;
  /** Quantidade de dezenas da aposta simples (base para custo). */
  dezenasPorAposta: number;
  /** Quantidade de dezenas sorteadas por concurso. */
  dezenasSorteadas: number;
  /** Preço da aposta simples. */
  precoBase: number;
  faixasPremio: number[];
  premios: Record<number, number>;
  repetidasPadrao: string;
  maxApostasMax: number;
  tooltipReceita: string;
  avisoVolume?: string;
  /** Quantidade de trevos disponíveis (ex.: 6 na +Milionária). */
  trevosTotal?: number;
  /** Trevos escolhidos em cada aposta (ex.: 2 na +Milionária). */
  trevosPorAposta?: number;
  /** Piso de trevos garantido por padrão (0 = sem garantia). */
  trevosAlvoPadrao?: number;
  /** Maior piso de trevos que o fechamento garante (<= trevosPorAposta). */
  trevosAlvoMax?: number;
  /**
   * Premiação 2D por (acertos de dezenas + acertos de trevos), chave
   * "dezenas+trevos". Usada no backtest e na exibição de referência.
   */
  premiosTrevos?: Record<string, number>;
}

const PREMIOS_LOTOFACIL: Record<number, number> = {
  11: 7,
  12: 14,
  13: 35,
  14: 2400,
  15: 2_250_000,
};

const PREMIOS_MEGASENA: Record<number, number> = {
  4: 800,
  5: 30_000,
  6: 50_000_000,
};

const PREMIOS_DIADESORTE: Record<number, number> = {
  4: 5,
  5: 25,
  6: 2_000,
  7: 1_500_000,
};

const PREMIOS_QUINA: Record<number, number> = {
  2: 5,
  3: 150,
  4: 10_000,
  5: 10_000_000,
};

const PREMIOS_DUPLASENA: Record<number, number> = {
  3: 3,
  4: 120,
  5: 5_000,
  6: 1_500_000,
};

const PREMIOS_LOTOMANIA: Record<number, number> = {
  0: 500,
  15: 8,
  16: 35,
  17: 200,
  18: 2_100,
  19: 60_000,
  20: 3_000_000,
};

const PREMIOS_TIMEMANIA: Record<number, number> = {
  3: 3.5,
  4: 10.5,
  5: 1_500,
  6: 30_000,
  7: 3_000_000,
};

/** Prêmios de referência da +Milionária por acertos de dezenas (fallback sem trevos). */
const PREMIOS_MAISMILIONARIA: Record<number, number> = {
  2: 6,
  3: 24,
  4: 1_500,
  5: 10_000,
  6: 100_000,
};

/** Prêmios de referência da +Milionária por (dezenas+trevos). */
const PREMIOS_MAISMILIONARIA_TREVOS: Record<string, number> = {
  '6+2': 10_000_000,
  '6+1': 100_000,
  '6+0': 100_000,
  '5+2': 50_000,
  '5+1': 10_000,
  '5+0': 10_000,
  '4+2': 3_000,
  '4+1': 1_500,
  '4+0': 1_500,
  '3+2': 50,
  '3+1': 24,
  '2+2': 12,
  '2+1': 6,
};

/** Teto de apostas para o modo de cobertura completa por enumeração. */
export const LIMITE_COBERTURA_COMPLETA = 200_000;

export const FECHAMENTOS: Record<string, FechamentoConfig> = {  lotofacil: {
    id: 'lotofacil',
    nome: 'Lotofácil',
    totalNumeros: 25,
    kPadrao: 15,
    tPadrao: 11,
    kMin: 3,
    kMax: 25,
    tMax: 15,
    dezenasPorAposta: 15,
    dezenasSorteadas: 15,
    precoBase: 3.5,
    faixasPremio: [11, 12, 13, 14, 15],
    premios: PREMIOS_LOTOFACIL,
    repetidasPadrao: '7-10',
    maxApostasMax: 200000,
    tooltipReceita:
      'Receita recomendada: k=15, t=3, Máx. apostas=0, filtros de categoria e repetidas desligados para 100%. t=3 usa cover ótimo/consagrado; t=4–8 usa o melhor cover conhecido e t=9–12 cover gerado/verificado (milhares de apostas). t≥13 só por exportação. O solver só entra quando não existe cover para o (v,k,t). Use Backtest para comparar 14/15.',
  },
  megasena: {
    id: 'megasena',
    nome: 'Mega-Sena',
    totalNumeros: 60,
    kPadrao: 6,
    tPadrao: 4,
    kMin: 6,
    kMax: 20,
    tMax: 6,
    dezenasPorAposta: 6,
    dezenasSorteadas: 6,
    precoBase: 6.0,
    faixasPremio: [4, 5, 6],
    premios: PREMIOS_MEGASENA,
    repetidasPadrao: '2-4',
    maxApostasMax: 50000,
    tooltipReceita:
      'Receita recomendada: k=6, t=4 ou 5, Máx. apostas=0, filtros desligados para 100%. Para v=60 o fechamento gera milhares de apostas e custa dezenas/centenas de milhares de reais. Reduza o universo com fixos/excluídos (ex.: v=15–25) ou use k maior. Com 30 excluídos (v=30), t=4 usa L(30,6,6,4)=391; t=3 usa L(30,6,6,3)=39 (não garante prêmio). Use Backtest para ver a distribuição de 4/5/6 acertos.',
    avisoVolume:
      'Mega-Sena com v=60 e t>=4 gera milhares de apostas. Reduza o universo com fixos/excluídos ou aumente k para diminuir o custo.',
  },
  diadesorte: {
    id: 'diadesorte',
    nome: 'Dia de Sorte',
    totalNumeros: 31,
    kPadrao: 7,
    tPadrao: 5,
    kMin: 7,
    kMax: 15,
    tMax: 7,
    dezenasPorAposta: 7,
    dezenasSorteadas: 7,
    precoBase: 2.5,
    faixasPremio: [4, 5, 6, 7],
    premios: PREMIOS_DIADESORTE,
    repetidasPadrao: '1-3',
    maxApostasMax: 20000,
    tooltipReceita:
      'Receita recomendada: k=7, t=5, Máx. apostas=200, filtros desligados para 100%. Com v=15–20 e t=5–6 o lotto design costuma reduzir bem o número de apostas. Para v=31 o fechamento cresce muito: reduza o universo com fixos/excluídos ou use o lotto design.',
    avisoVolume:
      'Dia de Sorte com v=31 e t>=5 gera milhares de apostas. Reduza o universo com fixos/excluídos ou use o lotto design.',
  },
  quina: {
    id: 'quina',
    nome: 'Quina',
    totalNumeros: 80,
    kPadrao: 5,
    tPadrao: 3,
    kMin: 5,
    kMax: 15,
    tMax: 5,
    dezenasPorAposta: 5,
    dezenasSorteadas: 5,
    precoBase: 3.0,
    faixasPremio: [2, 3, 4, 5],
    premios: PREMIOS_QUINA,
    repetidasPadrao: '0-2',
    maxApostasMax: 200000,
    tooltipReceita:
      'Receita recomendada: k=5, t=3, Máx. apostas=200, filtros desligados para 100%. Com t=4 ou 5 reduza bastante o universo usando fixos/excluídos: v=40 já exige milhares de apostas para garantir 4. O lotto design ajuda quando v ≤ 30.',
    avisoVolume:
      'Quina com v=80 e t>=4 gera milhares de apostas. Reduza o universo com fixos/excluídos ou use o lotto design.',
  },
  duplasena: {
    id: 'duplasena',
    nome: 'Dupla Sena',
    totalNumeros: 50,
    kPadrao: 6,
    tPadrao: 4,
    kMin: 6,
    kMax: 15,
    tMax: 6,
    dezenasPorAposta: 6,
    dezenasSorteadas: 6,
    precoBase: 3.0,
    faixasPremio: [3, 4, 5, 6],
    premios: PREMIOS_DUPLASENA,
    repetidasPadrao: '1-3',
    maxApostasMax: 50000,
    tooltipReceita:
      'Receita recomendada: k=6, t=4, Máx. apostas=200, filtros desligados para 100%. A Dupla Sena tem dois sorteios por concurso; este fechamento considera um sorteio por vez (o dashboard confere o primeiro).',
    avisoVolume:
      'Dupla Sena com v=50 e t>=4 gera milhares de apostas. Reduza o universo com fixos/excluídos.',
  },
  lotomania: {
    id: 'lotomania',
    nome: 'Lotomania',
    totalNumeros: 100,
    kPadrao: 50,
    tPadrao: 15,
    kMin: 50,
    kMax: 50,
    tMax: 20,
    dezenasPorAposta: 50,
    dezenasSorteadas: 20,
    precoBase: 3.0,
    faixasPremio: [0, 15, 16, 17, 18, 19, 20],
    premios: PREMIOS_LOTOMANIA,
    repetidasPadrao: '5-15',
    maxApostasMax: 200000,
    tooltipReceita:
      'Receita recomendada: k=50, t=15, Máx. apostas=200. A Lotomania tem aposta única de 50 dezenas e sorteia 20; reduzir o universo (fixos/excluídos) é essencial para viabilizar o fechamento.',
    avisoVolume:
      'Lotomania com v=100 e t>=15 gera milhares de apostas. Reduza o universo com fixos/excluídos.',
  },
  timemania: {
    id: 'timemania',
    nome: 'Timemania',
    totalNumeros: 80,
    kPadrao: 10,
    tPadrao: 3,
    kMin: 10,
    kMax: 10,
    tMax: 7,
    dezenasPorAposta: 10,
    dezenasSorteadas: 7,
    precoBase: 3.5,
    faixasPremio: [3, 4, 5, 6, 7],
    premios: PREMIOS_TIMEMANIA,
    repetidasPadrao: '0-3',
    maxApostasMax: 50000,
    tooltipReceita:
      'Receita recomendada: k=10, t=3, Máx. apostas=200. A Timemania sorteia 7 números e 1 Time do Coração; este fechamento cobre apenas os números. O Time do Coração não entra na garantia.',
    avisoVolume:
      'Timemania com v=80 e t>=4 gera milhares de apostas. Reduza o universo com fixos/excluídos.',
  },
  maismilionaria: {
    id: 'maismilionaria',
    nome: 'Mais Milionária',
    totalNumeros: 50,
    kPadrao: 6,
    tPadrao: 3,
    kMin: 6,
    kMax: 12,
    tMax: 6,
    dezenasPorAposta: 6,
    dezenasSorteadas: 6,
    precoBase: 6.0,
    faixasPremio: [2, 3, 4, 5, 6],
    premios: PREMIOS_MAISMILIONARIA,
    premiosTrevos: PREMIOS_MAISMILIONARIA_TREVOS,
    trevosTotal: 6,
    trevosPorAposta: 2,
    trevosAlvoPadrao: 1,
    trevosAlvoMax: 2,
    repetidasPadrao: '1-3',
    maxApostasMax: 50000,
    tooltipReceita:
      'Receita recomendada: k=6, t=3, trevos=1 e Máx. apostas=0. O fechamento de dezenas é o covering C(v,k,t); a garantia de trevos é um segundo covering C(6,2,s) multiplicado em produto: s=0 → 1× apostas, s=1 → 3× (garante ≥ 1 trevo), s=2 → 15× (garante os 2 trevos). Cada aposta custa R$ 6,00 (k=6). No universo cheio (v=50) t=3 gera ~1.900 blocos × 3 trevos; para t=4 reduza o universo com fixos/excluídos (ex.: v=20–25) ou use k maior. Filtros desligados para 100%.',
    avisoVolume:
      'Mais Milionária com v=50 e t>=4 gera milhares de blocos de dezenas (e cada bloco é multiplicado pelos trevos). Reduza o universo com fixos/excluídos ou use t menor.',
  },
};

export function getFechamentoConfig(loteriaId: string): FechamentoConfig {
  return FECHAMENTOS[loteriaId] ?? FECHAMENTOS.lotofacil;
}

export function loteriasComFechamento(): string[] {
  return Object.keys(FECHAMENTOS);
}

/**
 * true quando a loteria tem configuração de fechamento própria.
 * Use antes de getFechamentoConfig em entrada externa: o fallback silencioso
 * para Lotofácil faria um pedido de Super Sete devolver v=25/m=15.
 */
export function temFechamento(loteriaId: string): boolean {
  return Object.prototype.hasOwnProperty.call(FECHAMENTOS, loteriaId);
}

/** Garante que k/t estão dentro dos limites da loteria. */
export function normalizarKt(
  cfg: FechamentoConfig,
  k: number,
  t: number,
): { k: number; t: number } {
  const kk = Math.max(cfg.kMin, Math.min(cfg.kMax, Math.trunc(k) || cfg.kPadrao));
  const tt = Math.max(1, Math.min(Math.min(cfg.tMax, kk), Math.trunc(t) || cfg.tPadrao));
  return { k: kk, t: tt };
}

/** Texto de referência de prêmios para a UI. */
export function textoPremios(cfg: FechamentoConfig): string {
  if (cfg.premiosTrevos && Object.keys(cfg.premiosTrevos).length > 0) {
    return Object.entries(cfg.premiosTrevos)
      .map(([k, v]) => {
        const [dezenas, trevos] = k.split('+');
        return `${dezenas} dezena(s)+${trevos} trevo(s)=R$ ${v.toLocaleString('pt-BR')}`;
      })
      .join(' · ');
  }
  return cfg.faixasPremio
    .map(f => `${f}=R$ ${(cfg.premios[f] ?? 0).toLocaleString('pt-BR')}`)
    .join(' · ');
}
