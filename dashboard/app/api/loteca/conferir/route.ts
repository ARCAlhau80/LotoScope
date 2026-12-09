import { NextRequest, NextResponse } from 'next/server';
import { carregarResultadoLotecaDb } from '@/lib/database';
import { fetchConcursoCaixa } from '@/lib/loteca/caixa';
import { acertosAposta, acertosVolante, normalizarRestricao } from '@/lib/loteca/regras';
import type { Prognostico, RestricaoJogo } from '@/lib/loteca/tipos';
import { JOGOS_LOTECA } from '@/lib/loteca/tipos';

export const runtime = 'nodejs';
export const maxDuration = 60;

function parseResultado(v: unknown): Prognostico[] | null {
  if (typeof v === 'string') {
    const s = v.trim().toUpperCase();
    if (s.length === JOGOS_LOTECA && /^[1X2]+$/.test(s)) return s.split('') as Prognostico[];
  }
  if (Array.isArray(v) && v.length === JOGOS_LOTECA) {
    const arr = v.map(x => String(x).trim().toUpperCase());
    if (arr.every(x => x === '1' || x === 'X' || x === '2')) return arr as Prognostico[];
  }
  return null;
}

function ehPrognostico(x: string): x is Prognostico {
  return x === '1' || x === 'X' || x === '2';
}

function parseApostas(v: unknown): Prognostico[][] {
  if (!Array.isArray(v)) return [];
  const saida: Prognostico[][] = [];
  for (const a of v) {
    let arr: string[] = [];
    if (typeof a === 'string') arr = a.toUpperCase().split('');
    else if (Array.isArray(a)) arr = a.map(x => String(x).trim().toUpperCase());
    if (arr.length === JOGOS_LOTECA && arr.every(ehPrognostico)) saida.push(arr as Prognostico[]);
  }
  return saida;
}

function parseVolantes(v: unknown): RestricaoJogo[][] {
  if (!Array.isArray(v)) return [];
  const saida: RestricaoJogo[][] = [];
  for (const item of v) {
    const palpites = Array.isArray(item) ? item : (item && Array.isArray((item as any).palpites) ? (item as any).palpites : null);
    if (!palpites) continue;
    const normalizado = palpites.map(normalizarRestricao);
    if (normalizado.length === JOGOS_LOTECA) saida.push(normalizado);
  }
  return saida;
}

/**
 * POST /api/loteca/conferir
 * {
 *   concurso?: number,            // busca o resultado oficial na Caixa
 *   resultado?: string | string[],// ou informe o resultado 1/X/2 (14 posições)
 *   apostas?: (string|string[])[],// apostas simples (14 prognósticos)
 *   volantes?: ({palpites}|string[])[]
 * }
 *
 * A conferência é POR POSIÇÃO (jogo 1..14), independente dos times. Serve para
 * validar qualquer sistema contra qualquer concurso.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as any;

    let resultado = parseResultado(body.resultado);
    let concurso = Number(body.concurso ?? 0);
    let data: string | null = null;

    if (!resultado) {
      if (!Number.isInteger(concurso) || concurso <= 0) {
        return NextResponse.json(
          { sucesso: false, error: 'Informe o concurso ou um resultado 1/X/2 de 14 posições.' },
          { status: 400 },
        );
      }
      let achou = false;
      try {
        const c = await fetchConcursoCaixa(concurso);
        if (c.finalizado && c.resultados.length === JOGOS_LOTECA) {
          resultado = c.resultados;
          concurso = c.concurso;
          data = c.data;
          achou = true;
        }
      } catch {
        /* API da Caixa indisponível: tenta o banco */
      }

      if (!achou) {
        const db = await carregarResultadoLotecaDb(concurso);
        if (db) {
          resultado = db.resultados;
          concurso = db.concurso;
          data = db.data;
          achou = true;
        }
      }

      if (!achou) {
        return NextResponse.json(
          {
            sucesso: false,
            error:
              `Sem resultado para o concurso ${concurso} (Caixa indisponível e sem registro no banco). ` +
              'Informe o resultado manualmente (14 posições 1/X/2).',
          },
          { status: 400 },
        );
      }
    }

    const apostas = parseApostas(body.apostas);
    const volantes = parseVolantes(body.volantes);
    if (!apostas.length && !volantes.length) {
      return NextResponse.json(
        { sucesso: false, error: 'Informe ao menos uma aposta ou um volante para conferir.' },
        { status: 400 },
      );
    }

    const apostasAvaliadas = apostas.map((a, i) => ({
      indice: i + 1,
      palpites: a,
      acertos: acertosAposta(a, resultado as Prognostico[]),
    }));
    const volantesAvaliados = volantes.map((v, i) => ({
      indice: i + 1,
      palpites: v,
      acertos: acertosVolante(v, resultado as Prognostico[]),
    }));

    const todos = [...apostasAvaliadas.map(x => x.acertos), ...volantesAvaliados.map(x => x.acertos)];
    const melhorAcerto = todos.length ? Math.max(...todos) : 0;
    const distribuicao = Array.from({ length: JOGOS_LOTECA + 1 }, (_, h) => ({
      acertos: h,
      ocorrencias: todos.filter(x => x === h).length,
    })).filter(x => x.ocorrencias > 0);
    const faixas = [
      { acertos: 14, quantidade: todos.filter(x => x >= 14).length },
      { acertos: 13, quantidade: todos.filter(x => x >= 13).length },
    ];

    return NextResponse.json({
      sucesso: true,
      concurso: concurso || null,
      data,
      resultado,
      apostas: apostasAvaliadas,
      volantes: volantesAvaliados,
      melhorAcerto,
      distribuicao,
      faixas,
      totalApostas: apostas.length,
      totalVolantes: volantes.length,
    });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao conferir a aposta.' },
      { status: 400 },
    );
  }
}
