import assert from 'node:assert/strict';
import test from 'node:test';
import { construirFechamentoGulosoAmostrado, verificarCobertura } from '../fechamento-combinatorio';
import { otimizarCoveringWLS } from './busca-local-wls';

test('WLS reduz o número de blocos preservando cobertura 100% (C(10,6,4) ótimo = 20)', () => {
  const universo = Array.from({ length: 10 }, (_, i) => i + 1);
  const guloso = construirFechamentoGulosoAmostrado({
    universo,
    k: 6,
    t: 4,
    maxApostas: 200,
    seed: 7,
    candidatosPool: 1000,
    amostraPorPasso: 200,
  });
  assert.ok(guloso.length > 20);
  const r = otimizarCoveringWLS({
    universo,
    k: 6,
    t: 4,
    blocos: guloso,
    limiteTempoMs: 1500,
    maxIteracoes: 2000,
    seed: 5,
  });
  assert.equal(r.coberta, true);
  assert.ok(r.blocosFinais < r.blocosIniciais);
  assert.ok(r.blocosFinais <= 22);
  const cob = verificarCobertura(r.blocos, universo, 6, 4);
  assert.equal(cob.coberta, true);
  assert.equal(r.subconjuntosCobertos, r.subconjuntosTotal);
});

test('WLS valida parâmetros acima do limite interativo', () => {
  const universo = Array.from({ length: 60 }, (_, i) => i + 1);
  assert.throws(() => otimizarCoveringWLS({
    universo,
    k: 6,
    t: 4,
    blocos: [[1, 2, 3, 4, 5, 6]],
    limiteTempoMs: 100,
  }));
});
