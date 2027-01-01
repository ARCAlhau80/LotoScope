import assert from 'node:assert/strict';
import test from 'node:test';
import { calcularEspalhamento } from './espalhamento';

test('calcularEspalhamento mede interseccao, cobertura e ausentes', () => {
  const r = calcularEspalhamento([[1, 2, 3], [1, 2, 4], [5, 6, 7]], 10, 1);
  assert.equal(r.totalBilhetes, 3);
  assert.equal(r.dezenasDistintas, 7);
  assert.equal(r.coberturaDezenas, 0.7);
  assert.equal(r.paresDeBilhetes, 3);
  assert.equal(r.intersecaoMinima, 0);
  assert.equal(r.intersecaoMaxima, 2);
  assert.equal(r.intersecaoMedia, 0.667);
  assert.deepEqual(r.dezenasAusentes, [8, 9, 10]);
  assert.equal(r.frequenciaMaxima, 2);
  assert.equal(r.frequenciaMinima, 0);
  assert.ok(r.redundanciaMedia > 0 && r.redundanciaMedia <= 1);
});

test('calcularEspalhamento com um bilhete e lista vazia', () => {
  const um = calcularEspalhamento([[1, 2, 3, 4]], 6, 1);
  assert.equal(um.totalBilhetes, 1);
  assert.equal(um.paresDeBilhetes, 0);
  assert.equal(um.intersecaoMedia, 0);
  assert.equal(um.intersecaoMinima, 0);
  assert.equal(um.coberturaDezenas, 0.6667);
  const vazio = calcularEspalhamento([], 5, 1);
  assert.equal(vazio.totalBilhetes, 0);
  assert.equal(vazio.coberturaDezenas, 0);
  assert.equal(vazio.intersecaoMedia, 0);
});

test('mais espalhado tem menor interseccao media e maior cobertura', () => {
  const concentrado = calcularEspalhamento([[1, 2, 3, 4], [1, 2, 3, 5], [1, 2, 3, 6]], 10);
  const espalhado = calcularEspalhamento([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 1, 2]], 10);
  assert.ok(espalhado.coberturaDezenas > concentrado.coberturaDezenas);
  assert.ok(espalhado.intersecaoMedia < concentrado.intersecaoMedia);
});

test('interseccao media exata por frequencia e caminho amostrado em n grande', () => {
  // 2001 bilhetes => ~2,0M pares: usa o caminho amostrado para min/max,
  // mas a média deve continuar exata pela identidade Σ C(freq,2) / C(n,2).
  const bilhetes: number[][] = [];
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 2001; i++) {
    const s = new Set<number>();
    while (s.size < 6) s.add(1 + Math.floor(rnd() * 60));
    bilhetes.push([...s].sort((a, b) => a - b));
  }
  const r = calcularEspalhamento(bilhetes, 60, 1);
  const freq = new Array(61).fill(0);
  for (const b of bilhetes) for (const n of b) freq[n]++;
  const somaPares = freq.reduce((acc, c) => acc + (c * (c - 1)) / 2, 0);
  const pares = (2001 * 2000) / 2;
  assert.equal(r.paresDeBilhetes, pares);
  assert.equal(r.intersecaoMedia, Math.round((somaPares / pares) * 1000) / 1000);
  assert.ok(r.intersecaoMinima <= r.intersecaoMedia + 1e-9);
  assert.ok(r.intersecaoMaxima >= r.intersecaoMedia - 1e-9);
});

test('numeros repetidos no mesmo bilhete contam uma vez na frequencia', () => {
  const r = calcularEspalhamento([[1, 1, 2, 3], [1, 2, 4]], 5, 1);
  assert.equal(r.frequenciaMaxima, 2);
  assert.equal(r.intersecaoMaxima, 2);
});
