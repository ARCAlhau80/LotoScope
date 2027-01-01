/**
 * Gera coverings próprios para Mega-Sena com 1 fixo + x excluídos (x=20..29).
 *
 * Redução condicional (garantia se o fixo sair e os excluídos não saírem):
 *   v' = 60 - 1 - x = 59 - x dezenas livres; cada aposta = 1 fixo + 5 livres;
 *   para garantir 4 acertos totais basta garantir 3 acertos nas livres:
 *   covering C(v', 5, 3).
 *
 * Algoritmo: greedy set cover com fila preguiçosa por buckets de score (0..10)
 * + remoção de blocos redundantes + verificação exaustiva de todos os C(v,3)
 * trios. Salva em dashboard/src/data/covers-megasena-proprios.json.
 *
 * Uso: node scripts/gerar-coverings-fixo1.mjs [v1 v2 ...]
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.cwd(), 'src', 'data', 'covers-megasena-proprios.json');

function comb(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/** Limite inferior de Schönheim para C(v,k,t). */
function limiteInferiorSchonheim(v, k, t) {
  if (t <= 0) return 1;
  if (t === 1) return Math.ceil(v / k);
  return Math.ceil((v / k) * limiteInferiorSchonheim(v - 1, k - 1, t - 1));
}

const TRIPLES5 = [
  [0, 1, 2], [0, 1, 3], [0, 1, 4], [0, 2, 3], [0, 2, 4],
  [0, 3, 4], [1, 2, 3], [1, 2, 4], [1, 3, 4], [2, 3, 4],
];

function gerarCovering(v) {
  const t0 = Date.now();
  const nTriples = comb(v, 3);
  const nBlocks = comb(v, 5);
  console.log(`C(${v},5,3): ${nBlocks.toLocaleString('pt-BR')} blocos possíveis, ${nTriples.toLocaleString('pt-BR')} trios, LB=${limiteInferiorSchonheim(v, 5, 3)}`);

  // binom para rank colex de trios: rank(a,b,c)=C(a,1)+C(b,2)+C(c,3)
  const C = Array.from({ length: v + 1 }, () => new Array(6).fill(0));
  for (let n = 0; n <= v; n++) {
    C[n][0] = 1;
    for (let k = 1; k <= Math.min(5, n); k++) C[n][k] = comb(n, k);
  }
  const c1 = new Uint16Array(v), c2 = new Uint16Array(v), c3 = new Uint16Array(v);
  for (let i = 0; i < v; i++) { c1[i] = C[i][1] ?? 0; c2[i] = C[i][2] ?? 0; c3[i] = C[i][3] ?? 0; }
  const rank3 = (a, b, c) => c1[a] + c2[b] + c3[c];

  // Enumerar todos os blocos (5-combinações) em ordem lexicográfica.
  const points = new Uint8Array(nBlocks * 5);
  const triIds = new Uint16Array(nBlocks * 10);
  let bid = 0;
  for (let a = 0; a < v; a++) {
    for (let b = a + 1; b < v; b++) {
      for (let c = b + 1; c < v; c++) {
        for (let d = c + 1; d < v; d++) {
          for (let e = d + 1; e < v; e++) {
            const base = bid * 5;
            points[base] = a; points[base + 1] = b; points[base + 2] = c; points[base + 3] = d; points[base + 4] = e;
            const p = [a, b, c, d, e];
            const tb = bid * 10;
            for (let t = 0; t < 10; t++) {
              const tr = TRIPLES5[t];
              triIds[tb + t] = rank3(p[tr[0]], p[tr[1]], p[tr[2]]);
            }
            bid++;
          }
        }
      }
    }
  }
  if (bid !== nBlocks) throw new Error('Contagem de blocos divergente.');

  const covered = new Uint8Array(nTriples);
  let cobertos = 0;
  const chosen = new Uint8Array(nBlocks);
  const selected = [];

  // Buckets de score 0..10 (lazy greedy). Todos os blocos começam com score 10.
  const buckets = Array.from({ length: 11 }, () => []);
  const b10 = buckets[10];
  b10.length = nBlocks;
  for (let i = 0; i < nBlocks; i++) b10[i] = i;

  let pops = 0;
  while (cobertos < nTriples) {
    let escolhido = -1;
    for (let score = 10; score >= 1 && escolhido < 0; score--) {
      const bucket = buckets[score];
      while (bucket.length > 0) {
        const b = bucket.pop();
        pops++;
        if (chosen[b]) continue;
        const tb = b * 10;
        let c = 0;
        for (let t = 0; t < 10; t++) if (!covered[triIds[tb + t]]) c++;
        if (c === 0) continue;
        if (c === score) { escolhido = b; break; }
        buckets[c].push(b);
      }
    }
    if (escolhido < 0) throw new Error('Falha ao achar bloco (lazy greedy).');
    chosen[escolhido] = 1;
    selected.push(escolhido);
    const tb = escolhido * 10;
    for (let t = 0; t < 10; t++) {
      const tri = triIds[tb + t];
      if (!covered[tri]) { covered[tri] = 1; cobertos++; }
    }
  }
  console.log(`  greedy: ${selected.length} blocos, ${pops.toLocaleString('pt-BR')} pops, ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  // Remoção de redundantes: remove bloco se todos os seus 10 trios têm cobertura >= 2.
  const counts = new Uint16Array(nTriples);
  for (const b of selected) {
    const tb = b * 10;
    for (let t = 0; t < 10; t++) counts[triIds[tb + t]]++;
  }
  let removed = 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < selected.length; i++) {
      const b = selected[i];
      if (chosen[b] !== 1) continue;
      const tb = b * 10;
      let redundante = true;
      for (let t = 0; t < 10; t++) {
        if (counts[triIds[tb + t]] < 2) { redundante = false; break; }
      }
      if (redundante) {
        chosen[b] = 0;
        selected[i] = -1;
        removed++;
        changed = true;
        for (let t = 0; t < 10; t++) counts[triIds[tb + t]]--;
      }
    }
  }
  const finalSelected = selected.filter(b => b >= 0);
  console.log(`  redundantes removidos: ${removed} -> ${finalSelected.length} blocos`);

  // Monta blocos 1-based e verifica cobertura de forma independente (força bruta).
  const blocos = finalSelected.map(b => {
    const base = b * 5;
    return [points[base] + 1, points[base + 1] + 1, points[base + 2] + 1, points[base + 3] + 1, points[base + 4] + 1];
  }).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3] || x[4] - y[4]);

  // Verificação independente: conjunto de trios cobertos a partir dos blocos finais.
  const triSet = new Set();
  for (const bl of blocos) {
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) for (let k = j + 1; k < 5; k++) {
      triSet.add(`${bl[i]},${bl[j]},${bl[k]}`);
    }
  }
  let faltando = 0;
  for (let a = 1; a <= v; a++) for (let b = a + 1; b <= v; b++) for (let c = b + 1; c <= v; c++) {
    if (!triSet.has(`${a},${b},${c}`)) faltando++;
  }
  if (faltando !== 0) throw new Error(`Verificação falhou: ${faltando} trios descobertos em C(${v},5,3)`);
  const duplicados = new Set(blocos.map(b => b.join(','))).size !== blocos.length;
  if (duplicados) throw new Error('Blocos duplicados.');

  const lb = limiteInferiorSchonheim(v, 5, 3);
  console.log(`  VERIFICADO: ${triSet.size}/${nTriples} trios cobertos, ${blocos.length} blocos (LB ${lb}, ${(blocos.length / lb).toFixed(2)}x LB), ${((Date.now() - t0) / 1000).toFixed(1)} s total`);
  return {
    v, k: 5, t: 3,
    blocos,
    fonte: 'LotoScope covering próprio (greedy lazy + remoção de redundantes, verificado)',
    limiteInferior: lb,
    verificado: true,
    metodo: `Cobertura exaustiva verificada: C(${v},3)=${nTriples} trios cobertos por ${blocos.length} blocos de 5 (${triSet.size}/${nTriples}); razão ${(blocos.length / lb).toFixed(2)}x LB Schönheim=${lb}.`,
    verificadoEm: '2026-12-30',
  };
}

const alvos = process.argv.slice(2).map(Number).filter(n => Number.isInteger(n) && n >= 5);
const vList = alvos.length > 0 ? alvos : [30, 31, 32, 33, 34, 35, 36, 37, 38, 39];

let existente = {};
if (fs.existsSync(OUT)) existente = JSON.parse(fs.readFileSync(OUT, 'utf8'));
for (const v of vList) {
  const cover = gerarCovering(v);
  existente[`${v},5,3`] = cover;
  fs.writeFileSync(OUT, JSON.stringify(existente));
  console.log(`  salvo ${OUT} [${v},5,3]`);
}
console.log('Concluído.');
