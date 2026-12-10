import assert from 'node:assert/strict';
import test from 'node:test';
import { parseClassificacaoESPN, resolverConfronto } from './classificacao';
import { construirEspaco, enumerarBola, indiceDoPonto, pontoDoIndice } from './espaco';
import {
  construirModelo,
  forcaClassificacao,
  misturarComClassificacao,
  montarOdds,
  normalizarNomeTime,
  preverJogo,
} from './odds';
import {
  acertosAposta,
  acertosVolante,
  contarDuplosTriplos,
  custoBilhete,
  derivarPrognostico,
  expandirVolante,
  normalizarData,
  normalizarRestricao,
} from './regras';
import type { ClassificacaoTime, ConcursoLoteca, JogoLoteca } from './tipos';
import { empacotar, gerarSistema } from './sistema';
import type { Prognostico, RestricaoJogo } from './tipos';
import { JOGOS_LOTECA } from './tipos';
import { verificarSistema } from './verificar';

function palpitesComLivres(livres: number[], tamanho: number): RestricaoJogo[] {
  const base: Prognostico[] = ['1', 'X', '2'];
  return Array.from({ length: JOGOS_LOTECA }, (_, i) =>
    livres.includes(i) ? (base.slice(0, tamanho) as Prognostico[]) : (['1'] as Prognostico[]),
  );
}

test('deriva 1/X/2 do placar', () => {
  assert.equal(derivarPrognostico(2, 1), '1');
  assert.equal(derivarPrognostico(1, 1), 'X');
  assert.equal(derivarPrognostico(0, 3), '2');
  assert.equal(derivarPrognostico(null, 1), null);
});

test('preço oficial do volante', () => {
  assert.equal(custoBilhete(0, 0), 2);
  assert.equal(custoBilhete(1, 0), 4);
  assert.equal(custoBilhete(0, 1), 6);
  // 3 triplos + 5 duplos = 864 apostas = R$ 1.728,00
  assert.equal(custoBilhete(5, 3), 1728);
});

test('normaliza e expande volante', () => {
  assert.deepEqual(normalizarRestricao(['x', '2', '2']), ['X', '2']);
  assert.deepEqual(normalizarRestricao([]), ['1']);
  const exp = expandirVolante([['1'], ['1', 'X'], ['2']]);
  assert.deepEqual(exp, [
    ['1', '1', '2'],
    ['1', 'X', '2'],
  ]);
});

test('conta duplos e triplos do volante', () => {
  assert.deepEqual(contarDuplosTriplos([['1'], ['1', 'X'], ['1', 'X', '2'], ['2']]), {
    duplos: 1,
    triplos: 1,
  });
  assert.deepEqual(contarDuplosTriplos([['1'], ['2']]), { duplos: 0, triplos: 0 });
});

test('conta acertos por aposta e por volante', () => {
  assert.equal(acertosAposta(['1', 'X', '2'], ['1', 'X', '1']), 2);
  assert.equal(acertosVolante([['1'], ['1', 'X'], ['2']], ['1', '2', '2']), 2);
});

test('normaliza data dd/mm/aaaa com e sem hora', () => {
  assert.equal(normalizarData('05/12/2026 00:00:00'), '2026-12-05');
  assert.equal(normalizarData('2026-12-09'), '2026-12-09');
});

test('espaço: índice e ponto são inversos', () => {
  const opcoes = palpitesComLivres([0, 1, 2], 3);
  const e = construirEspaco(opcoes);
  assert.equal(e.total, 27);
  for (let i = 0; i < e.total; i++) {
    assert.equal(indiceDoPonto(e, pontoDoIndice(e, i)), i);
  }
});

test('bola de raio 1 tem 1 + soma das alternativas', () => {
  // 2 jogos livres com 2 opções cada: bola = 1 + 1 + 1 = 3
  const opcoes = palpitesComLivres([0, 1], 2);
  const e = construirEspaco(opcoes);
  const ponto = pontoDoIndice(e, 0);
  const vistos = new Set<number>();
  enumerarBola(e, ponto, 1, (idx) => vistos.add(idx));
  assert.equal(vistos.size, 3);
  assert.equal(e.total, 4);
});

test('verificação: 1 aposta não cobre raio 1; 2 cobrem', () => {
  const opcoes = palpitesComLivres([0, 1], 2);
  const e = construirEspaco(opcoes);
  const base = pontoDoIndice(e, 0);
  const um = verificarSistema([base], 13, opcoes, { espaco: e });
  assert.equal(um.completo, false);

  const outro = base.slice();
  outro[0] = opcoes[0].find((p) => p !== outro[0]) as Prognostico;
  const dois = verificarSistema([base, outro], 13, opcoes, { espaco: e });
  assert.equal(dois.completo, true);
  assert.equal(dois.cobertos, e.total);
});

test('geração: 4 jogos livres (3 opções) fecha garantia 13', () => {
  const opcoes = palpitesComLivres([0, 1, 2, 3], 3);
  const r = gerarSistema({ palpites: opcoes, garantia: 13, seed: 7, limiteTempoMs: 20_000 });
  assert.equal(r.sistema.cobertura.completo, true);
  assert.equal(r.sistema.verificado, true);
  // cota inferior: 81 / 9 = 9
  assert.ok(r.sistema.totalApostas >= 9);
  assert.ok(r.sistema.totalApostas <= 20);

  // O empacotamento preserva exatamente o conjunto de apostas simples.
  const expansao = new Set<string>();
  for (const v of r.sistema.volantes) {
    for (const ap of expandirVolante(v.palpites)) expansao.add(ap.join(''));
  }
  const original = new Set(r.sistema.apostas.map((a) => a.join('')));
  assert.deepEqual([...expansao].sort(), [...original].sort());
});

function concursoFake(numero: number, data: string, gc: number, gf: number): ConcursoLoteca {
  const jogos = Array.from({ length: JOGOS_LOTECA }, (_, i) => ({
    sequencial: i + 1,
    mandante: 'FORTE',
    visitante: 'FRACO',
    campeonato: 'TESTE',
    data,
    golCasa: gc,
    golFora: gf,
    resultado: derivarPrognostico(gc, gf),
    sorteado: false,
  }));
  return {
    concurso: numero,
    data,
    concursoProximo: null,
    dataProximo: null,
    jogos,
    resultados: jogos.map((j) => j.resultado as Prognostico),
    finalizado: true,
    premios: [],
    origem: 'caixa',
  };
}

test('modelo de odds: favorito coerente e probabilidades somam 1', () => {
  const concursos = Array.from({ length: 10 }, (_, k) =>
    concursoFake(k + 1, `2026-01-${String(k + 1).padStart(2, '0')}`, 3, 0),
  );
  const m = construirModelo(concursos);
  const p = preverJogo(m, 'FORTE', 'FRACO');
  assert.ok(Math.abs(p.casa + p.empate + p.fora - 1) < 1e-9);
  assert.ok(p.casa > p.fora);
  const o = montarOdds(p, 'modelo');
  assert.equal(o.favorito, '1');
  assert.ok(Math.abs(o.oddCasa - 1 / p.casa) < 1e-9);
});

test('normaliza nome de time para casar fontes', () => {
  assert.equal(normalizarNomeTime('Atlético-MG'), 'ATLETICO MG');
  assert.equal(normalizarNomeTime('FC Barcelona'), 'BARCELONA');
});

function classif(time: string, liga: string, posicao: number, pontos: number, jogos: number): ClassificacaoTime {
  return {
    time,
    timeNormalizado: normalizarNomeTime(time),
    liga,
    temporada: '2026',
    posicao,
    pontos,
    jogos,
    vitorias: 0,
    empates: 0,
    derrotas: 0,
    golsPro: 0,
    golsContra: 0,
    saldo: 0,
    aproveitamento: jogos > 0 ? pontos / jogos : 0,
    fonte: 'teste',
  };
}

test('mistura com classificação desloca para o mais forte e soma 1', () => {
  const p = { casa: 0.4, empate: 0.3, fora: 0.3 };
  const forteCasa = misturarComClassificacao(p, 0.9, 0.2, 0.6);
  assert.ok(Math.abs(forteCasa.casa + forteCasa.empate + forteCasa.fora - 1) < 1e-9);
  assert.ok(forteCasa.casa > p.casa);

  const forteFora = misturarComClassificacao(p, 0.2, 0.9, 0.6);
  assert.ok(forteFora.fora > p.fora);
  assert.ok(forteFora.casa < p.casa);
});

test('força da classificação cresce com o aproveitamento', () => {
  assert.equal(forcaClassificacao(null), 0.5);
  assert.ok(
    forcaClassificacao(classif('A', 'bra.1', 1, 60, 30)) > forcaClassificacao(classif('B', 'bra.1', 20, 10, 30)),
  );
});

function jogoFake(mandante: string, visitante: string): JogoLoteca {
  return {
    sequencial: 1,
    mandante,
    visitante,
    campeonato: '',
    data: null,
    golCasa: null,
    golFora: null,
    resultado: null,
    sorteado: false,
  };
}

test('resolve confronto e desempata Atlético-MG × Atlético de Madrid pela liga', () => {
  const times = [
    classif('Atletico Mineiro', 'bra.1', 8, 45, 30),
    classif('Atletico Madrid', 'esp.1', 3, 70, 30),
    classif('Vasco da Gama', 'bra.1', 12, 38, 30),
  ];
  const r = resolverConfronto(jogoFake('ATLETICO', 'VASCO DA GAMA'), times);
  assert.ok(r);
  assert.equal(r!.casa.time, 'Atletico Mineiro');
  assert.equal(r!.fora.time, 'Vasco da Gama');
});

test('resolve Athletico-PR pelo nome com H', () => {
  const times = [
    classif('Athletico-PR', 'bra.1', 10, 40, 30),
    classif('Atletico Madrid', 'esp.1', 3, 70, 30),
    classif('Vasco da Gama', 'bra.1', 12, 38, 30),
  ];
  const r = resolverConfronto(jogoFake('ATHLETICO', 'VASCO DA GAMA'), times);
  assert.ok(r);
  assert.equal(r!.casa.time, 'Athletico-PR');
});

test('parseia classificação da ESPN', () => {
  const json = {
    children: [
      {
        standings: {
          entries: [
            {
              team: { displayName: 'Flamengo' },
              stats: [
                { name: 'gamesPlayed', value: 38 },
                { name: 'wins', value: 24 },
                { name: 'ties', value: 10 },
                { name: 'losses', value: 4 },
                { name: 'points', value: 82 },
                { name: 'pointsFor', value: 76 },
                { name: 'pointsAgainst', value: 33 },
                { name: 'pointDifferential', value: 43 },
                { name: 'rank', value: 1 },
              ],
            },
          ],
        },
      },
    ],
  };
  const r = parseClassificacaoESPN(json, 'bra.1', '2026');
  assert.equal(r.length, 1);
  assert.equal(r[0].time, 'Flamengo');
  assert.equal(r[0].pontos, 82);
  assert.ok(Math.abs(r[0].aproveitamento - 82 / 38) < 1e-9);
});

test('geração: raio >= jogos livres reduz para 1 aposta', () => {
  const opcoes = palpitesComLivres([0, 1], 2); // 2 livres
  const r = gerarSistema({ palpites: opcoes, garantia: 12, seed: 7 }); // raio 2 >= 2
  assert.equal(r.sistema.totalApostas, 1);
  assert.equal(r.sistema.cobertura.completo, true);
});
