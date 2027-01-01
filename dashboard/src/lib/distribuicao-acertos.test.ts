import assert from 'node:assert/strict';
import test from 'node:test';
import { calcularDistribuicaoAcertos } from './distribuicao-acertos';

const perto = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

test('universo 6, aposta 5: P(≥4)=100%, P(≥5)=1/6', () => {
  const r = calcularDistribuicaoAcertos({
    apostas: [[1, 2, 3, 4, 5]],
    universo: [1, 2, 3, 4, 5, 6],
    k: 5,
    m: 5,
    limiteExato: 1000,
  })!;
  assert.equal(r.metodo, 'exato');
  const linha = (h: number) => r.linhas.find(l => l.acertos === h)!;
  assert.ok(perto(linha(1).probabilidade, 1));
  assert.ok(perto(linha(2).probabilidade, 1));
  assert.ok(perto(linha(3).probabilidade, 1));
  assert.ok(perto(linha(4).probabilidade, 1));
  assert.ok(perto(linha(5).probabilidade, 1 / 6));
  assert.equal(r.piso, 4);
});

test('condicional a 1 fixo: soma o fixo aos acertos', () => {
  const r = calcularDistribuicaoAcertos({
    apostas: [[1, 2, 3, 4, 5]],
    universo: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    fixos: [1],
    k: 5,
    m: 5,
    condicional: true,
    limiteExato: 100000,
  })!;
  const linha = (h: number) => r.linhas.find(l => l.acertos === h)!;
  // livres 2..10 (9), sorteio de 4, free bet 2,3,4,5 (4)
  assert.ok(perto(linha(1).probabilidade, 1));
  assert.ok(perto(linha(2).probabilidade, 121 / 126));
  assert.ok(perto(linha(3).probabilidade, 81 / 126));
  assert.ok(perto(linha(4).probabilidade, 21 / 126));
  assert.ok(perto(linha(5).probabilidade, 1 / 126));
  assert.equal(r.piso, 1);
});

test('amostragem quando passa do limite exato', () => {
  const r = calcularDistribuicaoAcertos({
    apostas: [[1, 2, 3, 4, 5]],
    universo: Array.from({ length: 20 }, (_, i) => i + 1),
    k: 5,
    m: 5,
    limiteExato: 10,
    amostra: 20000,
    seed: 7,
  })!;
  assert.equal(r.metodo, 'amostrado');
  assert.ok(r.amostra !== undefined && r.amostra > 0 && r.amostra <= 20000);
  assert.equal(r.linhas.length, 5);
  for (const l of r.linhas) {
    assert.ok(l.probabilidade >= 0 && l.probabilidade <= 1);
  }
  // P(≥1) deve ser alta, mas não necessariamente 100%.
  assert.ok(r.linhas[0].probabilidade > 0.5);
});

test('sem apostas devolve null', () => {
  assert.equal(
    calcularDistribuicaoAcertos({ apostas: [], universo: [1, 2, 3], k: 2, m: 2 }),
    null,
  );
});

test('aposta grande (k=50, Lotomania) usa caminho direto e não estoura memória', () => {
  const universo = Array.from({ length: 100 }, (_, i) => i + 1);
  const excluidos = Array.from({ length: 50 }, (_, i) => i + 1);
  const aposta = Array.from({ length: 50 }, (_, i) => i + 51);
  const r = calcularDistribuicaoAcertos({
    apostas: [aposta],
    universo,
    excluidos,
    k: 50,
    m: 20,
    limiteExato: 1,
    amostra: 1000,
    seed: 7,
  })!;
  assert.ok(r);
  assert.equal(r.linhas.length, 20);
  for (const l of r.linhas) assert.equal(l.probabilidade, 1);
});
