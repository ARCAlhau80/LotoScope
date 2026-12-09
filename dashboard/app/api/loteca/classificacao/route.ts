import { NextRequest, NextResponse } from 'next/server';
import { carregarClassificacaoLotecaDb } from '@/lib/database';
import { fetchClassificacaoESPN, temporadaPadrao } from '@/lib/loteca/classificacao';

export const runtime = 'nodejs';
export const maxDuration = 90;

function ligasDoEnv(): string[] | undefined {
  const raw = process.env.LOTECA_CLASSIFICACAO_LIGAS;
  if (!raw) return undefined;
  const ligas = raw.split(',').map(s => s.trim()).filter(Boolean);
  return ligas.length ? ligas : undefined;
}

/**
 * GET /api/loteca/classificacao?temporada=2026&refresh=1
 *
 * Lê a tabela Classificacao_Loteca (SQL Server) e, se estiver vazia/ausente,
 * cai na fonte pública ESPN. Retorna uma linha por time.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const temporada = searchParams.get('temporada')
      || process.env.LOTECA_CLASSIFICACAO_TEMPORADA
      || temporadaPadrao();
    const refresh = searchParams.get('refresh') === '1';
    const ligasParam = searchParams.get('ligas');
    const ligas = ligasParam
      ? ligasParam.split(',').map(s => s.trim()).filter(Boolean)
      : ligasDoEnv();

    let times = refresh ? [] : await carregarClassificacaoLotecaDb(temporada);
    let fonte: 'db' | 'espn' = 'db';
    if (!times.length) {
      times = await fetchClassificacaoESPN({ temporada, ligas, refresh });
      fonte = 'espn';
    }

    return NextResponse.json({
      sucesso: true,
      fonte,
      temporada,
      total: times.length,
      times,
    });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao carregar a classificação.' },
      { status: 400 },
    );
  }
}
