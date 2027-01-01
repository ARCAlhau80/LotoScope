import assert from 'node:assert/strict';
import test from 'node:test';
import { montarFronteira, probabilidadeGarantia } from './fronteira';

const LF = { v: 25, m: 15 };

test('maismilionaria: produto de trevos multiplica apostas, LB e custo', () => {
  const sem = montarFronteira('maismilionaria', 6, 3, 0, 0, true, 0);
  const com = montarFronteira('maismilionaria', 6, 3, 0, 0, true, 1);
  const lSem = sem.linhas.find(l => l.fixos === 0 && l.excluidos === 0)!;
  const lCom = com.linhas.find(l => l.fixos === 0 && l.excluidos === 0)!;
  assert.equal(lSem.apostas! * 3, lCom.apostas!);
  assert.equal(lSem.limiteInferior * 3, lCom.limiteInferior);
  assert.equal(lSem.custo! * 3, lCom.custo!);
  assert.equal(com.fatorTrevos, 3);
  assert.equal(com.trevosAlvo, 1);
});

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

test('Mega-Sena 0 fixos/30 excluídos: 391 em t=4 e 39 em t=3', () => {
  const linha = (t: number) => {
    const l = montarFronteira('megasena', 6, t, 0, 30).linhas.find(
      x => x.fixos === 0 && x.excluidos === 30,
    );
    assert.ok(l, `linha 0/30 ausente em t=${t}`);
    return l!;
  };

  const t4 = linha(4);
  assert.deepEqual(t4.tupla, { v: 30, k: 6, m: 6, t: 4 });
  assert.equal(t4.apostas, 391);
  assert.equal(t4.verificado, true);
  assert.equal(t4.custo, 2346);

  const t3 = linha(3);
  assert.deepEqual(t3.tupla, { v: 30, k: 6, m: 6, t: 3 });
  assert.equal(t3.apostas, 39);
  assert.equal(t3.verificado, true);
  assert.equal(t3.custo, 234);
  assert.ok(Math.abs(t3.p - 0.0119) < 5e-5);
});
