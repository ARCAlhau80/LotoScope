import { NextRequest, NextResponse } from 'next/server';
import { fetchConcursoAtual, fetchConcursoCaixa, limparCacheLoteca } from '@/lib/loteca/caixa';
import { enriquecerComPlacarESPN, limparCachePlacarESPN } from '@/lib/loteca/espn-placar';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('refresh') === '1') {
      limparCacheLoteca();
      limparCachePlacarESPN();
    }
    const raw = searchParams.get('concurso');
    const concurso = raw ? Number(raw) : undefined;
    if (raw && (!Number.isInteger(concurso) || (concurso as number) <= 0)) {
      return NextResponse.json({ sucesso: false, error: 'Concurso inválido.' }, { status: 400 });
    }
    // Sem parâmetro: devolve o concurso ATUAL/aberto (programação), não o
    // último sorteado — é o que o apostador precisa para fazer o volante.
    const base = concurso ? await fetchConcursoCaixa(concurso) : await fetchConcursoAtual();
    // Durante a execução, completa com o placar parcial da ESPN. O resultado
    // oficial (Caixa) continua sendo a fonte de verdade.
    const data = await enriquecerComPlacarESPN(base).catch(() => base);
    return NextResponse.json({ sucesso: true, ...data });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao consultar a Loteca na Caixa.' },
      { status: 400 },
    );
  }
}
