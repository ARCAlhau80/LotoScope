// Backtest da Matriz de Quarentena por Posição.
//
// Pergunta: quantas células marcadas Q no concurso base B (matriz "do concurso
// anterior") realmente saíram no concurso B+1?
//
// Regra idêntica ao dashboard (dashboard/src/lib/analise-completa.ts):
//   viabilidade k <= v <= 25-15+k
//   p(k,v) = C(v-1,k-1)*C(25-v,15-k)/C(25,15)
//   Q: gap_atual <= JANELA_Q-1
//   A: gap >= 1.75*(1/p) · M: gap >= 3.0*(1/p)
//   R: p*total_concursos < 10 · N: resto
//
// Uso: cd dashboard && node scripts/analise-quarentena-historico.cjs
const mssql = require('mssql');

const DB_CONFIG = {
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'Lotofacil',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || 'LotoScope@2024',
  options: { trustServerCertificate: true, connectTimeout: 15000 },
};

const TOTAL = 25;
const M = 15;
const JANELA_Q = 3;
const LIM_ATRASO_A = 1.75;
const LIM_ATRASO_M = 3.0;
const RARO_MIN_HITS = 10;
const WINDOWS = [1, 2, 3, 4, 5, 6];

function logChoose(n, k) {
  if (k < 0 || k > n) return Number.NEGATIVE_INFINITY;
  let s = 0;
  for (let i = 0; i < k; i++) s += Math.log(n - i) - Math.log(i + 1);
  return s;
}
function probTeorica(k, v) {
  return Math.exp(logChoose(v - 1, k - 1) + logChoose(TOTAL - v, M - k) - logChoose(TOTAL, M));
}
// maior índice <= b (busca binária); -1 se não houver
function ultimoAte(arr, b) {
  let lo = 0, hi = arr.length - 1, res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= b) { res = arr[mid]; lo = mid + 1; } else hi = mid - 1;
  }
  return res;
}
const pct = x => (100 * x).toFixed(2) + '%';
const fx = (x, d = 2) => x.toFixed(d);

async function main() {
  const pool = await mssql.connect(DB_CONFIG);
  const r = await pool.request().query(
    'SELECT Concurso,N1,N2,N3,N4,N5,N6,N7,N8,N9,N10,N11,N12,N13,N14,N15 FROM Resultados_INT ORDER BY Concurso'
  );
  await mssql.close();

  const results = r.recordset.map(row => ({
    concurso: Number(row.Concurso),
    numeros: Array.from({ length: M }, (_, i) => Number(row['N' + (i + 1)])),
  }));
  const n = results.length;

  // hits[k][v] = índices dos concursos em que v saiu na posição k
  const hits = Array.from({ length: M + 1 }, () => Array.from({ length: TOTAL + 1 }, () => []));
  const P = Array.from({ length: M + 1 }, () => new Float64Array(TOTAL + 1));
  const VIAVEL = Array.from({ length: M + 1 }, () => new Uint8Array(TOTAL + 1));
  for (let k = 1; k <= M; k++) {
    for (let v = 1; v <= TOTAL; v++) {
      if (v < k || v > TOTAL - M + k) continue;
      VIAVEL[k][v] = 1;
      P[k][v] = probTeorica(k, v);
    }
  }
  for (let i = 0; i < n; i++) {
    const nums = results[i].numeros;
    for (let k = 1; k <= M; k++) hits[k][nums[k - 1]].push(i);
  }

  // status de todas as células com base nos concursos 0..b
  function matrizBase(b, W) {
    const totalConcursos = b + 1;
    const st = Array.from({ length: M + 1 }, () => new Array(TOTAL + 1).fill('.'));
    const acc = { Q: [], N: [], A: [], M: [], R: [] };
    let qExp = 0;
    for (let k = 1; k <= M; k++) {
      for (let v = 1; v <= TOTAL; v++) {
        if (!VIAVEL[k][v]) continue;
        const p = P[k][v];
        const lh = ultimoAte(hits[k][v], b);
        const gap = lh >= 0 ? b - lh : totalConcursos;
        let s;
        if (lh >= 0 && gap <= W - 1) s = 'Q';
        else if (p * totalConcursos < RARO_MIN_HITS) s = 'R';
        else if (lh < 0) s = 'N';
        else if (gap >= LIM_ATRASO_M * (1 / p)) s = 'M';
        else if (gap >= LIM_ATRASO_A * (1 / p)) s = 'A';
        else s = 'N';
        st[k][v] = s;
        acc[s].push({ k, v, p });
        if (s === 'Q') qExp += p;
      }
    }
    return { st, acc, qExp };
  }

  // ---- validação da regra @ base 3759 (HANDOFF §3: Q=35 A=16 M=8 R=36) ----
  const idx3759 = results.findIndex(x => x.concurso === 3759);
  if (idx3759 >= 0) {
    const { acc } = matrizBase(idx3759, JANELA_Q);
    const t = Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v.length]));
    console.log(`Validação da regra @3759: Q=${t.Q} A=${t.A} M=${t.M} R=${t.R}  ` +
      `(esperado: Q=35 A=16 M=8 R=36) ${t.Q === 35 && t.A === 16 && t.M === 8 && t.R === 36 ? 'OK' : 'DIVERGE'}`);
  }

  // ---- acumuladores ----
  // sweep por janela
  const sweep = {};
  for (const W of WINDOWS) sweep[W] = { bases: 0, qCells: 0, qHits: 0, qExp: 0, qNums: 0, qNumsPresentes: 0 };
  // status (W=JANELA_Q)
  const porStatus = {};
  for (const s of ['Q', 'N', 'A', 'M', 'R']) porStatus[s] = { cells: 0, hits: 0, exp: 0 };
  // distribuição de acertos Q por concurso e detalhe por posição
  const histAcertos = {};
  const porPos = Array.from({ length: M + 1 }, () => ({ qCells: 0, hits: 0, exp: 0 }));
  const recentes = [];
  // teste estratificado por faixa de probabilidade: Q vs não-Q na mesma faixa
  const P_EDGES = [0, 0.02, 0.05, 0.10, 0.20, 0.40, 1.01];
  const faixas = P_EDGES.slice(0, -1).map((lo, i) => ({
    lo, hi: P_EDGES[i + 1],
    q: { exp: 0, hits: 0, pSum: 0 }, nq: { exp: 0, hits: 0, pSum: 0 },
  }));
  const faixaDe = p => {
    for (let i = 0; i < faixas.length; i++) if (p >= faixas[i].lo && p < faixas[i].hi) return faixas[i];
    return faixas[faixas.length - 1];
  };

  let pares = 0;
  for (let b = 0; b < n - 1; b++) {
    const next = results[b + 1];
    const nextSet = new Set(next.numeros);

    for (const W of WINDOWS) {
      const { st, acc, qExp } = matrizBase(b, W);
      const qSet = new Set(acc.Q.map(c => c.k * 100 + c.v));
      let h = 0;
      for (let k = 1; k <= M; k++) if (qSet.has(k * 100 + next.numeros[k - 1])) h++;
      const qNums = new Set(acc.Q.map(c => c.v));
      let numsPresentes = 0;
      for (const v of qNums) if (nextSet.has(v)) numsPresentes++;
      const A = sweep[W];
      A.bases++; A.qCells += acc.Q.length; A.qHits += h; A.qExp += qExp;
      A.qNums += qNums.size; A.qNumsPresentes += numsPresentes;

      if (W === JANELA_Q) {
        for (const s of ['Q', 'N', 'A', 'M', 'R']) {
          porStatus[s].cells += acc[s].length;
          porStatus[s].exp += acc[s].reduce((sum, c) => sum + c.p, 0);
        }
        for (let k = 1; k <= M; k++) {
          const s = st[k][next.numeros[k - 1]];
          porStatus[s].hits++;
          if (s === 'Q') porPos[k].hits++;
        }
        for (const c of acc.Q) { porPos[c.k].qCells++; porPos[c.k].exp += c.p; }

        // estratificado: cada célula viável, Q vs não-Q, acertou no seguinte?
        for (let k = 1; k <= M; k++) {
          const alvo = next.numeros[k - 1];
          for (let v = 1; v <= TOTAL; v++) {
            if (!VIAVEL[k][v]) continue;
            const f = faixaDe(P[k][v]);
            const grupo = st[k][v] === 'Q' ? f.q : f.nq;
            grupo.exp++;
            grupo.pSum += P[k][v];
            if (v === alvo) grupo.hits++;
          }
        }
        histAcertos[h] = (histAcertos[h] || 0) + 1;
        if (recentes.length >= 20) recentes.shift();
        const cellsHit = [];
        for (let k = 1; k <= M; k++) {
          const v = next.numeros[k - 1];
          if (st[k][v] === 'Q') cellsHit.push(`N${k}:${v}`);
        }
        recentes.push({ base: results[b].concurso, next: next.concurso, qCells: acc.Q.length, qHits: h, cellsHit });
      }
    }
    pares++;
  }

  const S3 = sweep[JANELA_Q];
  console.log(`\n=== RESPOSTA (Q = saiu nos últimos ${JANELA_Q} concursos; matriz no concurso anterior) ===`);
  console.log(`Pares analisados (base B -> B+1): ${pares.toLocaleString('pt-BR')}`);
  console.log(`Células Q por concurso (média): ${fx(S3.qCells / S3.bases)}`);
  console.log(`Acertos no concurso seguinte (média): ${fx(S3.qHits / S3.bases)} de 15 sorteados`);
  console.log(`Taxa de acerto observada: ${pct(S3.qHits / S3.qCells)} das células Q`);
  console.log(`Taxa esperada (aleatória): ${pct(S3.qExp / S3.qCells)}`);
  console.log(`Razão observado/esperado: ${fx(S3.qHits / S3.qExp, 3)}x`);

  console.log('\n=== Distribuição: quantas células Q acertaram no concurso seguinte ===');
  const keys = Object.keys(histAcertos).map(Number).sort((a, b) => a - b);
  for (const k of keys) {
    const c = histAcertos[k];
    console.log(`  ${String(k).padStart(2)} acerto(s): ${String(c).padStart(5)} concursos (${pct(c / S3.bases)})`);
  }

  console.log('\n=== Varredura da janela QUARENTENA (W = últimos W concursos) ===');
  console.log('  W | células Q/conc | acertos/conc (de 15) | taxa obs | taxa esp | obs/esp | nºs distintos Q/conc | nºs Q que reaparecem');
  for (const W of WINDOWS) {
    const a = sweep[W];
    console.log(
      `  ${W} | ${fx(a.qCells / a.bases).padStart(14)} | ${fx(a.qHits / a.bases).padStart(20)} | ` +
      `${pct(a.qHits / a.qCells).padStart(8)} | ${pct(a.qExp / a.qCells).padStart(8)} | ` +
      `${fx(a.qHits / a.qExp, 3).padStart(7)}x | ${fx(a.qNums / a.bases).padStart(19)} | ` +
      `${fx(a.qNumsPresentes / a.bases).padStart(21)}`
    );
  }

  console.log(`\nBaseline "qualquer célula viável": 15 acertos / 165 células = ${pct(15 / 165)} por concurso.`);
  console.log(`Células Q têm taxa esperada de ${pct(S3.qExp / S3.qCells)} porque se concentram nas pontas (N1/N15, p alto).`);
  console.log(`Logo, comparar Q (${pct(S3.qHits / S3.qCells)}) com "qualquer célula" (${pct(15 / 165)}) é ilusão de composição.`);

  console.log('\n=== Teste estratificado por faixa de probabilidade (mesma faixa = células equivalentes) ===');
  console.log('  faixa p         | grupo | exposições | acertos | taxa obs | taxa esp | obs/esp');
  for (const f of faixas) {
    const pm = (f.q.pSum + f.nq.pSum) / Math.max(1, f.q.exp + f.nq.exp);
    if (f.q.exp + f.nq.exp === 0) continue;
    for (const [nome, g] of [['Q', f.q], ['não-Q', f.nq]]) {
      console.log(
        `  ${(f.lo + '–' + f.hi).padEnd(15)} | ${nome.padEnd(5)} | ${String(g.exp).padStart(10)} | ` +
        `${String(g.hits).padStart(7)} | ${pct(g.hits / g.exp).padStart(8)} | ${pct(g.pSum / g.exp).padStart(8)} | ` +
        `${fx(g.hits / g.pSum, 3).padStart(7)}x`
      );
    }
    void pm;
  }

  console.log('\n=== Comparação por status (W=3) — acerto no concurso seguinte ===');
  console.log('  status | células/conc | acertos/conc | taxa obs | taxa esp | obs/esp');
  for (const s of ['Q', 'N', 'A', 'M', 'R']) {
    const a = porStatus[s];
    console.log(
      `  ${s.padEnd(6)} | ${fx(a.cells / pares).padStart(12)} | ${fx(a.hits / pares).padStart(12)} | ` +
      `${pct(a.hits / a.cells).padStart(8)} | ${pct(a.exp / a.cells).padStart(8)} | ` +
      `${fx(a.hits / a.exp, 3).padStart(7)}x`
    );
  }

  console.log('\n=== Por posição (W=3) ===');
  console.log('  pos | células Q/conc | acertos Q/conc | taxa obs | taxa esp | obs/esp');
  for (let k = 1; k <= M; k++) {
    const a = porPos[k];
    console.log(
      `  N${String(k).padEnd(2)} | ${fx(a.qCells / pares).padStart(14)} | ${fx(a.hits / pares).padStart(14)} | ` +
      `${pct(a.hits / a.qCells).padStart(8)} | ${pct(a.exp / a.qCells).padStart(8)} | ` +
      `${fx(a.hits / a.exp, 3).padStart(7)}x`
    );
  }

  console.log('\n=== Últimos 20 concursos (W=3) ===');
  console.log('  base -> seguinte | células Q | acertos | células Q que acertaram');
  for (const x of recentes) {
    console.log(`  ${x.base} -> ${x.next} | ${String(x.qCells).padStart(9)} | ${String(x.qHits).padStart(7)} | ${x.cellsHit.join(', ') || '-'}`);
  }

  // ---- matriz atual (último concurso da base) ----
  const ultimoIdx = n - 1;
  const cur = matrizBase(ultimoIdx, JANELA_Q);
  const ct = Object.fromEntries(Object.entries(cur.acc).map(([k, v]) => [k, v.length]));
  console.log(`\n=== Matriz atual @ ${results[ultimoIdx].concurso} (W=3) — Q=${ct.Q} A=${ct.A} M=${ct.M} R=${ct.R} N=${ct.N} ===`);
  console.log(`Expectativa para o próximo concurso: ~${fx(cur.qExp, 1)} acertos vindos das ${ct.Q} células Q ` +
    `(taxa esperada ${pct(cur.qExp / ct.Q)}; observado histórico ≈ ${pct(S3.qHits / S3.qCells)}).`);
  console.log('Núm ' + Array.from({ length: M }, (_, i) => `N${i + 1}`.padStart(4)).join(''));
  for (let v = 1; v <= TOTAL; v++) {
    const linea = [];
    for (let k = 1; k <= M; k++) linea.push((cur.st[k][v] === '.' ? '·' : cur.st[k][v]).padStart(4));
    console.log(String(v).padStart(3) + ' ' + linea.join(''));
  }
}

main().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
