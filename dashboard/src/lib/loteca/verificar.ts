import { construirEspaco, enumerarBola, pontoDoIndice, type EspacoLoteca } from './espaco';
import type { Prognostico, RestricaoJogo } from './tipos';
import { JOGOS_LOTECA } from './tipos';

export interface ResultadoVerificacao {
  garantia: number;
  cobertos: number;
  total: number;
  completo: boolean;
  /** Menor "melhor acerto" entre todos os pontos do espaço (pior caso). */
  piorAcertos: number;
  verificado: boolean;
  motivo?: string;
}

/** Acima disto a verificação exata fica cara para um request. */
export const LIMITE_VERIFICACAO = 4_800_000;

function melhorAcerto(apostas: Prognostico[][], ponto: Prognostico[]): number {
  let melhor = 0;
  for (const ap of apostas) {
    let n = 0;
    for (let i = 0; i < JOGOS_LOTECA; i++) if (ap[i] === ponto[i]) n++;
    if (n > melhor) {
      melhor = n;
      if (melhor >= JOGOS_LOTECA) break;
    }
  }
  return melhor;
}

/**
 * Verifica por força bruta se o conjunto de apostas garante `garantia` acertos
 * em todos os pontos do espaço permitido.
 *
 * Método: marca, para cada aposta, a bola de raio (14 − garantia) no espaço.
 * Custo O(nApostas × tamanhoDaBola + total).
 */
export function verificarSistema(
  apostas: Prognostico[][],
  garantia: number,
  opcoes: RestricaoJogo[],
  opts?: { limite?: number; espaco?: EspacoLoteca },
): ResultadoVerificacao {
  const e = opts?.espaco ?? construirEspaco(opcoes);
  const raio = JOGOS_LOTECA - garantia;
  const base: ResultadoVerificacao = {
    garantia,
    cobertos: 0,
    total: e.total,
    completo: false,
    piorAcertos: -1,
    verificado: false,
  };

  if (garantia < 0 || garantia > JOGOS_LOTECA) {
    return { ...base, motivo: `Garantia inválida: ${garantia}.` };
  }
  if (raio < 0) return { ...base, motivo: 'Garantia acima de 14.' };

  const limite = opts?.limite ?? LIMITE_VERIFICACAO;
  if (e.total > limite) {
    return { ...base, motivo: `Espaço com ${e.total.toLocaleString('pt-BR')} pontos acima do limite de verificação.` };
  }

  const coberto = new Uint8Array(e.total);
  let cobertos = 0;

  for (const ap of apostas) {
    // Só verifica apostas válidas dentro do espaço.
    let valida = true;
    for (let i = 0; i < JOGOS_LOTECA; i++) {
      if (!e.opcoes[i].includes(ap[i])) { valida = false; break; }
    }
    if (!valida) continue;
    enumerarBola(e, ap, raio, idx => {
      if (!coberto[idx]) {
        coberto[idx] = 1;
        cobertos++;
      }
    });
  }

  const completo = cobertos === e.total;

  // Pior caso: exato em espaços pequenos; amostrado nos grandes.
  let piorAcertos: number;
  if (e.total <= 300_000) {
    let pior = JOGOS_LOTECA;
    for (let idx = 0; idx < e.total; idx++) {
      const m = melhorAcerto(apostas, pontoDoIndice(e, idx));
      if (m < pior) pior = m;
      if (pior === 0) break;
    }
    piorAcertos = pior;
  } else if (completo) {
    piorAcertos = garantia;
  } else {
    piorAcertos = -1;
  }

  return { garantia, cobertos, total: e.total, completo, piorAcertos, verificado: true };
}

/**
 * Retorna os pontos NÃO cobertos (até `limite`), útil para mostrar onde o
 * sistema falha e para o reparo.
 */
export function pontosDescobertos(
  apostas: Prognostico[][],
  garantia: number,
  opcoes: RestricaoJogo[],
  limite = 50,
): Prognostico[][] {
  const e = construirEspaco(opcoes);
  const raio = JOGOS_LOTECA - garantia;
  if (raio < 0 || e.total > LIMITE_VERIFICACAO) return [];
  const coberto = new Uint8Array(e.total);
  for (const ap of apostas) {
    let valida = true;
    for (let i = 0; i < JOGOS_LOTECA; i++) {
      if (!e.opcoes[i].includes(ap[i])) { valida = false; break; }
    }
    if (!valida) continue;
    enumerarBola(e, ap, raio, idx => { coberto[idx] = 1; });
  }
  const saida: Prognostico[][] = [];
  for (let idx = 0; idx < e.total && saida.length < limite; idx++) {
    if (!coberto[idx]) saida.push(pontoDoIndice(e, idx));
  }
  return saida;
}
