/**
 * Modo híbrido: núcleo de garantia particionada + cauda de packing.
 *
 * O núcleo usa o orçamento em grupos disjuntos de coverings (garantia
 * condicional). O troco do orçamento é gasto em apostas de packing que
 * maximizam os t-subconjuntos ainda não cobertos pelo núcleo, aumentando a
 * cobertura global sem desfazer a garantia condicional.
 */

import {
  gerarGarantiaParticionada,
  type GrupoGarantia,
  type PlanoGarantiaParticionada,
} from './garantia-particionada';
import { gerarPacking, analisarPacking, type PackingMetrics } from './packing';

export interface HibridoOptions {
  loteria: string;
  k: number;
  t: number;
  dezenasSorteadas: number;
  totalNumeros: number;
  maxApostas: number;
  universo: number[];
  fixos?: number[];
  excluidos?: number[];
  seed?: number;
}

export interface HibridoResult {
  plano: PlanoGarantiaParticionada;
  grupos: GrupoGarantia[];
  coreApostas: number;
  tailApostas: number;
  apostas: number[][];
  metricas: PackingMetrics;
  tempoMs: number;
}

export function gerarHibrido(opts: HibridoOptions): HibridoResult {
  const inicio = Date.now();
  const core = gerarGarantiaParticionada({
    loteria: opts.loteria,
    k: opts.k,
    t: opts.t,
    dezenasSorteadas: opts.dezenasSorteadas,
    totalNumeros: opts.totalNumeros,
    maxApostas: opts.maxApostas,
    universo: opts.universo,
    fixos: opts.fixos,
    excluidos: opts.excluidos,
  });

  if (core.apostas.length >= opts.maxApostas) {
    const metricas = analisarPacking(
      core.apostas,
      opts.universo,
      opts.fixos ?? [],
      opts.excluidos ?? [],
      opts.k,
      opts.t,
    );
    return {
      plano: core.plano,
      grupos: core.grupos,
      coreApostas: core.apostas.length,
      tailApostas: 0,
      apostas: core.apostas,
      metricas,
      tempoMs: Date.now() - inicio,
    };
  }

  const pack = gerarPacking({
    universo: opts.universo,
    fixos: opts.fixos,
    excluidos: opts.excluidos,
    k: opts.k,
    t: opts.t,
    maxApostas: opts.maxApostas,
    seed: opts.seed ?? 7,
    apostasIniciais: core.apostas,
  });
  return {
    plano: core.plano,
    grupos: core.grupos,
    coreApostas: core.apostas.length,
    tailApostas: pack.apostas.length - core.apostas.length,
    apostas: pack.apostas,
    metricas: pack.metricas,
    tempoMs: Date.now() - inicio,
  };
}
