import assert from 'node:assert/strict';
import test from 'node:test';
import { gerarApostasCruzamento, preverCruzamento } from './cruzamento';
import { separarJanela } from './otimizado2';

const universo = (total: number, min = 1) => Array.from({ length: total }, (_, i) => i + min);
const girar = (itens: number[], quantidade: number) => {
  const n = itens.length;
  return Array.from({ length: quantidade }, (_, i) => itens[(i + 1) % n]);
};

// União 1..22; dois últimos 11..22; pool 1..10; ausentes 23..26 (universo 26).
const JANELA_POOL10 = [
  [1, 2, 3, 4, 5, 6],
  [7, 8, 9, 10, 1, 2],
  [11, 12, 13, 14, 15, 16], // penúltimo
  [17, 18, 19, 20, 21, 22], // último
];

// União 1..49; dois últimos 1..12; pool 13..49; ausentes 50..60 (universo 60).
const JANELA_POOL37 = [
  [13, 14, 15, 16, 17, 18],
  [19, 20, 21, 22, 23, 24],
  [25, 26, 27, 28, 29, 30],
  [31, 32, 33, 34, 35, 36],
  [37, 38, 39, 40, 41, 42],
  [43, 44, 45, 46, 47, 48],
  [49, 13, 14, 15, 16, 17],
  [1, 2, 3, 4, 5, 6], // penúltimo
  [7, 8, 9, 10, 11, 12], // último
];

test('separa janela em ausentes e pool sem os dois últimos sorteios', () => {
  const s = separarJanela(universo(26), JANELA_POOL10);
  assert.deepEqual(s.ausentes, [23, 24, 25, 26]);
  assert.deepEqual(s.pool, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(s.ultimoSorteio, [17, 18, 19, 20, 21, 22]);
  assert.deepEqual(s.ultimos2, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
});

test('prévia do cruzamento mostra as duas opções', () => {
  const p = preverCruzamento(universo(26), JANELA_POOL10, 6);
  assert.equal(p.ausentes, 4);
  assert.equal(p.pool, 10);
  const t3 = p.opcoes.find(o => o.t === 3)!;
  const t4 = p.opcoes.find(o => o.t === 4)!;
  assert.equal(t3.disponivel, true);
  assert.equal(t3.blocosPool, 2);
  assert.equal(t3.apostas, 8);
  assert.equal(t3.custo, 48);
  assert.equal(t4.disponivel, true);
  assert.equal(t4.blocosPool, 21);
  assert.equal(t4.apostas, 84);
  assert.equal(t4.custo, 504);
});

test('cruzamento t=3 gera 1 ausente + 5 do pool por aposta (fillers independentes)', () => {
  const r = gerarApostasCruzamento(universo(26), JANELA_POOL10, 3, girar);
  assert.equal(r.ok, true);
  assert.equal(r.blocosPool, 2);
  assert.equal(r.apostas.length, 8);
  const pool = new Set(r.pool);
  for (const aposta of r.apostas) {
    assert.equal(aposta.length, 6);
    assert.equal(new Set(aposta).size, 6);
    assert.equal(aposta.filter(n => r.ausentes.includes(n)).length, 1);
    assert.equal(aposta.filter(n => pool.has(n)).length, 5);
  }
});

test('cruzamento t=4 gera |ausentes| × blocos do fechamento', () => {
  const r = gerarApostasCruzamento(universo(26), JANELA_POOL10, 4, girar);
  assert.equal(r.ok, true);
  assert.equal(r.blocosPool, 21);
  assert.equal(r.apostas.length, 84);
  const pool = new Set(r.pool);
  for (const aposta of r.apostas) {
    assert.equal(aposta.length, 6);
    assert.equal(new Set(aposta).size, 6);
    assert.equal(aposta.filter(n => pool.has(n)).length, 5);
  }
});

test('pool sem fechamento no registro fica indisponível', () => {
  const p = preverCruzamento(universo(60), JANELA_POOL37, 6);
  assert.equal(p.pool, 37);
  assert.ok(p.opcoes.every(o => o.disponivel === false));
  const r = gerarApostasCruzamento(universo(60), JANELA_POOL37, 4, girar);
  assert.equal(r.ok, false);
  assert.match(r.motivo ?? '', /Sem fechamento/);
});

test('sem ausentes não cruza', () => {
  const janela = [
    ...Array.from({ length: 5 }, (_, i) =>
      Array.from({ length: 6 }, (_, j) => ((i * 6 + j) % 12) + 1),
    ),
    [1, 2, 3, 4, 5, 6],
  ];
  const r = gerarApostasCruzamento(universo(12), janela, 3, girar);
  assert.equal(r.ok, false);
  assert.match(r.motivo ?? '', /Todas as dezenas/);
});
