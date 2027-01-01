import { NextRequest, NextResponse } from 'next/server';
import { getFechamentoConfig, normalizarKt, temFechamento, loteriasComFechamento } from '@/lib/fechamento/config';
import { gerarPacking } from '@/lib/fechamento/packing';
import { relatorioCusto } from '@/lib/fechamento-combinatorio';

export const runtime = 'nodejs';
export const maxDuration = 60;

function parseNumero(valor: unknown, padrao: number): number {
  if (valor === null || valor === undefined || valor === '') return padrao;
  const n = typeof valor === 'number' ? valor : parseInt(String(valor), 10);
  return Number.isNaN(n) ? padrao : n;
}

function parseNumeros(valor: unknown): number[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .map(n => Number(n))
    .filter(n => Number.isInteger(n) && n >= 0);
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
          error: `Packing não está disponível para "${loteria}". Loterias com fechamento: ${loteriasComFechamento().join(', ')}.`,
        },
        { status: 400 },
      );
    }
    const cfg = getFechamentoConfig(loteria);
    const universo = Array.isArray(body.universo) && body.universo.length > 0
      ? parseNumeros(body.universo)
      : Array.from({ length: cfg.totalNumeros }, (_, i) => i + 1);
    const fixos = parseNumeros(body.fixos);
    const excluidos = parseNumeros(body.excluidos);
    const kSolicitado = parseNumero(body.k, cfg.kPadrao);
    const tSolicitado = parseNumero(body.t, cfg.tPadrao);
    const { k, t } = normalizarKt(cfg, kSolicitado, tSolicitado);
    const maxApostas = parseNumero(body.maxApostas, 0);
    if (!Number.isFinite(maxApostas) || maxApostas < 1) {
      return NextResponse.json(
        {
          sucesso: false,
          error: 'Informe "Máx. apostas" >= 1 para gerar o packing (o orçamento de apostas é obrigatório).',
        },
        { status: 400 },
      );
    }
    const seed = parseNumero(body.seed, 7);
    const candidatosPool = Math.max(100, Math.min(20_000, parseNumero(body.candidatosPool, 5000)));
    const amostraPorPasso = Math.max(10, Math.min(2000, parseNumero(body.amostraPorPasso, 500)));
    const limiteTempoMs = Math.max(0, Math.min(55_000, parseNumero(body.limiteTempoMs, 30_000)));

    const resultado = gerarPacking({
      universo,
      fixos,
      excluidos,
      k,
      t,
      maxApostas,
      seed,
      candidatosPool,
      amostraPorPasso,
      limiteTempoMs,
    });
    if (resultado.apostas.length === 0) {
      return NextResponse.json(
        { sucesso: false, error: 'Não foi possível gerar apostas de packing com esses parâmetros.' },
        { status: 400 },
      );
    }

    const custo = relatorioCusto(resultado.apostas, k, cfg.dezenasPorAposta, cfg.precoBase);
    const m = resultado.metricas;
    const cobertura = {
      coberta: m.coberturaPct >= 100,
      tSubsetsTotal: m.subconjuntosPossiveis,
      tSubsetsCobertos: m.subconjuntosUnicos,
      garantiaPercentual: m.coberturaPct,
      apostasValidas: resultado.apostas.length,
      apostasInvalidas: 0,
      totalApostas: resultado.apostas.length,
      custoEstimado: custo.custoTotal,
    };
    const aviso =
      `4-packing: ${m.blocos} aposta(s) cobrindo ${m.subconjuntosUnicos.toLocaleString('pt-BR')} ` +
      `${m.t}-subconjunto(s) distinto(s) de ${m.subconjuntosPossiveis.toLocaleString('pt-BR')} possíveis ` +
      `(${m.coberturaPct.toFixed(3)}%) no universo efetivo de ${m.universoEfetivo.length} dezena(s)` +
      (m.fixos.length > 0 ? ` · ${m.fixos.length} fixo(s) em todas as apostas` : '') +
      (m.excluidos.length > 0 ? ` · ${m.excluidos.length} excluído(s) fora do universo` : '') +
      (m.repetidos > 0 ? ` · ${m.repetidos} repetição(ões) de ${m.t}-subconjunto(s)` : ' · sem repetição de subconjuntos') +
      '.';

    return NextResponse.json({
      sucesso: true,
      estrategia: 'packing',
      modo: 'packing_guloso',
      loteria,
      universo,
      universoEfetivo: m.universoEfetivo,
      fixos: m.fixos,
      excluidos: m.excluidos,
      k,
      t,
      maxApostas,
      seed,
      totalApostas: resultado.apostas.length,
      apostas: resultado.apostas,
      metricas: m,
      cobertura,
      custo,
      aviso,
      tempoMs: Date.now() - inicio,
    });
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : 'Erro ao gerar packing.';
    return NextResponse.json({ sucesso: false, error: mensagem }, { status: 400 });
  }
}
