import assert from 'node:assert/strict';
import test from 'node:test';
import { montarFronteira, probabilidadeGarantia } from './fronteira';

const LF = { v: 25, m: 15 };

test('p = 1 sem fixos nem excluídos', () => {
  const { p, condicional } = probabilidadeGarantia(LF.v, LF.m, 15, 11, 0, 0, true);
  assert.equal(p, 1);
  assert.equal(condicional, false);
});

test('p de 1 fixo é 60% (15/25)', () => {
  const { p, condicional } = probabilidadeGarantia(LF.v, LF.m, 15, 11, 1, 0, true);
  assert.ok(Math.abs(p - 0.6) < 1e-9);
  assert.equal(condicional, true);
});

test('p de 5 fixos é ~5,65%', () => {
  const { p } = probabilidadeGarantia(LF.v, LF.m, 15, 11, 5, 0, true);
  assert.ok(Math.abs(p - 0.0565) < 5e-4);
});

test('fronteira k=15,t=11 bate os valores publicados', () => {
  const f = montarFronteira('lotofacil', 15, 11, 5, 5);
  const linha = (fixos: number, excluidos: number) => {
    const l = f.linhas.find(x => x.fixos === fixos && x.excluidos === excluidos);
    assert.ok(l, `linha ${fixos}/${excluidos} ausente`);
    return l!;
  };

  assert.equal(linha(0, 0).apostas, 53);
  assert.equal(linha(0, 0).p, 1);

  assert.equal(linha(1, 0).apostas, 51);
  assert.equal(linha(1, 0).p, 0.6);

  assert.equal(linha(5, 0).apostas, 10);
  assert.equal(linha(5, 0).p, 0.0565);

  // 6 exclusões: pigeonhole reduz para 1 aposta, provadamente ótima.
  const semExclusao = montarFronteira('lotofacil', 15, 11, 0, 6).linhas.find(
    x => x.excluidos === 6,
  );
  assert.ok(semExclusao);
  assert.equal(semExclusao!.apostas, 1);
  assert.equal(semExclusao!.otimo, true);
});

test('a linha 0/0 é Pareto e tem a maior probabilidade', () => {
  const f = montarFronteira('lotofacil', 15, 11, 5, 5);
  const base = f.linhas.find(x => x.fixos === 0 && x.excluidos === 0)!;
  assert.equal(base.pareto, true);
  assert.equal(base.p, 1);
  assert.equal(Math.max(...f.linhas.map(l => l.p)), 1);
});
