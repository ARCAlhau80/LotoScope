import assert from 'node:assert/strict';
import test from 'node:test';
import { gerarApostasOtimizado2, janelaDoAlvo, janelaDrawsDoAlvo } from './otimizado2';

const universo = (total = 60, min = 1) => Array.from({ length: total }, (_, i) => i + min);
const girar = (itens: number[], quantidade: number) => {
  const n = itens.length;
  return Array.from({ length: quantidade }, (_, i) => itens[(i + 1) % n]);
};

const JANELA_7 = [
  [1, 2, 3, 4, 5, 6],
  [7, 8, 9, 10, 11, 12],
  [13, 14, 15, 16, 17, 18],
  [19, 20, 21, 22, 23, 24],
  [25, 26, 27, 28, 29, 30],
  [31, 32, 33, 34, 35, 36],
  [37, 38, 39, 40, 41, 42],
];

test('janelaDoAlvo inclui o concurso base como sorteio mais recente', () => {
  const concursos = [[1], [2], [3], [4], [5], [6], [7]];
  const alvo = [8];
  assert.deepEqual(janelaDoAlvo(concursos, alvo, 7), [[2], [3], [4], [5], [6], [7], [8]]);
  assert.deepEqual(janelaDoAlvo(concursos, alvo, 3), [[6], [7], [8]]);
  assert.deepEqual(janelaDoAlvo([[1], [2]], null, 7), [[1], [2]]);
});

test('janelaDrawsDoAlvo preserva o número do concurso e termina no base', () => {
  const draws = [1, 2, 3, 4, 5, 6, 7].map(c => ({ concurso: c, numeros: [c] }));
  const alvo = { concurso: 8, numeros: [8] };
  assert.deepEqual(
    janelaDrawsDoAlvo(draws, alvo, 7).map(d => d.concurso),
    [2, 3, 4, 5, 6, 7, 8],
  );
  assert.deepEqual(
    janelaDrawsDoAlvo(draws, alvo, 3).map(d => d.concurso),
    [6, 7, 8],
  );
  assert.deepEqual(
    janelaDrawsDoAlvo([], null, 7),
    [],
  );
});

test('Mega-Sena: 1 aposta por ausente, completando com a janela sem os dois últimos sorteios', () => {
  const r = gerarApostasOtimizado2(universo(), JANELA_7, 6, girar);
  assert.equal(r.ok, true);
  assert.deepEqual(r.ausentes, universo().slice(42)); // 43..60
  assert.deepEqual(r.ultimoSorteio, [37, 38, 39, 40, 41, 42]);
  assert.deepEqual(r.ultimos2, [31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42]);
  assert.deepEqual(r.pool, universo().slice(0, 30)); // 1..30
  assert.equal(r.apostas.length, r.ausentes.length);

  const ultimos2 = new Set(r.ultimos2);
  const pool = new Set(r.pool);
  for (let i = 0; i < r.apostas.length; i++) {
    const aposta = r.apostas[i];
    assert.equal(aposta.length, 6);
    assert.equal(new Set(aposta).size, 6);
    assert.equal(aposta.filter(n => r.ausentes.includes(n)).length, 1);
    assert.equal(aposta.filter(n => r.ausentes.includes(n))[0], r.ausentes[i]);
    assert.ok(aposta.filter(n => pool.has(n)).length === 5);
    assert.ok(aposta.every(n => !ultimos2.has(n)));
  }
  assert.deepEqual(
    r.apostas.map(a => a.find(n => r.ausentes.includes(n))),
    r.ausentes,
  );
});

test('sem ausentes na janela não gera apostas', () => {
  const r = gerarApostasOtimizado2(universo(42), JANELA_7, 6, girar);
  assert.equal(r.ok, false);
  assert.match(r.motivo ?? '', /Todas as dezenas/);
  assert.equal(r.apostas.length, 0);
});

test('pool menor que as dezenas de preenchimento é rejeitado', () => {
  const r = gerarApostasOtimizado2(universo(), [[1, 2, 3, 4, 5, 6]], 6, girar);
  assert.equal(r.ok, false);
  assert.match(r.motivo ?? '', /menos de|são necessárias/);
});

test('funciona com aposta de 7 dezenas (1 fixa + 6 do pool)', () => {
  const r = gerarApostasOtimizado2(universo(), JANELA_7, 7, girar);
  assert.equal(r.ok, true);
  for (const aposta of r.apostas) {
    assert.equal(aposta.length, 7);
    assert.equal(new Set(aposta).size, 7);
    assert.equal(aposta.filter(n => r.pool.includes(n)).length, 6);
  }
});

test('mede a cobertura de pares do pool', () => {
  const r = gerarApostasOtimizado2(universo(), JANELA_7, 6, girar);
  assert.equal(r.ok, true);
  assert.equal(r.paresTotal, (30 * 29) / 2);
  assert.ok(r.paresCobertos > 0);
  assert.ok(r.paresCobertos <= r.paresTotal);
});

test('funciona com outra loteria e com o zero da Lotomania', () => {
  const lm = universo(100, 0);
  const janela = [
    Array.from({ length: 20 }, (_, i) => i), // 0..19
    Array.from({ length: 20 }, (_, i) => i + 20), // 20..39
    [...Array.from({ length: 10 }, (_, i) => i + 40), ...Array.from({ length: 10 }, (_, i) => i)], // 40..49 + 0..9
    Array.from({ length: 20 }, (_, i) => i + 50), // 50..69 (penúltimo)
    Array.from({ length: 20 }, (_, i) => i + 70), // 70..89 (último)
  ];
  const r = gerarApostasOtimizado2(lm, janela, 50, girar);
  assert.equal(r.ok, true);
  // União = 0..89; dois últimos = 50..89; pool = 0..49; ausentes = 90..99.
  assert.deepEqual(r.ausentes, lm.slice(90));
  assert.deepEqual(r.pool, lm.slice(0, 50));
  assert.equal(r.apostas.length, 10);
  for (const aposta of r.apostas) {
    assert.equal(aposta.length, 50);
    assert.equal(new Set(aposta).size, 50);
    assert.ok(aposta.every(n => n >= 0 && n <= 99));
  }
});
