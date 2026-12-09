import { NextRequest, NextResponse } from 'next/server';
import { gerarSistema } from '@/lib/loteca/sistema';
import { JOGOS_LOTECA } from '@/lib/loteca/tipos';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as any;
    if (!Array.isArray(body.palpites) || body.palpites.length !== JOGOS_LOTECA) {
      return NextResponse.json(
        { sucesso: false, error: `Informe ${JOGOS_LOTECA} conjuntos de prognósticos (1/X/2) por jogo.` },
        { status: 400 },
      );
    }
    const resultado = gerarSistema({
      palpites: body.palpites,
      garantia: Math.trunc(Number(body.garantia ?? 13)),
      seed: Number.isFinite(Number(body.seed)) ? Number(body.seed) : 7,
      maxApostas: Number(body.maxApostas ?? 0) || 0,
      limiteTempoMs: Number(body.limiteTempoMs ?? 15_000) || 15_000,
      limiteEspaco: Number(body.limiteEspaco ?? 400_000) || 400_000,
    });
    return NextResponse.json({ sucesso: true, ...resultado });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao gerar o sistema da Loteca.' },
      { status: 400 },
    );
  }
}
