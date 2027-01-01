import assert from 'node:assert/strict';
import test from 'node:test';
import { canonizar, classificar } from './canonico';
import { coletarCandidatos, escolher } from './selecao';

test('fixo 1 + 29 excluídos (C(30,5,3)): usa o cover próprio e o piso total inclui o fixo', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos = [1];
  const excluidos = Array.from({ length: 29 }, (_, i) => i + 2);
  const tc = canonizar(60, 6, universo, fixos, excluidos, 6, 4, true);
  const regime = classificar(tc);
  assert.equal(regime, 'lotto_direto');
  assert.deepEqual({ v: tc.v, k: tc.k, m: tc.m, t: tc.t }, { v: 30, k: 5, m: 5, t: 3 });

  const cands = coletarCandidatos('megasena', tc, regime, universo, 7);
  const esc = escolher(cands, 4, 0, 6);
  assert.ok(esc, 'deveria escolher um candidato');
  assert.equal(esc?.origem, 'cover');
  assert.equal(esc?.apostas.length, 516);
  assert.equal(esc?.piso, 4);
  assert.ok(esc?.apostas.every(a => a.includes(1) && a.every(n => !excluidos.includes(n))));
});

test('2 fixos + 20 excluídos (C(38,4,2)): cover próprio de 130 blocos e piso total 4', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos = [1, 2];
  const excluidos = Array.from({ length: 20 }, (_, i) => i + 3);
  const tc = canonizar(60, 6, universo, fixos, excluidos, 6, 4, true);
  const regime = classificar(tc);
  assert.equal(regime, 'offline_only');
  assert.deepEqual({ v: tc.v, k: tc.k, m: tc.m, t: tc.t }, { v: 38, k: 4, m: 4, t: 2 });

  const cands = coletarCandidatos('megasena', tc, regime, universo, 7);
  const esc = escolher(cands, 4, 0, 6);
  assert.ok(esc);
  assert.equal(esc?.origem, 'cover');
  assert.equal(esc?.apostas.length, 130);
  assert.equal(esc?.piso, 4);
  assert.ok(esc?.apostas.every(a => a.includes(1) && a.includes(2) && a.every(n => !excluidos.includes(n))));
});

test('sem fixos + 10 excluídos (C(50,6,4)): cover próprio de 27794 blocos', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos: number[] = [];
  const excluidos = Array.from({ length: 10 }, (_, i) => i + 1);
  const tc = canonizar(60, 6, universo, fixos, excluidos, 6, 4, false);
  const regime = classificar(tc);
  assert.equal(regime, 'offline_only');
  assert.deepEqual({ v: tc.v, k: tc.k, m: tc.m, t: tc.t }, { v: 50, k: 6, m: 6, t: 4 });

  const cands = coletarCandidatos('megasena', tc, regime, universo, 7);
  const esc = escolher(cands, 4, 0, 6);
  assert.ok(esc);
  assert.equal(esc?.origem, 'cover');
  assert.equal(esc?.apostas.length, 27794);
  assert.equal(esc?.piso, 4);
  assert.ok(esc?.apostas.every(a => a.every(n => !excluidos.includes(n))));
});

test('sem fixos + 40 excluídos (C(20,6,4) publicado): cover de 382 blocos disponível', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const excluidos = Array.from({ length: 40 }, (_, i) => i + 1);
  const tc = canonizar(60, 6, universo, [], excluidos, 6, 4, false);
  const regime = classificar(tc);
  const cands = coletarCandidatos('megasena', tc, regime, universo, 7);
  const coverCand = cands.find(c => c.origem === 'cover');
  assert.ok(coverCand);
  assert.equal(coverCand?.apostas.length, 382);
  assert.equal(coverCand?.piso, 4);
  const esc = escolher(cands, 4, 0, 6);
  assert.ok(esc);
  assert.ok(esc!.piso >= 4);
});

test('3 fixos + 10 excluídos (C(47,3,1)): cover próprio ótimo de 16 blocos', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos = [1, 2, 3];
  const excluidos = Array.from({ length: 10 }, (_, i) => i + 4);
  const tc = canonizar(60, 6, universo, fixos, excluidos, 6, 4, true);
  const regime = classificar(tc);
  assert.equal(regime, 'offline_only');
  assert.deepEqual({ v: tc.v, k: tc.k, m: tc.m, t: tc.t }, { v: 47, k: 3, m: 3, t: 1 });

  const cands = coletarCandidatos('megasena', tc, regime, universo, 7);
  const esc = escolher(cands, 4, 0, 6);
  assert.ok(esc);
  assert.equal(esc?.origem, 'cover');
  assert.equal(esc?.apostas.length, 16);
  assert.equal(esc?.piso, 4);
  assert.ok(esc?.apostas.every(a => [1, 2, 3].every(f => a.includes(f)) && a.every(n => !excluidos.includes(n))));
});

test('4 fixos + 20 excluídos: os fixos já garantem 4, 1 aposta basta', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos = [1, 2, 3, 4];
  const excluidos = Array.from({ length: 20 }, (_, i) => i + 5);
  const tc = canonizar(60, 6, universo, fixos, excluidos, 6, 4, true);
  assert.equal(classificar(tc), 'fixos_bastam');
  assert.equal(tc.t, 0);
});

test('fixo 1 + 20 excluídos (C(39,5,3)): cover próprio de 1129 blocos', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos = [1];
  const excluidos = Array.from({ length: 20 }, (_, i) => i + 2);
  const tc = canonizar(60, 6, universo, fixos, excluidos, 6, 4, true);
  const regime = classificar(tc);
  assert.equal(regime, 'offline_only');
  assert.deepEqual({ v: tc.v, k: tc.k, m: tc.m, t: tc.t }, { v: 39, k: 5, m: 5, t: 3 });

  const cands = coletarCandidatos('megasena', tc, regime, universo, 7);
  const esc = escolher(cands, 4, 0, 6);
  assert.ok(esc);
  assert.equal(esc?.origem, 'cover');
  assert.equal(esc?.apostas.length, 1129);
  assert.equal(esc?.piso, 4);
});
