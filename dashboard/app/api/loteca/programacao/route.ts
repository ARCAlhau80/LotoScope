import { NextRequest, NextResponse } from 'next/server';
import { fetchProgramacao, limparCacheLoteca } from '@/lib/loteca/caixa';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * GET /api/loteca/programacao?refresh=1
 * Próximos concursos da Loteca (fixtures, sem resultado).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('refresh') === '1') limparCacheLoteca();
    const concursos = await fetchProgramacao();
    return NextResponse.json({ sucesso: true, concursos });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao consultar a programação da Loteca.' },
      { status: 400 },
    );
  }
}
