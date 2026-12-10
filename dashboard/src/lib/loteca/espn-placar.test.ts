import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aplicarEventosESPN,
  casarEvento,
  concursoEmExecucao,
  datasParaConsulta,
  enriquecerComPlacarESPN,
  hojeIso,
  limparCachePlacarESPN,
  parseScoreboardESPN,
} from './espn-placar';
import { normalizarData } from './regras';
import { casarNomeTime, normalizarNomeTime, pontuarNome, tokensNome } from './nomes';
import type { ConcursoLoteca, JogoLoteca } from './tipos';

function jogo(
  sequencial: number,
  mandante: string,
  visitante: string,
  data: string | null,
  extra: Partial<JogoLoteca> = {},
): JogoLoteca {
  return {
    sequencial,
    mandante,
    visitante,
    campeonato: '',
    data,
    golCasa: null,
    golFora: null,
    resultado: null,
    sorteado: false,
    ...extra,
  };
}

function concurso(jogos: JogoLoteca[], extra: Partial<ConcursoLoteca> = {}): ConcursoLoteca {
  return {
    concurso: 1288,
    data: null,
    concursoProximo: null,
    dataProximo: null,
    jogos,
    resultados: [],
    finalizado: false,
    premios: [],
    origem: 'caixa',
    ...extra,
  };
}

test('parseia scoreboard da ESPN em eventos de placar', () => {
  const eventos = parseScoreboardESPN({
    events: [
      {
        id: '1',
        date: '2026-12-08T20:00Z',
        status: {
          type: { state: 'post', completed: true },
          displayClock: "90'",
        },
        competitions: [
          {
            competitors: [
              {
                homeAway: 'home',
                score: '3',
                team: { displayName: 'Viking FK' },
              },
              {
                homeAway: 'away',
                score: '2',
                team: { displayName: 'Feyenoord Rotterdam' },
              },
            ],
          },
        ],
      },
      {
        id: '2',
        date: '2026-12-09T22:30Z',
        status: {
          type: { state: 'in', completed: false },
          displayClock: "67'",
        },
        competitions: [
          {
            competitors: [
              {
                homeAway: 'home',
                score: '1',
                team: { displayName: 'Palmeiras' },
              },
              { homeAway: 'away', score: '0', team: { displayName: 'Toluca' } },
            ],
          },
        ],
      },
      {
        id: '3',
        date: '2026-12-10T20:00Z',
        status: { type: { state: 'pre', completed: false } },
        competitions: [
          {
            competitors: [
              { homeAway: 'home', score: '', team: { displayName: 'Chelsea' } },
              {
                homeAway: 'away',
                score: '',
                team: { displayName: 'Liverpool' },
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(eventos.length, 3);
  assert.deepEqual(
    {
      casa: eventos[0].casa,
      fora: eventos[0].fora,
      gc: eventos[0].golCasa,
      gf: eventos[0].golFora,
      sit: eventos[0].situacao,
    },
    {
      casa: 'Viking FK',
      fora: 'Feyenoord Rotterdam',
      gc: 3,
      gf: 2,
      sit: 'encerrado',
    },
  );
  assert.equal(eventos[1].situacao, 'em_andamento');
  assert.equal(eventos[1].minuto, "67'");
  assert.equal(eventos[1].golCasa, 1);
  assert.equal(eventos[2].situacao, 'agendado');
  assert.equal(eventos[2].golCasa, null);
  assert.equal(eventos[2].golFora, null);
});

test('casa jogo pelo nome e data, com alias PSG e sem falso positivo', () => {
  const eventos = parseScoreboardESPN({
    events: [
      {
        id: 'errado',
        date: '2026-12-08T18:00Z',
        status: { type: { state: 'post', completed: true } },
        competitions: [
          {
            competitors: [
              {
                homeAway: 'home',
                score: '4',
                team: { displayName: 'Villarreal' },
              },
              {
                homeAway: 'away',
                score: '2',
                team: { displayName: 'Sabah FK' },
              },
            ],
          },
        ],
      },
      {
        id: 'certo',
        date: '2026-12-08T20:00Z',
        status: { type: { state: 'post', completed: true } },
        competitions: [
          {
            competitors: [
              {
                homeAway: 'home',
                score: '1',
                team: { displayName: 'Aston Villa' },
              },
              {
                homeAway: 'away',
                score: '1',
                team: { displayName: 'Paris Saint-Germain' },
              },
            ],
          },
        ],
      },
    ],
  });

  const achado = casarEvento(jogo(4, 'ASTON VILLA', 'PSG', '2026-12-08'), eventos);
  assert.equal(achado?.id, 'certo');
  assert.equal(achado?.golCasa, 1);

  assert.equal(casarEvento(jogo(5, 'NAPOLI', 'CLUB BRUGGE', '2026-12-08'), eventos), null);
});

test('aplica placar parcial preservando finalizado e resultado oficial', () => {
  const base = concurso(
    [
      jogo(1, 'VIKING', 'FEYENOORD', '2026-12-08'),
      jogo(2, 'PALMEIRAS', 'TOLUCA', '2026-12-09'),
      jogo(3, 'CHELSEA', 'LIVERPOOL', '2026-12-10'),
      jogo(4, 'ROMA', 'SPORTING PORTUGAL', '2026-12-08', {
        golCasa: 0,
        golFora: 0,
        resultado: 'X',
      }),
    ],
    {
      programado: true,
      dataInicioRealizacaoJogos: '2026-12-08',
      dataFimRealizacaoJogos: '2026-12-10',
    },
  );

  const eventos = parseScoreboardESPN({
    events: [
      {
        id: 'v',
        date: '2026-12-08T20:00Z',
        status: { type: { state: 'post', completed: true } },
        competitions: [
          {
            competitors: [
              {
                homeAway: 'home',
                score: '3',
                team: { displayName: 'Viking FK' },
              },
              {
                homeAway: 'away',
                score: '2',
                team: { displayName: 'Feyenoord Rotterdam' },
              },
            ],
          },
        ],
      },
      {
        id: 'p',
        date: '2026-12-09T22:30Z',
        status: {
          type: { state: 'in', completed: false },
          displayClock: "67'",
        },
        competitions: [
          {
            competitors: [
              {
                homeAway: 'home',
                score: '1',
                team: { displayName: 'Palmeiras' },
              },
              { homeAway: 'away', score: '0', team: { displayName: 'Toluca' } },
            ],
          },
        ],
      },
      {
        id: 'c',
        date: '2026-12-10T20:00Z',
        status: { type: { state: 'pre', completed: false } },
        competitions: [
          {
            competitors: [
              { homeAway: 'home', score: '', team: { displayName: 'Chelsea' } },
              {
                homeAway: 'away',
                score: '',
                team: { displayName: 'Liverpool' },
              },
            ],
          },
        ],
      },
    ],
  });

  const out = aplicarEventosESPN(base, eventos);

  assert.equal(out.finalizado, false);
  assert.equal(out.parcial, true);
  assert.equal(out.jogosEncerrados, 2); // Viking (ESPN) + Roma (oficial)
  assert.equal(out.jogosAoVivo, 1);

  assert.equal(out.jogos[0].resultado, '1');
  assert.equal(out.jogos[0].situacao, 'encerrado');

  // Jogo ao vivo: mostra placar, mas não fecha o 1/X/2.
  assert.equal(out.jogos[1].golCasa, 1);
  assert.equal(out.jogos[1].golFora, 0);
  assert.equal(out.jogos[1].resultado, null);
  assert.equal(out.jogos[1].situacao, 'em_andamento');
  assert.equal(out.jogos[1].minuto, "67'");

  // Agendado: sem placar.
  assert.equal(out.jogos[2].resultado, null);
  assert.equal(out.jogos[2].situacao, 'agendado');

  // Resultado oficial da Caixa é preservado.
  assert.equal(out.jogos[3].resultado, 'X');
  assert.equal(out.jogos[3].golCasa, 0);
});

test('só considera concurso em execução quando a janela de jogos começou', () => {
  const futuro = concurso([], {
    programado: true,
    dataInicioRealizacaoJogos: '2026-12-20',
  });
  const passado = concurso([], {
    programado: true,
    dataInicioRealizacaoJogos: '2026-12-08',
  });
  const finalizado = concurso([], {
    programado: true,
    dataInicioRealizacaoJogos: '2026-12-08',
    finalizado: true,
  });

  assert.equal(concursoEmExecucao(futuro, '2026-12-10'), false);
  assert.equal(concursoEmExecucao(passado, '2026-12-10'), true);
  assert.equal(concursoEmExecucao(finalizado, '2026-12-10'), false);
});

test('datas de consulta cobrem os jogos já iniciados e o dia seguinte', () => {
  const c = concurso(
    [
      jogo(1, 'A', 'B', '2026-12-08'),
      jogo(2, 'C', 'D', '2026-12-09'),
      jogo(3, 'E', 'F', '2026-12-20'), // futuro: não consulta
    ],
    { programado: true, dataInicioRealizacaoJogos: '2026-12-08' },
  );

  assert.deepEqual(datasParaConsulta(c, '2026-12-10'), ['2026-12-08', '2026-12-09', '2026-12-10']);
});

test('normaliza data de jogo dd/mm/aaaa com hora da programação', () => {
  // A programação da Caixa manda dtJogo como "05/12/2026 00:00:00".
  // Sem tratar a hora, o Date do JS leria como 12 de maio.
  assert.equal(normalizarData('05/12/2026 00:00:00'), '2026-12-05');
  assert.equal(normalizarData('12/12/2026'), '2026-12-12');
  assert.equal(normalizarData('2026-12-09'), '2026-12-09');
});

test('hojeIso devolve uma data ISO (yyyy-mm-dd)', () => {
  assert.match(hojeIso(), /^\d{4}-\d{2}-\d{2}$/);
});

test('normaliza e casa nomes entre Caixa e ESPN', () => {
  assert.deepEqual(tokensNome('FC Barcelona'), ['BARCELONA']);
  assert.deepEqual(tokensNome('Atlético-MG'), ['ATLETICO']);
  assert.equal(normalizarNomeTime('PSG'), 'PARIS SAINT GERMAIN');
  assert.ok(pontuarNome('Bayern de Munique', 'Bayern Munich') >= 0.9);
  assert.equal(casarNomeTime('PSG', 'Paris Saint-Germain'), true);
  assert.equal(casarNomeTime('Villarreal', 'Sabah FK'), false);
});

test('enriquece via fetch da ESPN, cacheia e limpa o cache', async () => {
  limparCachePlacarESPN();
  const original = globalThis.fetch;
  let chamadas = 0;

  globalThis.fetch = (async () => {
    chamadas++;
    return new Response(
      JSON.stringify({
        events: [
          {
            id: 'v',
            date: '2026-12-08T20:00Z',
            status: { type: { state: 'post', completed: true } },
            competitions: [
              {
                competitors: [
                  { homeAway: 'home', score: '3', team: { displayName: 'Viking FK' } },
                  { homeAway: 'away', score: '2', team: { displayName: 'Feyenoord Rotterdam' } },
                ],
              },
            ],
          },
        ],
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;

  try {
    const base = concurso([jogo(1, 'VIKING', 'FEYENOORD', '2026-12-08')], {
      programado: true,
      dataInicioRealizacaoJogos: '2026-12-08',
    });

    const primeira = await enriquecerComPlacarESPN(base, { hoje: '2026-12-10', refresh: true });
    assert.equal(primeira.parcial, true);
    assert.equal(primeira.jogos[0].resultado, '1');
    assert.equal(primeira.jogos[0].golCasa, 3);

    const aposPrimeira = chamadas;
    const segunda = await enriquecerComPlacarESPN(base, { hoje: '2026-12-10' });
    assert.equal(segunda.parcial, true);
    assert.equal(chamadas, aposPrimeira); // cache de enriquecimento

    limparCachePlacarESPN();
    const terceira = await enriquecerComPlacarESPN(base, { hoje: '2026-12-10' });
    assert.equal(terceira.parcial, true);
    assert.ok(chamadas > aposPrimeira); // cache limpo refaz a busca
  } finally {
    globalThis.fetch = original;
    limparCachePlacarESPN();
  }
});
