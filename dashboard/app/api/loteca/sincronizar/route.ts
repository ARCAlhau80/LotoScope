import { NextRequest, NextResponse } from 'next/server';
import { carregarHistoricoLotecaDb, contarResultadosLotecaDb, salvarConcursoLotecaDb } from '@/lib/database';
import { fetchConcursoCaixa } from '@/lib/loteca/caixa';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * POST /api/loteca/sincronizar
 * { ultimos?: number, delayMs?: number }
 *
 * Baixa os últimos N concursos da Caixa e grava/atualiza em Resultados_Loteca.
 * Depois disso o dash (odds, backtest, conferir, histórico) passa a ler do banco.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const ultimos = Math.max(1, Math.min(300, Number(body.ultimos ?? 50) || 50));
    const delayMs = Math.max(0, Math.min(2000, Number(body.delayMs ?? 100) || 100));

    // Referência: último sorteado (Caixa) ou maior concurso do banco.
    let baseConcurso = 0;
    try {
      const base = await fetchConcursoCaixa();
      baseConcurso = base.concurso;
    } catch {
      const db = await carregarHistoricoLotecaDb(1);
      baseConcurso = db.length ? db[db.length - 1].concurso : 0;
    }
    if (!baseConcurso) {
      return NextResponse.json(
        { sucesso: false, error: 'Sem referência de concurso (Caixa indisponível e banco vazio).' },
        { status: 400 },
      );
    }

    const inicio = Math.max(1, baseConcurso - ultimos + 1);
    let ok = 0;
    let falhas = 0;
    const erros: string[] = [];

    for (let c = inicio; c <= baseConcurso; c++) {
      try {
        const d = await fetchConcursoCaixa(c);
        if (d.finalizado && d.resultados.length === 14) {
          const salvou = await salvarConcursoLotecaDb(d);
          if (salvou) ok++; else falhas++;
        } else {
          falhas++;
        }
      } catch (e: any) {
        falhas++;
        if (erros.length < 5) erros.push(`${c}: ${e?.message ?? e}`);
      }
      if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
    }

    const total = await contarResultadosLotecaDb();
    return NextResponse.json({
      sucesso: true,
      janela: { inicio, fim: baseConcurso },
      ok,
      falhas,
      total,
      erros,
    });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao sincronizar o histórico.' },
      { status: 400 },
    );
  }
}
