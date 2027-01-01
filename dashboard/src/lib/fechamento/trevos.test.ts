import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blocosTrevos,
  expandirComTrevos,
  montarTrevosInfo,
  verificarCoberturaTrevos,
} from './trevos';

test('s=0: um par sem garantia de trevos', () => {
  const blocos = blocosTrevos(6, 2, 0);
  assert.deepEqual(blocos, [[1, 2]]);
  const ver = verificarCoberturaTrevos(blocos, 6, 2, 0);
  assert.equal(ver.piso, 0);
  assert.equal(ver.alvos, 15);
  assert.equal(ver.coberta, true);
});

test('s=1: 3 pares disjuntos garantem >= 1 trevo nos 15 sorteios', () => {
  const blocos = blocosTrevos(6, 2, 1);
  assert.deepEqual(blocos, [[1, 2], [3, 4], [5, 6]]);
  const ver = verificarCoberturaTrevos(blocos, 6, 2, 1);
  assert.equal(ver.piso, 1);
  assert.equal(ver.cobertos, 15);
  assert.equal(ver.coberta, true);
});

test('s=2: os 15 pares cobrem os dois trevos de todo sorteio', () => {
  const blocos = blocosTrevos(6, 2, 2);
  assert.equal(blocos.length, 15);
  const ver = verificarCoberturaTrevos(blocos, 6, 2, 2);
  assert.equal(ver.piso, 2);
  assert.equal(ver.coberta, true);
});

test('produto cartesiano multiplica blocos e mantém apostas[i] alinhado a trevos[i]', () => {
  const dezenas = [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]];
  const trevos = blocosTrevos(6, 2, 1);
  const { apostas, trevos: pares } = expandirComTrevos(dezenas, trevos);
  assert.equal(apostas.length, 6);
  assert.equal(pares.length, 6);
  assert.deepEqual(pares.slice(0, 3), [[1, 2], [3, 4], [5, 6]]);
  assert.deepEqual(pares.slice(3, 6), [[1, 2], [3, 4], [5, 6]]);
  assert.deepEqual(apostas.slice(0, 3), [dezenas[0], dezenas[0], dezenas[0]]);
  assert.deepEqual(apostas.slice(3, 6), [dezenas[1], dezenas[1], dezenas[1]]);

  const info = montarTrevosInfo({ totalTrevos: 6, porAposta: 2, alvo: 1, blocos: 3, trevos: pares });
  assert.equal(info.coberto, true);
  assert.equal(info.piso, 1);
  assert.equal(info.fator, 3);
});

test('verificação independente: produto garante dezenas e trevos no MESMO bilhete', () => {
  // Universo de 7 dezenas: qualquer bloco de 6 acerta >= 5 em qualquer sorteio
  // de 6 (pigeonhole 5 = 6 + 6 - 7). Trevos s=1: 3 pares disjuntos.
  const dezenas = [[1, 2, 3, 4, 5, 6]];
  const trevos = blocosTrevos(6, 2, 1);
  const { apostas, trevos: pares } = expandirComTrevos(dezenas, trevos);
  assert.equal(apostas.length, 3);

  const combinacoes = (n: number, r: number): number[][] => {
    const out: number[][] = [];
    const atual: number[] = [];
    const rec = (ini: number): void => {
      if (atual.length === r) { out.push([...atual]); return; }
      for (let i = ini; i <= n; i++) { atual.push(i); rec(i + 1); atual.pop(); }
    };
    rec(1);
    return out;
  };

  for (const sorteioDezenas of combinacoes(7, 6)) {
    const sd = new Set(sorteioDezenas);
    for (const sorteioTrevos of combinacoes(6, 2)) {
      const st = new Set(sorteioTrevos);
      let ok = false;
      for (let i = 0; i < apostas.length; i++) {
        const hitsD = apostas[i].filter(n => sd.has(n)).length;
        const hitsT = (pares[i] ?? []).filter(t => st.has(t)).length;
        if (hitsD >= 5 && hitsT >= 1) { ok = true; break; }
      }
      assert.ok(ok, `sem bilhete garantindo 5+1 para ${sorteioDezenas} / ${sorteioTrevos}`);
    }
  }
});
