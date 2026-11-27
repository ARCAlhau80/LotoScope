import assert from 'node:assert/strict';
import test from 'node:test';
import { canonizar, classificar } from './canonico';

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
