/**
 * Métricas de espalhamento das dezenas entre bilhetes de um fechamento.
 *
 * O documento RESULTADOS_3_MODALIDADES aponta que espalhar as dezenas entre
 * os jogos não muda a média de acertos por jogo, mas aumenta a chance de
 * algum prêmio ao longo dos concursos (menos sobreposição = mais cobertura
 * distinta). Estas métricas tornam isso visível no fechamento.
 *
 * Complexidade: O(n × k + totalNumeros) para frequências, cobertura e
 * interseção média (identidade Σ C(freq_d, 2)). Para n pequeno, mín./máx.
 * exatos por força bruta; para n grande, mín./máx. são estimados por
 * amostragem determinística de pares (as métricas são apenas informativas e
 * não entram em garantia/custo/seleção).
 */

export interface EspalhamentoResultado {
  totalBilhetes: number;
  dezenasDistintas: number;
  coberturaDezenas: number;
  intersecaoMinima: number;
  intersecaoMedia: number;
  intersecaoMaxima: number;
  paresDeBilhetes: number;
  redundanciaMedia: number;
  dezenasAusentes: number[];
  frequenciaMaxima: number;
  frequenciaMinima: number;
}

function arredondar(valor: number, casas = 3): number {
  const f = 10 ** casas;
  return Math.round(valor * f) / f;
}

function rng32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function popcount32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Acima disto usa amostragem de pares para mín./máx. */
const LIMITE_PARES_EXATO = 2_000_000;
const AMOSTRA_PARES = 300_000;

export function calcularEspalhamento(
  bilhetes: number[][],
  totalNumeros: number,
  numeroMinimo = 1,
): EspalhamentoResultado {
  const n = bilhetes.length;
  const freq = new Map<number, number>();
  for (let i = 0; i < totalNumeros; i++) freq.set(numeroMinimo + i, 0);

  // Frequência por dezena e tamanho médio dos bilhetes. Não guarda um Set por
  // bilhete (evita ~420 mil Sets e centenas de MB).
  let somaTamanhos = 0;
  for (const bilhete of bilhetes) {
    somaTamanhos += bilhete.length;
    let duplicado = false;
    if (bilhete.length > 1) {
      for (let i = 1; i < bilhete.length && !duplicado; i++) {
        if (bilhete.indexOf(bilhete[i], 0) !== i) duplicado = true;
      }
    }
    const unicos = duplicado ? new Set(bilhete) : bilhete;
    for (const num of unicos) {
      const atual = freq.get(num);
      if (atual !== undefined) freq.set(num, atual + 1);
    }
  }

  const dezenasAusentes: number[] = [];
  let freqMax = 0;
  let freqMin = Infinity;
  let somaParesPorDezena = 0; // Σ C(freq_d, 2) = Σ_{pares} |A_i ∩ A_j|
  for (const [numero, c] of freq.entries()) {
    if (c === 0) dezenasAusentes.push(numero);
    if (c > freqMax) freqMax = c;
    if (c < freqMin) freqMin = c;
    if (c >= 2) somaParesPorDezena += (c * (c - 1)) / 2;
  }
  dezenasAusentes.sort((a, b) => a - b);
  const dezenasDistintas = totalNumeros - dezenasAusentes.length;

  const pares = (n * (n - 1)) / 2;
  const intersecaoMedia = pares > 0 ? somaParesPorDezena / pares : 0;
  const tamanhoMedio = n > 0 ? somaTamanhos / n : 0;

  let intersecaoMinima = 0;
  let intersecaoMaxima = 0;
  if (n >= 2) {
    if (pares <= LIMITE_PARES_EXATO) {
      // Caminho exato por força bruta (pequenos conjuntos, testes).
      const sets = bilhetes.map(b => new Set(b));
      intersecaoMinima = Infinity;
      intersecaoMaxima = 0;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const [menor, maior] = sets[i].size <= sets[j].size ? [sets[i], sets[j]] : [sets[j], sets[i]];
          let inter = 0;
          for (const num of menor) if (maior.has(num)) inter++;
          if (inter < intersecaoMinima) intersecaoMinima = inter;
          if (inter > intersecaoMaxima) intersecaoMaxima = inter;
        }
      }
    } else {
      // Pares grandes: bitmasks compactos (4 bytes por palavra) e amostragem
      // determinística de pares para estimar mín./máx.
      const words = Math.max(1, Math.ceil(totalNumeros / 32));
      const masks = new Uint32Array(n * words);
      for (let i = 0; i < n; i++) {
        const base = i * words;
        for (const num of bilhetes[i]) {
          const idx = num - numeroMinimo;
          if (idx < 0 || idx >= totalNumeros) continue;
          masks[base + (idx >>> 5)] |= (1 << (idx & 31)) >>> 0;
        }
      }
      const intersecao = (i: number, j: number): number => {
        let inter = 0;
        const bi = i * words;
        const bj = j * words;
        for (let w = 0; w < words; w++) {
          inter += popcount32(masks[bi + w] & masks[bj + w]);
        }
        return inter;
      };
      const rand = rng32(0x9e3779b9);
      const amostra = Math.min(pares, AMOSTRA_PARES);
      intersecaoMinima = Infinity;
      intersecaoMaxima = 0;
      // Inclui pares vizinhos (baratos) para não perder padrões locais.
      const vizinhos = Math.min(n - 1, Math.floor(amostra / 3));
      for (let i = 0; i < vizinhos; i++) {
        const inter = intersecao(i, i + 1);
        if (inter < intersecaoMinima) intersecaoMinima = inter;
        if (inter > intersecaoMaxima) intersecaoMaxima = inter;
      }
      const restantes = amostra - vizinhos;
      for (let s = 0; s < restantes; s++) {
        const i = Math.floor(rand() * n);
        let j = Math.floor(rand() * (n - 1));
        if (j >= i) j++;
        const inter = intersecao(i, j);
        if (inter < intersecaoMinima) intersecaoMinima = inter;
        if (inter > intersecaoMaxima) intersecaoMaxima = inter;
      }
      if (!Number.isFinite(intersecaoMinima)) intersecaoMinima = 0;
    }
  }

  return {
    totalBilhetes: n,
    dezenasDistintas,
    coberturaDezenas: totalNumeros > 0 ? arredondar(dezenasDistintas / totalNumeros, 4) : 0,
    intersecaoMinima,
    intersecaoMedia: arredondar(intersecaoMedia),
    intersecaoMaxima,
    paresDeBilhetes: pares,
    redundanciaMedia: tamanhoMedio > 0 ? arredondar(intersecaoMedia / tamanhoMedio, 4) : 0,
    dezenasAusentes,
    frequenciaMaxima: freqMax,
    frequenciaMinima: freqMin === Infinity ? 0 : freqMin,
  };
}
