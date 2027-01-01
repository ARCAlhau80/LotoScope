import { NextRequest, NextResponse } from 'next/server';
import { getFechamentoConfig, normalizarKt, temFechamento, loteriasComFechamento } from '@/lib/fechamento/config';
import { montarFronteira } from '@/lib/fechamento/fronteira';

export const runtime = 'nodejs';
export const maxDuration = 30;
// A fronteira depende do registro versionado e de k/t: nunca servir do cache
// de Route Handler (o GET é cacheado por padrão no Next).
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function inteiro(valor: string | null, padrao: number): number {
  if (valor === null || valor === '') return padrao;
  const n = parseInt(valor, 10);
  return Number.isFinite(n) ? n : padrao;
}

/**
 * GET /api/fechamento/fronteira?loteria=lotofacil&k=15&t=11&maxFixos=6&maxExcluidos=6
 *
 * Devolve a fronteira de designs enxutos para (k, t): para cada combinação de
 * fixos/excluídos, a menor quantidade de apostas publicada, o custo, o limite
 * inferior, o gap e a probabilidade de a condição valer.
 */
export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const loteria = sp.get('loteria') ?? 'lotofacil';
    if (!temFechamento(loteria)) {
      return NextResponse.json(
        {
          sucesso: false,
          error: `Fechamento não está disponível para "${loteria}". Loterias com fechamento: ${loteriasComFechamento().join(', ')}.`,
        },
        { status: 400 },
      );
    }
    const cfg = getFechamentoConfig(loteria);
    const { k, t } = normalizarKt(cfg, inteiro(sp.get('k'), cfg.kPadrao), inteiro(sp.get('t'), cfg.tPadrao));
    // Fixos até k−1 (Lotofácil k=15 → até 14 fixos); antes era limitado a 10
    // e a UI nem pedia além de 6, escondendo os designs com muitos fixos.
    const maxFixos = Math.max(0, Math.min(Math.max(0, k - 1), inteiro(sp.get('maxFixos'), 6)));
    // Até 45 exclusões: acima disso o universo fica menor que o sorteio.
    const maxExcluidos = Math.max(0, Math.min(45, inteiro(sp.get('maxExcluidos'), 6)));
    // 'condicional' default true: a fronteira descreve "acertando os fixos".
    const condicional = sp.get('condicional') !== 'false' && sp.get('condicional') !== '0';
    const trevosAlvoRaw = sp.get('trevosAlvo');
    const trevosAlvo = trevosAlvoRaw !== null && trevosAlvoRaw !== ''
      ? Math.max(0, Math.min(
          cfg.trevosAlvoMax ?? cfg.trevosPorAposta ?? 0,
          inteiro(trevosAlvoRaw, cfg.trevosAlvoPadrao ?? 0),
        ))
      : undefined;
    const resultado = montarFronteira(loteria, k, t, maxFixos, maxExcluidos, condicional, trevosAlvo);
    return NextResponse.json({ sucesso: true, ...resultado });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Erro ao montar a fronteira' },
      { status: 400 },
    );
  }
}
