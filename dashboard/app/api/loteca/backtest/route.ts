import { NextRequest, NextResponse } from 'next/server';
import { backtestSistema } from '@/lib/loteca/backtest';
import { fetchConcursoCaixa, fetchHistoricoCaixa } from '@/lib/loteca/caixa';
import type { Prognostico } from '@/lib/loteca/tipos';
import { JOGOS_LOTECA } from '@/lib/loteca/tipos';

export const runtime = 'nodejs';
export const maxDuration = 180;

function parseApostas(valor: unknown): Prognostico[][] {
  if (!Array.isArray(valor)) return [];
  return valor
    .filter(a => Array.isArray(a) && a.length === JOGOS_LOTECA)
    .map(a => a.map((v: unknown) => String(v).trim().toUpperCase()) as Prognostico[])
    .filter(a => a.every(p => p === '1' || p === 'X' || p === '2'));
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as any;
    const apostas = parseApostas(body.apostas);
    if (!apostas.length) {
      return NextResponse.json({ sucesso: false, error: 'Informe as apostas a simular.' }, { status: 400 });
    }
    const ultimos = Math.max(1, Math.min(60, Number(body.ultimos ?? 20) || 20));
    const ultimo = await fetchConcursoCaixa();
    const concursos = await fetchHistoricoCaixa(ultimo.concurso, ultimos, { delayMs: 50 });
    const resultado = backtestSistema(apostas, concursos);
    return NextResponse.json({ sucesso: true, ...resultado });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha no backtest da Loteca.' },
      { status: 400 },
    );
  }
}
