import assert from 'node:assert/strict';
import test from 'node:test';
import { inverterExclusoes, inverterSelecao } from './selecao-exclusoes';

const todos = (total = 60, min = 1) => Array.from({ length: total }, (_, i) => i + min);
const primeiros = (itens: number[], quantidade: number) => itens.slice(0, quantidade);

test('com 30 excluídos de 60 pega exatamente o complemento', () => {
  const excluidos = todos().slice(0, 30);
  const novos = inverterExclusoes(todos(), [], excluidos, primeiros);
  assert.deepEqual(novos, todos().slice(30));
});

test('com 10 excluídos escolhe 10 fora da seleção atual', () => {
  const excluidos = todos().slice(0, 10);
  const novos = inverterExclusoes(todos(), [], excluidos, primeiros);
  assert.equal(novos.length, 10);
  assert.ok(novos.every(n => !excluidos.includes(n)));
});

test('com mais da metade excluída completa com parte das atuais', () => {
  const excluidos = todos().slice(0, 40);
  const novos = inverterExclusoes(todos(), [], excluidos, primeiros);
  // 41..60 estavam livres; 1..20 são reaproveitadas das 40 atuais.
  assert.deepEqual(novos, [...todos().slice(0, 20), ...todos().slice(40)]);
  assert.equal(novos.length, 40);
});

test('preserva fixos e nunca os coloca entre os excluídos', () => {
  const fixos = [1, 2];
  const excluidos = todos().slice(2, 32); // 3..32
  const novos = inverterExclusoes(todos(), fixos, excluidos, primeiros);
  assert.equal(novos.length, 30);
  assert.ok(novos.every(n => !fixos.includes(n)));
});

test('sem exclusões não inventa seleção', () => {
  assert.deepEqual(inverterExclusoes(todos(), [], [], primeiros), []);
});

test('inverte fixos e excluídos mantendo tamanhos e sem sobreposição', () => {
  const fixos = [1, 2, 3];
  const excluidos = [4, 5];
  const r = inverterSelecao(todos(25), fixos, excluidos, primeiros);
  assert.deepEqual(r.fixos, [6, 7, 8]);
  assert.deepEqual(r.excluidos, [9, 10]);
  assert.equal(r.fixos.length, fixos.length);
  assert.equal(r.excluidos.length, excluidos.length);
  assert.ok(r.fixos.every(n => !r.excluidos.includes(n)));
});

test('inverte apenas fixos quando não há exclusões', () => {
  const r = inverterSelecao(todos(25), [1, 2, 3], [], primeiros);
  assert.deepEqual(r.fixos, [4, 5, 6]);
  assert.deepEqual(r.excluidos, []);
});

test('inverte apenas excluídos quando não há fixos', () => {
  const r = inverterSelecao(todos(25), [], [1, 2, 3], primeiros);
  assert.deepEqual(r.fixos, []);
  assert.deepEqual(r.excluidos, [4, 5, 6]);
});

test('com universo quase todo selecionado completa cada grupo com o próprio grupo', () => {
  const fixos = [1, 2, 3, 4];
  const excluidos = [5, 6, 7, 8];
  const r = inverterSelecao(todos(10), fixos, excluidos, primeiros);
  // 9 e 10 estavam livres; os fixos usam as livres e completam com as próprias,
  // e os excluídos mantêm as suas.
  assert.deepEqual(r.fixos, [1, 2, 9, 10]);
  assert.deepEqual(r.excluidos, [5, 6, 7, 8]);
  assert.equal(r.fixos.length, fixos.length);
  assert.equal(r.excluidos.length, excluidos.length);
  assert.ok(r.fixos.every(n => !r.excluidos.includes(n)));
});

test('sem fixos nem excluídos não inventa seleção', () => {
  assert.deepEqual(inverterSelecao(todos(60), [], [], primeiros), { fixos: [], excluidos: [] });
});

test('funciona com outra loteria e com o zero da Lotomania', () => {
  const lotofacil = todos(25);
  const excluidosLf = lotofacil.slice(0, 10);
  const novosLf = inverterExclusoes(lotofacil, [], excluidosLf, primeiros);
  assert.equal(novosLf.length, 10);
  assert.ok(novosLf.every(n => !excluidosLf.includes(n)));

  const lotomania = todos(100, 0);
  const excluidosLm = lotomania.slice(0, 40);
  const novosLm = inverterExclusoes(lotomania, [], excluidosLm, primeiros);
  assert.equal(novosLm.length, 40);
  assert.ok(novosLm.every(n => n >= 0 && n <= 99));
});
