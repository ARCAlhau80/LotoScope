import pool from '@/data/lotto-pool.json';

/**
 * Fechamentos L(v,5,5,t) do pool, usados pelo modo Cruzamento.
 *
 * Cada entrada foi verificada exaustivamente (C(v,5) sorteios) e o design é
 * aplicado sobre o pool real da janela: os pontos 1..v do registro são mapeados
 * para as dezenas reais do pool.
 */
export interface PoolCover {
  v: number;
  k: number;
  t: number;
  m: number;
  blocos: number[][];
  fonte: string;
  verificado: boolean;
  metodo?: string;
}

const REGISTRY = pool as unknown as Record<string, PoolCover>;

export function buscarPoolCover(v: number, t: number): PoolCover | null {
  return REGISTRY[`${v},${t}`] ?? null;
}

export function temPoolCover(v: number, t: number): boolean {
  return Boolean(buscarPoolCover(v, t));
}
