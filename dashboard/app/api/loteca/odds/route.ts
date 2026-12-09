import { NextRequest, NextResponse } from 'next/server';
import { carregarClassificacaoLotecaDb } from '@/lib/database';
import { fetchConcursoCaixa, fetchHistoricoRecente, fetchUltimoSorteado, limparCacheLoteca } from '@/lib/loteca/caixa';
import { fetchClassificacaoESPN, forcasDoConfronto, temporadaPadrao } from '@/lib/loteca/classificacao';
import { oddsModeloParaJogos } from '@/lib/loteca/odds';
import { obterOddsMercado } from '@/lib/loteca/odds-mercado';
import type { ClassificacaoTime, JogoLoteca } from '@/lib/loteca/tipos';

function ligasDoEnv(): string[] | undefined {
  const raw = process.env.LOTECA_CLASSIFICACAO_LIGAS;
  if (!raw) return undefined;
  const ligas = raw.split(',').map(s => s.trim()).filter(Boolean);
  return ligas.length ? ligas : undefined;
}

export const runtime = 'nodejs';
export const maxDuration = 180;

/**
 * GET /api/loteca/odds?concurso=NNN&fonte=auto|modelo|mercado
 *
 * fonte=auto (default): tenta mercado (se LOTECA_ODDS_API_KEY existir) e cai
 * no modelo estatístico. fonte=modelo: só o modelo. fonte=mercado: só mercado.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('refresh') === '1') limparCacheLoteca();
    const raw = searchParams.get('concurso');
    const concurso = raw ? Number(raw) : undefined;
    const fonte = (searchParams.get('fonte') || 'auto').toLowerCase();
    const apiKeyConfigurada = Boolean(process.env.LOTECA_ODDS_API_KEY);

    const dados = await fetchConcursoCaixa(concurso);
    const jogos = dados.jogos;

    if (fonte !== 'modelo' && apiKeyConfigurada) {
      try {
        const mercado = await obterOddsMercado(jogos);
        if (mercado) {
          return NextResponse.json({
            sucesso: true,
            disponivel: true,
            fonte: 'mercado',
            concurso: dados.concurso,
            apiKeyConfigurada,
            jogos: mercado,
          });
        }
      } catch (e: any) {
        if (fonte === 'mercado') {
          return NextResponse.json({
            sucesso: true,
            disponivel: false,
            fonte: 'mercado',
            concurso: dados.concurso,
            apiKeyConfigurada,
            motivo: e?.message || 'Falha ao consultar as odds de mercado.',
            jogos: {},
          });
        }
        // auto: cai no modelo
      }
    }

    if (fonte === 'mercado') {
      return NextResponse.json({
        sucesso: true,
        disponivel: false,
        fonte: 'mercado',
        concurso: dados.concurso,
        apiKeyConfigurada,
        motivo: apiKeyConfigurada
          ? 'Nenhum jogo deste concurso foi encontrado nas casas de aposta.'
          : 'Configure LOTECA_ODDS_API_KEY para usar odds de mercado.',
        jogos: {},
      });
    }

    // ── Classificação formal no modelo ──────────────────────────────────
    // auto: usa para o concurso atual/próximo (sem lookahead em concursos
    // passados); on: força; off: desliga.
    const usarParam = (searchParams.get('usarClassificacao') || 'auto').toLowerCase();
    let usarClassificacao = false;
    if (usarParam === 'on') {
      usarClassificacao = true;
    } else if (usarParam !== 'off') {
      try {
        const ultimo = await fetchUltimoSorteado();
        usarClassificacao = !dados.finalizado || dados.concurso >= ultimo.concurso;
      } catch {
        usarClassificacao = !dados.finalizado;
      }
    }

    let classificacaoFonte: 'db' | 'espn' | null = null;
    let timesClassificacao: ClassificacaoTime[] = [];
    if (usarClassificacao) {
      const temporada = temporadaPadrao(dados.data);
      timesClassificacao = await carregarClassificacaoLotecaDb(temporada);
      if (timesClassificacao.length) {
        classificacaoFonte = 'db';
      } else {
        timesClassificacao = await fetchClassificacaoESPN({ temporada, ligas: ligasDoEnv() });
        if (timesClassificacao.length) classificacaoFonte = 'espn';
      }
    }

    const forcas = usarClassificacao && timesClassificacao.length
      ? (jogo: JogoLoteca) => forcasDoConfronto(jogo, timesClassificacao)
      : undefined;

    const historico = await fetchHistoricoRecente(50);
    const modelo = oddsModeloParaJogos(historico, jogos, dados.data, {
      forcas,
      pesoClassificacao: Number(process.env.LOTECA_PESO_CLASSIFICACAO ?? 0.4) || 0.4,
    });
    return NextResponse.json({
      sucesso: true,
      disponivel: true,
      fonte: 'modelo',
      concurso: dados.concurso,
      apiKeyConfigurada,
      usouClassificacao: Boolean(forcas),
      classificacaoFonte,
      jogos: modelo,
    });
  } catch (error: any) {
    return NextResponse.json(
      { sucesso: false, error: error?.message || 'Falha ao calcular as odds da Loteca.' },
      { status: 400 },
    );
  }
}
