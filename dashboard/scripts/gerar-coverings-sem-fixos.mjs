/**
 * Gera coverings próprios para Mega-Sena SEM fixos, apenas por exclusão:
 * x = 10..40 excluídos => v = 60 - x = 50..20 dezenas livres.
 *
 * Alvo t=4: C(v,6,4) clássico (todo 4-subconjunto das v livres em algum bloco
 * de 6). Para v=20..25 já existem designs publicados no registro
 * (covers-megasena.json). Aqui geramos v=26..50 pela construção de Schönheim:
 *
 *   C(v,6,4) = C(v-1,6,4) ∪ { {v} ∪ B : B ∈ C(v-1,5,3) }
 *
 * onde o segundo termo cobre todo 4-subconjunto que contém o ponto novo v.
 * Base: C(25,6,4) publicado. Cada design é verificado exaustivamente em todos
 * os C(v,4) 4-subconjuntos.
 *
 * Salva em dashboard/src/data/covers-megasena-proprios-sem-fixos.json.
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(process.cwd(), 'src', 'data');
const OUT = path.join(DIR, 'covers-megasena-proprios-sem-fixos.json');
const BASE_PUBLISHED = JSON.parse(fs.readFileSync(path.join(DIR, 'covers-megasena.json'), 'utf8'));
const CUSTOM_53 = JSON.parse(fs.readFileSync(path.join(DIR, 'covers-megasena-proprios.json'), 'utf8'));

function comb(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

function schonheim(v, k, t) {
  if (t <= 1) return Math.ceil(v / k);
  return Math.ceil((v / k) * schonheim(v - 1, k - 1, t - 1));
}

function obterCover53(v) {
  const custom = CUSTOM_53[`${v},5,3`];
  if (custom) return { blocos: custom.blocos, fonte: 'próprio' };
  const pub = BASE_PUBLISHED[`${v},5,3`];
  if (pub) return { blocos: pub.blocos, fonte: 'publicado' };
  throw new Error(`C(${v},5,3) ausente.`);
}

/** Verificação exaustiva: todos os C(v,4) 4-subconjuntos em algum bloco de 6. */
function verificarCobertura(v, blocos) {
  const hexa = [];
  for (let i = 1; i <= v; i++) hexa.push(i);
  // Tabela de binomiais para rank colex de 4-subconjuntos (valores 1..v).
  const C = Array.from({ length: v + 1 }, () => new Array(6).fill(0));
  C[0][0] = 1;
  for (let n = 1; n <= v; n++) {
    C[n][0] = 1;
    for (let k = 1; k <= Math.min(n, 5); k++) C[n][k] = C[n - 1][k - 1] + C[n - 1][k];
  }
  const rank4 = (a, b, c, d) => C[a - 1][1] + C[b - 1][2] + C[c - 1][3] + C[d - 1][4];
  const total = comb(v, 4);
  const covered = new Uint8Array(total);
  let marcados = 0;
  for (const bl of blocos) {
    if (bl.length !== 6) throw new Error('Bloco inválido: ' + bl.join(','));
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) for (let d = c + 1; d < 6; d++) {
      const r = rank4(bl[a], bl[b], bl[c], bl[d]);
      if (!covered[r]) { covered[r] = 1; marcados++; }
    }
  }
  if (marcados !== total) throw new Error(`Verificação falhou em C(${v},6,4): ${marcados}/${total}`);
  return total;
}

const baseKey = '25,6,4';
if (!BASE_PUBLISHED[baseKey]) throw new Error('Base C(25,6,4) ausente.');
let blocosAtual = BASE_PUBLISHED[baseKey].blocos.map(b => b.slice());
const existente = {};
// Guarda também v=20..25 publicados para um arquivo único 20..50?
// Não: o registro já contém 20..25 em covers-megasena.json.
for (let v = 26; v <= 50; v++) {
  const { blocos: c53 } = obterCover53(v - 1);
  const novos = c53.map(b => [...b, v].sort((x, y) => x - y));
  blocosAtual = blocosAtual.concat(novos);
  const t0 = Date.now();
  const total4 = verificarCobertura(v, blocosAtual);
  const lb = schonheim(v, 6, 4);
  const design = {
    v, k: 6, t: 4,
    blocos: blocosAtual.map(b => b.slice()),
    fonte: 'LotoScope covering próprio sem fixos (construção Schönheim sobre C(v-1,5,3), verificado)',
    limiteInferior: lb,
    verificado: true,
    metodo: `Cobertura exaustiva verificada: C(${v},4)=${total4} 4-subconjuntos cobertos por ${blocosAtual.length} blocos de 6; +C(${v - 1},5,3) contendo o ponto ${v}; razão ${(blocosAtual.length / lb).toFixed(2)}x LB Schönheim=${lb}.`,
    verificadoEm: '2026-12-30',
  };
  existente[`${v},6,4`] = design;
  console.log(`C(${v},6,4): ${blocosAtual.length} blocos (+${novos.length}), LB ${lb}, ${(blocosAtual.length / lb).toFixed(2)}x, ${total4} alvos OK, ${Date.now() - t0} ms`);
}
fs.writeFileSync(OUT, JSON.stringify(existente));
console.log(`\nSalvo: ${OUT} (${Object.keys(existente).length} designs)`);
