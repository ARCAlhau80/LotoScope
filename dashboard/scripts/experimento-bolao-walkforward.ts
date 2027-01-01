/**
 * Walk-forward bolão Mega-Sena — orçamento R$ 3.780 por concurso (630 simples-eq).
 *
 * Uso (a partir de dashboard/):
 *   ..\node_modules\.bin\tsx.cmd scripts/experimento-bolao-walkforward.ts gerar 2990 3000
 *   ..\node_modules\.bin\tsx.cmd scripts/experimento-bolao-walkforward.ts validar 2990 3000
 *
 * "gerar" usa, para cada base C, SOMENTE resultados <= C (lê o banco até maxBase = fim-1).
 * "validar" é a única etapa que lê os resultados dos concursos alvo.
 */
import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';
import coversMegasena from '../src/data/covers-megasena.json';
import lottoMegasena from '../src/data/lotto-megasena.json';
import { gerarJogosDiversificados } from '../src/lib/gerador-diversificado';

const DB_CONFIG: sql.config = {
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'Lotofacil',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'LotoScope@2024',
  options: { trustServerCertificate: true, connectTimeout: 15000 },
};
const ORCAMENTO = 3780;
const PRECO_6 = 6;
const MAX_SIMPLES = ORCAMENTO / PRECO_6;
const PRIMOS = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59];
const OUT_DIR = path.resolve(process.cwd(), '..', 'dados');

type Draw = { concurso: number; numeros: number[] };
type Ticket = number[];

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
const comb = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
};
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
const custoDe = (tickets: Ticket[]) => tickets.reduce((s, t) => s + comb(t.length, 6) * PRECO_6, 0);
const simplesDe = (tickets: Ticket[]) => tickets.reduce((s, t) => s + comb(t.length, 6), 0);

async function queryDraws(where: string): Promise<Draw[]> {
  const pool = await sql.connect(DB_CONFIG);
  const res = await pool.request().query(
    `SELECT Concurso, N1, N2, N3, N4, N5, N6 FROM Resultados_MegaSenaFechado WHERE ${where} ORDER BY Concurso`,
  );
  return res.recordset.map((r: any) => ({
    concurso: Number(r.Concurso),
    numeros: sortNums([r.N1, r.N2, r.N3, r.N4, r.N5, r.N6].map(Number)),
  }));
}

async function carregarCiclos(): Promise<Array<{ ciclo: number; inicio: number; fechamento: number | null }>> {
  const pool = await sql.connect(DB_CONFIG);
  const res = await pool.request().query(
    'SELECT DISTINCT Ciclo, ConcursoInicio, ConcursoFechamento FROM NumerosCiclosMega ORDER BY Ciclo',
  );
  return res.recordset.map((r: any) => ({
    ciclo: Number(r.Ciclo),
    inicio: Number(r.ConcursoInicio),
    fechamento: r.ConcursoFechamento == null ? null : Number(r.ConcursoFechamento),
  }));
}

function cicloDadosPara(base: number, hist: Draw[], ciclos: Array<{ ciclo: number; inicio: number; fechamento: number | null }>): Record<number, number> | undefined {
  const c = ciclos.filter(x => x.inicio <= base && (x.fechamento === null || x.fechamento >= base)).sort((a, b) => b.ciclo - a.ciclo)[0];
  if (!c) return undefined;
  const dados: Record<number, number> = {};
  for (let n = 1; n <= 60; n++) dados[n] = 0;
  for (const d of hist) {
    if (d.concurso >= c.inicio && d.concurso <= base) {
      for (const n of d.numeros) dados[n]++;
    }
  }
  return dados;
}

function estatisticas(hist: Draw[]) {
  const freqAll: Record<number, number> = {};
  const freq50: Record<number, number> = {};
  const freq300: Record<number, number> = {};
  const ultimo: Record<number, number> = {};
  for (let n = 1; n <= 60; n++) { freqAll[n] = 0; freq50[n] = 0; freq300[n] = 0; ultimo[n] = -1; }
  hist.forEach((d, i) => {
    for (const n of d.numeros) {
      freqAll[n]++;
      if (i >= hist.length - 50) freq50[n]++;
      if (i >= hist.length - 300) freq300[n]++;
      ultimo[n] = i;
    }
  });
  const gap: Record<number, number> = {};
  for (let n = 1; n <= 60; n++) gap[n] = ultimo[n] < 0 ? hist.length : hist.length - 1 - ultimo[n];
  return { freqAll, freq50, freq300, gap };
}

function escolherPool(tipo: 'freqAll' | 'recent50' | 'atraso', tamanho: number, hist: Draw[]): number[] {
  const st = estatisticas(hist);
  const nums = Array.from({ length: 60 }, (_, i) => i + 1);
  const score = (n: number) => (tipo === 'freqAll' ? st.freqAll[n] : tipo === 'recent50' ? st.freq50[n] : st.gap[n]);
  return sortNums(nums.slice().sort((a, b) => score(b) - score(a) || st.freqAll[b] - st.freqAll[a] || a - b).slice(0, tamanho));
}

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
  if (saida.length < quantidade) throw new Error(`Sorteio incompleto ${saida.length}/${quantidade}`);
  return saida;
}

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
  if (saida.length < quantidade) throw new Error(`Ponderada incompleta ${saida.length}/${quantidade}`);
  return saida;
}

function mapearDesign(json: any, chave: string, pool: number[]): number[][] {
  const design = json[chave];
  if (!design) throw new Error(`Design ${chave} ausente.`);
  return design.blocos.map((bloco: number[]) => sortNums(bloco.map(i => pool[i - 1])));
}

function completarComExtras(base: number[][], pool: number[], total: number, seed: number): number[][] {
  const vistos = new Set(base.map(b => b.join(',')));
  const faltam = total - base.length;
  if (faltam < 0) throw new Error('Base excede orçamento');
  if (faltam === 0) return base;
  return [...base, ...sortearUnicas(pool, 6, faltam, seed, vistos)];
}

interface StrategySpec {
  id: string;
  nome: string;
  descricao: string;
  tipo: string;
  fonte: string;
  dezenasPorJogo: number;
  tickets: Ticket[];
  params?: Record<string, unknown>;
  mirrorSeed: number;
}

function gerarEstrategiasDoConcurso(base: number, hist: Draw[], ciclos: Array<{ ciclo: number; inicio: number; fechamento: number | null }>, seedBase: number): StrategySpec[] {
  const st = estatisticas(hist);
  const specs: StrategySpec[] = [];
  let seq = 0;
  const nextSeed = () => seedBase * 100 + (++seq);
  const add = (s: Omit<StrategySpec, 'mirrorSeed'>) => {
    const custo = custoDe(s.tickets);
    const simples = simplesDe(s.tickets);
    if (custo > ORCAMENTO || simples > MAX_SIMPLES) throw new Error(`${s.id} excedeu orçamento (${custo}/${simples})`);
    specs.push({ ...s, mirrorSeed: nextSeed() });
  };

  const coversSpecs = [
    { id: 'C22_freqAll', nome: 'Cobertura C(22,6,4) — pool 22 mais frequentes', pool: 'freqAll' as const, v: 22, chave: '22,6,4' },
    { id: 'C22_atraso', nome: 'Cobertura C(22,6,4) — pool 22 mais atrasados', pool: 'atraso' as const, v: 22, chave: '22,6,4' },
    { id: 'C22_recent50', nome: 'Cobertura C(22,6,4) — pool 22 mais quentes (50)', pool: 'recent50' as const, v: 22, chave: '22,6,4' },
    { id: 'C21_freqAll', nome: 'Cobertura C(21,6,4) — pool 21 mais frequentes + extras', pool: 'freqAll' as const, v: 21, chave: '21,6,4' },
  ];
  for (const c of coversSpecs) {
    const pool = escolherPool(c.pool, c.v, hist);
    const blocos = mapearDesign(coversMegasena, c.chave, pool);
    const tickets = completarComExtras(blocos, pool, MAX_SIMPLES, nextSeed());
    add({
      id: c.id,
      nome: c.nome,
      descricao: `Covering C(${c.v},6,4) (${blocos.length} blocos) em pool ${c.pool} + ${tickets.length - blocos.length} extras no pool.`,
      tipo: 'covering',
      fonte: `covers-megasena.json:${c.chave}`,
      dezenasPorJogo: 6,
      params: { pool, poolTipo: c.pool, v: c.v, blocosDesign: blocos.length, extras: tickets.length - blocos.length },
      tickets,
    });
  }

  const lottoSpecs = [
    { id: 'L31_freqAll', nome: 'Lotto L(31,6,6,4) — pool 31 mais frequentes + extras', pool: 'freqAll' as const, v: 31, chave: '31,6,6,4' },
    { id: 'L30_recent50', nome: 'Lotto L(30,6,6,4) — pool 30 mais quentes (50) + extras', pool: 'recent50' as const, v: 30, chave: '30,6,6,4' },
  ];
  for (const c of lottoSpecs) {
    const pool = escolherPool(c.pool, c.v, hist);
    const blocos = mapearDesign(lottoMegasena, c.chave, pool);
    const tickets = completarComExtras(blocos, pool, MAX_SIMPLES, nextSeed());
    add({
      id: c.id,
      nome: c.nome,
      descricao: `Lotto L(${c.v},6,6,4) (${blocos.length} blocos) em pool ${c.pool} + ${tickets.length - blocos.length} extras no pool.`,
      tipo: 'lotto_design',
      fonte: `lotto-megasena.json:${c.chave}`,
      dezenasPorJogo: 6,
      params: { pool, poolTipo: c.pool, v: c.v, blocosDesign: blocos.length, extras: tickets.length - blocos.length },
      tickets,
    });
  }

  const cicloDados = cicloDadosPara(base, hist, ciclos);
  const histNums = hist.map(d => d.numeros);
  const divSpecs: Array<{ id: string; nome: string; desc: string; n: number; dezenas: number; estrategias?: string[]; evitarPopulares?: boolean }> = [
    { id: 'Div_mix630', nome: 'Jogos Diversificados — mix padrão 630', desc: 'Mix completo (atraso, quentes, persistência, aleatório, ciclo).', n: 630, dezenas: 6 },
    { id: 'Div_atraso630', nome: 'Jogos Diversificados — só atraso 630', desc: 'Somente atraso (últimos 5).', n: 630, dezenas: 6, estrategias: ['atraso'] },
    { id: 'Div_hot630', nome: 'Jogos Diversificados — só quentes 630', desc: 'Somente hot7-9 (últimos 3).', n: 630, dezenas: 6, estrategias: ['hot7-9'] },
    { id: 'Div_persist630', nome: 'Jogos Diversificados — só persistência 630', desc: 'Somente persistência (últimos 2).', n: 630, dezenas: 6, estrategias: ['persistencia'] },
    { id: 'Div_ciclo630', nome: 'Jogos Diversificados — só ciclo 630', desc: 'Somente ciclo atual.', n: 630, dezenas: 6, estrategias: ['ciclo'] },
    { id: 'Div_evitarPop630', nome: 'Jogos Diversificados — mix + evitar populares 630', desc: 'Mix com evitar_populares=1.', n: 630, dezenas: 6, evitarPopulares: true },
    { id: 'Div_7dezenas90', nome: 'Jogos Diversificados — 90 jogos de 7 dezenas', desc: 'Mix com apostas de 7 dezenas (90×R$42).', n: 90, dezenas: 7 },
  ];
  for (const dsp of divSpecs) {
    const seed = nextSeed();
    const jogos = gerarJogosDiversificados({
      resultados: histNums,
      cicloDados,
      nJogos: dsp.n,
      seed,
      totalNumeros: 60,
      numerosPorJogo: dsp.dezenas,
      numeroMinimo: 1,
      primos: PRIMOS,
      estrategias: dsp.estrategias,
      evitarPopulares: dsp.evitarPopulares,
    });
    if (jogos.length !== dsp.n) throw new Error(`${dsp.id} gerou ${jogos.length}/${dsp.n} em base ${base}`);
    add({
      id: dsp.id,
      nome: dsp.nome,
      descricao: dsp.desc,
      tipo: 'jogos_diversificados',
      fonte: 'gerador-diversificado.ts',
      dezenasPorJogo: dsp.dezenas,
      params: { base, seed, n: dsp.n, dezenas: dsp.dezenas, estrategias: dsp.estrategias ?? null, evitarPopulares: !!dsp.evitarPopulares },
      tickets: jogos.map(j => sortNums(j.numeros)),
    });
  }

  const pool60 = Array.from({ length: 60 }, (_, i) => i + 1);
  add({
    id: 'Pond_freq300',
    nome: 'Regra própria — 630 jogos ponderados por frequência (300)',
    descricao: 'Peso = frequência nos últimos 300 concursos + 1.',
    tipo: 'regra_propria',
    fonte: 'script walk-forward',
    dezenasPorJogo: 6,
    params: { janela: 300 },
    tickets: sortearPonderadasUnicas(pool60, Object.fromEntries(pool60.map(n => [n, st.freq300[n] + 1])), 6, MAX_SIMPLES, nextSeed()),
  });
  add({
    id: 'Pond_atraso',
    nome: 'Regra própria — 630 jogos ponderados pelo atraso',
    descricao: 'Peso = gap (concursos desde a última aparição) + 1.',
    tipo: 'regra_propria',
    fonte: 'script walk-forward',
    dezenasPorJogo: 6,
    params: {},
    tickets: sortearPonderadasUnicas(pool60, Object.fromEntries(pool60.map(n => [n, st.gap[n] + 1])), 6, MAX_SIMPLES, nextSeed()),
  });

  return specs;
}

function montarEspelho(tickets: Ticket[], seed: number): Ticket[] {
  const k = tickets[0]?.length ?? 6;
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  return sortearUnicas(universo, k, tickets.length, seed);
}

function parseRange(): { alvoInicio: number; alvoFim: number } {
  const a = Number(process.argv[3] ?? 2990);
  const b = Number(process.argv[4] ?? 3000);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 2 || b < a) throw new Error('Intervalo inválido.');
  return { alvoInicio: a, alvoFim: b };
}

function fileGerado(a: number, b: number) {
  return path.join(OUT_DIR, `bolao-megasena-walkforward-${a}-${b}-gerado.json`);
}
function fileResultado(a: number, b: number) {
  return path.join(OUT_DIR, `bolao-megasena-walkforward-${a}-${b}-resultado.json`);
}

async function gerar() {
  const { alvoInicio, alvoFim } = parseRange();
  const baseInicio = alvoInicio - 1;
  const baseFim = alvoFim - 1;
  const maxBase = baseFim;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const allHist = await queryDraws(`Concurso <= ${maxBase}`);
  const ciclos = await carregarCiclos();
  if (allHist[allHist.length - 1].concurso > maxBase) throw new Error('Vazamento de histórico.');
  console.log(`Gerando alvos ${alvoInicio}..${alvoFim} (bases ${baseInicio}..${baseFim}); histórico carregado até ${maxBase} (${allHist.length} concursos). Nenhum resultado > ${maxBase} foi lido.`);

  const contests: any[] = [];
  const t0 = Date.now();
  for (let base = baseInicio; base <= baseFim; base++) {
    const hist = allHist.filter(d => d.concurso <= base);
    const tg = Date.now();
    const specs = gerarEstrategiasDoConcurso(base, hist, ciclos, base + 1);
    for (const s of specs) {
      s.tickets = s.tickets.map(t => sortNums(t));
    }
    const strategies = specs.map(s => ({
      id: s.id,
      nome: s.nome,
      descricao: s.descricao,
      tipo: s.tipo,
      fonte: s.fonte,
      dezenasPorJogo: s.dezenasPorJogo,
      custoReais: custoDe(s.tickets),
      params: s.params,
      tickets: s.tickets,
      mirror: {
        id: `espelho_${s.id}`,
        descricao: `Espelho aleatório pareado (${s.tickets.length} jogos de ${s.dezenasPorJogo} dezenas)`,
        seed: s.mirrorSeed,
        tickets: montarEspelho(s.tickets, s.mirrorSeed),
      },
    }));
    contests.push({ base, alvo: base + 1, strategies });
    console.log(`base ${base} -> alvo ${base + 1}: ${specs.length} estratégias em ${Date.now() - tg} ms`);
  }
  const payload = {
    meta: {
      alvoInicio,
      alvoFim,
      baseInicio,
      baseFim,
      maxBaseLidaNaGeracao: maxBase,
      orcamentoPorConcurso: ORCAMENTO,
      precoAposta6: PRECO_6,
      equivalenciaMaximaSimples6: MAX_SIMPLES,
      totalConcursosAlvo: alvoFim - alvoInicio + 1,
      geradoEm: new Date().toISOString(),
      nota: `Etapa gerar leu somente concursos <= ${maxBase}; cada base usou apenas resultados <= base. Resultados dos alvos lidos apenas na validação.`,
    },
    contests,
  };
  const out = fileGerado(alvoInicio, alvoFim);
  fs.writeFileSync(out, JSON.stringify(payload));
  console.log(`\nSalvo: ${out} (${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MB) em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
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
  let simples = 0, soma = 0, c4 = 0, c5 = 0, c6 = 0, bilhetes4 = 0, maxBilhete = 0;
  for (const ticket of tickets) {
    const hb = ticket.reduce((a, n) => a + (drawSet.has(n) ? 1 : 0), 0);
    if (hb > maxBilhete) maxBilhete = hb;
    if (hb >= 4) bilhetes4++;
    for (const simple of combinacoes(sortNums(ticket), 6)) {
      simples++;
      const hits = simple.reduce((a, n) => a + (drawSet.has(n) ? 1 : 0), 0);
      dist[hits]++;
      soma += hits;
      if (hits === 4) c4++;
      else if (hits === 5) c5++;
      else if (hits === 6) c6++;
    }
  }
  return {
    simplesEquivalentes: simples,
    custoReais: custoDe(tickets),
    distribuicao: Object.fromEntries(Object.entries(dist)),
    mediaAcertos: simples ? soma / simples : 0,
    simplesCom4Mais: c4 + c5 + c6,
    simplesCom5: c5,
    simplesCom6: c6,
    bilhetesCom4Mais: bilhetes4,
    maxAcertosBilhete: maxBilhete,
    premioReferencia: c4 * 800 + c5 * 30000 + c6 * 50000000,
  };
}

function cmpResultado(a: { premio: number; simples4: number; maxBilhete: number }, b: { premio: number; simples4: number; maxBilhete: number }): number {
  return a.premio - b.premio || a.simples4 - b.simples4 || a.maxBilhete - b.maxBilhete;
}

async function validar() {
  const { alvoInicio, alvoFim } = parseRange();
  const gerPath = fileGerado(alvoInicio, alvoFim);
  if (!fs.existsSync(gerPath)) throw new Error(`Rode "gerar" antes: ${gerPath}`);
  const payload = JSON.parse(fs.readFileSync(gerPath, 'utf8'));
  const draws = await queryDraws(`Concurso BETWEEN ${alvoInicio} AND ${alvoFim}`);
  const byConcurso = new Map(draws.map(d => [d.concurso, d]));
  console.log(`Validando ${payload.contests.length} concursos alvo (${alvoInicio}..${alvoFim}).`);

  const agg = new Map<string, any>();
  const perContest: any[] = [];

  for (const contest of payload.contests) {
    const draw = byConcurso.get(contest.alvo);
    if (!draw) throw new Error(`Resultado do concurso ${contest.alvo} ausente.`);
    const contestRow: any = { base: contest.base, alvo: contest.alvo, resultado: draw.numeros, strategies: [] };
    for (const st of contest.strategies) {
      const m = avaliarTickets(st.tickets, draw.numeros);
      const e = avaliarTickets(st.mirror.tickets, draw.numeros);
      const winner = cmpResultado({ premio: m.premioReferencia, simples4: m.simplesCom4Mais, maxBilhete: m.maxAcertosBilhete }, { premio: e.premioReferencia, simples4: e.simplesCom4Mais, maxBilhete: e.maxAcertosBilhete });
      const row = {
        id: st.id,
        premio: m.premioReferencia,
        simples4: m.simplesCom4Mais,
        simples5: m.simplesCom5,
        simples6: m.simplesCom6,
        maxBilhete: m.maxAcertosBilhete,
        bilhetes4: m.bilhetesCom4Mais,
        mediaAcertos: m.mediaAcertos,
        mirrorPremio: e.premioReferencia,
        mirrorSimples4: e.simplesCom4Mais,
        mirrorMaxBilhete: e.maxAcertosBilhete,
        mirrorMediaAcertos: e.mediaAcertos,
        cmp: winner > 0 ? 'vitoria' : winner < 0 ? 'derrota' : 'empate',
      };
      contestRow.strategies.push(row);
      let a = agg.get(st.id);
      if (!a) {
        a = {
          id: st.id, nome: st.nome, tipo: st.tipo, dezenasPorJogo: st.dezenasPorJogo, jogos: st.tickets.length,
          custoPorConcurso: m.custoReais,
          concursos: 0,
          premioTotal: 0, simples4Total: 0, simples5Total: 0, simples6Total: 0, bilhetes4Total: 0,
          concursosCom4: 0, concursosCom5: 0, concursosCom6: 0,
          maxAcertoGeral: 0, somaMediaAcertos: 0,
          mirrorPremioTotal: 0, mirrorSimples4Total: 0, mirrorConcursosCom4: 0, mirrorMaxAcertoGeral: 0,
          vitorias: 0, empates: 0, derrotas: 0,
          concursosCom4Alvos: [] as number[],
        };
        agg.set(st.id, a);
      }
      a.concursos++;
      a.premioTotal += m.premioReferencia;
      a.simples4Total += m.simplesCom4Mais;
      a.simples5Total += m.simplesCom5;
      a.simples6Total += m.simplesCom6;
      a.bilhetes4Total += m.bilhetesCom4Mais;
      if (m.simplesCom4Mais > 0) { a.concursosCom4++; a.concursosCom4Alvos.push(contest.alvo); }
      if (m.simplesCom5 > 0) a.concursosCom5++;
      if (m.simplesCom6 > 0) a.concursosCom6++;
      a.maxAcertoGeral = Math.max(a.maxAcertoGeral, m.maxAcertosBilhete);
      a.somaMediaAcertos += m.mediaAcertos;
      a.mirrorPremioTotal += e.premioReferencia;
      a.mirrorSimples4Total += e.simplesCom4Mais;
      if (e.simplesCom4Mais > 0) a.mirrorConcursosCom4++;
      a.mirrorMaxAcertoGeral = Math.max(a.mirrorMaxAcertoGeral, e.maxAcertosBilhete);
      if (winner > 0) a.vitorias++; else if (winner < 0) a.derrotas++; else a.empates++;
    }
    perContest.push(contestRow);
  }

  const ranking = [...agg.values()].map(a => {
    const custoTotal = a.custoPorConcurso * a.concursos;
    return {
      ...a,
      custoTotal,
      premioMedioConcurso: a.premioTotal / a.concursos,
      roi: custoTotal > 0 ? (a.premioTotal - custoTotal) / custoTotal : 0,
      mediaSimples4PorConcurso: a.simples4Total / a.concursos,
      mediaAcertos: a.somaMediaAcertos / a.concursos,
      mirrorPremioMedioConcurso: a.mirrorPremioTotal / a.concursos,
      mirrorRoi: custoTotal > 0 ? (a.mirrorPremioTotal - custoTotal) / custoTotal : 0,
      deltaPremioTotal: a.premioTotal - a.mirrorPremioTotal,
      deltaSimples4Total: a.simples4Total - a.mirrorSimples4Total,
    };
  }).sort((x, y) =>
    y.premioTotal - x.premioTotal ||
    y.simples4Total - x.simples4Total ||
    y.concursosCom4 - x.concursosCom4 ||
    y.maxAcertoGeral - x.maxAcertoGeral ||
    y.vitorias - x.vitorias ||
    y.mediaAcertos - x.mediaAcertos,
  ).map((r, i) => ({ rank: i + 1, ...r }));

  const totalCusto = ORCAMENTO * payload.contests.length;
  const mediaEspelhoPremio = ranking.reduce((s, r) => s + r.mirrorPremioTotal, 0) / ranking.length;
  const mediaEstrategiaPremio = ranking.reduce((s, r) => s + r.premioTotal, 0) / ranking.length;

  const out = {
    meta: { ...payload.meta, validadoEm: new Date().toISOString(), totalCustoPorEstrategia: totalCusto, premioMedioEntreEspelhos: mediaEspelhoPremio, premioMedioEntreEstrategias: mediaEstrategiaPremio },
    ranking,
    resumo: {
      melhorEstrategia: ranking[0]?.id ?? null,
      estrategiasCom4EmAlgumConcurso: ranking.filter(r => r.concursosCom4 > 0).map(r => `${r.id} (${r.concursosCom4}/${r.concursos})`),
      espelhosCom4EmAlgumConcurso: ranking.filter(r => r.mirrorConcursosCom4 > 0).map(r => `${r.id} (${r.mirrorConcursosCom4}/${r.concursos})`),
      estrategiasQueBateramEspelhoNoAgregado: ranking.filter(r => r.deltaPremioTotal > 0 || (r.deltaPremioTotal === 0 && r.deltaSimples4Total > 0)).map(r => r.id),
    },
    perContest,
  };
  const outPath = fileResultado(alvoInicio, alvoFim);
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`\n=== RANKING WALK-FORWARD (${payload.contests.length} concursos alvo, R$ ${ORCAMENTO}/concurso/estratégia) ===`);
  console.log('Rank | Estratégia        | 4+ tot | 4+ em | 5 | 6 | Máx | Prêmio R$ | Espelho 4+ | Espelho R$ | ROI      | V/E/D');
  for (const r of ranking) {
    console.log(
      `${String(r.rank).padStart(4)} | ${r.id.padEnd(17)} | ${String(r.simples4Total).padStart(6)} | ${String(r.concursosCom4).padStart(2)}/${String(r.concursos).padEnd(2)} | ${String(r.simples5Total).padStart(2)} | ${String(r.simples6Total).padStart(2)} | ${String(r.maxAcertoGeral).padStart(3)} | ${String(r.premioTotal).padStart(9)} | ${String(r.mirrorSimples4Total).padStart(10)} | ${String(r.mirrorPremioTotal).padStart(10)} | ${(r.roi * 100).toFixed(1).padStart(6)}% | ${r.vitorias}/${r.empates}/${r.derrotas}`,
    );
  }
  console.log(`\nPrêmio médio por estratégia (soma/concurso): R$ ${mediaEstrategiaPremio.toFixed(2)} | espelhos: R$ ${mediaEspelhoPremio.toFixed(2)}`);
  console.log(`Salvo: ${outPath}`);
}

const modo = process.argv[2];
if (modo === 'gerar') {
  gerar().catch(e => { console.error(e); process.exit(1); });
} else if (modo === 'validar') {
  validar().catch(e => { console.error(e); process.exit(1); });
} else {
  console.error('Uso: tsx scripts/experimento-bolao-walkforward.ts <gerar|validar> <alvoInicio> <alvoFim>');
  process.exit(1);
}
