import { NextResponse } from 'next/server';
import { analisarCombinacoes } from '@/lib/analise-combinacoes';
import { carregarResultadosPorConfig } from '@/lib/database';
import { getLotteryConfig } from '@/lib/lottery-config';
import { getReentradasReport, getRepetidosReport, getPersistenciaReport } from '@/lib/analise-reentradas';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const loteria = searchParams.get('loteria') || undefined;
    const tipo = searchParams.get('tipo') || 'reentradas';

    if (tipo === 'combinacoes') {
      const janelaRaw = Number(searchParams.get('janela') ?? 30);
      const janela = Number.isFinite(janelaRaw) ? Math.max(2, Math.min(500, Math.floor(janelaRaw))) : 30;
      const alvoRaw = Number(searchParams.get('alvo') ?? '');
      const alvo = Number.isInteger(alvoRaw) && alvoRaw > 0 ? alvoRaw : undefined;
      const usarJanela = searchParams.get('geral') !== '1';
      const cfg = getLotteryConfig(loteria || 'lotofacil');
      const resultados = await carregarResultadosPorConfig(cfg);
      const data = analisarCombinacoes(resultados, cfg.total_numeros, janela, 20, alvo, usarJanela);
      return NextResponse.json(data);
    }

    if (tipo === 'repetidos') {
      const data = await getRepetidosReport(loteria);
      return NextResponse.json(data);
    }
    if (tipo === 'persistencia') {
      const data = await getPersistenciaReport(loteria);
      return NextResponse.json(data);
    }

    const data = await getReentradasReport(loteria);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
