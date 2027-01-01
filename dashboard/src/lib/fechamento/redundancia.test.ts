import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analisarRedundancia, otimizarAntiRedundancia } from './redundancia';

test('analisarRedundancia conta jogos simples repetidos e multiplicidade', () => {
  const r = analisarRedundancia([[1, 2, 3], [2, 3, 4]], [1, 2, 3, 4], 2);
  assert.equal(r.jogosSimples, 6);
  assert.equal(r.jogosDistintos, 5);
  assert.equal(r.repetidos, 1);
  assert.equal(r.subconjuntosComMultiplicidade, 1);
  assert.equal(r.maxMultiplicidade, 2);
  assert.ok(Math.abs(r.redundanciaPct - 16.67) < 0.01);
});

test('otimizarAntiRedundancia remove a única duplicata de L(25,19,15,11) sem quebrar o piso', () => {
  const lotto = JSON.parse(
    readFileSync(resolve(process.cwd(), 'src/data/lotto-lotofacil.json'), 'utf-8'),
  );
  const blocos = lotto['25,19,15,11'].blocos as number[][];
  const u = Array.from({ length: 25 }, (_, i) => i + 1);
  const antes = analisarRedundancia(blocos, u, 15);
  assert.equal(antes.repetidos, 1);
  const res = otimizarAntiRedundancia({
    blocos, universo: u, k: 19, m: 15, t: 11, base: 15, seed: 7, limiteTempoMs: 10_000, maxIteracoes: 50,
  });
  assert.equal(res.verificado, true);
  assert.equal(res.depois.repetidos, 0);
  assert.equal(res.depois.jogosDistintos, antes.jogosSimples);
  assert.ok(res.movimentos >= 1);
});
