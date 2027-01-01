import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  LOTERIAS_BENCHMARK,
  type BenchmarkDoc,
  type BenchmarkLoteria,
  type BenchmarkRegularidade,
} from '@/lib/benchmark';

export const dynamic = 'force-dynamic';

type BenchmarkArquivo = BenchmarkDoc & {
  loterias: Record<string, BenchmarkLoteria>;
  regularidade?: BenchmarkRegularidade;
  erros?: Record<string, string>;
};

function localizarArquivo(): string | null {
  const candidatos = [
    process.env.BENCHMARK_JSON,
    path.join(process.cwd(), 'dados', 'benchmark-loterias.json'),
    path.join(process.cwd(), '..', 'dados', 'benchmark-loterias.json'),
  ].filter((x): x is string => Boolean(x));
  for (const caminho of candidatos) {
    if (fs.existsSync(caminho)) return caminho;
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const sp = new URL(request.url).searchParams;
    const loteria = (sp.get('loteria') || 'lotofacil').toLowerCase();
    if (!LOTERIAS_BENCHMARK.includes(loteria as (typeof LOTERIAS_BENCHMARK)[number])) {
      return NextResponse.json(
        {
          sucesso: false,
          error: `Benchmark disponível para: ${LOTERIAS_BENCHMARK.join(', ')}.`,
        },
        { status: 400 },
      );
    }

    const arquivo = localizarArquivo();
    if (!arquivo) {
      return NextResponse.json(
        {
          sucesso: false,
          error: 'Benchmark ainda não gerado. Rode: python -m tools.benchmark.run',
        },
        { status: 404 },
      );
    }

    const bruto = JSON.parse(fs.readFileSync(arquivo, 'utf-8')) as BenchmarkArquivo;
    const resultado = bruto.loterias?.[loteria] ?? null;
    if (!resultado) {
      return NextResponse.json(
        {
          sucesso: false,
          error: bruto.erros?.[loteria] || `Sem resultado de benchmark para ${loteria}.`,
        },
        { status: 404 },
      );
    }

    return NextResponse.json({
      sucesso: true,
      gerado_em: bruto.gerado_em,
      protocolo: bruto.protocolo,
      notas: bruto.notas ?? [],
      loteria: resultado,
      regularidade: bruto.regularidade,
      disponiveis: Object.keys(bruto.loterias ?? {}),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao ler benchmark';
    return NextResponse.json({ sucesso: false, error: message }, { status: 500 });
  }
}
