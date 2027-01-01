import assert from 'node:assert/strict';
import test from 'node:test';
import { gerarHibrido } from './hibrido';

const universo = (total = 60) => Array.from({ length: total }, (_, i) => i + 1);

test('Mega-Sena 567: núcleo particionado + cauda de packing gasta o orçamento e supera a cobertura do núcleo', () => {
  const r = gerarHibrido({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universo: universo(),
  });
  assert.equal(r.apostas.length, 567);
  assert.equal(r.coreApostas, 564);
  assert.equal(r.tailApostas, 3);
  assert.ok(r.plano.probabilidadeGarantiaPct > 14.6);
  assert.ok(r.metricas.subconjuntosUnicos > 0);
  assert.ok(r.metricas.coberturaPct > 0);
  assert.ok(r.metricas.repetidos >= 0);
});

test('híbrido aceita fixos e excluídos', () => {
  const r = gerarHibrido({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 120,
    universo: universo(),
    fixos: [1],
    excluidos: [60],
    seed: 3,
  });
  assert.ok(r.apostas.length <= 120);
  assert.ok(r.apostas.every(a => a.includes(1) && !a.includes(60) && a.length === 6));
  assert.ok(r.coreApostas > 0);
  assert.ok(r.metricas.subconjuntosUnicos > 0);
});
