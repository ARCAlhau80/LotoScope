/**
 * Perceptron (neurônio único) para apoiar escolha/exclusão de dezenas.
 *
 * Implementa literalmente o neurônio da imagem:
 *   z = Σ wᵢxᵢ + b ; y = f(z), com f = sigmoide (perceptron logístico).
 *
 * Para cada sorteio e cada dezena do universo, monta features calculadas
 * SOMENTE com o histórico anterior ao sorteio e treina o neurônio para
 * prever se a dezena sai no próximo concurso. A avaliação é temporal
 * (walk-forward / online): treina no passado, prevê o próximo concurso e só
 * depois atualiza com o resultado real. Também compara com:
 *   - aleatório (esperado matemático);
 *   - baseline de frequência nos últimos 30 concursos.
 *
 * Loterias são aproximadamente uniformes; o relatório mede honestamente se há
 * ou não ganho preditivo (lift/AUC) em vez de prometer acerto.
 */

export interface SorteioPerceptron {
  concurso: number;
  numeros: number[];
}

export interface FeaturePerceptron {
  nome: string;
  descricao: string;
}

export const FEATURES: FeaturePerceptron[] = [
  { nome: 'freq5', descricao: 'Frequência nos últimos 5 concursos' },
  { nome: 'freq10', descricao: 'Frequência nos últimos 10 concursos' },
  { nome: 'freq30', descricao: 'Frequência nos últimos 30 concursos' },
  { nome: 'freq100', descricao: 'Frequência nos últimos 100 concursos' },
  { nome: 'tendencia', descricao: 'Tendência (freq5 − freq30)' },
  { nome: 'atraso', descricao: 'Atraso normalizado (0 = saiu no último)' },
  { nome: 'ultimo', descricao: 'Saiu no último concurso (0/1)' },
  { nome: 'recentes2', descricao: 'Presença nos últimos 2 concursos' },
  { nome: 'freqGeral', descricao: 'Frequência histórica normalizada' },
  { nome: 'posicao', descricao: 'Posição da dezena no intervalo (0..1)' },
];

const NF = FEATURES.length;
const JANELAS = [5, 10, 30, 100] as const;
const IDX_FREQ30 = FEATURES.findIndex(f => f.nome === 'freq30');

export interface PesosPerceptron {
  pesos: number[];
  bias: number;
}

export interface MetricasAvaliacao {
  mediaAcertosTopD: number;
  esperadoTopD: number;
  liftTopD: number;
  mediaAcertosExcluidos: number;
  esperadoExcluidos: number;
  /** Fração dos números excluídos que NÃO saíram (quanto maior melhor). */
  taxaExclusaoCorreta: number;
  auc: number;
  brier: number;
}

export interface AvaliacaoPerceptron {
  concursosTeste: number;
  concursoInicioTeste: number | null;
  concursoFimTeste: number | null;
  topD: number;
  exclusaoX: number;
  perceptron: MetricasAvaliacao;
  freq30: MetricasAvaliacao;
  aleatorio: {
    mediaAcertosTopD: number;
    mediaAcertosExcluidos: number;
    taxaExclusaoCorreta: number;
    auc: number;
  };
  /** lift do perceptron sobre o esperado aleatório (1 = sem ganho). */
  liftVsAleatorioTopD: number;
  liftVsAleatorioExclusao: number;
  /** diferença em pontos percentuais da taxa de exclusão vs aleatório. */
  ganhoExclusaoPct: number;
  /** diferença de AUC vs baseline freq30. */
  ganhoAucVsFreq30: number;
}

export interface RankingPerceptron {
  rank: number;
  numero: number;
  score: number;
  probabilidade: number;
}

export interface ResultadoAlvoPerceptron {
  concurso: number;
  numeros: number[];
  /** Acertos do TopD sugerido contra o resultado real do concurso alvo. */
  acertosTopD: number;
  /** Acertos entre os 5 fixos sugeridos. */
  acertosFixos: number;
  /** Quantos dos 5 excluídos sugeridos saíram no concurso alvo. */
  excluidosSorteados: number;
}

export interface RelatorioPerceptron {
  loteria: string;
  nome: string;
  totalNumeros: number;
  dezenasSorteadas: number;
  dezenasAposta: number;
  totalConcursos: number;
  concursosTreino: number;
  concursosTeste: number;
  inicioUtil: number;
  epocasTreino: number;
  epocasFinais: number;
  seed: number;
  pesos: number[];
  bias: number;
  features: { nome: string; descricao: string; peso: number }[];
  avaliacao: AvaliacaoPerceptron;
  /** Último concurso usado no histórico (corte da análise). */
  ultimoConcursoConsiderado: number;
  proximoConcurso: number | null;
  /** Resultado real do próximo concurso, quando já existe no histórico (análise de um corte passado). */
  resultadoAlvo: ResultadoAlvoPerceptron | null;
  ranking: RankingPerceptron[];
  fixosSugeridos: number[];
  excluidosSugeridos: number[];
  conclusao: string;
}

class EstadoHistorico {
  readonly v: number;
  readonly histSets: Uint8Array[] = [];
  readonly totalOcorrencias: Int32Array;
  readonly contagens: Map<number, Int32Array> = new Map();
  readonly ultimaOcorrencia: Int32Array;

  constructor(v: number) {
    this.v = v;
    this.totalOcorrencias = new Int32Array(v + 1);
    this.ultimaOcorrencia = new Int32Array(v + 1).fill(-1);
    for (const w of JANELAS) this.contagens.set(w, new Int32Array(v + 1));
  }

  get qtdConcursos(): number {
    return this.histSets.length;
  }

  featuresDe(n: number, drawIndex: number): Float32Array {
    const x = new Float32Array(NF);
    const vistos = drawIndex;
    const f = (w: number): number => {
      const arr = this.contagens.get(w)!;
      return arr[n] / Math.max(1, Math.min(w, vistos));
    };
    const freq5 = f(5);
    const freq10 = f(10);
    const freq30 = f(30);
    const freq100 = f(100);
    x[0] = freq5;
    x[1] = freq10;
    x[2] = freq30;
    x[3] = freq100;
    x[4] = freq5 - freq30;
    const ultima = this.ultimaOcorrencia[n];
    const atraso = ultima >= 0 ? drawIndex - ultima - 1 : drawIndex;
    x[5] = Math.min(Math.max(atraso, 0), 50) / 50;
    const prev = vistos > 0 ? this.histSets[vistos - 1] : null;
    x[6] = prev && prev[n] ? 1 : 0;
    let ult2 = 0;
    if (vistos > 0 && this.histSets[vistos - 1][n]) ult2++;
    if (vistos > 1 && this.histSets[vistos - 2][n]) ult2++;
    x[7] = ult2 / Math.max(1, Math.min(2, vistos));
    x[8] = this.totalOcorrencias[n] / Math.max(1, vistos);
    x[9] = this.v > 1 ? (n - 1) / (this.v - 1) : 0;
    return x;
  }

  featuresTodos(drawIndex: number): Float32Array {
    const out = new Float32Array(this.v * NF);
    for (let n = 1; n <= this.v; n++) {
      out.set(this.featuresDe(n, drawIndex), (n - 1) * NF);
    }
    return out;
  }

  adicionarSorteio(numeros: number[]): void {
    const drawIndex = this.histSets.length;
    const set = new Uint8Array(this.v + 1);
    for (const raw of numeros) {
      const n = Math.trunc(raw);
      if (n >= 1 && n <= this.v) set[n] = 1;
    }
    this.histSets.push(set);
    for (let n = 1; n <= this.v; n++) {
      if (!set[n]) continue;
      this.totalOcorrencias[n]++;
      this.ultimaOcorrencia[n] = drawIndex;
      for (const w of JANELAS) this.contagens.get(w)![n]++;
    }
    for (const w of JANELAS) {
      const sai = drawIndex - w;
      if (sai >= 0) {
        const antigo = this.histSets[sai];
        const arr = this.contagens.get(w)!;
        for (let n = 1; n <= this.v; n++) if (antigo[n]) arr[n]--;
      }
    }
  }
}

function sigmoid(z: number): number {
  if (z >= 0) {
    const e = Math.exp(-Math.min(z, 40));
    return 1 / (1 + e);
  }
  const e = Math.exp(Math.max(z, -40));
  return e / (1 + e);
}

class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = (seed >>> 0) || 1;
  }
  next(): number {
    this.s = (this.s * 16807) % 2147483647;
    return (this.s - 1) / 2147483646;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

function preverScores(pesos: PesosPerceptron, x: Float32Array, offset: number): number {
  let z = pesos.bias;
  for (let j = 0; j < NF; j++) z += pesos.pesos[j] * x[offset + j];
  return z;
}

function atualizar(
  pesos: PesosPerceptron,
  x: Float32Array,
  offset: number,
  y: number,
  lr: number,
  l2: number,
): void {
  const z = preverScores(pesos, x, offset);
  const p = sigmoid(z);
  const err = y - p;
  for (let j = 0; j < NF; j++) {
    pesos.pesos[j] += lr * (err * x[offset + j] - l2 * pesos.pesos[j]);
  }
  pesos.bias += lr * err;
}

interface AmostraSorteio {
  concurso: number;
  x: Float32Array; // v * NF (dezenas 1..v)
  y: Uint8Array; // v (0/1)
}

function treinarEpocas(
  pesos: PesosPerceptron,
  amostras: AmostraSorteio[],
  v: number,
  epocas: number,
  lr: number,
  l2: number,
  seed: number,
): void {
  const rng = new Rng(seed);
  const idx = Array.from({ length: amostras.length }, (_, i) => i);
  for (let e = 0; e < epocas; e++) {
    // embaralha os concursos por época (determinístico)
    for (let i = idx.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    const eta = lr / (1 + 0.05 * e);
    for (const di of idx) {
      const a = amostras[di];
      for (let n = 0; n < v; n++) {
        atualizar(pesos, a.x, n * NF, a.y[n], eta, l2);
      }
    }
  }
}

interface AcumuladorMetricas {
  somaTop: number;
  somaExcluidos: number;
  somaAuc: number;
  somaBrier: number;
  n: number;
}

function metricasFinais(acc: AcumuladorMetricas, v: number, m: number, topD: number, exclusaoX: number): MetricasAvaliacao {
  const mediaTop = acc.n > 0 ? acc.somaTop / acc.n : 0;
  const mediaExcl = acc.n > 0 ? acc.somaExcluidos / acc.n : 0;
  const esperadoTop = (topD * m) / v;
  const esperadoExcl = (exclusaoX * m) / v;
  return {
    mediaAcertosTopD: mediaTop,
    esperadoTopD: esperadoTop,
    liftTopD: esperadoTop > 0 ? Math.round((mediaTop / esperadoTop) * 10000) / 10000 : 0,
    mediaAcertosExcluidos: mediaExcl,
    esperadoExcluidos: esperadoExcl,
    taxaExclusaoCorreta: exclusaoX > 0 ? 1 - mediaExcl / exclusaoX : 0,
    auc: acc.n > 0 ? acc.somaAuc / acc.n : 0,
    brier: acc.n > 0 ? acc.somaBrier / acc.n : 0,
  };
}

function avaliarDraw(
  scores: Float32Array, // índice 0..v-1
  y: Uint8Array,
  v: number,
  m: number,
  topD: number,
  exclusaoX: number,
  probPred?: Float32Array,
): { top: number; excl: number; auc: number; brier: number } {
  const ordem = Array.from({ length: v }, (_, i) => i).sort(
    (a, b) => scores[b] - scores[a] || a - b,
  );
  let top = 0;
  for (let i = 0; i < topD && i < v; i++) if (y[ordem[i]]) top++;
  let excl = 0;
  for (let i = 0; i < exclusaoX && i < v; i++) if (y[ordem[v - 1 - i]]) excl++;

  // AUC: P(score de sorteada > score de não sorteada) + 0.5 empates.
  const sorteadas: number[] = [];
  const nao: number[] = [];
  for (let i = 0; i < v; i++) (y[i] ? sorteadas : nao).push(i);
  let soma = 0;
  for (const s of sorteadas) {
    for (const n of nao) {
      if (scores[s] > scores[n]) soma += 1;
      else if (scores[s] === scores[n]) soma += 0.5;
    }
  }
  const auc = sorteadas.length * nao.length > 0 ? soma / (sorteadas.length * nao.length) : 0.5;
  let brier = 0;
  if (probPred) {
    for (let i = 0; i < v; i++) {
      const d = probPred[i] - y[i];
      brier += d * d;
    }
    brier /= v;
  }
  return { top, excl, auc, brier };
}

export interface AnalisarPerceptronOptions {
  loteria: string;
  nome: string;
  totalNumeros: number;
  dezenasSorteadas: number;
  dezenasAposta: number;
  seed?: number;
  /**
   * Concurso de corte (inclusivo): a análise usa apenas resultados até este
   * concurso e a previsão é feita para o concurso seguinte (ex.: corte 3500 →
   * prevê 3501). Sem corte, usa todo o histórico e prevê o próximo concurso.
   */
  concursoCorte?: number;
}

export function analisarPerceptron(
  resultados: SorteioPerceptron[],
  opts: AnalisarPerceptronOptions,
): RelatorioPerceptron {
  const v = opts.totalNumeros;
  const m = opts.dezenasSorteadas;
  const dezenasAposta = opts.dezenasAposta;
  const seed = opts.seed ?? 7;
  const todosValidos = resultados
    .filter(r => Array.isArray(r.numeros) && r.numeros.length > 0)
    .map(r => ({ concurso: r.concurso, numeros: [...new Set(r.numeros.map(n => Math.trunc(n)).filter(n => n >= 1 && n <= v))].sort((a, b) => a - b) }))
    .filter(r => r.numeros.length > 0)
    .sort((a, b) => a.concurso - b.concurso);
  const corte = opts.concursoCorte !== undefined && Number.isFinite(opts.concursoCorte)
    ? Math.trunc(opts.concursoCorte)
    : undefined;
  const validos = corte !== undefined
    ? todosValidos.filter(r => r.concurso <= corte)
    : todosValidos;
  if (validos.length < 120) {
    const contexto = corte !== undefined ? ` até o concurso ${corte}` : '';
    throw new Error(`Histórico insuficiente${contexto} para treinar o perceptron (${validos.length} concursos válidos; mínimo 120).`);
  }

  const N = validos.length;
  // Deixa um aquecimento para as janelas históricas e usa os últimos ~25%
  // (até 500 concursos) como teste temporal walk-forward.
  const aquecimento = Math.min(50, Math.floor(N * 0.1));
  const maxTeste = 500;
  const testeSize = Math.min(maxTeste, Math.max(40, Math.floor(N * 0.25)));
  let testStart = Math.max(aquecimento + 60, N - testeSize);
  if (testStart >= N - 10) testStart = Math.max(aquecimento + 20, N - 10);
  const amostras: AmostraSorteio[] = [];
  const estado = new EstadoHistorico(v);
  for (let t = 0; t < N; t++) {
    const x = estado.featuresTodos(t);
    const y = new Uint8Array(v);
    for (const n of validos[t].numeros) y[n - 1] = 1;
    amostras.push({ concurso: validos[t].concurso, x, y });
    estado.adicionarSorteio(validos[t].numeros);
  }

  const treino = amostras.slice(aquecimento, testStart);
  const teste = amostras.slice(testStart);
  if (treino.length < 30 || teste.length < 10) {
    throw new Error('Histórico curto demais para separar treino e teste temporal.');
  }

  const topD = Math.min(v, Math.max(1, dezenasAposta));
  const exclusaoX = Math.min(v - topD > 0 ? v - topD : Math.floor(v * 0.2), Math.max(1, Math.round(v * 0.2)));

  const taxaBase = Math.min(0.999, Math.max(0.001, m / v));
  const inicializarPesos = (): PesosPerceptron => ({
    pesos: new Array<number>(NF).fill(0),
    bias: Math.log(taxaBase / (1 - taxaBase)),
  });

  const pesos = inicializarPesos();
  treinarEpocas(pesos, treino, v, 12, 0.08, 1e-4, seed);

  const accP: AcumuladorMetricas = { somaTop: 0, somaExcluidos: 0, somaAuc: 0, somaBrier: 0, n: 0 };
  const accF: AcumuladorMetricas = { somaTop: 0, somaExcluidos: 0, somaAuc: 0, somaBrier: 0, n: 0 };
  const scores = new Float32Array(v);
  const probs = new Float32Array(v);
  const scoresFreq = new Float32Array(v);

  for (const a of teste) {
    for (let i = 0; i < v; i++) {
      const z = preverScores(pesos, a.x, i * NF);
      scores[i] = z;
      probs[i] = sigmoid(z);
      scoresFreq[i] = a.x[i * NF + IDX_FREQ30];
    }
    const mp = avaliarDraw(scores, a.y, v, m, topD, exclusaoX, probs);
    accP.somaTop += mp.top;
    accP.somaExcluidos += mp.excl;
    accP.somaAuc += mp.auc;
    accP.somaBrier += mp.brier;
    accP.n++;

    const mf = avaliarDraw(scoresFreq, a.y, v, m, topD, exclusaoX);
    accF.somaTop += mf.top;
    accF.somaExcluidos += mf.excl;
    accF.somaAuc += mf.auc;
    accF.n++;

    // Aprendizado online: prevê primeiro, só depois atualiza com o realizado.
    for (let i = 0; i < v; i++) atualizar(pesos, a.x, i * NF, a.y[i], 0.01, 1e-4);
  }

  const metP = metricasFinais(accP, v, m, topD, exclusaoX);
  const metF = metricasFinais(accF, v, m, topD, exclusaoX);
  const esperadoTop = (topD * m) / v;
  const esperadoExcl = (exclusaoX * m) / v;
  const aleatorio = {
    mediaAcertosTopD: esperadoTop,
    mediaAcertosExcluidos: esperadoExcl,
    taxaExclusaoCorreta: exclusaoX > 0 ? 1 - esperadoExcl / exclusaoX : 0,
    auc: 0.5,
  };

  // Modelo final: treina em todo o histórico utilizável para recomendar o
  // próximo concurso (features do estado após o último sorteio).
  const finalRows = amostras.slice(aquecimento);
  const pesosFinal = inicializarPesos();
  treinarEpocas(pesosFinal, finalRows, v, 18, 0.08, 1e-4, seed + 1);

  const xProx = estado.featuresTodos(N);
  const ranking: RankingPerceptron[] = [];
  for (let i = 0; i < v; i++) {
    const z = preverScores(pesosFinal, xProx, i * NF);
    ranking.push({ rank: 0, numero: i + 1, score: Math.round(z * 100000) / 100000, probabilidade: Math.round(sigmoid(z) * 1000000) / 1000000 });
  }
  ranking.sort((a, b) => b.score - a.score || a.numero - b.numero);
  ranking.forEach((r, i) => { r.rank = i + 1; });

  const qtdSugestaoFix = Math.min(5, v);
  const qtdSugestaoExcl = Math.min(5, v - qtdSugestaoFix);
  const fixosSugeridos = ranking.slice(0, qtdSugestaoFix).map(r => r.numero).sort((a, b) => a - b);
  const excluidosSugeridos = ranking.slice(v - qtdSugestaoExcl).map(r => r.numero).sort((a, b) => a - b);

  const liftTop = metP.liftTopD;
  const ganhoExclusaoPct = Math.round((metP.taxaExclusaoCorreta - aleatorio.taxaExclusaoCorreta) * 10000) / 100;
  const ganhoAuc = Math.round((metP.auc - metF.auc) * 10000) / 10000;
  let conclusao: string;
  if (metP.auc < 0.515 && Math.abs(liftTop - 1) < 0.03) {
    conclusao = 'Sem ganho preditivo relevante no teste temporal (AUC ≈ 0,5 e lift ≈ 1): o histórico se comporta como sorteio uniforme para estas features. Use como apoio exploratório, não como garantia.';
  } else if (metP.auc >= 0.52 && metP.auc > metF.auc + 0.01) {
    conclusao = `Perceptron superou o baseline de frequência em AUC (+${ganhoAuc.toFixed(4)}) no teste temporal; validar em mais concursos antes de usar como filtro.`;
  } else {
    conclusao = 'Ganho pequeno ou misto no teste temporal; o modelo é exploratório e não substitui a garantia matemática do fechamento.';
  }

  const ultimoConcurso = validos[validos.length - 1].concurso;
  const proximoConcurso = ultimoConcurso + 1;
  // Se a análise foi cortada em um concurso passado, o concurso alvo já existe
  // no histórico completo: devolve o resultado real e a conferência da sugestão.
  const alvoReal = todosValidos.find(r => r.concurso === proximoConcurso) ?? null;
  let resultadoAlvo: ResultadoAlvoPerceptron | null = null;
  if (alvoReal) {
    const sorteados = new Set(alvoReal.numeros);
    const topNumeros = new Set(ranking.slice(0, topD).map(r => r.numero));
    let acertosTopD = 0;
    for (const n of sorteados) if (topNumeros.has(n)) acertosTopD++;
    const fixosSet = new Set(fixosSugeridos);
    let acertosFixos = 0;
    for (const n of fixosSet) if (sorteados.has(n)) acertosFixos++;
    const excluidosSet = new Set(excluidosSugeridos);
    let excluidosSorteados = 0;
    for (const n of excluidosSet) if (sorteados.has(n)) excluidosSorteados++;
    resultadoAlvo = {
      concurso: alvoReal.concurso,
      numeros: [...alvoReal.numeros],
      acertosTopD,
      acertosFixos,
      excluidosSorteados,
    };
  }
  return {
    loteria: opts.loteria,
    nome: opts.nome,
    totalNumeros: v,
    dezenasSorteadas: m,
    dezenasAposta,
    totalConcursos: N,
    concursosTreino: treino.length,
    concursosTeste: teste.length,
    inicioUtil: aquecimento,
    epocasTreino: 12,
    epocasFinais: 18,
    seed,
    pesos: pesosFinal.pesos.map(p => Math.round(p * 100000) / 100000),
    bias: Math.round(pesosFinal.bias * 100000) / 100000,
    features: FEATURES.map((f, i) => ({ ...f, peso: Math.round(pesosFinal.pesos[i] * 100000) / 100000 })),
    avaliacao: {
      concursosTeste: teste.length,
      concursoInicioTeste: teste[0]?.concurso ?? null,
      concursoFimTeste: teste[teste.length - 1]?.concurso ?? null,
      topD,
      exclusaoX,
      perceptron: metP,
      freq30: metF,
      aleatorio,
      liftVsAleatorioTopD: metP.liftTopD,
      liftVsAleatorioExclusao: esperadoExcl > 0 ? Math.round((metP.mediaAcertosExcluidos / esperadoExcl) * 10000) / 10000 : 0,
      ganhoExclusaoPct,
      ganhoAucVsFreq30: ganhoAuc,
    },
    ultimoConcursoConsiderado: ultimoConcurso,
    proximoConcurso,
    resultadoAlvo,
    ranking,
    fixosSugeridos,
    excluidosSugeridos,
    conclusao,
  };
}
