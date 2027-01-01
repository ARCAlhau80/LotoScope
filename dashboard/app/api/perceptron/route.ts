import { NextResponse } from 'next/server';
import { analisarPerceptron } from '@/lib/perceptron';
import { carregarResultados } from '@/lib/database';
import { getLotteryConfig } from '@/lib/lottery-config';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/** Loterias numéricas suportadas (Loteca é futebol; Super Sete é posicional). */
const SUPORTADAS = new Set([
  'lotofacil',
  'megasena',
  'quina',
  'duplasena',
  'lotomania',
  'diadesorte',
  'timemania',
  'maismilionaria',
]);

type CacheEntry = { total: number; ultimo: number; data: Awaited<ReturnType<typeof analisarPerceptron>> };
const cache = new Map<string, CacheEntry>();

export async function GET(request: Request) {
  try {
    const sp = new URL(request.url).searchParams;
    const loteria = (sp.get('loteria') || 'lotofacil').toLowerCase();
    if (!SUPORTADAS.has(loteria)) {
      return NextResponse.json(
        {
          sucesso: false,
          error: `Perceptron disponível para: ${[...SUPORTADAS].join(', ')}.`,
        },
        { status: 400 },
      );
    }
    const seedRaw = Number(sp.get('seed') ?? 7);
    const seed = Number.isFinite(seedRaw) && seedRaw > 0 ? Math.floor(seedRaw) : 7;
    // Concurso de corte (inclusivo): usa o histórico até ele e prevê o seguinte.
    // Ex.: ?concurso=3500 → analisa até 3500 e sugere dezenas para 3501.
    const concursoRaw = sp.get('concurso');
    let concursoCorte: number | undefined;
    if (concursoRaw !== null && concursoRaw.trim() !== '') {
      const parsed = Number(concursoRaw);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return NextResponse.json(
          { sucesso: false, error: `Concurso inválido: ${concursoRaw}. Informe um inteiro maior que zero.` },
          { status: 400 },
        );
      }
      concursoCorte = parsed;
    }
    const cfg = getLotteryConfig(loteria);
    const resultados = await carregarResultados(loteria);
    if (!resultados.length) {
      return NextResponse.json({ sucesso: false, error: 'Sem resultados históricos.' }, { status: 404 });
    }
    const total = resultados.length;
    const ultimo = resultados[resultados.length - 1]?.concurso ?? 0;
    const chave = `${loteria}:${total}:${ultimo}:${seed}:${concursoCorte ?? 'full'}`;
    let entrada = cache.get(chave);
    if (!entrada) {
      const data = analisarPerceptron(
        resultados.map(r => ({ concurso: r.concurso, numeros: r.numeros })),
        {
          loteria,
          nome: cfg.nome_jogo,
          totalNumeros: cfg.total_numeros,
          dezenasSorteadas: cfg.numeros_por_jogo,
          dezenasAposta: cfg.numeros_por_aposta ?? cfg.numeros_por_jogo,
          seed,
          concursoCorte,
        },
      );
      entrada = { total, ultimo, data };
      cache.set(chave, entrada);
    }
    return NextResponse.json({ sucesso: true, ...entrada.data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao treinar o perceptron';
    const status = message.startsWith('Histórico insuficiente') ? 400 : 500;
    return NextResponse.json({ sucesso: false, error: message }, { status });
  }
}
