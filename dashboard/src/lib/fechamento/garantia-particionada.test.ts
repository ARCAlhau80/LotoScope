import assert from 'node:assert/strict';
import test from 'node:test';
import { gerarGarantiaParticionada, planejarGarantiaParticionada } from './garantia-particionada';

const universo = (total = 60, min = 1) => Array.from({ length: total }, (_, i) => i + min);

test('Mega-Sena 567 apostas: particiona em grupos disjuntos maximizando a garantia', () => {
  const plano = planejarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universoDisponivel: 60,
  });
  assert.ok(plano.totalApostas <= 567);
  assert.ok(plano.totalDezenas <= 60);
  assert.equal(plano.totalApostas, 564);
  assert.equal(plano.totalDezenas, 59);
  assert.equal(plano.sobraApostas, 3);
  assert.deepEqual(plano.grupos.map(g => g.v), [18, 18, 14, 9]);
  // 2×6,0185% + 2,2594% + 0,3339% ≈ 14,6302%
  assert.ok(Math.abs(plano.probabilidadeGarantiaPct - 14.6302) < 0.01);
});

test('gera apostas reais, grupos disjuntos e respeita exclusões', () => {
  const excluidos = universo().slice(0, 10); // sobram 50 dezenas
  const r = gerarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universo: universo(),
    excluidos,
  });
  assert.ok(r.apostas.length <= 567);
  assert.ok(r.apostas.length > 0);
  assert.ok(r.grupos.reduce((s, g) => s + g.v, 0) <= 50);
  assert.ok(r.apostas.every(a => a.length === 6 && a.every(n => !excluidos.includes(n))));
  const todos = r.grupos.flatMap(g => g.dezenas);
  assert.equal(new Set(todos).size, todos.length, 'grupos devem ser disjuntos');
  assert.ok(r.plano.probabilidadeGarantiaPct > 0);
  assert.ok(r.plano.probabilidadeGarantiaPct < 100);
});

test('suporta 1 fixo: todas as apostas incluem o fixo e usam o covering reduzido', () => {
  const fixos = [7];
  const r = gerarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universo: universo(),
    fixos,
  });
  assert.ok(r.apostas.length > 0 && r.apostas.length <= 567);
  assert.ok(r.apostas.every(a => a.length === 6 && a.includes(7)));
  assert.equal(r.plano.fixosCount, 1);
  assert.equal(r.plano.kEfetivo, 5);
  assert.equal(r.plano.tEfetivo, 3);
  assert.ok(r.plano.probabilidadeGarantiaPct > 0 && r.plano.probabilidadeGarantiaPct < 100);
  assert.ok(r.plano.condicao.includes('1 fixo'));
});

test('suporta 2 fixos: grupos C(v,4,2) cobrem o universo e a união é exata', () => {
  const fixos = [1, 2];
  const r = gerarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universo: universo(),
    fixos,
  });
  assert.ok(r.apostas.length > 0 && r.apostas.length <= 567);
  assert.ok(r.apostas.every(a => a.length === 6 && a.includes(1) && a.includes(2)));
  assert.equal(r.plano.dezenasNaoUsadas, 0);
  assert.equal(r.plano.aditiva, false);
  // 3 grupos cobrem todas as 58 dezenas livres -> com 4 sorteadas, pigeonhole garante 2 em um grupo.
  const pTodosFixos = (C(58, 4) / C(60, 6)) * 100;
  assert.ok(Math.abs(r.plano.probabilidadeGarantiaPct - pTodosFixos) < 0.0001);
});

test('suporta 3 fixos (t′ = 1) e 4 fixos (fixos já garantem t)', () => {
  const r3 = gerarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universo: universo(),
    fixos: [1, 2, 3],
  });
  assert.ok(r3.apostas.length > 0 && r3.apostas.length <= 567);
  assert.ok(r3.apostas.every(a => a.includes(1) && a.includes(2) && a.includes(3) && a.length === 6));
  assert.equal(r3.plano.tEfetivo, 1);
  // cobrindo todas as 57 livres com C(57,3,1), a condição vira "os 3 fixos saírem".
  const p3 = (C(57, 3) / C(60, 6)) * 100;
  assert.ok(Math.abs(r3.plano.probabilidadeGarantiaPct - p3) < 0.0001);

  const r4 = gerarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universo: universo(),
    fixos: [1, 2, 3, 4],
  });
  assert.equal(r4.apostas.length, 1);
  assert.deepEqual(r4.apostas[0], [1, 2, 3, 4, 5, 6]);
  const p4 = (C(56, 2) / C(60, 6)) * 100;
  assert.ok(Math.abs(r4.plano.probabilidadeGarantiaPct - p4) < 0.0001);
});

test('calcula união exata mesmo quando 2t <= m e rejeita orçamento insuficiente', () => {
  const plano = planejarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 3,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 567,
    universoDisponivel: 60,
  });
  assert.ok(plano.probabilidadeGarantiaPct > 0 && plano.probabilidadeGarantiaPct <= 100);
  assert.throws(() => planejarGarantiaParticionada({
    loteria: 'megasena',
    k: 6,
    t: 4,
    dezenasSorteadas: 6,
    totalNumeros: 60,
    maxApostas: 1,
    universoDisponivel: 60,
  }));
});

function C(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}
