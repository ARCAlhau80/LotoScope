import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliarImpopularidade, jogoImpopular, maiorCorridaConsecutiva } from './impopularidade';
import { gerarJogosDiversificados } from './gerador-diversificado';

const LOTOFACIL = { totalNumeros: 25, numerosPorJogo: 15, numeroMinimo: 1 };
const MEGASENA = { totalNumeros: 60, numerosPorJogo: 6, numeroMinimo: 1 };

test('maiorCorridaConsecutiva detecta sequencia e ausencia', () => {
  assert.equal(maiorCorridaConsecutiva([1, 2, 3, 5, 7, 8]), 3);
  assert.equal(maiorCorridaConsecutiva([1, 3, 5]), 1);
  assert.equal(maiorCorridaConsecutiva([]), 0);
});

test('jogo popular (sequencia + multiplos) e rejeitado e jogo espalhado passa', () => {
  const popular = avaliarImpopularidade([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], LOTOFACIL);
  assert.equal(popular.popular, true);
  assert.ok(popular.score < 50);
  assert.ok(popular.motivos.some(m => m.includes('seguidas')));

  const megaPopular = avaliarImpopularidade([1, 2, 3, 4, 5, 6], MEGASENA);
  assert.equal(megaPopular.popular, true);
  assert.ok(megaPopular.motivos.some(m => m.includes('data')));

  const espalhado = avaliarImpopularidade([4, 17, 35, 42, 49, 58], MEGASENA);
  assert.equal(espalhado.popular, false);
  assert.equal(jogoImpopular([4, 17, 35, 42, 49, 58], MEGASENA), true);
  assert.ok(espalhado.score > megaPopular.score);
});

test('score sempre entre 0 e 100 e deterministico', () => {
  for (const jogo of [[1, 2, 3, 4, 5, 6], [7, 13, 22, 35, 48, 59], [3, 9, 14, 17, 26, 55]]) {
    const a = avaliarImpopularidade(jogo, MEGASENA);
    const b = avaliarImpopularidade(jogo, MEGASENA);
    assert.deepEqual(a, b);
    assert.ok(a.score >= 0 && a.score <= 100);
    assert.equal(a.popular, a.score < 50);
  }
});

test('gerador com evitarPopulares=true devolve apenas jogos aprovados', () => {
  const resultados = Array.from({ length: 30 }, (_, i) => {
    const base = ((i * 7) % 25) + 1;
    return Array.from({ length: 15 }, (_, j) => ((base + j * 5) % 25) + 1).sort((a, b) => a - b);
  });
  const jogos = gerarJogosDiversificados({
    resultados,
    nJogos: 5,
    seed: 42,
    totalNumeros: 25,
    numerosPorJogo: 15,
    numeroMinimo: 1,
    evitarPopulares: true,
  });
  assert.ok(jogos.length > 0);
  assert.ok(jogos.length <= 5);
  for (const j of jogos) {
    assert.equal(jogoImpopular(j.numeros, LOTOFACIL), true, `jogo rejeitado passou: ${j.numeros}`);
  }
});
