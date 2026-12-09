import { NextRequest, NextResponse } from 'next/server';
import { fetchConcursoAtual, fetchConcursoCaixa, limparCacheLoteca } from '@/lib/loteca/caixa';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('refresh') === '1') limparCacheLoteca();
    const raw = searchParams.get('concurso');
    const concurso = raw ? Number(raw) : undefined;
    if (raw && (!Number.isInteger(concurso) || (concurso as number) <= 0)) {
      return NextResponse.json({ sucesso: false, error: 'Concurso inválido.' }, { status: 400 });
    }
    // Sem parâmetro: devolve o concurso ATUAL/aberto (programação), não o
    // último sorteado — é o que o apostador precisa para fazer o volante.
    const data = concurso ? await fetchConcursoCaixa(concurso) : await fetchConcursoAtual();
    return NextResponse.json({ sucesso: true, ...data });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao consultar a Loteca na Caixa.' },
      { status: 400 },
    );
  }
}
