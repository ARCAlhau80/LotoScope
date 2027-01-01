// Gera designs reduzidos da Lotofácil com MUITOS fixos (f = 6..14).
//
// Com f dezenas fixas e garantia condicional aos fixos, o pedido k=15, t vira:
//   L(25-f, 15-f, 15-f, t-f)
// e o covering equivalente C(25-f, 15-f, t-f).
//
// Este script adiciona ao registry:
//  - lotto-lotofacil.json: L(v',k',m',t') verificados (f=6..13, t'=1..14-f);
//  - covers-lotofacil.json: coverings C(v',k',t') que faltavam para os mesmos
//    casos (principalmente t'=1..3, que o registry não tinha).
// f=14 e t<=14 é trivial (os 14 fixos já garantem o alvo se saírem).
//
// Uso (da pasta dashboard):
//   node scripts/gerar_lotto_lotofacil_fixos.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  construirLottoDesign,
  construirFechamentoGulosoAmostrado,
  removerApostasRedundantes,
  verificarCobertura,
  limiteInferiorLottoDesign,
  limiteInferiorCobertura,
  nCombinacoes,
} from '../src/lib/fechamento-combinatorio.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const LOTTO = resolve(AQUI, '../src/data/lotto-lotofacil.json');
const COVERS = resolve(AQUI, '../src/data/covers-lotofacil.json');

const lotto = JSON.parse(readFileSync(LOTTO, 'utf-8'));
const covers = JSON.parse(readFileSync(COVERS, 'utf-8'));

// Casos em que o guloso não fecha em tempo aceitável no request/offline (t' bem
// perto de k', LB > 500): ficam servidos pelo covering do registry.
const PULAR_LOTTO = new Set(['19,9,9,8', '18,8,8,7']);

function universoDe(v) {
  return Array.from({ length: v }, (_, i) => i + 1);
}

// 1) Lotto designs L(25-f, 15-f, 15-f, t') para t' = 1 .. 14-f.
let adicionadosLotto = 0;
for (let f = 6; f <= 13; f++) {
  const v = 25 - f;
  const k = 15 - f;
  const m = k;
  const u = universoDe(v);
  for (let tp = 1; tp <= 14 - f; tp++) {
    const chave = `${v},${k},${m},${tp}`;
    if (PULAR_LOTTO.has(chave)) {
      console.log(`pulado ${chave} (guloso pesado; fica o covering)`);
      continue;
    }
    if (lotto[chave]?.verificado && lotto[chave].blocos?.length) {
      console.log(`mantido ${chave} (${lotto[chave].blocos.length} blocos)`);
      continue;
    }
    const t0 = Date.now();
    const r = construirLottoDesign({
      universo: u,
      k,
      m,
      t: tp,
      seed: 1,
      candidatosPool: 600,
      restarts: 4,
      topK: 3,
      limiteTempoMs: 12_000,
    });
    if (!r.completo || r.falhas !== 0 || !r.verificado) {
      console.warn(`descartado ${chave}: completo=${r.completo} falhas=${r.falhas} blocos=${r.blocos.length}`);
      continue;
    }
    lotto[chave] = {
      v,
      k,
      m,
      t: tp,
      blocos: r.blocos,
      fonte: `LotoScope (guloso multi-restart + poda; verificado por forca bruta em ${r.alvos} alvos)`,
      limiteInferior: limiteInferiorLottoDesign(v, k, m, tp),
      verificado: true,
    };
    adicionadosLotto++;
    console.log(`L(${v},${k},${m},${tp}) = ${r.blocos.length} blocos (LB ${lotto[chave].limiteInferior}) em ${Date.now() - t0} ms`);
  }
}

// 2) Coverings C(25-f, 15-f, t') que faltavam (t'=1..3 e t'=2 de 15,5 etc).
let adicionadosCovers = 0;
for (let f = 6; f <= 13; f++) {
  const v = 25 - f;
  const k = 15 - f;
  const u = universoDe(v);
  for (let tp = 1; tp <= 14 - f; tp++) {
    const chave = `${v},${k},${tp}`;
    // Nunca sobrescreve cover existente (La Jolla/consagrados são melhores).
    if (covers[chave]) continue;
    if (nCombinacoes(v, tp) > 500_000) continue;
    const brutos = construirFechamentoGulosoAmostrado({
      universo: u,
      k,
      t: tp,
      maxApostas: 0,
      seed: 7,
      candidatosPool: 600,
      amostraPorPasso: tp <= 3 ? 2000 : 500,
      limiteTempoMs: 15_000,
    });
    const blocos = removerApostasRedundantes(brutos, u, k, tp);
    const ver = verificarCobertura(blocos, u, k, tp, 6, 6);
    if (!ver.coberta) {
      console.warn(`cover descartado ${chave}: ${ver.garantiaPercentual}%`);
      continue;
    }
    covers[chave] = {
      v,
      k,
      t: tp,
      blocos,
      fonte: 'LotoScope guloso amostrado + poda (seed 7); verificado exaustivamente',
      limiteInferior: limiteInferiorCobertura(v, k, tp),
      verificado: true,
    };
    adicionadosCovers++;
    console.log(`C(${v},${k},${tp}) = ${blocos.length} blocos (LB ${covers[chave].limiteInferior})`);
  }
}

writeFileSync(LOTTO, JSON.stringify(lotto), 'utf-8');
writeFileSync(COVERS, JSON.stringify(covers), 'utf-8');
console.log(`lotto: +${adicionadosLotto} ({${Object.keys(lotto).length}} total) | covers: +${adicionadosCovers} ({${Object.keys(covers).length}} total)`);
