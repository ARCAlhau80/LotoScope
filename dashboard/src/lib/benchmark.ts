/** Tipos e helpers puros do benchmark walk-forward (JSON gerado em Python). */

export const LOTERIAS_BENCHMARK = [
  'megasena',
  'lotofacil',
  'diadesorte',
  'quina',
  'lotomania',
  'duplasena',
  'timemania',
  'maismilionaria',
  'supersete',
] as const;
export type LoteriaBenchmark = (typeof LOTERIAS_BENCHMARK)[number];

export interface BenchmarkMetade {
  acertos: number;
  z: number;
}

export interface BenchmarkAlgoritmo {
  id: string;
  nome: string;
  familia: string;
  descricao: string;
  observacao?: string;
  usa_ordem_saida?: boolean;
  ordem_saida_disponivel?: boolean | null;
  jogos_por_concurso: number;
  previstos: number;
  acertos: number;
  acaso: number;
  diferenca: number;
  z: number;
  p: number;
  p_holm: number;
  metade1: BenchmarkMetade;
  metade2: BenchmarkMetade;
  faixas: Record<string, number>;
  faixas_esperadas: Record<string, number>;
}

export interface BenchmarkMesAlgoritmo {
  id: string;
  nome: string;
  descricao: string;
  acertos: number;
  previstos: number;
  taxa: number;
  acaso_taxa: number;
  z: number;
  p: number;
  p_holm: number;
  metade1_taxa: number;
  metade2_taxa: number;
}

export interface BenchmarkMesSorte {
  total_previstos: number;
  acaso_taxa: number;
  algoritmos: BenchmarkMesAlgoritmo[];
}

export interface BenchmarkPersistencia {
  algoritmos_top10: string[];
  acertos_metade2: number;
  z: number;
  p: number;
}

export interface BenchmarkLoteria {
  id: string;
  nome: string;
  tipo?: 'dezenas' | 'posicional';
  total_numeros: number;
  numeros_por_jogo: number;
  numero_minimo: number;
  numero_maximo: number;
  min_historicos: number;
  concursos_previstos: number;
  primeiro_concurso_previsto: number;
  ultimo_concurso: number;
  total_concursos?: number;
  ordem_sorteio_disponivel?: number;
  acaso: number;
  melhor_z: { id: string; nome: string; z: number };
  p_melhor_simulado: number;
  algoritmos: BenchmarkAlgoritmo[];
  persistencia_top10: BenchmarkPersistencia;
  mes_da_sorte?: BenchmarkMesSorte;
}

export interface BenchmarkRegularidadeItem {
  id: string;
  nome: string;
  familia: string;
  descricao: string;
  z_somado: number;
  z_por_loteria: Record<string, number>;
}

export interface BenchmarkRegularidade {
  loterias: string[];
  algoritmos_comuns: string[];
  ranking: BenchmarkRegularidadeItem[];
  melhor_id: string | null;
  melhor_z_somado: number;
  p_melhor_simulado: number;
}

export interface BenchmarkProtocolo {
  tipo: string;
  seed: number;
  simulacoes_nulo: number;
  correcao_multipla: string;
  metrica: string;
  nulo: string;
}

export interface BenchmarkDoc {
  gerado_em: string;
  protocolo: BenchmarkProtocolo;
  notas: string[];
  error?: string;
}

export interface BenchmarkResposta extends BenchmarkDoc {
  sucesso: boolean;
  loteria?: BenchmarkLoteria | null;
  regularidade?: BenchmarkRegularidade;
  disponiveis?: string[];
}

/** Algoritmo com maior z positivo (não usa p bicaudal, para não premiar z negativo). */
export function melhorPorZ(algoritmos: BenchmarkAlgoritmo[]): BenchmarkAlgoritmo | null {
  if (!algoritmos.length) return null;
  return algoritmos.reduce((melhor, atual) => (atual.z > melhor.z ? atual : melhor));
}

export interface ResumoSignificancia {
  nenhumSignificativo: boolean;
  significativos: string[];
  texto: string;
}

/** Lê o corpus do documento e diz se algum método sobreviveu ao Holm. */
export function resumoSignificancia(loterias: Record<string, BenchmarkLoteria>): ResumoSignificancia {
  const significativos: string[] = [];
  for (const [lid, loteria] of Object.entries(loterias)) {
    for (const alg of loteria.algoritmos) {
      if (alg.p_holm < 0.05 && alg.z > 0) {
        significativos.push(`${loteria.nome}: ${alg.nome} (z=${alg.z.toFixed(2)})`);
      }
    }
  }
  return {
    nenhumSignificativo: significativos.length === 0,
    significativos,
    texto: significativos.length === 0
      ? 'Nenhum método supera o acaso após a correção de Holm-Bonferroni.'
      : `Abaixo de 5% após Holm: ${significativos.join('; ')}. Validar em concursos futuros.`,
  };
}

/** Formata taxa/p em pt-BR sem depender de Intl pesado. */
export function formatarP(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p < 0.001) return '<0,001';
  return p.toFixed(3).replace('.', ',');
}

export function formatarPct(valor: number, casas = 1): string {
  if (!Number.isFinite(valor)) return '—';
  return `${(valor * 100).toFixed(casas).replace('.', ',')}%`;
}

export function seloSignificancia(alg: Pick<BenchmarkAlgoritmo, 'p_holm' | 'z'>): string {
  return alg.p_holm < 0.05 && alg.z > 0 ? 'significativo (Holm)' : '—';
}

/** Ordena ranking de regularidade por z somado desc (estável em empate por id). */
export function ordenarRegularidade(itens: BenchmarkRegularidadeItem[]): BenchmarkRegularidadeItem[] {
  return [...itens].sort((a, b) => b.z_somado - a.z_somado || a.id.localeCompare(b.id));
}
