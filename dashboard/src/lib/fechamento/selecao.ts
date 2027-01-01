/**
 * Seleção do melhor candidato para um pedido de fechamento.
 *
 * Regra de escolha (D4.2): filtra piso ≥ t′ → menor nº de apostas → menor
 * preço → preferir verificado. Nunca devolve um design `lotto_t_maior` com
 * mais blocos que um `trivial` ou `lotto_exato` disponível (corrige L2).
 */

import type { LottoDesignConhecido } from '../fechamento-combinatorio';
import {
  mapearCoverConhecido,
  maxApostasIlimitado,
} from '../fechamento-combinatorio';
import { buscarCover } from './covers';
import { buscarLottoDesign, mapearLottoDesign } from './lotto';
import {
  canonizar,
  classificar,
  type Regime,
  type TuplaCanonica,
  apostaTrivial,
  limiteInferior,
  blocosDualT1,
  designDualT1,
} from './canonico';

export interface Candidato {
  origem: 'trivial' | 'dual_t1' | 'cover' | 'lotto_exato' | 'lotto_t_maior' | 'lotto_derivado' | 'wheel' | 'completa';
  apostas: number[][];
  /** Piso de acertos garantido (incluindo fixos, quando houver) */
  piso: number;
  verificado: boolean;
  fonte: string;
  /** Limite inferior do regime (para eficiência e honestidade) */
  limiteInferior: number;
}

/**
 * Coleta todos os candidatos válidos para a tupla canônica.
 *
 * @param universoReal dezenas reais do universo completo (1..v da loteria)
 * @param seed seed para escolhas determinísticas
 */
export function coletarCandidatos(
  loteria: string,
  tc: TuplaCanonica,
  regime: Regime,
  universoReal: number[],
  seed: number,
): Candidato[] {
  const cands: Candidato[] = [];
  const { v, k, m, t, fixos, universo } = tc;
  const fixosSet = new Set(fixos);

  // R1: fixos bastam → 1 aposta qualquer (fixos + preenchimento)
  if (regime === 'fixos_bastam') {
    cands.push({
      origem: 'trivial',
      apostas: [apostaTrivial(tc, seed)],
      piso: t + fixos.length, // os próprios fixos já dão t
      verificado: true,
      fonte: 'fixos_bastam',
      limiteInferior: 1,
    });
    return cands;
  }

  // R2: trivial → 1 aposta (pigeonhole)
  if (regime === 'trivial') {
    cands.push({
      origem: 'trivial',
      apostas: [apostaTrivial(tc, seed)],
      piso: t,
      verificado: true,
      fonte: 'trivial',
      limiteInferior: 1,
    });
    return cands;
  }

  // R4: cover clássico do registro — válido para qualquer t <= k (é uma
  // condição mais forte que o lotto, mas serve quando existe no registro).
  // Não depende do regime: mesmo em offline_only (v > 30) um cover verificado
  // no registro pode ser usado sem construir nada em tempo real.
  const cover = buscarCover(loteria, v, k, t);
  if (cover) {
    const blocos = mapearCoverConhecido(cover, universo);
    cands.push({
      origem: 'cover',
      apostas: blocos.map(b => [...fixos, ...b].sort((a, b) => a - b)),
      // `t` é o alvo do universo reduzido (t' = t - fixos na garantia
      // condicional). O piso total inclui os fixos, como no candidato lotto.
      piso: t + fixos.length,
      verificado: cover.verificado ?? false,
      fonte: cover.fonte,
      limiteInferior: cover.limiteInferior,
    });
  }

  // R5/R6/R7: lotto design do registro. Em offline_only (v > 30) não se
  // constrói no request, mas o registro continua sendo a fonte correta.
  if (regime === 'lotto_direto' || regime === 'lotto_dual' || regime === 'offline_only') {
    const conhecido = buscarLottoDesign(loteria, v, k, m, t);
    if (conhecido) {
      const blocos = mapearLottoDesign(conhecido, universo);
      const exato = conhecido.t === t;
      cands.push({
        origem: exato ? 'lotto_exato' : 'lotto_t_maior',
        apostas: blocos.map(b => [...fixos, ...b].sort((a, b) => a - b)),
        piso: fixos.length + conhecido.t,
        verificado: conhecido.verificado ?? false,
        fonte: conhecido.fonte,
        limiteInferior: conhecido.limiteInferior,
      });
    }

    // dual_t1: fórmula fechada (sem busca, ótimo provado)
    if (regime === 'lotto_dual') {
      const r = blocosDualT1(v, k, m, t);
      if (r !== null) {
        const blocos = designDualT1(v, k, m);
        cands.push({
          origem: 'dual_t1',
          apostas: blocos.map(b => [...fixos, ...b].sort((a, b) => a - b)),
          piso: t,
          verificado: true, // provado por construção
          fonte: 'dual_t1_formula_fechada',
          limiteInferior: r,
        });
      }
    }
  }

  // R3 turan e R7 offline_only: não geram candidato aqui (tratados no route.ts)
  return cands;
}

/**
 * Escolhe o melhor candidato.
 *
 * Regra: piso ≥ t solicitado → menor nº de apostas → menor preço → preferir
 * verificado. Se o melhor não caber em maxApostas, tenta o próximo que caiba.
 */
export function escolher(
  cands: Candidato[],
  tSolicitado: number,
  maxApostas: number,
  precoAposta: number,
): Candidato | null {
  if (!cands.length) return null;

  const viaveis = cands.filter(c => c.piso >= tSolicitado);
  if (!viaveis.length) return null;

  viaveis.sort((a, b) => {
    if (a.apostas.length !== b.apostas.length) return a.apostas.length - b.apostas.length;
    const ca = a.apostas.length * precoAposta;
    const cb = b.apostas.length * precoAposta;
    if (ca !== cb) return ca - cb;
    if (a.verificado !== b.verificado) return a.verificado ? -1 : 1;
    return 0;
  });

  const escolhido = viaveis[0];
  if (!maxApostasIlimitado(maxApostas) && escolhido.apostas.length > maxApostas) {
    const cabe = viaveis.find(c => maxApostasIlimitado(maxApostas) || c.apostas.length <= maxApostas);
    return cabe ?? null;
  }
  return escolhido;
}
