import assert from 'node:assert/strict';
import test from 'node:test';
import { analisarPerceptron, FEATURES } from './perceptron';

function gerarSorteios(n: number, v: number, m: number, seed = 1) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out: { concurso: number; numeros: number[] }[] = [];
  for (let c = 1; c <= n; c++) {
    const pool = Array.from({ length: v }, (_, i) => i + 1);
    const nums: number[] = [];
    for (let i = 0; i < m; i++) {
      const j = i + Math.floor(rnd() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
      nums.push(pool[i]);
    }
    nums.sort((a, b) => a - b);
    out.push({ concurso: c, numeros: nums });
  }
  return out;
}

test('analisarPerceptron treina, avalia walk-forward e devolve ranking completo determinístico', () => {
  const resultados = gerarSorteios(260, 25, 15, 7);
  const opts = {
    loteria: 'lotofacil', nome: 'Lotofácil', totalNumeros: 25,
    dezenasSorteadas: 15, dezenasAposta: 15, seed: 7,
  };
  const r1 = analisarPerceptron(resultados, opts);
  const r2 = analisarPerceptron(resultados, opts);
  assert.equal(r1.totalConcursos, 260);
  assert.equal(r1.features.length, FEATURES.length);
  assert.equal(r1.pesos.length, FEATURES.length);
  assert.equal(r1.ranking.length, 25);
  assert.equal(r1.ranking[0].rank, 1);
  assert.equal(r1.avaliacao.topD, 15);
  assert.ok(r1.avaliacao.concursosTeste > 0);
  assert.ok(r1.avaliacao.perceptron.auc > 0 && r1.avaliacao.perceptron.auc <= 1);
  assert.ok(r1.avaliacao.perceptron.brier >= 0);
  assert.equal(r1.fixosSugeridos.length, 5);
  assert.equal(r1.excluidosSugeridos.length, 5);
  // determinismo (mesma seed e mesmos dados)
  assert.deepEqual(r1.ranking, r2.ranking);
  assert.deepEqual(r1.pesos, r2.pesos);
});

test('concursoCorte limita o histórico ao concurso informado e prevê o seguinte', () => {
  const resultados = gerarSorteios(320, 25, 15, 11);
  const opts = {
    loteria: 'lotofacil', nome: 'Lotofácil', totalNumeros: 25,
    dezenasSorteadas: 15, dezenasAposta: 15, seed: 7,
  };
  const r = analisarPerceptron(resultados, { ...opts, concursoCorte: 250 });
  assert.equal(r.totalConcursos, 250);
  assert.equal(r.ultimoConcursoConsiderado, 250);
  assert.equal(r.proximoConcurso, 251);
  assert.equal(r.avaliacao.concursoFimTeste, 250);
  assert.ok(r.avaliacao.concursoInicioTeste !== null && r.avaliacao.concursoInicioTeste > 1);
  assert.ok(r.resultadoAlvo);
  assert.equal(r.resultadoAlvo.concurso, 251);
  assert.deepEqual(r.resultadoAlvo.numeros, resultados[250].numeros);

  const sorteados = new Set(resultados[250].numeros);
  const topD = new Set(r.ranking.slice(0, r.avaliacao.topD).map(x => x.numero));
  assert.equal(r.resultadoAlvo.acertosTopD, [...sorteados].filter(n => topD.has(n)).length);
  assert.equal(r.resultadoAlvo.acertosFixos, r.fixosSugeridos.filter(n => sorteados.has(n)).length);
  assert.equal(
    r.resultadoAlvo.excluidosSorteados,
    r.excluidosSugeridos.filter(n => sorteados.has(n)).length,
  );

  // sem corte (ou corte no último concurso) não há resultado real do próximo
  const ultimo = analisarPerceptron(resultados, { ...opts, concursoCorte: 320 });
  assert.equal(ultimo.ultimoConcursoConsiderado, 320);
  assert.equal(ultimo.proximoConcurso, 321);
  assert.equal(ultimo.resultadoAlvo, null);
  // corte no futuro usa todo o histórico disponível
  const futuro = analisarPerceptron(resultados, { ...opts, concursoCorte: 999 });
  assert.equal(futuro.ultimoConcursoConsiderado, 320);
  assert.equal(futuro.proximoConcurso, 321);
});

test('concursoCorte sem histórico suficiente informa o corte no erro', () => {
  const resultados = gerarSorteios(200, 25, 15, 3);
  const opts = {
    loteria: 'lotofacil', nome: 'Lotofácil', totalNumeros: 25,
    dezenasSorteadas: 15, dezenasAposta: 15, seed: 7,
  };
  assert.throws(
    () => analisarPerceptron(resultados, { ...opts, concursoCorte: 100 }),
    /Histórico insuficiente até o concurso 100/,
  );
});
