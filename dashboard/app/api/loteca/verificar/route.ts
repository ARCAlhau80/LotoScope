import { NextRequest, NextResponse } from 'next/server';
import { prepararPalpites } from '@/lib/loteca/sistema';
import type { Prognostico } from '@/lib/loteca/tipos';
import { JOGOS_LOTECA } from '@/lib/loteca/tipos';
import { verificarSistema } from '@/lib/loteca/verificar';

export const runtime = 'nodejs';
export const maxDuration = 120;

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
    const palpites = prepararPalpites(
      body.palpites ?? Array.from({ length: JOGOS_LOTECA }, () => ['1', 'X', '2']),
    );
    const garantia = Math.trunc(Number(body.garantia ?? 13));
    const apostas = parseApostas(body.apostas);
    if (!apostas.length) {
      return NextResponse.json({ sucesso: false, error: 'Informe ao menos uma aposta para verificar.' }, { status: 400 });
    }
    const resultado = verificarSistema(apostas, garantia, palpites);
    return NextResponse.json({ sucesso: true, ...resultado });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao verificar o sistema.' },
      { status: 400 },
    );
  }
}
