import { NextRequest, NextResponse } from 'next/server';
import { limparProgressosAntigos, obterProgresso } from '@/lib/fechamento/progresso';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Parâmetro id obrigatório.' }, { status: 400 });
  }
  limparProgressosAntigos();
  const progresso = obterProgresso(id);
  if (!progresso) {
    return NextResponse.json({ error: 'Progresso não encontrado.' }, { status: 404 });
  }
  return NextResponse.json(progresso, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}
