import { NextRequest, NextResponse } from 'next/server';
import { fetchConcursoCaixa, fetchHistoricoCaixa, limparCacheLoteca } from '@/lib/loteca/caixa';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('refresh') === '1') limparCacheLoteca();
    const ultimos = Math.max(1, Math.min(60, Number(searchParams.get('ultimos') ?? 20) || 20));
    const ultimo = await fetchConcursoCaixa();
    const concursos = await fetchHistoricoCaixa(ultimo.concurso, ultimos, { delayMs: 50 });
    return NextResponse.json({ sucesso: true, ultimo: ultimo.concurso, concursos });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao carregar o histórico da Loteca.' },
      { status: 400 },
    );
  }
}
