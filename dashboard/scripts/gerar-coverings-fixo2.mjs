/**
 * Coverings próprios para Mega-Sena com 2 fixos + x excluídos (x=20..29).
 *
 * Redução condicional (garantia se os 2 fixos saírem e os excluídos não saírem):
 *   v' = 60 - 2 - x = 58 - x dezenas livres; cada aposta = 2 fixos + 4 livres;
 *   para garantir 4 acertos totais basta garantir 2 acertos nas livres:
 *   covering C(v', 4, 2).
 *
 * Algoritmo: greedy lazy por buckets (score 0..6) + remoção de redundantes
 * + verificação exaustiva de todos os C(v,2) pares.
 * Salva em dashboard/src/data/covers-megasena-proprios-fixo2.json.
 *
 * Uso: node scripts/gerar-coverings-fixo2.mjs [v1 v2 ...]
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.cwd(), 'src', 'data', 'covers-megasena-proprios-fixo2.json');

function comb(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

function limiteInferiorSchonheim(v, k, t) {
  if (t <= 0) return 1;
  if (t === 1) return Math.ceil(v / k);
  return Math.ceil((v / k) * limiteInferiorSchonheim(v - 1, k - 1, t - 1));
}

const PAIRS4 = [
  [0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],
];

function gerarCovering(v) {
  const t0 = Date.now();
  const nPairs = comb(v, 2);
  const nBlocks = comb(v, 4);
  const lb = limiteInferiorSchonheim(v, 4, 2);
  console.log(`C(${v},4,2): ${nBlocks.toLocaleString('pt-BR')} blocos possíveis, ${nPairs.toLocaleString('pt-BR')} pares, LB=${lb}`);

  const C = Array.from({ length: v + 1 }, () => new Array(5).fill(0));
  for (let n = 0; n <= v; n++) {
    C[n][0] = 1;
    for (let k = 1; k <= Math.min(4, n); k++) C[n][k] = comb(n, k);
  }
  const c1 = new Uint16Array(v), c2 = new Uint16Array(v);
  for (let i = 0; i < v; i++) { c1[i] = C[i][1] ?? 0; c2[i] = C[i][2] ?? 0; }
  const rank2 = (a, b) => c1[a] + c2[b]; // colex: C(a,1)+C(b,2)

  const points = new Uint8Array(nBlocks * 4);
  const pairIds = new Uint16Array(nBlocks * 6);
  let bid = 0;
  for (let a = 0; a < v; a++) {
    for (let b = a + 1; b < v; b++) {
      for (let c = b + 1; c < v; c++) {
        for (let d = c + 1; d < v; d++) {
          const base = bid * 4;
          points[base] = a; points[base + 1] = b; points[base + 2] = c; points[base + 3] = d;
          const p = [a, b, c, d];
          const tb = bid * 6;
          for (let t = 0; t < 6; t++) {
            const pr = PAIRS4[t];
            pairIds[tb + t] = rank2(p[pr[0]], p[pr[1]]);
          }
          bid++;
        }
      }
    }
  }
  if (bid !== nBlocks) throw new Error('Contagem de blocos divergente.');

  const covered = new Uint8Array(nPairs);
  let cobertos = 0;
  const chosen = new Uint8Array(nBlocks);
  const selected = [];
  const buckets = Array.from({ length: 7 }, () => []);
  const b6 = buckets[6];
  b6.length = nBlocks;
  for (let i = 0; i < nBlocks; i++) b6[i] = i;

  let pops = 0;
  while (cobertos < nPairs) {
    let escolhido = -1;
    for (let score = 6; score >= 1 && escolhido < 0; score--) {
      const bucket = buckets[score];
      while (bucket.length > 0) {
        const b = bucket.pop();
        pops++;
        if (chosen[b]) continue;
        const tb = b * 6;
        let c = 0;
        for (let t = 0; t < 6; t++) if (!covered[pairIds[tb + t]]) c++;
        if (c === 0) continue;
        if (c === score) { escolhido = b; break; }
        buckets[c].push(b);
      }
    }
    if (escolhido < 0) throw new Error('Falha no lazy greedy.');
    chosen[escolhido] = 1;
    selected.push(escolhido);
    const tb = escolhido * 6;
    for (let t = 0; t < 6; t++) {
      const p = pairIds[tb + t];
      if (!covered[p]) { covered[p] = 1; cobertos++; }
    }
  }
  console.log(`  greedy: ${selected.length} blocos, ${pops.toLocaleString('pt-BR')} pops, ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  const counts = new Uint16Array(nPairs);
  for (const b of selected) {
    const tb = b * 6;
    for (let t = 0; t < 6; t++) counts[pairIds[tb + t]]++;
  }
  let removed = 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < selected.length; i++) {
      const b = selected[i];
      if (chosen[b] !== 1) continue;
      const tb = b * 6;
      let redundante = true;
      for (let t = 0; t < 6; t++) {
        if (counts[pairIds[tb + t]] < 2) { redundante = false; break; }
      }
      if (redundante) {
        chosen[b] = 0;
        selected[i] = -1;
        removed++;
        changed = true;
        for (let t = 0; t < 6; t++) counts[pairIds[tb + t]]--;
      }
    }
  }
  const finalSelected = selected.filter(b => b >= 0);
  console.log(`  redundantes removidos: ${removed} -> ${finalSelected.length} blocos`);

  const blocos = finalSelected.map(b => {
    const base = b * 4;
    return [points[base] + 1, points[base + 1] + 1, points[base + 2] + 1, points[base + 3] + 1];
  }).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);

  // Verificação independente.
  const pairSet = new Set();
  for (const bl of blocos) {
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pairSet.add(`${bl[i]},${bl[j]}`);
  }
  let faltando = 0;
  for (let a = 1; a <= v; a++) for (let b = a + 1; b <= v; b++) {
    if (!pairSet.has(`${a},${b}`)) faltando++;
  }
  if (faltando !== 0) throw new Error(`Verificação falhou: ${faltando} pares descobertos em C(${v},4,2)`);
  if (new Set(blocos.map(b => b.join(','))).size !== blocos.length) throw new Error('Blocos duplicados.');

  console.log(`  VERIFICADO: ${pairSet.size}/${nPairs} pares cobertos, ${blocos.length} blocos (LB ${lb}, ${(blocos.length / lb).toFixed(2)}x LB), ${((Date.now() - t0) / 1000).toFixed(1)} s total`);
  return {
    v, k: 4, t: 2,
    blocos,
    fonte: 'LotoScope covering próprio 2 fixos (greedy lazy + remoção de redundantes, verificado)',
    limiteInferior: lb,
    verificado: true,
    metodo: `Cobertura exaustiva verificada: C(${v},2)=${nPairs} pares cobertos por ${blocos.length} blocos de 4 (${pairSet.size}/${nPairs}); razão ${(blocos.length / lb).toFixed(2)}x LB Schönheim=${lb}.`,
    verificadoEm: '2026-12-30',
  };
}

// x=20..29 => v=58-x = 38..29
const alvos = process.argv.slice(2).map(Number).filter(n => Number.isInteger(n) && n >= 4);
const vList = alvos.length > 0 ? alvos : [29, 30, 31, 32, 33, 34, 35, 36, 37, 38];

let existente = {};
if (fs.existsSync(OUT)) existente = JSON.parse(fs.readFileSync(OUT, 'utf8'));
for (const v of vList) {
  const cover = gerarCovering(v);
  existente[`${v},4,2`] = cover;
  fs.writeFileSync(OUT, JSON.stringify(existente));
  console.log(`  salvo [${v},4,2]`);
}
console.log('Concluído.');
