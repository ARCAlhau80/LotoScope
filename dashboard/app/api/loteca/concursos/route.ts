import { NextRequest, NextResponse } from 'next/server';
import { fetchProgramacao, fetchUltimoSorteado } from '@/lib/loteca/caixa';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * GET /api/loteca/concursos?ultimos=100
 * Lista os concursos para navegação: futuros (programação) primeiro, depois os
 * já sorteados (mais recente → mais antigo).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const ultimos = Math.max(1, Math.min(300, Number(searchParams.get('ultimos') ?? 100) || 100));

    const ultimo = await fetchUltimoSorteado();
    let programacao: number[] = [];
    try {
      const prog = await fetchProgramacao();
      programacao = prog.map(c => c.concurso).sort((a, b) => b - a);
    } catch {
      /* programação opcional */
    }

    const inicio = Math.max(1, ultimo.concurso - ultimos + 1);
    const sorteados: number[] = [];
    for (let c = ultimo.concurso; c >= inicio; c--) sorteados.push(c);

    const concursos = [...new Set([...programacao, ...sorteados])];

    return NextResponse.json({
      sucesso: true,
      ultimo: ultimo.concurso,
      proximo: programacao.length ? programacao[programacao.length - 1] : ultimo.concursoProximo,
      futuros: programacao,
      concursos,
    });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao listar os concursos da Loteca.' },
      { status: 400 },
    );
  }
}
