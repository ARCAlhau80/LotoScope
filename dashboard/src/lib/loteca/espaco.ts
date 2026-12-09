import type { Prognostico, RestricaoJogo } from './tipos';

/**
 * Espaço de prognósticos permitidos.
 *
 * Cada jogo i tem `opcoes[i]` (1, 2 ou 3 valores de 1/X/2). O espaço é o produto
 * cartesiano; cada ponto é uma aposta simples (um prognóstico por jogo).
 * A indexação é mista (base = tamanho de cada jogo), o que permite marcar
 * cobertura em um Uint8Array sem materializar todos os pontos.
 */
export interface EspacoLoteca {
  opcoes: RestricaoJogo[];
  tamanhos: number[];
  /** multiplicadores[i] = produto dos tamanhos de i+1..13 */
  multiplicadores: number[];
  total: number;
  /** Posições 0-based com mais de uma opção (jogos "livres"). */
  livres: number[];
}

export function construirEspaco(opcoes: RestricaoJogo[]): EspacoLoteca {
  const tamanhos = opcoes.map(o => Math.max(1, o.length));
  const multiplicadores = new Array<number>(tamanhos.length);
  let acc = 1;
  for (let i = tamanhos.length - 1; i >= 0; i--) {
    multiplicadores[i] = acc;
    acc *= tamanhos[i];
  }
  const livres: number[] = [];
  tamanhos.forEach((t, i) => { if (t > 1) livres.push(i); });
  return { opcoes, tamanhos, multiplicadores, total: acc, livres };
}

export function indiceDoPonto(e: EspacoLoteca, ponto: Prognostico[]): number {
  let idx = 0;
  for (let i = 0; i < e.opcoes.length; i++) {
    const k = e.opcoes[i].indexOf(ponto[i]);
    if (k < 0) throw new Error(`Prognóstico ${ponto[i]} não permitido no jogo ${i + 1}`);
    idx += k * e.multiplicadores[i];
  }
  return idx;
}

export function pontoDoIndice(e: EspacoLoteca, idx: number): Prognostico[] {
  const ponto: Prognostico[] = [];
  for (let i = 0; i < e.opcoes.length; i++) {
    const k = Math.floor(idx / e.multiplicadores[i]) % e.tamanhos[i];
    ponto.push(e.opcoes[i][k]);
  }
  return ponto;
}

/**
 * Enumera todos os pontos dentro da distância de Hamming `raio` do `ponto`,
 * considerando apenas as opções permitidas. Cada índice é visitado 1 vez.
 */
export function enumerarBola(
  e: EspacoLoteca,
  ponto: Prognostico[],
  raio: number,
  cb: (idx: number) => void,
): void {
  const base = indiceDoPonto(e, ponto);
  const n = e.opcoes.length;

  const rec = (i: number, restante: number, idx: number): void => {
    if (i === n) {
      cb(idx);
      return;
    }
    // Mantém o prognóstico do ponto.
    rec(i + 1, restante, idx);
    // Troca por outra opção permitida (gasta 1 do raio).
    if (restante > 0 && e.tamanhos[i] > 1) {
      const atual = ponto[i];
      const kAtual = e.opcoes[i].indexOf(atual);
      const mult = e.multiplicadores[i];
      for (let k = 0; k < e.opcoes[i].length; k++) {
        if (k === kAtual) continue;
        rec(i + 1, restante - 1, idx + (k - kAtual) * mult);
      }
    }
  };

  rec(0, raio, base);
}

/** Materializa todos os pontos do espaço (usar só para espaços pequenos). */
export function enumerarPontos(e: EspacoLoteca, limite = 500_000): Prognostico[][] {
  if (e.total > limite) {
    throw new Error(`Espaço com ${e.total.toLocaleString('pt-BR')} pontos excede o limite de ${limite.toLocaleString('pt-BR')}.`);
  }
  const pontos: Prognostico[][] = new Array(e.total);
  for (let idx = 0; idx < e.total; idx++) pontos[idx] = pontoDoIndice(e, idx);
  return pontos;
}

/** Gera os palpites de um volante a partir de um ponto e das posições livres. */
export function volanteDoPonto(
  e: EspacoLoteca,
  ponto: Prognostico[],
  livres: Iterable<number>,
): RestricaoJogo[] {
  const setLivres = new Set(livres);
  return e.opcoes.map((op, i) => (setLivres.has(i) ? [...op] : [ponto[i]]));
}
