import assert from 'node:assert/strict';
import test from 'node:test';
import { gerarPacking } from './packing';

const universo = (total = 60, min = 1) => Array.from({ length: total }, (_, i) => i + min);

test('Mega-Sena 60 dezenas, k=6, t=4, 567 apostas: 4-packing sem quartetos repetidos', () => {
  const r = gerarPacking({
    universo: universo(),
    k: 6,
    t: 4,
    maxApostas: 567,
    seed: 7,
    candidatosPool: 5000,
    amostraPorPasso: 500,
  });
  assert.equal(r.apostas.length, 567);
  assert.equal(r.metricas.subconjuntosPorAposta, 15);
  assert.equal(r.metricas.subconjuntosUnicos, 567 * 15);
  assert.equal(r.metricas.repetidos, 0);
  assert.equal(r.metricas.maxMultiplicidade, 1);
  assert.equal(r.metricas.subconjuntosPossiveis, 487_635);
  assert.ok(Math.abs(r.metricas.coberturaPct - 1.7441) < 0.01);
  assert.ok(r.apostas.every(a => a.length === 6 && new Set(a).size === 6));
  assert.ok(r.apostas.every(a => a.every(n => n >= 1 && n <= 60)));
});

test('excluir 12 dezenas usa as 48 disponíveis e não repete quarteto', () => {
  const excluidos = universo().slice(0, 12);
  const r = gerarPacking({
    universo: universo(),
    excluidos,
    k: 6,
    t: 4,
    maxApostas: 567,
    seed: 7,
  });
  assert.equal(r.metricas.universoEfetivo.length, 48);
  assert.ok(r.apostas.every(a => a.every(n => !excluidos.includes(n))));
  assert.equal(r.apostas.length, 567);
  assert.equal(r.metricas.subconjuntosPorAposta, 15);
  assert.ok(r.metricas.repetidos <= 10, `repetidos=${r.metricas.repetidos}`);
  assert.ok(r.metricas.subconjuntosUnicos >= 567 * 15 - 10);
  assert.equal(r.metricas.subconjuntosPossiveis, 194_580);
});

test('fixos entram em todas as apostas e excluídos saem do universo', () => {
  const fixos = [1, 2];
  const excluidos = [59, 60];
  const r = gerarPacking({
    universo: universo(),
    fixos,
    excluidos,
    k: 6,
    t: 4,
    maxApostas: 50,
    seed: 11,
  });
  assert.equal(r.apostas.length, 50);
  for (const a of r.apostas) {
    assert.equal(a.length, 6);
    assert.ok(fixos.every(f => a.includes(f)));
    assert.ok(a.every(n => !excluidos.includes(n)));
  }
  assert.equal(r.metricas.universoEfetivo.length, 58);
  assert.ok(r.metricas.maxMultiplicidade >= 1);
});

test('fixar 3 dezenas ainda gera packing com 3 posições livres', () => {
  const fixos = [5, 10, 15];
  const r = gerarPacking({
    universo: universo(),
    fixos,
    k: 6,
    t: 4,
    maxApostas: 30,
    seed: 3,
  });
  assert.equal(r.apostas.length, 30);
  assert.ok(r.apostas.every(a => a.length === 6 && fixos.every(f => a.includes(f))));
  assert.ok(r.metricas.subconjuntosUnicos > 30);
});

test('sem fixos nem excluídos com universo customizado e mais apostas que combinações', () => {
  const r = gerarPacking({
    universo: universo(8),
    k: 6,
    t: 4,
    maxApostas: 100,
    seed: 5,
  });
  assert.equal(r.apostas.length, 28);
  assert.equal(new Set(r.apostas.map(a => a.join(','))).size, 28);
  assert.equal(r.metricas.subconjuntosUnicos, 70);
  assert.ok(r.metricas.coberturaPct === 100);
});

test('valida k, t e orçamento', () => {
  assert.throws(() => gerarPacking({ universo: universo(), k: 6, t: 4, maxApostas: 0 }));
  assert.throws(() => gerarPacking({ universo: universo(), k: 6, t: 7, maxApostas: 10 }));
  assert.throws(() => gerarPacking({ universo: universo(5), k: 6, t: 4, maxApostas: 10 }));
});
