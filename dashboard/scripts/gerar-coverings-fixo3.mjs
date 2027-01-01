/**
 * Coverings próprios para Mega-Sena com 3 fixos + x excluídos (x=10..29).
 *
 * Redução condicional (garantia se os 3 fixos saírem e os excluídos não saírem):
 *   v' = 60 - 3 - x = 57 - x dezenas livres; cada aposta = 3 fixos + 3 livres;
 *   os 3 fixos já dão 3 acertos; basta garantir 1 acerto nas livres:
 *   covering C(v', 3, 1) = cobrir todos os pontos com blocos de 3.
 *   Mínimo ótimo = ceil(v'/3) blocos (partição, com ajuste no resto).
 *
 * Salva em dashboard/src/data/covers-megasena-proprios-fixo3.json.
 * Uso: node scripts/gerar-coverings-fixo3.mjs [v1 v2 ...]
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.cwd(), 'src', 'data', 'covers-megasena-proprios-fixo3.json');

function gerarCovering(v) {
  const nBlocos = Math.ceil(v / 3);
  const blocos = [];
  for (let i = 0; i < nBlocos; i++) {
    const base = i * 3;
    const b = [base % v, (base + 1) % v, (base + 2) % v].map(n => n + 1).sort((a, b2) => a - b2);
    if (new Set(b).size !== 3) throw new Error(`Bloco inválido em v=${v}: ${b}`);
    blocos.push(b);
  }
  blocos.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

  // Verificação independente: todo ponto 1..v aparece em algum bloco.
  const cobertos = new Set();
  for (const b of blocos) for (const n of b) cobertos.add(n);
  if (cobertos.size !== v) throw new Error(`Verificação falhou em C(${v},3,1): ${cobertos.size}/${v}`);
  if (new Set(blocos.map(b => b.join(','))).size !== blocos.length) throw new Error('Blocos duplicados.');
  if (blocos.length !== nBlocos) throw new Error('Contagem de blocos divergente.');

  return {
    v, k: 3, t: 1,
    blocos,
    fonte: 'LotoScope covering próprio 3 fixos (partição ótima, verificado)',
    limiteInferior: nBlocos,
    verificado: true,
    metodo: `Cobertura exaustiva verificada: C(${v},1)=${v} pontos cobertos por ${blocos.length} blocos de 3 (ótimo = ceil(${v}/3)=${nBlocos}).`,
    verificadoEm: '2026-12-30',
  };
}

// x=10..29 => v=57-x = 47..28
const alvos = process.argv.slice(2).map(Number).filter(n => Number.isInteger(n) && n >= 3);
const vList = alvos.length > 0 ? alvos : Array.from({ length: 47 - 28 + 1 }, (_, i) => 47 - i);
let existente = {};
if (fs.existsSync(OUT)) existente = JSON.parse(fs.readFileSync(OUT, 'utf8'));
for (const v of vList) {
  const cover = gerarCovering(v);
  existente[`${v},3,1`] = cover;
  console.log(`C(${v},3,1): ${cover.blocos.length} blocos (ótimo), verificado`);
  fs.writeFileSync(OUT, JSON.stringify(existente));
}
console.log(`Salvo: ${OUT}`);
