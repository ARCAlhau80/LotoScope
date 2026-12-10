/** Tipos da Loteca (loteria esportiva: 14 jogos, resultados 1/X/2). */

export type Prognostico = '1' | 'X' | '2';

export const PROGNOSTICOS: readonly Prognostico[] = ['1', 'X', '2'] as const;

export const JOGOS_LOTECA = 14;

/** Situação de um jogo conforme a fonte de placar (ESPN). */
export type SituacaoJogo = 'agendado' | 'em_andamento' | 'encerrado';

export interface JogoLoteca {
  /** Ordem oficial no volante (1..14). */
  sequencial: number;
  mandante: string;
  visitante: string;
  campeonato: string;
  data: string | null;
  golCasa: number | null;
  golFora: number | null;
  /** 1 = casa vence, X = empate, 2 = visitante vence. null se não realizado. */
  resultado: Prognostico | null;
  /** true quando a Caixa definiu o resultado por sorteio (jogo não realizado). */
  sorteado: boolean;
  /** Situação do jogo quando o placar veio de fonte externa (ESPN). */
  situacao?: SituacaoJogo;
  /** Minuto/relógio ao vivo (ex.: "67'") quando em andamento. */
  minuto?: string | null;
}

export interface PremioFaixaLoteca {
  faixa: number;
  descricao: string;
  ganhadores: number;
  valor: number;
}

export interface ConcursoLoteca {
  concurso: number;
  data: string | null;
  concursoProximo: number | null;
  dataProximo: string | null;
  jogos: JogoLoteca[];
  /** 14 prognósticos na ordem dos jogos; vazio quando não finalizado. */
  resultados: Prognostico[];
  finalizado: boolean;
  premios: PremioFaixaLoteca[];
  origem: 'caixa' | 'db' | 'cache';
  /** Programação: fim das apostas (ISO) e hora de fechamento (0-23). */
  dataFimApostas?: string | null;
  horarioFimApostas?: string | null;
  dataInicioRealizacaoJogos?: string | null;
  dataFimRealizacaoJogos?: string | null;
  /** true quando o concurso veio da programação (ainda não sorteado). */
  programado?: boolean;
  /** true quando os placares por jogo vieram de fonte externa (ESPN). */
  parcial?: boolean;
  /** Quantos jogos já têm resultado definido (oficial ou parcial). */
  jogosEncerrados?: number;
  /** Quantos jogos estão em andamento no momento da consulta. */
  jogosAoVivo?: number;
}

/** Conjunto de prognósticos permitidos por jogo (1, 2 ou 3 valores). */
export type RestricaoJogo = Prognostico[];

/**
 * Aposta da Loteca: 14 conjuntos de prognósticos.
 * Ex.: [['1'], ['1','X'], ['2'], ...] → 13 simples + 1 duplo.
 */
export interface ApostaLoteca {
  palpites: RestricaoJogo[];
}

export interface SistemaLoteca {
  /** Apostas simples (um prognóstico por jogo) que formam o sistema. */
  apostas: Prognostico[][];
  garantia: number;
  /** true quando a garantia vale apenas se os jogos simples estiverem certos. */
  condicional: boolean;
  /** Posições (1-based) que ficaram livres (duplo/triplo) na aposta base. */
  jogosLivres: number[];
  totalApostas: number;
  custo: number;
  cobertura: {
    cobertos: number;
    total: number;
    completo: boolean;
    /** Pior caso de acertos observado na verificação. */
    piorAcertos: number;
  };
  verificado: boolean;
  /** Volantes empacotados (apostas simples agrupadas com duplos/triplos). */
  volantes: VolanteLoteca[];
}

export interface VolanteLoteca {
  palpites: RestricaoJogo[];
  duplos: number;
  triplos: number;
  /** Quantas apostas simples este volante cobre (2^duplos × 3^triplos). */
  apostasSimples: number;
}

export interface ProbabilidadeJogo {
  casa: number;
  empate: number;
  fora: number;
}

export interface OddsJogo extends ProbabilidadeJogo {
  fonte: 'modelo' | 'mercado';
  /** Odds decimais (1 / probabilidade). */
  oddCasa: number;
  oddEmpate: number;
  oddFora: number;
  /** Nome do favorito. */
  favorito: '1' | 'X' | '2';
  /** true quando o time não tem histórico suficiente (probabilidade neutra). */
  neutro?: boolean;
}

/** Linha da classificação formal de um time. */
export interface ClassificacaoTime {
  time: string;
  timeNormalizado: string;
  liga: string;
  temporada: string;
  posicao: number;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  golsPro: number;
  golsContra: number;
  saldo: number;
  /** Pontos por jogo (0..3). */
  aproveitamento: number;
  fonte: string;
}
