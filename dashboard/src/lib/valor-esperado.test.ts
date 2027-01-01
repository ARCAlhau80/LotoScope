import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularValorEsperado,
  combinacoes,
  extrairMetaCaixa,
  probabilidadeAcertoMaximo,
} from './valor-esperado';

test('combinacoes e probabilidade máxima conhecidas', () => {
  assert.equal(combinacoes(25, 15), 3268760);
  assert.equal(combinacoes(60, 6), 50063860);
  assert.equal(combinacoes(31, 7), 2629575);
  assert.equal(probabilidadeAcertoMaximo(60, 6), 1 / 50063860);
  assert.equal(probabilidadeAcertoMaximo(25, 15), 1 / 3268760);
});

test('calcularValorEsperado devolve retorno, perda e observação honesta', () => {
  const r = calcularValorEsperado({
    totalNumeros: 60,
    numerosPorJogo: 6,
    valorPremioEstimado: 50_000_000,
    custoAposta: 6,
  });
  const evEsperado = 50_000_000 / 50063860;
  assert.ok(Math.abs(r.valorEsperadoPremioMaximo - evEsperado) < 1e-9);
  assert.ok(Math.abs(r.retornoPorReal - evEsperado / 6) < 1e-9);
  assert.ok(r.retornoPorReal < 1);
  assert.ok(r.perdaEsperadaPct > 0.8);
  assert.match(r.observacao, /prêmio máximo/);
  // prêmio maior reduz a perda esperada (mesma probabilidade)
  const maior = calcularValorEsperado({
    totalNumeros: 60, numerosPorJogo: 6, valorPremioEstimado: 500_000_000, custoAposta: 6,
  });
  assert.ok(maior.perdaEsperadaPct < r.perdaEsperadaPct);
});

test('extrairMetaCaixa lê campos da API da Caixa', () => {
  const meta = extrairMetaCaixa({
    numero: 3099,
    valorEstimadoProximoConcurso: 1_000_000_000,
    valorAcumuladoProximoConcurso: 198_928_671.22,
    dataApuracao: '15/12/2026',
  });
  assert.equal(meta.premioEstimadoProximo, 1_000_000_000);
  assert.equal(meta.acumuladoProximo, 198_928_671.22);
  assert.equal(meta.concursoAtual, 3099);
  assert.equal(meta.dataProximo, '15/12/2026');
  assert.deepEqual(extrairMetaCaixa({}), {
    premioEstimadoProximo: null, acumuladoProximo: null, concursoAtual: null, dataProximo: null,
  });
});
