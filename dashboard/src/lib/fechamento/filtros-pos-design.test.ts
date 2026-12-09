import assert from 'node:assert/strict';
import test from 'node:test';
import { aplicarFiltrosSequencial, type EtapaFiltro } from './filtros-pos-design';

const apostas = [
  [1, 2, 3, 4, 5],
  [1, 2, 3, 4, 6],
  [1, 2, 3, 7, 8],
];

test('sem filtros devolve o conjunto intacto', () => {
  const r = aplicarFiltrosSequencial(apostas, []);
  assert.equal(r.apostas.length, 3);
  assert.equal(r.etapas.length, 0);
  assert.equal(r.vazioEm, null);
});

test('conta removidas por filtro, em sequência', () => {
  const etapas: EtapaFiltro[] = [
    { nome: 'tem 5', aceita: a => a.includes(5) },
    { nome: 'tem 6', aceita: a => a.includes(6) },
  ];
  const r = aplicarFiltrosSequencial(apostas, etapas);
  // "tem 5" remove 2 (fica só a primeira), "tem 6" remove a restante.
  assert.equal(r.etapas[0].removidas, 2);
  assert.equal(r.etapas[0].restantes, 1);
  assert.equal(r.etapas[1].removidas, 1);
  assert.equal(r.etapas[1].restantes, 0);
  assert.equal(r.vazioEm, 'tem 6');
  assert.equal(r.apostas.length, 0);
});

test('para no primeiro filtro que zera e nomeia o culpado', () => {
  const etapas: EtapaFiltro[] = [
    { nome: 'deixa passar', aceita: () => true },
    { nome: 'mata tudo', aceita: () => false },
    { nome: 'nunca chega', aceita: () => true },
  ];
  const r = aplicarFiltrosSequencial(apostas, etapas);
  assert.equal(r.vazioEm, 'mata tudo');
  assert.equal(r.etapas.length, 2);
  assert.equal(r.etapas[1].removidas, 3);
  assert.equal(r.apostas.length, 0);
});

test('não muta a entrada', () => {
  const entrada = [[1, 2, 3]];
  aplicarFiltrosSequencial(entrada, [{ nome: 'x', aceita: () => false }]);
  assert.deepEqual(entrada, [[1, 2, 3]]);
});
