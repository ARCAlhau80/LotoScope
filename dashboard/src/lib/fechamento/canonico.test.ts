import assert from 'node:assert/strict';
import test from 'node:test';
import { apostaTrivial, canonizar, classificar, limiteInferior } from './canonico';

const universo = Array.from({ length: 25 }, (_, i) => i + 1);

test('reduz v, k, m e t uma vez quando a garantia é condicional aos fixos', () => {
  const tc = canonizar(25, 15, universo, [1], [], 15, 12, true);
  assert.deepEqual([tc.v, tc.k, tc.m, tc.t], [24, 14, 14, 11]);
  assert.equal(classificar(tc), 'lotto_direto');
});

test('sem garantia condicional, fixo não reduz m nem t (pior caso: não sai)', () => {
  const tc = canonizar(25, 15, universo, [1], [], 15, 12, false);
  assert.deepEqual([tc.v, tc.k, tc.m, tc.t], [24, 14, 15, 12]);
});

test('quando os fixos já atingem t, classifica como fixos_bastam', () => {
  const tc = canonizar(25, 15, universo, [1, 2], [], 15, 2, true);
  assert.equal(tc.t, 0);
  assert.equal(classificar(tc), 'fixos_bastam');
});

test('apostaTrivial completa o tamanho k original com fixos (Mega-Sena 4 fixos -> 6 dezenas)', () => {
  const u60 = Array.from({ length: 60 }, (_, i) => i + 1);
  const fixos = [1, 2, 3, 4];
  const excluidos = Array.from({ length: 20 }, (_, i) => i + 5);
  const tc = canonizar(60, 6, u60, fixos, excluidos, 6, 4, true);
  assert.equal(classificar(tc), 'fixos_bastam');
  const aposta = apostaTrivial(tc, 7);
  assert.equal(aposta.length, 6);
  assert.ok(fixos.every(f => aposta.includes(f)));
  assert.ok(aposta.every(n => !excluidos.includes(n)));
});

test('offline_only (v>30) usa LB de Schönheim em vez de 0 (trava de volume)', () => {
  const universo50 = Array.from({ length: 50 }, (_, i) => i + 1);
  const tc = canonizar(50, 6, universo50, [], [], 6, 3, false);
  assert.equal(classificar(tc), 'offline_only');
  // C(50,6,3): LB(50,6,3) = 984
  assert.ok(limiteInferior(tc, 'offline_only') > 0);
  assert.equal(limiteInferior(tc, 'offline_only'), 984);
});
