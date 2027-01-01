import { NextResponse } from 'next/server';
import { analisarCombinacoes } from '@/lib/analise-combinacoes';
import { carregarResultadosPorConfig } from '@/lib/database';
import { getLotteryConfig } from '@/lib/lottery-config';
import { getReentradasReport, getRepetidosReport, getPersistenciaReport } from '@/lib/analise-reentradas';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const loteria = searchParams.get('loteria') || undefined;
    const tipo = searchParams.get('tipo') || 'reentradas';

    if (tipo === 'combinacoes') {
      const janelaRaw = Number(searchParams.get('janela') ?? 30);
      // 0 = janela total (todos os concursos anteriores ao alvo), sem teto.
      // Valores positivos não têm mais o limite de 500.
      const janela = Number.isFinite(janelaRaw)
        ? (janelaRaw <= 0 ? 0 : Math.max(2, Math.floor(janelaRaw)))
        : 30;
      const alvoRaw = Number(searchParams.get('alvo') ?? '');
      const alvo = Number.isInteger(alvoRaw) && alvoRaw > 0 ? alvoRaw : undefined;
      const usarJanela = searchParams.get('geral') !== '1';
      const cfg = getLotteryConfig(loteria || 'lotofacil');
      const resultados = await carregarResultadosPorConfig(cfg);
      // Sem alvo explícito, o alvo é o PRÓXIMO concurso (último sorteado + 1):
      // a janela são os concursos anteriores a ele, incluindo o último sorteio.
      const alvoEfetivo = alvo ?? (
        usarJanela && resultados.length > 0
          ? resultados[resultados.length - 1].concurso + 1
          : undefined
      );
      const data = analisarCombinacoes(resultados, cfg.total_numeros, janela, 20, alvoEfetivo, usarJanela);
      return NextResponse.json(data);
    }

    if (tipo === 'repetidos') {
      const data = await getRepetidosReport(loteria);
      return NextResponse.json(data);
    }
    if (tipo === 'persistencia') {
      const data = await getPersistenciaReport(loteria);
      return NextResponse.json(data);
    }

    const data = await getReentradasReport(loteria);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
