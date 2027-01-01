/**
 * Experimento bolão Mega-Sena — alvo concurso 3000, orçamento R$ 3.780 (630 apostas simples).
 *
 * Uso (a partir de dashboard/):
 *   ..\node_modules\.bin\tsx.cmd scripts/experimento-bolao-3000.ts gerar
 *   ..\node_modules\.bin\tsx.cmd scripts/experimento-bolao-3000.ts validar
 *
 * A etapa "gerar" consulta APENAS concursos <= 2999 (nunca lê o resultado 3000).
 * A etapa "validar" é a única que lê o resultado do concurso 3000.
 */
import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';
import coversMegasena from '../src/data/covers-megasena.json';
import lottoMegasena from '../src/data/lotto-megasena.json';

const DB_CONFIG: sql.config = {
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'Lotofacil',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'LotoScope@2024',
  options: { trustServerCertificate: true, connectTimeout: 15000 },
};

const ALVO = 3000;
const BASE = 2999;
const ORCAMENTO = 3780;
const PRECO_6 = 6;
const MAX_SIMPLES = ORCAMENTO / PRECO_6; // 630
const OUT_DIR = path.resolve(process.cwd(), '..', 'dados');
const OUT_GERADO = path.join(OUT_DIR, 'bolao-megasena-3000-gerado.json');
const OUT_RESULTADO = path.join(OUT_DIR, 'bolao-megasena-3000-resultado.json');
const API = 'http://localhost:3003';

type Draw = { concurso: number; numeros: number[] };
type Ticket = number[];
type StrategiaGerada = {
  id: string;
  nome: string;
  descricao: string;
  tipo: string;
  fonte: string;
  dezenasPorJogo: number;
  custoReais: number;
  params?: Record<string, unknown>;
  tickets: Ticket[];
  mirror: { id: string; descricao: string; tickets: Ticket[] };
};

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sortNums = (a: number[]) => [...a].sort((x, y) => x - y);
const keyOf = (a: number[]) => sortNums(a).join(',');
const comb = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};

/** Combinações de tamanho k de um array (para expandir apostas múltiplas). */
function* combinacoes(itens: number[], k: number): Generator<number[]> {
  const n = itens.length;
  const idx = Array.from({ length: k }, (_, i) => i);
  while (true) {
    yield idx.map(i => itens[i]);
    let i = k - 1;
    while (i >= 0 && idx[i] === i + n - k) i--;
    if (i < 0) return;
    idx[i]++;
    for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
  }
}

function custoDe(tickets: Ticket[]): number {
  return tickets.reduce((soma, t) => soma + comb(t.length, 6) * PRECO_6, 0);
}

function totalSimplesEquivalentes(tickets: Ticket[]): number {
  return tickets.reduce((soma, t) => soma + comb(t.length, 6), 0);
}

async function carregarHistoricoAteBase(): Promise<Draw[]> {
  const pool = await sql.connect(DB_CONFIG);
  const res = await pool.request().query(
    `SELECT Concurso, N1, N2, N3, N4, N5, N6
       FROM Resultados_MegaSenaFechado
      WHERE Concurso <= ${BASE}
      ORDER BY Concurso`,
  );
  return res.recordset.map((r: any) => ({
    concurso: Number(r.Concurso),
    numeros: sortNums([r.N1, r.N2, r.N3, r.N4, r.N5, r.N6].map(Number)),
  }));
}

async function carregarResultadoAlvo(): Promise<Draw> {
  const pool = await sql.connect(DB_CONFIG);
  const res = await pool.request().query(
    `SELECT Concurso, N1, N2, N3, N4, N5, N6
       FROM Resultados_MegaSenaFechado
      WHERE Concurso = ${ALVO}`,
  );
  if (!res.recordset[0]) throw new Error(`Concurso ${ALVO} não encontrado no banco.`);
  const r = res.recordset[0];
  return {
    concurso: Number(r.Concurso),
    numeros: sortNums([r.N1, r.N2, r.N3, r.N4, r.N5, r.N6].map(Number)),
  };
}

function estatisticasHist(hist: Draw[]) {
  const freqAll: Record<number, number> = {};
  const freqRecente: Record<number, number> = {};
  const freq300: Record<number, number> = {};
  const ultimoIdx: Record<number, number> = {};
  for (let n = 1; n <= 60; n++) {
    freqAll[n] = 0;
    freqRecente[n] = 0;
    freq300[n] = 0;
    ultimoIdx[n] = -1;
  }
  const recenteJanela = 50;
  const jan300 = 300;
  hist.forEach((d, i) => {
    for (const n of d.numeros) {
      freqAll[n]++;
      if (i >= hist.length - recenteJanela) freqRecente[n]++;
      if (i >= hist.length - jan300) freq300[n]++;
      ultimoIdx[n] = i;
    }
  });
  const gap: Record<number, number> = {};
  for (let n = 1; n <= 60; n++) gap[n] = ultimoIdx[n] < 0 ? hist.length : hist.length - 1 - ultimoIdx[n];
  return { freqAll, freqRecente, freq300, gap };
}

function escolherPool(tipo: 'freqAll' | 'recent50' | 'atraso' | 'freq300', tamanho: number, hist: Draw[]): number[] {
  const st = estatisticasHist(hist);
  const nums = Array.from({ length: 60 }, (_, i) => i + 1);
  const ordenar = (score: (n: number) => number, desempate: (n: number) => number) =>
    nums.slice().sort((a, b) => score(b) - score(a) || desempate(b) - desempate(a) || a - b).slice(0, tamanho);
  if (tipo === 'freqAll') return sortNums(ordenar(n => st.freqAll[n], n => st.freqAll[n]));
  if (tipo === 'recent50') return sortNums(ordenar(n => st.freqRecente[n], n => st.freqAll[n]));
  if (tipo === 'freq300') return sortNums(ordenar(n => st.freq300[n], n => st.freqAll[n]));
  return sortNums(ordenar(n => st.gap[n], n => st.freqAll[n]));
}

/** Gera `quantidade` combinações únicas de tamanho k uniformes dentro de `pool`. */
function sortearUnicas(pool: number[], k: number, quantidade: number, seed: number, proibidas?: Set<string>): number[][] {
  const rand = rng(seed);
  const vistos = new Set<string>(proibidas ?? []);
  const saida: number[][] = [];
  let guard = 0;
  while (saida.length < quantidade && guard++ < quantidade * 2000 + 100000) {
    const copia = pool.slice();
    const escolhidos: number[] = [];
    for (let i = 0; i < k; i++) {
      const idx = Math.floor(rand() * copia.length);
      escolhidos.push(copia[idx]);
      copia.splice(idx, 1);
    }
    const ordenado = sortNums(escolhidos);
    const chave = ordenado.join(',');
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(ordenado);
  }
  if (saida.length < quantidade) throw new Error(`Só foi possível sortear ${saida.length}/${quantidade} combinações.`);
  return saida;
}

/** Amostra ponderada sem reposição (k de pool), com rejeição para garantir ineditismo. */
function sortearPonderadasUnicas(pool: number[], peso: Record<number, number>, k: number, quantidade: number, seed: number): number[][] {
  const rand = rng(seed);
  const vistos = new Set<string>();
  const saida: number[][] = [];
  let guard = 0;
  while (saida.length < quantidade && guard++ < quantidade * 500 + 50000) {
    const copia = pool.slice();
    const pesos = pool.map(n => Math.max(1e-9, peso[n] ?? 1));
    const escolhidos: number[] = [];
    for (let i = 0; i < k; i++) {
      const total = pesos.reduce((a, b) => a + b, 0);
      let r = rand() * total;
      let idx = 0;
      for (; idx < copia.length - 1; idx++) {
        r -= pesos[idx];
        if (r <= 0) break;
      }
      escolhidos.push(copia[idx]);
      copia.splice(idx, 1);
      pesos.splice(idx, 1);
    }
    const ordenado = sortNums(escolhidos);
    const chave = ordenado.join(',');
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(ordenado);
  }
  if (saida.length < quantidade) throw new Error(`Amostragem ponderada incompleta: ${saida.length}/${quantidade}`);
  return saida;
}

function mapearDesign(json: Record<string, { blocos: number[][] }>, chave: string, pool: number[]): number[][] {
  const design = json[chave];
  if (!design) throw new Error(`Design ${chave} não encontrado no registro.`);
  return design.blocos.map(bloco => sortNums(bloco.map(i => pool[i - 1])));
}

function montarCompletandoComExtras(base: number[][], pool: number[], totalSimples: number, seed: number): number[][] {
  const vistos = new Set(base.map(b => b.join(',')));
  const faltam = totalSimples - base.length;
  if (faltam < 0) throw new Error(`Design ${base.length} já excede o orçamento de ${totalSimples} apostas.`);
  if (faltam === 0) return base;
  const extras = sortearUnicas(pool, 6, faltam, seed, vistos);
  return [...base, ...extras];
}

async function buscarDiversificado(params: Record<string, string | number>): Promise<{ numeros: number[][]; meta: Record<string, unknown> }> {
  const qs = new URLSearchParams();
  qs.set('loteria', 'megasena');
  qs.set('concurso', String(BASE));
  for (const [k, v] of Object.entries(params)) qs.set(k, String(v));
  const url = `${API}/api/jogos-diversos?${qs.toString()}`;
  const res = await fetch(url);
  const data: any = await res.json();
  if (!res.ok || !data.success) throw new Error(`API jogos-diversos falhou: ${data.error ?? res.status}`);
  return {
    numeros: data.jogos.map((j: any) => sortNums(j.numeros.map(Number))),
    meta: {
      url: url.replace(API, ''),
      solicitado: data.solicitado,
      gerado: data.gerado,
      parcial: data.parcial,
      motivo: data.motivo,
      concurso_base: data.concurso_base,
      concurso_alvo: data.concurso_alvo,
      estatisticas: data.estatisticas,
    },
  };
}

function montarEspelho(tickets: Ticket[], seed: number): Ticket[] {
  const k = tickets[0]?.length ?? 6;
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  return sortearUnicas(universo, k, tickets.length, seed);
}

async function gerar() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const hist = await carregarHistoricoAteBase();
  if (hist.length === 0) throw new Error('Sem histórico até a base.');
  if (hist[hist.length - 1].concurso > BASE) throw new Error('Histórico vazou além da base.');
  console.log(`Histórico carregado: ${hist.length} concursos, de ${hist[0].concurso} a ${hist[hist.length - 1].concurso} (sem consultar o ${ALVO}).`);

  const st = estatisticasHist(hist);
  const strategies: StrategiaGerada[] = [];
  let seedCounter = 5000;
  const nextSeed = () => ++seedCounter;

  const add = (s: Omit<StrategiaGerada, 'mirror' | 'custoReais'>) => {
    const custoReais = custoDe(s.tickets);
    const simples = totalSimplesEquivalentes(s.tickets);
    if (custoReais > ORCAMENTO) throw new Error(`${s.id} passou do orçamento: R$ ${custoReais}`);
    if (simples > MAX_SIMPLES) throw new Error(`${s.id} passou das ${MAX_SIMPLES} equivalências: ${simples}`);
    const mirror = {
      id: `espelho_${s.id}`,
      descricao: `Espelho 100% aleatório de ${s.nome}: ${s.tickets.length} jogo(s) de ${s.dezenasPorJogo} dezenas sorteados uniformemente.`,
      tickets: montarEspelho(s.tickets, nextSeed()),
    };
    strategies.push({ ...s, custoReais, mirror });
    console.log(`Gerado ${s.id}: ${s.tickets.length} jogos, R$ ${custoReais}, ${simples} simples-eq.`);
  };

  // 1-4: coverings conhecidos
  const coverSpecs: Array<{ id: string; nome: string; poolTipo: 'freqAll' | 'recent50' | 'atraso'; v: 21 | 22; chave: string }> = [
    { id: 'C22_freqAll', nome: 'Cobertura C(22,6,4) — pool 22 mais frequentes (histórico todo)', poolTipo: 'freqAll', v: 22, chave: '22,6,4' },
    { id: 'C22_atraso', nome: 'Cobertura C(22,6,4) — pool 22 mais atrasados', poolTipo: 'atraso', v: 22, chave: '22,6,4' },
    { id: 'C22_recent50', nome: 'Cobertura C(22,6,4) — pool 22 mais quentes (últimos 50)', poolTipo: 'recent50', v: 22, chave: '22,6,4' },
    { id: 'C21_freqAll', nome: 'Cobertura C(21,6,4) — pool 21 mais frequentes + extras', poolTipo: 'freqAll', v: 21, chave: '21,6,4' },
  ];
  for (const spec of coverSpecs) {
    const pool = escolherPool(spec.poolTipo, spec.v, hist);
    const base = mapearDesign(coversMegasena as any, spec.chave, pool);
    const tickets = montarCompletandoComExtras(base, pool, MAX_SIMPLES, nextSeed());
    const design = (coversMegasena as any)[spec.chave];
    add({
      id: spec.id,
      nome: spec.nome,
      descricao: `Covering C(${spec.v},6,4) de ${base.length} blocos (${design.fonte ?? 'registro'}) sobre pool escolhido por ${spec.poolTipo}; +${tickets.length - base.length} blocos extras sorteados no mesmo pool. Garante ≥4 acertos se ≥4 das 6 dezenas sorteadas estiverem no pool.`,
      tipo: 'covering',
      fonte: `covers-megasena.json:${spec.chave}`,
      dezenasPorJogo: 6,
      params: { pool, poolTipo: spec.poolTipo, v: spec.v, blocosDesign: base.length, extras: tickets.length - base.length },
      tickets,
    });
  }

  // 5-6: lotto designs conhecidos
  const lottoSpecs: Array<{ id: string; nome: string; poolTipo: 'freqAll' | 'recent50'; v: 30 | 31; chave: string }> = [
    { id: 'L31_freqAll', nome: 'Lotto design L(31,6,6,4) — pool 31 mais frequentes + extras', poolTipo: 'freqAll', v: 31, chave: '31,6,6,4' },
    { id: 'L30_recent50', nome: 'Lotto design L(30,6,6,4) — pool 30 mais quentes (últimos 50) + extras', poolTipo: 'recent50', v: 30, chave: '30,6,6,4' },
  ];
  for (const spec of lottoSpecs) {
    const pool = escolherPool(spec.poolTipo, spec.v, hist);
    const base = mapearDesign(lottoMegasena as any, spec.chave, pool);
    const tickets = montarCompletandoComExtras(base, pool, MAX_SIMPLES, nextSeed());
    const design = (lottoMegasena as any)[spec.chave];
    add({
      id: spec.id,
      nome: spec.nome,
      descricao: `Lotto design L(${spec.v},6,6,4) de ${base.length} blocos (${design.fonte ?? 'registro'}) sobre pool por ${spec.poolTipo}; +${tickets.length - base.length} extras no mesmo pool. Garante ≥4 acertos se todas as 6 dezenas sorteadas estiverem no pool.`,
      tipo: 'lotto_design',
      fonte: `lotto-megasena.json:${spec.chave}`,
      dezenasPorJogo: 6,
      params: { pool, poolTipo: spec.poolTipo, v: spec.v, blocosDesign: base.length, extras: tickets.length - base.length },
      tickets,
    });
  }

  // 7-13: Jogos Diversificados prontos via API (histórico filtrado em concurso <= 2999)
  const divSpecs: Array<{ id: string; nome: string; desc: string; params: Record<string, string | number> }> = [
    { id: 'Div_mix630', nome: 'Jogos Diversificados — mix padrão 630 jogos de 6', desc: 'Gerador diversificado completo (atraso, quentes, persistência, aleatório, ciclo), sem filtros.', params: { n: 630, dezenas: 6, seed: 7001 } },
    { id: 'Div_atraso630', nome: 'Jogos Diversificados — só atraso 630 jogos', desc: 'Somente estratégia atraso (últimos 5 concursos).', params: { n: 630, dezenas: 6, seed: 7002, estrategias: 'atraso' } },
    { id: 'Div_hot630', nome: 'Jogos Diversificados — só quentes (hot7-9) 630 jogos', desc: 'Somente estratégia hot7-9 (últimos 3 concursos).', params: { n: 630, dezenas: 6, seed: 7003, estrategias: 'hot7-9' } },
    { id: 'Div_persist630', nome: 'Jogos Diversificados — só persistência 630 jogos', desc: 'Somente estratégia persistência (últimos 2 concursos).', params: { n: 630, dezenas: 6, seed: 7004, estrategias: 'persistencia' } },
    { id: 'Div_ciclo630', nome: 'Jogos Diversificados — só ciclo 630 jogos', desc: 'Somente estratégia ciclo (tabela de ciclos até a base).', params: { n: 630, dezenas: 6, seed: 7005, estrategias: 'ciclo' } },
    { id: 'Div_evitarPop630', nome: 'Jogos Diversificados — mix + evitar jogos populares 630', desc: 'Mix padrão com filtro anti-popular (evitar_populares=1).', params: { n: 630, dezenas: 6, seed: 7006, evitar_populares: 1 } },
    { id: 'Div_7dezenas90', nome: 'Jogos Diversificados — 90 jogos de 7 dezenas (mix)', desc: 'Mix padrão com apostas de 7 dezenas: 90 × R$42 = R$3.780.', params: { n: 90, dezenas: 7, seed: 7007 } },
  ];
  for (const spec of divSpecs) {
    const { numeros, meta } = await buscarDiversificado(spec.params);
    if (!numeros.length) throw new Error(`${spec.id} sem jogos.`);
    const k = numeros[0].length;
    add({
      id: spec.id,
      nome: spec.nome,
      descricao: spec.desc,
      tipo: 'jogos_diversificados',
      fonte: 'GET /api/jogos-diversos (concurso=2999)',
      dezenasPorJogo: k,
      params: { ...spec.params, ...meta },
      tickets: numeros,
    });
  }

  // 14-15: regras próprias (amostragem ponderada)
  const pool60 = Array.from({ length: 60 }, (_, i) => i + 1);
  add({
    id: 'Pond_freq300',
    nome: 'Regra própria — 630 jogos ponderados pela frequência dos últimos 300',
    descricao: 'Amostragem sem reposição com peso = frequência da dezena nos últimos 300 concursos + 1.',
    tipo: 'regra_propria',
    fonte: 'script experimental',
    dezenasPorJogo: 6,
    params: { janela: 300 },
    tickets: sortearPonderadasUnicas(pool60, Object.fromEntries(pool60.map(n => [n, st.freq300[n] + 1])), 6, MAX_SIMPLES, nextSeed()),
  });
  add({
    id: 'Pond_atraso',
    nome: 'Regra própria — 630 jogos ponderados pelo atraso (gap)',
    descricao: 'Amostragem sem reposição com peso = gap (concursos desde a última aparição) + 1.',
    tipo: 'regra_propria',
    fonte: 'script experimental',
    dezenasPorJogo: 6,
    params: {},
    tickets: sortearPonderadasUnicas(pool60, Object.fromEntries(pool60.map(n => [n, st.gap[n] + 1])), 6, MAX_SIMPLES, nextSeed()),
  });

  // Garantir que todos os espelhos também respeitam orçamento e registrar custo
  const payload = {
    meta: {
      alvo: ALVO,
      base: BASE,
      ultimoConcursoHistorico: hist[hist.length - 1].concurso,
      totalConcursosHistorico: hist.length,
      geradoEm: new Date().toISOString(),
      orcamentoReais: ORCAMENTO,
      precoAposta6: PRECO_6,
      equivalenciaMaximaSimples6: MAX_SIMPLES,
      nota: 'Etapa gerar consultou somente concursos <= 2999; o resultado do concurso 3000 não foi lido.',
    },
    strategies,
  };
  fs.writeFileSync(OUT_GERADO, JSON.stringify(payload, null, 2));
  console.log(`\nSalvo: ${OUT_GERADO}`);
  console.log(`${strategies.length} estratégias (cada uma com espelho aleatório pareado).`);
}

type Metrica = {
  simplesEquivalentes: number;
  custoReais: number;
  distribuicao: Record<string, number>;
  mediaAcertos: number;
  simplesCom4Mais: number;
  simplesCom5: number;
  simplesCom6: number;
  bilhetesCom4Mais: number;
  maxAcertosBilhete: number;
  premioReferencia: number;
};

function avaliarTickets(tickets: Ticket[], draw: number[]): Metrica {
  const drawSet = new Set(draw);
  const dist: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  let simples = 0;
  let soma = 0;
  let c4 = 0, c5 = 0, c6 = 0;
  let bilhetes4 = 0;
  let maxBilhete = 0;
  for (const ticket of tickets) {
    const acertosBilhete = ticket.reduce((acc, n) => acc + (drawSet.has(n) ? 1 : 0), 0);
    if (acertosBilhete > maxBilhete) maxBilhete = acertosBilhete;
    if (acertosBilhete >= 4) bilhetes4++;
    for (const simple of combinacoes(sortNums(ticket), 6)) {
      simples++;
      const hits = simple.reduce((acc, n) => acc + (drawSet.has(n) ? 1 : 0), 0);
      dist[hits] = (dist[hits] ?? 0) + 1;
      soma += hits;
      if (hits === 4) c4++;
      else if (hits === 5) c5++;
      else if (hits === 6) c6++;
    }
  }
  const premio = c4 * 800 + c5 * 30000 + c6 * 50000000;
  return {
    simplesEquivalentes: simples,
    custoReais: custoDe(tickets),
    distribuicao: Object.fromEntries(Object.entries(dist).map(([k, v]) => [k, v])),
    mediaAcertos: simples > 0 ? soma / simples : 0,
    simplesCom4Mais: c4 + c5 + c6,
    simplesCom5: c5,
    simplesCom6: c6,
    bilhetesCom4Mais: bilhetes4,
    maxAcertosBilhete: maxBilhete,
    premioReferencia: premio,
  };
}

function validar() {
  if (!fs.existsSync(OUT_GERADO)) throw new Error(`Rode primeiro "gerar". Arquivo ausente: ${OUT_GERADO}`);
  const payload = JSON.parse(fs.readFileSync(OUT_GERADO, 'utf8'));
  // A partir daqui (e só aqui) o resultado do concurso alvo é lido.
  return carregarResultadoAlvo().then((draw) => {
    const rows = payload.strategies.map((s: StrategiaGerada) => {
      const m = avaliarTickets(s.tickets, draw.numeros);
      const esp = avaliarTickets(s.mirror.tickets, draw.numeros);
      const bateuEspelho =
        m.premioReferencia > esp.premioReferencia ||
        (m.premioReferencia === esp.premioReferencia && m.simplesCom4Mais > esp.simplesCom4Mais) ||
        (m.premioReferencia === esp.premioReferencia && m.simplesCom4Mais === esp.simplesCom4Mais && m.maxAcertosBilhete > esp.maxAcertosBilhete);
      return {
        id: s.id,
        nome: s.nome,
        tipo: s.tipo,
        dezenasPorJogo: s.dezenasPorJogo,
        jogos: s.tickets.length,
        custoReais: m.custoReais,
        simplesEquivalentes: m.simplesEquivalentes,
        maxAcertosBilhete: m.maxAcertosBilhete,
        bilhetesCom4Mais: m.bilhetesCom4Mais,
        simplesCom4Mais: m.simplesCom4Mais,
        simplesCom5: m.simplesCom5,
        simplesCom6: m.simplesCom6,
        premioReferencia: m.premioReferencia,
        distribuicao: m.distribuicao,
        mediaAcertos: m.mediaAcertos,
        espelho: {
          id: s.mirror.id,
          maxAcertosBilhete: esp.maxAcertosBilhete,
          bilhetesCom4Mais: esp.bilhetesCom4Mais,
          simplesCom4Mais: esp.simplesCom4Mais,
          simplesCom5: esp.simplesCom5,
          simplesCom6: esp.simplesCom6,
          premioReferencia: esp.premioReferencia,
          distribuicao: esp.distribuicao,
        },
        contraEspelho: {
          deltaSimples4Mais: m.simplesCom4Mais - esp.simplesCom4Mais,
          deltaPremioReferencia: m.premioReferencia - esp.premioReferencia,
          bateuEspelho,
        },
        descricao: s.descricao,
        params: s.params,
        fonte: s.fonte,
      };
    });

    const ordenadas = rows.slice().sort((a: any, b: any) =>
      b.premioReferencia - a.premioReferencia ||
      b.simplesCom4Mais - a.simplesCom4Mais ||
      b.bilhetesCom4Mais - a.bilhetesCom4Mais ||
      b.maxAcertosBilhete - a.maxAcertosBilhete ||
      b.simplesCom5 - a.simplesCom5 ||
      b.simplesCom6 - a.simplesCom6 ||
      b.distribuicao['3'] - a.distribuicao['3'],
    );

    const out = {
      meta: {
        ...payload.meta,
        validadoEm: new Date().toISOString(),
        resultadoConcurso: draw,
      },
      ranking: ordenadas,
      resumo: {
        melhorEstrategia: ordenadas[0]?.id ?? null,
        estrategiasCom4Mais: ordenadas.filter((r: any) => r.simplesCom4Mais > 0).map((r: any) => r.id),
        espelhosCom4Mais: ordenadas.filter((r: any) => r.espelho.simplesCom4Mais > 0).map((r: any) => r.id),
        quantasBateramEspelho: ordenadas.filter((r: any) => r.contraEspelho.bateuEspelho).length,
        totalEstrategias: ordenadas.length,
      },
    };
    fs.writeFileSync(OUT_RESULTADO, JSON.stringify(out, null, 2));
    console.log(`Resultado do concurso ${draw.concurso}: ${draw.numeros.join(', ')}`);
    console.log('\n=== RANKING (por prêmio de referência / 4+ acertos) ===');
    for (let i = 0; i < ordenadas.length; i++) {
      const r: any = ordenadas[i];
      console.log(
        `${String(i + 1).padStart(2)}. ${r.id.padEnd(17)} | 4+:${String(r.simplesCom4Mais).padStart(2)} (5:${r.simplesCom5} 6:${r.simplesCom6}) | max:${r.maxAcertosBilhete} | R$${r.premioReferencia} | espelho 4+:${r.espelho.simplesCom4Mais} max:${r.espelho.maxAcertosBilhete} | ${r.contraEspelho.bateuEspelho ? 'BATEU' : 'perdeu'} espelho`,
      );
    }
    console.log(`\nSalvo: ${OUT_RESULTADO}`);
  });
}

const modo = process.argv[2];
if (modo === 'gerar') {
  gerar().catch(e => { console.error(e); process.exit(1); });
} else if (modo === 'validar') {
  validar().catch(e => { console.error(e); process.exit(1); });
} else {
  console.error('Uso: tsx scripts/experimento-bolao-3000.ts <gerar|validar>');
  process.exit(1);
}
