import { NextRequest, NextResponse } from 'next/server';
import { getFechamentoConfig, normalizarKt, temFechamento, loteriasComFechamento } from '@/lib/fechamento/config';
import { gerarHibrido } from '@/lib/fechamento/hibrido';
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
          error: `Híbrido não está disponível para "${loteria}". Loterias com fechamento: ${loteriasComFechamento().join(', ')}.`,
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
        { sucesso: false, error: 'Informe "Máx. apostas" >= 1 para o orçamento do modo híbrido.' },
        { status: 400 },
      );
    }
    const universo = Array.isArray(body.universo) && body.universo.length > 0
      ? parseNumeros(body.universo)
      : Array.from({ length: cfg.totalNumeros }, (_, i) => i + 1);
    const fixos = parseNumeros(body.fixos);
    const excluidos = parseNumeros(body.excluidos);
    const seed = parseNumero(body.seed, 7);

    const r = gerarHibrido({
      loteria,
      k,
      t,
      dezenasSorteadas: cfg.dezenasSorteadas,
      totalNumeros: cfg.totalNumeros,
      maxApostas,
      universo,
      fixos,
      excluidos,
      seed,
    });
    if (r.apostas.length === 0) {
      return NextResponse.json({ sucesso: false, error: 'Nenhuma aposta gerada no modo híbrido.' }, { status: 400 });
    }
    const custo = relatorioCusto(r.apostas, k, cfg.dezenasPorAposta, cfg.precoBase);
    const m = r.metricas;
    const cobertura = {
      coberta: m.coberturaPct >= 100,
      tSubsetsTotal: m.subconjuntosPossiveis,
      tSubsetsCobertos: m.subconjuntosUnicos,
      garantiaPercentual: m.coberturaPct,
      apostasValidas: r.apostas.length,
      apostasInvalidas: 0,
      totalApostas: r.apostas.length,
      custoEstimado: custo.custoTotal,
    };
    const aviso =
      `Híbrido: núcleo de garantia particionada com ${r.coreApostas} aposta(s) ` +
      `(P(condição) = ${r.plano.probabilidadeGarantiaPct.toFixed(4)}%) + cauda de packing com ${r.tailApostas} aposta(s). ` +
      `Cobertura total de ${m.t}-subconjuntos: ${m.subconjuntosUnicos.toLocaleString('pt-BR')}/${m.subconjuntosPossiveis.toLocaleString('pt-BR')} ` +
      `(${m.coberturaPct.toFixed(3)}%), ${m.repetidos} repetição(ões), sobreposição média ${m.sobreposicaoMedia.toFixed(2)}. ` +
      `Condição do núcleo: ${r.plano.condicao} Garantia condicional, não promessa de prêmio.`;

    return NextResponse.json({
      sucesso: true,
      estrategia: 'hibrido',
      modo: 'particao_coverings + packing',
      loteria,
      k,
      t,
      maxApostas,
      seed,
      universo,
      fixos: r.plano.fixosCount > 0 ? fixos : [],
      excluidos: excluidos.filter(n => !fixos.includes(n)),
      totalApostas: r.apostas.length,
      coreApostas: r.coreApostas,
      tailApostas: r.tailApostas,
      apostas: r.apostas,
      plano: r.plano,
      grupos: r.grupos.map(g => ({
        v: g.v,
        apostas: g.blocos.length,
        probabilidade: g.probabilidade,
        probabilidadePct: g.probabilidadePct,
        limiteInferior: g.limiteInferior,
        fonte: g.fonte,
        dezenas: g.dezenas,
      })),
      metricas: m,
      cobertura,
      custo,
      aviso,
      tempoMs: Date.now() - inicio,
    });
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : 'Erro ao gerar modo híbrido.';
    return NextResponse.json({ sucesso: false, error: mensagem }, { status: 400 });
  }
}
