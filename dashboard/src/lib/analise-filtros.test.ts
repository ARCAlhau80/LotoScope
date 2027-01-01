import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analisarFiltrosPremioMaximo,
  concursoAlvoDoSnapshot,
  referenciaAlinhadaComSnapshot,
  type FiltrosSnapshot,
} from './analise-filtros';

function snapshotBase(over: Partial<FiltrosSnapshot> = {}): FiltrosSnapshot {
  return {
    loteria: 'megasena',
    concursoBase: 3094,
    geradoEm: '2026-12-29T00:00:00.000Z',
    jogosGerados: 630,
    dezenas: 6,
    numerosSorteados: 6,
    totalNumeros: 60,
    numeroMinimo: 1,
    baseComparativo: [10, 20, 30, 40, 50, 60],
    fixos: [],
    excluidos: [],
    categorias: [],
    ...over,
  };
}

const universo = Array.from({ length: 60 }, (_, i) => i + 1);

test('comparativo mostra as faixas ativas no rótulo', () => {
  const snap = snapshotBase({
    filtroComparativo: {
      maiores: { min: 0, max: 6 },
      iguais: { min: 0, max: 0 },
      menores: { min: 0, max: 6 },
    },
  });
  const r = analisarFiltrosPremioMaximo(snap, [10, 20, 30, 40, 50, 60]);
  const comp = r.filtros.find(f => f.id === 'comparativo');
  assert.ok(comp);
  assert.equal(comp?.label, 'Comparativo posicional (▲ 0–6 · = 0–0 · ▼ 0–6)');
  assert.equal(comp?.falhas, 1);
});

test('identifica comparativo como eliminador e categoria como inerte', () => {
  const snap = snapshotBase({
    filtroComparativo: {
      maiores: { min: 0, max: 6 },
      iguais: { min: 0, max: 0 },
      menores: { min: 0, max: 6 },
    },
    categorias: [
      { label: 'Faixa ampla', numeros: universo, min: 0, max: 6 },
    ],
  });
  const r = analisarFiltrosPremioMaximo(snap, [10, 20, 30, 40, 50, 60]);
  assert.equal(r.totalCandidatos, 1);
  assert.equal(r.aprovados, 0);
  assert.equal(r.eliminado, true);
  assert.deepEqual(r.eliminadoresIndividuais.map(f => f.id), ['comparativo']);
  assert.deepEqual(r.inertes.map(f => f.label), ['Faixa ampla 0-6']);
});

test('quando o comparativo aprova, não há eliminadores e todos ficam inertes', () => {
  const snap = snapshotBase({
    filtroComparativo: {
      maiores: { min: 0, max: 6 },
      iguais: { min: 0, max: 6 },
      menores: { min: 0, max: 6 },
    },
    categorias: [
      { label: 'Faixa ampla', numeros: universo, min: 0, max: 6 },
    ],
  });
  const r = analisarFiltrosPremioMaximo(snap, [1, 2, 3, 4, 5, 6]);
  assert.equal(r.aprovados, 1);
  assert.equal(r.eliminado, false);
  assert.equal(r.eliminadoresIndividuais.length, 0);
  assert.equal(r.inertes.length, 2);
});

test('alinhamento da referência usa base + 1', () => {
  const snap = snapshotBase();
  assert.equal(concursoAlvoDoSnapshot(snap), 3095);
  assert.equal(referenciaAlinhadaComSnapshot(snap, 3095), true);
  assert.equal(referenciaAlinhadaComSnapshot(snap, 3099), false);
  assert.equal(referenciaAlinhadaComSnapshot(snap, null), null);
  assert.equal(referenciaAlinhadaComSnapshot(null, 3095), null);
});
