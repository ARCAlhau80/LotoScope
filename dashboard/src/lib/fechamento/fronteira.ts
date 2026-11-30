/**
 * Fronteira de designs enxutos.
 *
 * Para um par (k, t) e uma loteria, enumera as combinações de fixos (f) e
 * excluídos (x) que produzem tuplas canônicas distintas e devolve, para cada
 * uma, o menor design disponível no registro, o custo, o limite inferior e a
 * probabilidade de a condição valer.
 *
 * Nada aqui constrói design: é leitura de registro + fórmulas exatas
 * (trivial e dual_t1). O que não está publicado aparece como indisponível,
 * em vez de esconder o buraco.
 */

import { nCombinacoes, custoPorAposta } from '../fechamento-combinatorio';
import { getFechamentoConfig } from './config';
import { buscarCover } from './covers';
import { buscarLottoDesign } from './lotto';
import { blocosDualT1 } from './canonico';

export type OrigemFronteira = 'trivial' | 'dual_t1' | 'lotto' | 'cover';

export interface FronteiraLinha {
  fixos: number;
  excluidos: number;
  /** Tupla canônica reduzida usada para consultar o registro. */
  tupla: { v: number; k: number; m: number; t: number };
  /** Piso total prometido (fixos inclusos). */
  piso: number | null;
  apostas: number | null;
  /** Probabilidade de a condição (fixos sorteados, excluídos ausentes) valer. */
  p: number;
  /** true quando p < 1: a garantia é condicional. */
  condicional: boolean;
  origem: OrigemFronteira | null;
  verificado: boolean;
  limiteInferior: number;
  otimo: boolean;
  gap: number | null;
  custo: number | null;
  disponivel: boolean;
  /** Não é dominada por nenhuma outra linha (custo menor ou igual e p maior). */
  pareto: boolean;
  motivo?: string;
}

export interface FronteiraResultado {
  loteria: string;
  v: number;
  m: number;
  k: number;
  t: number;
  preco: number;
  linhas: FronteiraLinha[];
  avisos: string[];
}

/**
 * Probabilidade de a garantia valer, e se ela é condicional.
 *
 * Regras:
 * - fixos bastam (t′ ≤ 0) ou garantia condicional aos fixos: exige todos os
 *   fixos sorteados e nenhuma excluída sorteada → C(v−f−x, m−f) / C(v, m).
 * - garantia incondicional aos fixos: o design vale mesmo se nenhum fixo sair;
 *   resta apenas a condição sobre as excluídas → C(v−x, m) / C(v, m), ou 1.
 *
 * O caso do pigeonhole (t ≤ k+m−v) cai naturalmente em p=1 quando x=0.
 */
export function probabilidadeGarantia(
  v: number,
  m: number,
  k: number,
  t: number,
  f: number,
  x: number,
  garantiaCondicional: boolean,
): { p: number; condicional: boolean } {
  const total = nCombinacoes(v, m);
  if (total <= 0) return { p: 0, condicional: true };

  if (t - f <= 0 || (garantiaCondicional && f > 0)) {
    const num = nCombinacoes(v - f - x, m - f);
    return { p: num / total, condicional: true };
  }

  if (x === 0) return { p: 1, condicional: false };
  return { p: nCombinacoes(v - x, m) / total, condicional: true };
}

function arredondar2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Marca as linhas não dominadas em (custo ↓, p ↑). */
function marcarPareto(linhas: FronteiraLinha[]): void {
  const disponiveis = linhas
    .filter(l => l.disponivel && l.apostas !== null && l.custo !== null)
    .sort((a, b) => (a.custo! - b.custo!) || (b.p - a.p));
  let melhorP = -1;
  for (const linha of disponiveis) {
    if (linha.p > melhorP + 1e-12) {
      linha.pareto = true;
      melhorP = linha.p;
    }
  }
}

export function montarFronteira(
  loteria: string,
  k: number,
  t: number,
  maxFixos = 6,
  maxExcluidos = 6,
  garantiaCondicional = true,
): FronteiraResultado {
  const cfg = getFechamentoConfig(loteria);
  const v = cfg.totalNumeros;
  const m = cfg.dezenasSorteadas;
  const preco = custoPorAposta(k, cfg.dezenasPorAposta, cfg.precoBase);
  const linhas: FronteiraLinha[] = [];
  const avisos: string[] = [];

  const totalSorteios = nCombinacoes(v, m);

  for (let f = 0; f <= Math.min(maxFixos, k); f++) {
    for (let x = 0; x <= maxExcluidos; x++) {
      const reducao = garantiaCondicional ? f : 0;
      const vd = v - f - x;
      const kd = k - f;
      const md = m - reducao;
      const td = t - reducao;

      if (vd < 0 || kd < 0 || md < 0) continue;
      if (md > vd) continue; // impossível: sorteio maior que o universo efetivo
      if (td > 0 && td > Math.min(kd, md)) continue; // inviável

      const regimeTrivialFixos = td <= 0;
      const { p, condicional } = probabilidadeGarantia(v, m, k, t, f, x, garantiaCondicional);
      if (!(p > 0)) continue;

      const tupla = { v: vd, k: kd, m: md, t: Math.max(0, td) };

      // 1 aposta garantida pelos fixos.
      if (regimeTrivialFixos) {
        linhas.push({
          fixos: f,
          excluidos: x,
          tupla,
          piso: Math.max(t, f),
          apostas: 1,
          p: Math.round(p * 10000) / 10000,
          condicional,
          origem: 'trivial',
          verificado: true,
          limiteInferior: 1,
          otimo: true,
          gap: null,
          custo: preco,
          disponivel: true,
          pareto: false,
          motivo: `os ${f} fixos já garantem ${t} acerto(s)`,
        });
        continue;
      }

      // 1 aposta garantida pelo pigeonhole.
      if (td <= kd + md - vd) {
        linhas.push({
          fixos: f,
          excluidos: x,
          tupla,
          piso: t,
          apostas: 1,
          p: Math.round(p * 10000) / 10000,
          condicional,
          origem: 'trivial',
          verificado: true,
          limiteInferior: 1,
          otimo: true,
          gap: null,
          custo: preco,
          disponivel: true,
          pareto: false,
          motivo: 'pigeonhole: qualquer aposta garante o piso',
        });
        continue;
      }

      // Candidatos do registro + fórmula fechada.
      const candidatos: {
        apostas: number;
        piso: number;
        origem: OrigemFronteira;
        verificado: boolean;
        limiteInferior: number;
        fonte: string;
      }[] = [];

      const r = blocosDualT1(vd, kd, md, td);
      if (r !== null && r > 0) {
        candidatos.push({
          apostas: r,
          piso: t,
          origem: 'dual_t1',
          verificado: true,
          limiteInferior: r,
          fonte: 'fórmula fechada (t*=1)',
        });
      }

      const lotto = buscarLottoDesign(loteria, vd, kd, md, td);
      if (lotto) {
        candidatos.push({
          apostas: lotto.blocos.length,
          piso: f + lotto.t,
          origem: 'lotto',
          verificado: lotto.verificado ?? false,
          limiteInferior: lotto.limiteInferior,
          fonte: lotto.fonte,
        });
      }

      const cover = buscarCover(loteria, vd, kd, td);
      if (cover) {
        candidatos.push({
          apostas: cover.blocos.length,
          piso: t,
          origem: 'cover',
          verificado: cover.verificado ?? false,
          limiteInferior: cover.limiteInferior,
          fonte: cover.fonte,
        });
      }

      if (!candidatos.length) {
        linhas.push({
          fixos: f,
          excluidos: x,
          tupla,
          piso: null,
          apostas: null,
          p: Math.round(p * 10000) / 10000,
          condicional,
          origem: null,
          verificado: false,
          limiteInferior: 0,
          otimo: false,
          gap: null,
          custo: null,
          disponivel: false,
          pareto: false,
          motivo: 'sem design publicado para esta tupla',
        });
        continue;
      }

      candidatos.sort((a, b) =>
        (a.apostas - b.apostas)
        || (b.verificado === a.verificado ? 0 : b.verificado ? 1 : -1)
        || (a.limiteInferior - b.limiteInferior));

      const melhor = candidatos[0];
      const lb = melhor.limiteInferior;
      const otimo = lb > 0 && melhor.apostas === lb;

      linhas.push({
        fixos: f,
        excluidos: x,
        tupla,
        piso: melhor.piso,
        apostas: melhor.apostas,
        p: Math.round(p * 10000) / 10000,
        condicional,
        origem: melhor.origem,
        verificado: melhor.verificado,
        limiteInferior: lb,
        otimo,
        gap: otimo || lb <= 0 ? null : arredondar2(melhor.apostas / lb),
        custo: arredondar2(melhor.apostas * preco),
        disponivel: true,
        pareto: false,
      });
    }
  }

  marcarPareto(linhas);
  linhas.sort((a, b) => {
    if (a.apostas === null && b.apostas === null) return a.p - b.p;
    if (a.apostas === null) return 1;
    if (b.apostas === null) return -1;
    return (a.apostas - b.apostas) || (b.p - a.p);
  });

  const buracos = linhas.filter(l => !l.disponivel).length;
  if (buracos > 0) {
    avisos.push(
      `${buracos} combinação(ões) sem design publicado: o pedido tenta construir em tempo real e pode demorar.`,
    );
  }
  if (linhas.some(l => l.condicional)) {
    avisos.push(
      'Com p < 100%, a garantia vale apenas quando a condição ocorre (fixos sorteados e excluídos ausentes).',
    );
  }
  if (linhas.some(l => l.disponivel && !l.verificado)) {
    avisos.push('Algumas linhas usam design não verificado exaustivamente.');
  }
  if (totalSorteios <= 0) {
    avisos.push('Universo inválido para esta combinação de loteria e k/t.');
  }

  return { loteria, v, m, k, t, preco, linhas, avisos };
}
