'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { getDashboardData, getAnaliseGrupos } from '@/lib/api';
import type { DashboardData } from '@/types';
import type { AnaliseGruposData } from '@/lib/analise-grupos';
import type { FiltrosSnapshot } from '@/lib/analise-filtros';
import { LOTERIAS } from '@/lib/lottery-config';
import type { EstadosSelecao } from '@/lib/selecao-numeros';
import { DrawnNumbersProvider } from '@/lib/DrawnNumbersContext';
import TopBar from '@/components/TopBar';
import HeroSection from '@/components/HeroSection';
import PalpiteSection from '@/components/PalpiteSection';
import JogosDiversosSection from '@/components/JogosDiversosSection';
import PerceptronSection from '@/components/PerceptronSection';
import QmfSection from '@/components/QmfSection';
import TransicaoSection from '@/components/TransicaoSection';
import CiclosSection from '@/components/CiclosSection';
import PrevisaoSection from '@/components/PrevisaoSection';
import AtrasadosSection from '@/components/AtrasadosSection';
import TrevoSection from '@/components/TrevoSection';
import GruposSection from '@/components/GruposSection';
import ChatBot from '@/components/ChatBot';
import ReentradasSection from '@/components/ReentradasSection';
import ConcursoSelector from '@/components/ConcursoSelector';
import { ZoneNav, Zone } from '@/components/SectionZone';
import ConferidorSection from '@/components/ConferidorSection';
import SuperSeteSection from '@/components/SuperSeteSection';
import QuarantineMatrixLotofacil from '@/components/QuarantineMatrixLotofacil';
import ComparativoSection from '@/components/ComparativoSection';
import StreaksTendenciaSection from '@/components/StreaksTendenciaSection';
import AiAnalysis from '@/components/AiAnalysis';
import RankingCombinacoesSection from '@/components/RankingCombinacoesSection';
import ApostadorSection from '@/components/ApostadorSection';
import JanelaAlvoSection from '@/components/JanelaAlvoSection';
import ValidadorEstatisticoSection from '@/components/ValidadorEstatisticoSection';
import BenchmarkSection from '@/components/BenchmarkSection';
import { LOTERIAS_BENCHMARK } from '@/lib/benchmark';
import LotecaSection from '@/components/LotecaSection';

function LoadingSkeleton() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] animate-fade-in">
      <div className="relative mb-8">
        <div className="w-20 h-20 rounded-full border-4 border-[rgba(129,140,248,0.15)] border-t-[#818cf8] animate-spin" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#818cf8] to-[#a78bfa] animate-pulse" />
        </div>
      </div>
      <div className="flex gap-1.5 mb-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="w-2.5 h-2.5 rounded-full bg-accent-2 animate-pulse"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
      <p className="text-sm text-accent-2 font-medium tracking-wide animate-pulse">CARREGANDO DADOS</p>
      <div className="mt-6 flex gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="w-16 h-3 rounded-full bg-white/5 animate-shimmer"
            style={{ animationDelay: `${i * 0.2}s` }}
          />
        ))}
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense>
      <HomePage />
    </Suspense>
  );
}

function HomePage() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<DashboardData | null>(null);
  const [grupos, setGrupos] = useState<AnaliseGruposData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [janela, setJanela] = useState<number>(30);
  const [poissonJanela, setPoissonJanela] = useState<number | undefined>(undefined);
  const [loteria, setLoteria] = useState<string>('lotofacil');
  const [concurso, setConcurso] = useState<number | undefined>(undefined);
  const [concursosDisponiveis, setConcursosDisponiveis] = useState<number[]>([]);
  const [filtrosGeracao, setFiltrosGeracao] = useState<FiltrosSnapshot | null>(null);
  // Seleção (fixos/excluídos) compartilhada entre a janela alvo e a grade de geração.
  const [estadosSelecao, setEstadosSelecao] = useState<EstadosSelecao>({});

  useEffect(() => {
    const l = searchParams.get('loteria');
    if (l && LOTERIAS[l]) setLoteria(l);
  }, [searchParams]);

  const fetchData = useCallback((jan?: number, lot?: string, conc?: number, poissonJan?: number) => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    const promises: Promise<any>[] = [getDashboardData(jan, ctrl.signal, lot, conc, poissonJan)];
    if (!lot || lot === 'lotofacil') {
      promises.push(getAnaliseGrupos(ctrl.signal));
    } else {
      promises.push(Promise.resolve(null));
    }
    Promise.all(promises)
      .then(([d, g]) => {
        setData(d);
        setGrupos(g);
        setConcursosDisponiveis(d.concursos_disponiveis);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    // Loteca é loteria esportiva: não usa a tabela numérica do dashboard.
    if (loteria === 'loteca') {
      setLoading(false);
      setError(null);
      setData(null);
      setGrupos(null);
      return;
    }
    return fetchData(janela, loteria, concurso, poissonJanela);
  }, [fetchData, janela, loteria, concurso, poissonJanela]);

  const handleJanelaChange = useCallback((valor: number) => {
    setJanela(valor);
  }, []);

  const handleLoteriaChange = useCallback((id: string) => {
    const url = new URL(window.location.href);
    if (id === 'lotofacil') url.searchParams.delete('loteria');
    else url.searchParams.set('loteria', id);
    window.history.pushState({}, '', url.toString());
    setLoteria(id);
    setConcurso(undefined);
    setEstadosSelecao({});
    setConcursosDisponiveis([]);
    setFiltrosGeracao(null);
  }, []);

  return (
    <DrawnNumbersProvider numeros={data?.ultimo_sorteio?.numeros ?? []}>
      <div className="min-h-screen bg-base">
        <TopBar loteria={loteria} onLoteriaChange={handleLoteriaChange} />
        <main className="max-w-[1360px] mx-auto px-4 sm:px-5 py-4 sm:py-6">
          {loteria === 'loteca' ? (
            <>
              <LotecaSection />
              <div className="mt-6">
                <ApostadorSection loteria="loteca" />
              </div>
            </>
          ) : (
            <>
              {loading && <LoadingSkeleton />}

              {error && (
                <div className="flex flex-col items-center justify-center py-20 animate-fade-in">
                  <div className="w-14 h-14 rounded-full bg-hot/15 flex items-center justify-center mb-4">
                    <svg className="w-6 h-6 text-hot" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                  <p className="text-hot-bright text-sm mb-4">Erro ao carregar dados: {error}</p>
                  <button
                    onClick={() => fetchData(janela, loteria, concurso, poissonJanela)}
                    className="px-5 py-2 rounded-lg text-sm font-semibold text-white transition-all hover:brightness-110"
                    style={{ background: 'linear-gradient(135deg,#6366f1,#818cf8)' }}
                  >
                    Tentar novamente
                  </button>
                </div>
              )}

              {data && (
                <div className="animate-fade-in">
                  <ZoneNav />
                  <div className="flex flex-wrap items-center gap-3 mb-4">
                    <label className="text-sm text-muted">Concurso base:</label>
                    <ConcursoSelector
                      concursos={concursosDisponiveis}
                      value={concurso}
                      onChange={setConcurso}
                      totalSorteios={data.total_sorteios}
                    />
                    {concurso ? (
                      <span className="text-xs text-accent-2">
                        análise até concurso <strong>{data.concurso_analisado}</strong> (
                        {concursosDisponiveis.indexOf(concurso) + 1} sorteios)
                      </span>
                    ) : (
                      <span className="text-xs text-muted">todos os {data.total_sorteios} sorteios</span>
                    )}
                  </div>
                  <HeroSection
                    u={data.ultimo_sorteio}
                    concurso={data.ultimo_concurso}
                    total={data.total_sorteios}
                    medias={data.medias_historicas}
                    nomeJogo={data.nome_jogo || LOTERIAS[loteria]?.nome_jogo}
                    numerosPorJogo={data.numeros_por_jogo}
                    totalNumeros={data.total_numeros}
                    comparativo={data.comparativo_posicional}
                  />
                  <Zone
                    id="zona-analise"
                    label="Análise"
                    description="Estatística histórica, ciclos, transições e padrões posicionais."
                  >
                    <div className="animate-slide-up stagger-1 mb-6">
                      <JanelaAlvoSection
                        loteria={loteria}
                        concursoAtual={data.ultimo_sorteio.concurso}
                        concursoUltimo={concursosDisponiveis[concursosDisponiveis.length - 1]}
                        concursoBase={data.ultimo_sorteio.concurso}
                        numerosBase={data.ultimo_sorteio.numeros}
                        onConcursoAlvoChange={setConcurso}
                        estados={estadosSelecao}
                        setEstados={setEstadosSelecao}
                      />
                    </div>
                    {!LOTERIAS[loteria]?.is_positional && (
                      <div className="animate-slide-up stagger-1 mb-6">
                        <ValidadorEstatisticoSection loteria={loteria} concursoBase={concurso} />
                      </div>
                    )}
                    {(LOTERIAS_BENCHMARK as readonly string[]).includes(loteria) && (
                      <div className="animate-slide-up stagger-1 mb-6">
                        <BenchmarkSection loteria={loteria} />
                      </div>
                    )}
                    {data.supersete && (
                      <div className="animate-slide-up stagger-1 mt-6">
                        <SuperSeteSection data={data.supersete} />
                      </div>
                    )}
                    {loteria !== 'loteca' && (
                      <div className="mb-6">
                        <ReentradasSection
                          key={loteria}
                          loteria={loteria}
                          janela={janela}
                          concursos={concursosDisponiveis}
                          concurso={concurso}
                          onConcursoChange={setConcurso}
                          estados={estadosSelecao}
                          setEstados={setEstadosSelecao}
                        />
                      </div>
                    )}
                    {data.tendencia_comparativo && data.tendencia_comparativo.length > 0 && (
                      <div className="mb-6">
                        <ComparativoSection data={data.tendencia_comparativo} previsao={data.previsao_tendencia} />
                      </div>
                    )}
                    {data.streaks_tendencia && (
                      <div className="mb-6">
                        <StreaksTendenciaSection data={data.streaks_tendencia} />
                      </div>
                    )}
                    {data.tem_trevos && data.frequencia_trevos_total && (
                      <div className="animate-slide-up stagger-1">
                        <TrevoSection
                          trevosUltimo={data.ultimo_sorteio.trevos ?? []}
                          frequenciaTotal={data.frequencia_trevos_total}
                          frequenciaRecente={data.frequencia_trevos_recente!}
                          gaps={data.gaps_trevos!}
                          quentes={data.trevos_quentes!}
                          frios={data.trevos_frios!}
                          mornos={data.trevos_mornos!}
                          ciclos={data.ciclos_trevos!}
                          janela={data.janela_usada}
                        />
                      </div>
                    )}
                    <div className="animate-slide-up stagger-2">
                      <QmfSection
                        quentes={data.numeros_quentes}
                        mornos={data.numeros_mornos}
                        frios={data.numeros_frios}
                        janela={data.janela_usada}
                        totalSorteios={data.total_sorteios}
                        numerosPorJogo={data.numeros_por_jogo}
                        totalNumeros={data.total_numeros}
                        loteria={loteria}
                        onJanelaChange={handleJanelaChange}
                        quarentenaPosicoes={data.quarentena_posicoes}
                        estados={estadosSelecao}
                        setEstados={setEstadosSelecao}
                      />
                    </div>
                    <div className="animate-slide-up stagger-3">
                      <TransicaoSection
                        t={data.transicao_qmf}
                        janela={data.janela_usada}
                        numerosPorJogo={data.numeros_por_jogo}
                      />
                    </div>
                    <div className="animate-slide-up stagger-4">
                      <CiclosSection ciclos={data.ciclos} />
                    </div>
                    {data.quarentena_posicoes && loteria !== 'supersete' && (
                      <div className="animate-slide-up stagger-6">
                        <QuarantineMatrixLotofacil
                          quarentena={data.quarentena_posicoes}
                          numerosSorteados={data.ultimo_sorteio.numeros}
                        />
                      </div>
                    )}
                    {grupos && (
                      <div className="animate-slide-up stagger-7">
                        <GruposSection data={grupos} />
                      </div>
                    )}
                    <div className="animate-slide-up stagger-8">
                      <AiAnalysis loteria={loteria} />
                    </div>
                  </Zone>

                  <Zone
                    id="zona-geracao"
                    label="Previsão & Geração"
                    description="Previsões posicionais e geração de combinações."
                  >
                    <div className="animate-slide-up stagger-5">
                      <PrevisaoSection
                        previsao={data.previsao_posicional}
                        poissonJanela={poissonJanela}
                        onPoissonJanelaChange={setPoissonJanela}
                        sorteadoAtual={data.ultimo_sorteio.numeros}
                      />
                    </div>
                    <div className="animate-slide-up stagger-6">
                      <AtrasadosSection atrasados={data.atrasados_posicionais} />
                    </div>
                    <div className="animate-slide-up stagger-2">
                      <PalpiteSection
                        palpite={data.palpite}
                        previsao_combinada={data.previsao_combinada}
                        loteria={loteria}
                      />
                    </div>
                    {loteria !== 'loteca' && loteria !== 'supersete' && (
                      <div className="animate-slide-up stagger-2">
                        <PerceptronSection
                          loteria={loteria}
                          estados={estadosSelecao}
                          setEstados={setEstadosSelecao}
                        />
                      </div>
                    )}
                    <div className="animate-slide-up stagger-2">
                      <JogosDiversosSection
                        loteria={loteria}
                        concursoBase={concurso}
                        concursoAtual={data.ultimo_sorteio.concurso}
                        numerosSorteadosAtual={data.ultimo_sorteio.numeros}
                        previsaoPosicional={data.previsao_posicional}
                        previsaoTendencia={data.previsao_tendencia}
                        previsaoColunas={data.previsao_colunas}
                        quarentena={data.quarentena_posicoes ?? null}
                        grupos={grupos}
                        numerosQuentes={data.numeros_quentes}
                        numerosMornos={data.numeros_mornos}
                        numerosFrios={data.numeros_frios}
                        ciclos={data.ciclos}
                        transicaoQmf={data.transicao_qmf}
                        repeticao3={data.repeticao_3sorteios}
                        onFiltrosAplicados={setFiltrosGeracao}
                        janelaAnalise={data.janela_usada}
                        concursosDisponiveis={concursosDisponiveis}
                        onConcursoChange={setConcurso}
                        estados={estadosSelecao}
                        setEstados={setEstadosSelecao}
                      />
                    </div>
                    {loteria === 'lotofacil' && data.ranking_combinacoes && (
                      <div className="animate-slide-up stagger-8">
                        <RankingCombinacoesSection ranking={data.ranking_combinacoes} />
                      </div>
                    )}
                  </Zone>

                  <Zone
                    id="zona-conferencia"
                    label="Conferência"
                    description="Confira seus jogos contra os resultados e calcule retorno."
                  >
                    <div className="animate-slide-up stagger-8">
                      <ConferidorSection
                        key={loteria}
                        numerosPorJogo={data.numeros_por_jogo}
                        loteria={loteria}
                        concursos={concursosDisponiveis}
                        totalSorteios={concursosDisponiveis.length}
                        filtrosGeracao={filtrosGeracao}
                      />
                    </div>
                  </Zone>

                  <Zone
                    id="zona-automacao"
                    label="Automação"
                    description="Preenchimento automático de volantes (para antes do pagamento)."
                  >
                    <div className="animate-slide-up stagger-8">
                      <ApostadorSection loteria={loteria} />
                    </div>
                  </Zone>
                </div>
              )}
            </>
          )}
        </main>
        <ChatBot janela={janela} loteria={loteria} concurso={concurso} />
      </div>
    </DrawnNumbersProvider>
  );
}
