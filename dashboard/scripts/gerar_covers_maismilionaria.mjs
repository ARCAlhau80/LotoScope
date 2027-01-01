// Gera o registry de covering designs da +Milionária (C(v,k,t) nas dezenas).
//
// Uso (da pasta dashboard):
//   node scripts/gerar_covers_maismilionaria.mjs
//
// Todo cover é verificado exaustivamente (100% dos t-subconjuntos) antes de
// entrar no arquivo; o limiteInferior é o de Schönheim, não é certificado de
// otimalidade. A camada de trevos (C(6,2,s)) é multiplicada em runtime.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  construirFechamentoGulosoAmostrado,
  removerApostasRedundantes,
  verificarCobertura,
  limiteInferiorCobertura,
  nCombinacoes,
} from '../src/lib/fechamento-combinatorio.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const DESTINO = resolve(AQUI, '../src/data/covers-maismilionaria.json');

const TUPLAS = [
  // t=3: universo cheio e reduções por exclusões/fixos.
  // Inclui explicitamente 25, 30, 35 e 40 exclusões → v = 25, 20, 15, 10.
  [50, 6, 3],
  [45, 6, 3],
  [40, 6, 3],
  [35, 6, 3],
  [30, 6, 3],
  [25, 6, 3], // 25 exclusões
  [20, 6, 3], // 30 exclusões
  [15, 6, 3], // 35 exclusões
  [10, 6, 3], // 40 exclusões
  // t=4: universos reduzidos (no universo cheio é caro demais para o request).
  // Também cobre 25, 30, 35 e 40 exclusões → v = 25, 20, 15, 10.
  [30, 6, 4],
  [25, 6, 4], // 25 exclusões
  [22, 6, 4],
  [20, 6, 4], // 30 exclusões
  [18, 6, 4],
  [16, 6, 4],
  [15, 6, 4], // 35 exclusões
  [14, 6, 4],
  [12, 6, 4],
  [10, 6, 4], // 40 exclusões
];

const SEED = 7;
const dados = {};

for (const [v, k, t] of TUPLAS) {
  if (nCombinacoes(v, t) > 500_000) {
    console.warn(`pulando C(${v},${k},${t}): alvos demais`);
    continue;
  }
  const universo = Array.from({ length: v }, (_, i) => i + 1);
  const t0 = Date.now();
  const brutos = construirFechamentoGulosoAmostrado({
    universo,
    k,
    t,
    maxApostas: 0,
    seed: SEED,
    candidatosPool: 600,
    amostraPorPasso: t <= 3 ? 2500 : 600,
    limiteTempoMs: 30_000,
  });
  // Remove blocos que ficaram redundantes depois que o guloso adicionou os
  // seguintes: o registry guarda um subconjunto mínimo local.
  const blocos = removerApostasRedundantes(brutos, universo, k, t);
  const ver = verificarCobertura(blocos, universo, k, t, 6, 6);
  if (!ver.coberta) {
    console.warn(`descartado C(${v},${k},${t}): cobertura ${ver.garantiaPercentual}%`);
    continue;
  }
  dados[`${v},${k},${t}`] = {
    v,
    k,
    t,
    blocos,
    fonte: `LotoScope guloso amostrado + poda de redundantes (seed ${SEED}); verificado exaustivamente`,
    limiteInferior: limiteInferiorCobertura(v, k, t),
    verificado: true,
  };
  console.log(`C(${v},${k},${t}) = ${blocos.length} blocos (LB ${limiteInferiorCobertura(v, k, t)}) em ${Date.now() - t0} ms`);
}

writeFileSync(DESTINO, JSON.stringify(dados), 'utf-8');
console.log(`gravado ${DESTINO} (${Object.keys(dados).length} tuplas)`);
