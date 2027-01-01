/**
 * Filtro anti-popular (evitar rateio).
 *
 * O documento RESULTADOS_3_MODALIDADES mostra que o ganho real não é acertar
 * mais dezenas (probabilidade igual para todos), e sim fugir dos jogos que
 * muita gente marca: datas (<=31), sequências, finais repetidos, números
 * redondos, tudo primo etc. A mesma chance com prêmio menos dividido.
 *
 * Score 0..100: quanto maior, menos popular (mais "impopular"). Abaixo de 50
 * (padrão) o jogo é considerado popular e rejeitado por `jogoImpopular`.
 */

export interface ParametrosImpopularidade {
  totalNumeros: number;
  numerosPorJogo: number;
  numeroMinimo?: number;
}

export interface AvaliacaoImpopularidade {
  score: number;
  popular: boolean;
  motivos: string[];
}

function ehPrimo(n: number): boolean {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

/** Maior sequência de dezenas consecutivas no jogo ordenado. */
export function maiorCorridaConsecutiva(jogo: number[]): number {
  const ord = [...jogo].sort((a, b) => a - b);
  let melhor = ord.length > 0 ? 1 : 0;
  let atual = ord.length > 0 ? 1 : 0;
  for (let i = 1; i < ord.length; i++) {
    if (ord[i] === ord[i - 1] + 1) {
      atual++;
      if (atual > melhor) melhor = atual;
    } else {
      atual = 1;
    }
  }
  return melhor;
}

export function avaliarImpopularidade(
  jogo: number[],
  params: ParametrosImpopularidade,
): AvaliacaoImpopularidade {
  const minimo = params.numeroMinimo ?? 1;
  const maximo = minimo + params.totalNumeros - 1;
  const m = params.numerosPorJogo || jogo.length;
  const ord = [...jogo].sort((a, b) => a - b);
  const motivos: string[] = [];
  let score = 70;

  if (ord.length === 0) {
    return { score, popular: false, motivos };
  }

  // 1) Datas/aniversários: maioria das dezenas <= 31 (só faz sentido quando o
  //    universo passa de 31; na Lotofácil 1..25 e no Dia de Sorte 1..31 todas
  //    são "datas", então o critério não discrimina).
  if (maximo > 31) {
    const qtdDatas = ord.filter(n => n <= 31).length;
    const fracDatas = qtdDatas / ord.length;
    if (fracDatas >= 0.8) {
      score -= 30;
      motivos.push('maioria de dezenas de data (<=31)');
    } else if (fracDatas >= 0.65) {
      score -= 15;
      motivos.push('muitas dezenas de data (<=31)');
    }
  }

  // 2) Sequências consecutivas
  const corrida = maiorCorridaConsecutiva(ord);
  if (corrida >= 5) {
    score -= 35;
    motivos.push(`${corrida} dezenas seguidas`);
  } else if (corrida >= 4) {
    score -= 22;
    motivos.push(`${corrida} dezenas seguidas`);
  } else if (corrida === 3) {
    score -= 8;
    motivos.push('3 dezenas seguidas');
  } else if (corrida === 2 && m >= 10) {
    score -= 2;
    motivos.push('par seguido em jogo grande');
  }

  // 3) Finais (último algarismo) repetidos
  const finais = new Set(ord.map(n => n % 10));
  if (finais.size <= Math.ceil(m * 0.45)) {
    score -= 10;
    motivos.push('poucos finais distintos');
  }
  if (m >= 8 && finais.size <= Math.floor(m / 3)) {
    score -= 10;
    motivos.push('finais muito concentrados');
  }

  // 4) Números redondos (múltiplos de 10 / de 5 em excesso)
  const redondos = ord.filter(n => n % 10 === 0).length;
  if (redondos >= Math.max(2, Math.floor(m / 6))) {
    score -= 5;
    motivos.push('muitos múltiplos de 10');
  }

  // 5) Excesso de primos
  const primos = ord.filter(ehPrimo).length;
  if (primos / ord.length >= 0.6) {
    score -= 12;
    motivos.push('maioria de primos');
  }

  // 6) Soma central ("jogo equilibrado" é o que a multidão escolhe)
  const soma = ord.reduce((a, b) => a + b, 0);
  const mediaSoma = (ord.length * (minimo + maximo)) / 2;
  const sdAprox = (maximo - minimo) * Math.sqrt(ord.length / 12);
  const zSoma = sdAprox > 0 ? Math.abs(soma - mediaSoma) / sdAprox : 0;
  if (zSoma < 0.35) {
    score -= 5;
    motivos.push('soma central (jogo equilibrado típico)');
  } else if (zSoma > 1.5) {
    score += 5;
    motivos.push('soma extrema (menos apostada)');
  }

  // 7) Todos os números baixos (metade inferior do volante)
  const meio = minimo + Math.floor((params.totalNumeros - 1) / 2);
  const baixos = ord.filter(n => n <= meio).length;
  if (baixos === ord.length && params.totalNumeros > 25) {
    score -= 10;
    motivos.push('todas as dezenas na metade baixa');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, popular: score < 50, motivos };
}

/** Aceita o jogo quando o score de impopularidade atinge o limiar (padrão 50). */
export function jogoImpopular(
  jogo: number[],
  params: ParametrosImpopularidade,
  limiar = 50,
): boolean {
  return avaliarImpopularidade(jogo, params).score >= limiar;
}
