import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatarP,
  formatarPct,
  melhorPorZ,
  ordenarRegularidade,
  resumoSignificancia,
  seloSignificancia,
  type BenchmarkAlgoritmo,
  type BenchmarkLoteria,
  type BenchmarkRegularidadeItem,
} from './benchmark';

function alg(over: Partial<BenchmarkAlgoritmo>): BenchmarkAlgoritmo {
  return {
    id: 'x', nome: 'X', familia: 'F', descricao: 'D', jogos_por_concurso: 1,
    previstos: 10, acertos: 0.6, acaso: 0.6, diferenca: 0, z: 0, p: 1, p_holm: 1,
    metade1: { acertos: 0.6, z: 0 }, metade2: { acertos: 0.6, z: 0 },
    faixas: {}, faixas_esperadas: {}, ...over,
  };
}

test('melhorPorZ ignora z negativo e escolhe o maior z positivo', () => {
  const a = alg({ id: 'neg', z: -3.0 });
  const b = alg({ id: 'pos', z: 2.1 });
  assert.equal(melhorPorZ([a, b])?.id, 'pos');
  assert.equal(melhorPorZ([a])?.id, 'neg');
  assert.equal(melhorPorZ([]), null);
});

test('seloSignificancia exige p_holm < 0.05 e z > 0', () => {
  assert.equal(seloSignificancia({ p_holm: 0.01, z: 2.5 }), 'significativo (Holm)');
  assert.equal(seloSignificancia({ p_holm: 0.01, z: -2.5 }), '—');
  assert.equal(seloSignificancia({ p_holm: 0.2, z: 2.5 }), '—');
});

test('resumoSignificancia lista os métodos aprovados por Holm', () => {
  const loteria = {
    id: 'lotofacil', nome: 'Lotofácil',
    algoritmos: [alg({ id: 'a', nome: 'A', p_holm: 0.01, z: 3 }), alg({ id: 'b', p_holm: 0.5, z: 1 })],
  } as unknown as BenchmarkLoteria;
  const r1 = resumoSignificancia({ lotofacil: loteria });
  assert.equal(r1.nenhumSignificativo, false);
  assert.match(r1.texto, /Lotofácil: A/);
  const sem = { id: 'x', nome: 'X', algoritmos: [alg({ id: 'c', p_holm: 1, z: 1 })] } as unknown as BenchmarkLoteria;
  const r2 = resumoSignificancia({ x: sem });
  assert.equal(r2.nenhumSignificativo, true);
  assert.match(r2.texto, /Nenhum método supera o acaso/);
});

test('formatadores e ordenação de regularidade', () => {
  assert.equal(formatarP(0.0004), '<0,001');
  assert.equal(formatarP(0.05), '0,050');
  assert.equal(formatarPct(0.0833), '8,3%');
  const itens: BenchmarkRegularidadeItem[] = [
    { id: 'b', nome: 'B', familia: 'f', descricao: 'd', z_somado: 1, z_por_loteria: {} },
    { id: 'a', nome: 'A', familia: 'f', descricao: 'd', z_somado: 3, z_por_loteria: {} },
  ];
  assert.deepEqual(ordenarRegularidade(itens).map(i => i.id), ['a', 'b']);
});
