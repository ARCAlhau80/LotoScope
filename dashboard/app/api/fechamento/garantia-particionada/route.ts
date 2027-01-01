import { NextRequest, NextResponse } from 'next/server';
import { getFechamentoConfig, normalizarKt, temFechamento, loteriasComFechamento } from '@/lib/fechamento/config';
import { gerarGarantiaParticionada } from '@/lib/fechamento/garantia-particionada';
import { relatorioCusto, nCombinacoes } from '@/lib/fechamento-combinatorio';

export const runtime = 'nodejs';
export const maxDuration = 60;

function parseNumero(valor: unknown, padrao: number): number {
  if (valor === null || valor === undefined || valor === '') return padrao;
  const n = typeof valor === 'number' ? valor : parseInt(String(valor), 10);
  return Number.isNaN(n) ? padrao : n;
}

function parseNumeros(valor: unknown): number[] {
  if (!Array.isArray(valor)) return [];
  return valor.map(n => Number(n)).filter(n => Number.isInteger(n) && n > 0);
}

export async function POST(request: NextRequest) {
  const inicio = Date.now();
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const loteria = typeof body.loteria === 'string' && body.loteria ? body.loteria : 'lotofacil';
    if (!temFechamento(loteria)) {
      return NextResponse.json(
        {
          sucesso: false,
          error: `Garantia particionada não está disponível para "${loteria}". Loterias com fechamento: ${loteriasComFechamento().join(', ')}.`,
        },
        { status: 400 },
      );
    }
    const cfg = getFechamentoConfig(loteria);
    const kSolicitado = parseNumero(body.k, cfg.kPadrao);
    const tSolicitado = parseNumero(body.t, cfg.tPadrao);
    const { k, t } = normalizarKt(cfg, kSolicitado, tSolicitado);
    const maxApostas = parseNumero(body.maxApostas, 0);
    if (!Number.isFinite(maxApostas) || maxApostas < 1) {
      return NextResponse.json(
        { sucesso: false, error: 'Informe "Máx. apostas" >= 1 para o orçamento da garantia particionada.' },
        { status: 400 },
      );
    }
    const universo = Array.isArray(body.universo) && body.universo.length > 0
      ? parseNumeros(body.universo)
      : Array.from({ length: cfg.totalNumeros }, (_, i) => i + 1);
    const fixos = parseNumeros(body.fixos);
    const excluidos = parseNumeros(body.excluidos);

    const resultado = gerarGarantiaParticionada({
      loteria,
      k,
      t,
      dezenasSorteadas: cfg.dezenasSorteadas,
      totalNumeros: cfg.totalNumeros,
      maxApostas,
      universo,
      fixos,
      excluidos,
    });
    const { plano, grupos, apostas } = resultado;
    if (apostas.length === 0) {
      return NextResponse.json(
        { sucesso: false, error: 'Nenhuma aposta gerada para a garantia particionada.' },
        { status: 400 },
      );
    }
    const custo = relatorioCusto(apostas, k, cfg.dezenasPorAposta, cfg.precoBase);
    const subconjuntosPorGrupo = grupos.map(g => nCombinacoes(g.v, t));
    const subconjuntosTotal = subconjuntosPorGrupo.reduce((s, n) => s + n, 0);
    const cobertura = {
      coberta: false,
      tSubsetsTotal: subconjuntosTotal,
      tSubsetsCobertos: subconjuntosTotal,
      garantiaPercentual: 100,
      apostasValidas: apostas.length,
      apostasInvalidas: 0,
      totalApostas: apostas.length,
      custoEstimado: custo.custoTotal,
    };
    const condicaoTxt = plano.condicao;
    const aviso =
      `Garantia particionada: ${grupos.map(g => `C(${g.v},${plano.kEfetivo},${plano.tEfetivo})=${g.blocos.length}`).join(' + ')} = ` +
      `${apostas.length} aposta(s) em ${plano.totalDezenas} dezena(s)` +
      (plano.fixosCount > 0 ? ` (${plano.fixosCount} fixo(s) em todas)` : '') + '. ' +
      `P(condição de garantia) = ${plano.probabilidadeGarantiaPct.toFixed(4)}% ` +
      (plano.aditiva ? '(eventos disjuntos)' : '(união exata por convolução)') + '. ' +
      `Sobra do orçamento: ${plano.sobraApostas} aposta(s). ` +
      `Condição: ${plano.condicao} ` +
      `Garantia CONDICIONAL: não é promessa de prêmio.`;

    return NextResponse.json({
      sucesso: true,
      estrategia: 'garantia_particionada',
      modo: 'particao_coverings',
      loteria,
      k,
      t,
      maxApostas,
      universo,
      fixos,
      excluidos,
      totalApostas: apostas.length,
      apostas,
      grupos: grupos.map((g, i) => ({
        v: g.v,
        apostas: g.blocos.length,
        probabilidade: g.probabilidade,
        probabilidadePct: g.probabilidadePct,
        limiteInferior: g.limiteInferior,
        fonte: g.fonte,
        dezenas: g.dezenas,
        tSubsets: subconjuntosPorGrupo[i],
      })),
      plano: {
        ...plano,
        condicao: condicaoTxt,
      },
      metricas: {
        ...plano,
        condicao: condicaoTxt,
        probabilidadeNenhumGrupoPct: (1 - plano.probabilidadeGarantia) * 100,
        subconjuntosPorGrupo,
        subconjuntosTotal,
      },
      cobertura,
      custo,
      aviso,
      tempoMs: Date.now() - inicio,
    });
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : 'Erro ao gerar garantia particionada.';
    return NextResponse.json({ sucesso: false, error: mensagem }, { status: 400 });
  }
}
