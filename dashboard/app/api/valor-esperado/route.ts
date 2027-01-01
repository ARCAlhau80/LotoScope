import { NextResponse } from 'next/server';
import { getLotteryConfig, PRECO_BASE } from '@/lib/lottery-config';
import { calcularValorEsperado, extrairMetaCaixa } from '@/lib/valor-esperado';

export const dynamic = 'force-dynamic';

const CAIXA_PATH: Record<string, string> = {
  lotofacil: 'lotofacil',
  megasena: 'megasena',
  diadesorte: 'diadesorte',
  quina: 'quina',
  lotomania: 'lotomania',
  duplasena: 'duplasena',
  timemania: 'timemania',
  maismilionaria: 'maismilionaria',
};

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const loteria = (sp.get('loteria') || 'megasena').toLowerCase();
  if (!CAIXA_PATH[loteria]) {
    return NextResponse.json({
      sucesso: true,
      disponivel: false,
      loteria,
      alerta: 'Valor esperado não mapeado para esta modalidade (API da Caixa sem endpoint compatível).',
    });
  }
  const cfg = getLotteryConfig(loteria);
  const custo = Number(sp.get('custo')) || 0;
  const custoAposta = custo > 0 ? custo : (PRECO_BASE[loteria] ?? 3);
  const premioOverride = Number(sp.get('premio'));

  let meta = {
    premioEstimadoProximo: null as number | null,
    acumuladoProximo: null as number | null,
    concursoAtual: null as number | null,
    dataProximo: null as string | null,
  };
  let fonte = 'override';
  if (!(Number.isFinite(premioOverride) && premioOverride > 0)) {
    fonte = 'caixa';
    try {
      const url = `https://servicebus2.caixa.gov.br/portaldeloterias/api/${CAIXA_PATH[loteria]}`;
      const resp = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'Mozilla/5.0 (LotoScope)' },
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as Record<string, unknown>;
      meta = extrairMetaCaixa(json);
    } catch (err) {
      return NextResponse.json({
        sucesso: true,
        disponivel: false,
        loteria,
        fonte,
        motivo: err instanceof Error ? err.message : 'API da Caixa indisponível',
        alerta:
          'Não foi possível consultar o prêmio estimado do próximo concurso agora. ' +
          'Sem dado real da Caixa não estimamos valor esperado (nada é fabricado).',
      });
    }
  }

  const premio = Number.isFinite(premioOverride) && premioOverride > 0
    ? premioOverride
    : (meta.premioEstimadoProximo ?? meta.acumuladoProximo ?? 0);
  if (!(premio > 0)) {
    return NextResponse.json({
      sucesso: true,
      disponivel: false,
      loteria,
      fonte,
      motivo: 'A Caixa não informou prêmio estimado/acumulado para o próximo concurso.',
      alerta: 'Sem prêmio real informado, não estimamos valor esperado.',
    });
  }

  const resultado = calcularValorEsperado({
    totalNumeros: cfg.total_numeros,
    numerosPorJogo: cfg.numeros_por_jogo,
    valorPremioEstimado: premio,
    custoAposta,
  });

  return NextResponse.json({
    sucesso: true,
    disponivel: true,
    loteria,
    nome: cfg.nome_jogo,
    fonte,
    meta,
    ...resultado,
  });
}
