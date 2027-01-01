import assert from 'node:assert/strict';
import test from 'node:test';
import { analisarCombinacoes } from './analise-combinacoes';

const SORTEIOS = [
  { concurso: 1, numeros: [1, 2, 3, 4] },
  { concurso: 2, numeros: [1, 2, 3, 5] },
  { concurso: 3, numeros: [1, 2, 6, 7] },
];

test('conta a dupla mais frequente, percentual e atraso', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 3, 10, 4);
  const duplas = r.tamanhos.find((t) => t.tamanho === 2);
  assert.ok(duplas);
  const top = duplas!.itens[0];
  assert.deepEqual(top.numeros, [1, 2]);
  assert.equal(top.count, 3);
  assert.equal(top.pct, 100);
  assert.equal(top.atraso, 0);
  assert.equal(top.ultimoConcurso, 3);
});

test('conta terno e quadra com atraso correto', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 3, 10, 4);
  const ternos = r.tamanhos.find((t) => t.tamanho === 3)!;
  const trinca = ternos.itens.find((i) => i.rotulo === '01-02-03')!;
  assert.equal(trinca.count, 2);
  assert.equal(trinca.atraso, 1);
  assert.equal(trinca.ultimoConcurso, 2);

  const quadras = r.tamanhos.find((t) => t.tamanho === 4)!;
  const quadra = quadras.itens.find((i) => i.rotulo === '01-02-03-04')!;
  assert.equal(quadra.count, 1);
  assert.equal(quadra.atraso, 2);
  assert.equal(quadra.ultimoConcurso, 1);
});

test('limita o top N por tamanho', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 3, 1, 4);
  for (const bloco of r.tamanhos) {
    assert.equal(bloco.itens.length, 1);
  }
});

test('top padrão é 20 por tamanho', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 3);
  assert.equal(r.top, 20);
  for (const bloco of r.tamanhos) {
    assert.ok(bloco.itens.length <= 20);
  }
});

test('janela maior que o histórico usa todos os concursos', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 30, 10, 4);
  assert.equal(r.janela, 3);
  assert.equal(r.janelaSolicitada, 30);
  assert.equal(r.total_concursos, 3);
  assert.equal(r.concursoInicio, 1);
  assert.equal(r.concursoFim, 3);
});

test('histórico vazio não lança e devolve blocos vazios', () => {
  const r = analisarCombinacoes([], 25, 30);
  assert.equal(r.total_concursos, 0);
  assert.deepEqual(
    r.tamanhos.map((t) => t.tamanho),
    [2, 3, 4],
  );
  for (const bloco of r.tamanhos) assert.equal(bloco.itens.length, 0);
});

test('sorteios sem números suficientes não geram combinações do tamanho', () => {
  const r = analisarCombinacoes([{ concurso: 1, numeros: [1, 2] }], 25, 5, 10, 2);
  const quadras = r.tamanhos.find((t) => t.tamanho === 4)!;
  assert.equal(quadras.itens.length, 0);
  const duplas = r.tamanhos.find((t) => t.tamanho === 2)!;
  assert.equal(duplas.itens.length, 1);
});

test('sem alvo usa o último concurso e a janela anterior a ele', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 2);
  assert.equal(r.concursoAlvo, 3);
  assert.equal(r.janela, 2);
  assert.equal(r.concursoInicio, 1);
  assert.equal(r.concursoFim, 2);

  const duplas = r.tamanhos.find((t) => t.tamanho === 2)!;
  const top = duplas.itens.find((i) => i.rotulo === '01-02')!;
  assert.equal(top.count, 2);
  assert.equal(top.pct, 100);
  assert.equal(top.atraso, 0);
  assert.equal(top.ultimoConcurso, 2);
});

test('janela anterior ao alvo: o alvo não entra na contagem', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 2, 10, 3);
  assert.equal(r.concursoAlvo, 3);
  assert.equal(r.janela, 2);
  assert.equal(r.concursoInicio, 1);
  assert.equal(r.concursoFim, 2);

  const duplas = r.tamanhos.find((t) => t.tamanho === 2)!;
  const top = duplas.itens.find((i) => i.rotulo === '01-02')!;
  assert.equal(top.count, 2);
  assert.equal(top.pct, 100);
  assert.equal(top.atraso, 0);
  assert.equal(top.ultimoConcurso, 2);
  assert.deepEqual(r.numerosAlvo, [1, 2, 6, 7]);
});

test('alvo maior que o último usa todo o histórico', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 30, 10, 9999);
  assert.equal(r.concursoAlvo, 9999);
  assert.equal(r.concursoFim, 3);
  assert.equal(r.total_concursos, 3);
  assert.deepEqual(r.numerosAlvo, []);
});

test('alvo anterior ao primeiro concurso devolve vazio', () => {
  const r = analisarCombinacoes([{ concurso: 10, numeros: [1, 2, 3, 4] }], 25, 30, 10, 5);
  assert.equal(r.concursoAlvo, 5);
  assert.equal(r.total_concursos, 0);
  assert.equal(r.janela, 0);
  for (const bloco of r.tamanhos) assert.equal(bloco.itens.length, 0);
});

test('Geral (sem janela) usa todo o histórico e zera o alvo', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 2, 10, 3850, false);
  assert.equal(r.usarJanela, false);
  assert.equal(r.concursoAlvo, null);
  assert.equal(r.total_concursos, 3);
  assert.deepEqual(r.numerosAlvo, []);
  const duplas = r.tamanhos.find((t) => t.tamanho === 2)!;
  const top = duplas.itens.find((i) => i.rotulo === '01-02')!;
  assert.equal(top.count, 3);
});

test('janela 0 = janela total (todos os concursos anteriores ao alvo)', () => {
  const r = analisarCombinacoes(SORTEIOS, 25, 0, 10, 4);
  assert.equal(r.janelaSolicitada, 0);
  assert.equal(r.janela, 3);
  assert.equal(r.total_concursos, 3);
  assert.equal(r.concursoInicio, 1);
  assert.equal(r.concursoFim, 3);

  // Com alvo no meio do histórico, a janela total para no concurso anterior.
  const meio = analisarCombinacoes(SORTEIOS, 25, 0, 10, 3);
  assert.equal(meio.concursoAlvo, 3);
  assert.equal(meio.total_concursos, 2);
  assert.equal(meio.concursoFim, 2);
});

test('janela maior que 500 não é mais limitada a 500', () => {
  const grandes = Array.from({ length: 600 }, (_, i) => ({
    concurso: i + 1,
    numeros: [1, 2, 3, 4],
  }));
  // alvo 601 (fora do histórico): todos os 600 concursos são anteriores.
  const total = analisarCombinacoes(grandes, 25, 0, 10, 601);
  assert.equal(total.janelaSolicitada, 0);
  assert.equal(total.total_concursos, 600);

  const pedida = analisarCombinacoes(grandes, 25, 550, 10, 601);
  assert.equal(pedida.janelaSolicitada, 550);
  assert.equal(pedida.total_concursos, 550);
  assert.equal(pedida.concursoInicio, 51);
  assert.equal(pedida.concursoFim, 600);
});
