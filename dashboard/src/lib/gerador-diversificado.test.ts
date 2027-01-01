import assert from 'node:assert/strict';
import test from 'node:test';
import { gerarJogosDiversificados } from './gerador-diversificado';

const universo = (total = 60) => Array.from({ length: total }, (_, i) => i + 1);

test('54 excluídas na Mega-Sena: retorna a única combinação sem laço de rejeição', () => {
  const restantes = [5, 9, 16, 38, 42, 48];
  const excluidos = universo().filter(n => !restantes.includes(n));
  const jogos = gerarJogosDiversificados({
    resultados: [[1, 2, 3, 4, 5, 6]],
    nJogos: 630,
    seed: 123,
    excluidos,
    totalNumeros: 60,
    numerosPorJogo: 6,
    numeroMinimo: 1,
  });
  assert.equal(jogos.length, 1);
  assert.deepEqual(jogos[0].numeros, restantes);
  assert.equal(jogos[0].estrategia, 'atraso');
});

test('modo normal continua gerando N jogos únicos válidos', () => {
  const jogos = gerarJogosDiversificados({
    resultados: [
      [1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10, 11, 12],
      [13, 14, 15, 16, 17, 18],
    ],
    nJogos: 5,
    seed: 42,
    totalNumeros: 60,
    numerosPorJogo: 6,
    numeroMinimo: 1,
  });
  assert.equal(jogos.length, 5);
  const chaves = new Set(jogos.map(j => j.numeros.join(',')));
  assert.equal(chaves.size, 5);
  for (const j of jogos) {
    assert.equal(j.numeros.length, 6);
    assert.equal(new Set(j.numeros).size, 6);
    assert.ok(j.numeros.every(n => n >= 1 && n <= 60));
  }
});
