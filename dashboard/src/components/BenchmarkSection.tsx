'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  formatarP,
  formatarPct,
  LOTERIAS_BENCHMARK,
  melhorPorZ,
  seloSignificancia,
  type BenchmarkLoteria,
  type BenchmarkRegularidade,
  type BenchmarkResposta,
} from '@/lib/benchmark';
import ValorEsperadoCard from './ValorEsperadoCard';

function formatarAcertos(valor: number): string {
  return valor.toFixed(3).replace('.', ',');
}

function formatarZ(z: number): string {
  return `${z >= 0 ? '+' : ''}${z.toFixed(2).replace('.', ',')}`;
}

function corZ(z: number): string {
  if (z >= 2) return 'text-emerald-bright';
  if (z <= -2) return 'text-hot-bright';
  return 'text-fg';
}

function TabelaAlgoritmos({ loteria }: { loteria: BenchmarkLoteria }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="text-muted border-b border-white/10">
            <th scope="col" className="text-right py-2 px-2 font-medium">#</th>
            <th scope="col" className="text-left py-2 px-2 font-medium">Método</th>
            <th scope="col" className="text-left py-2 px-2 font-medium hidden md:table-cell">Família</th>
            <th scope="col" className="text-right py-2 px-2 font-medium">Acertos</th>
            <th scope="col" className="text-right py-2 px-2 font-medium">Acaso</th>
            <th scope="col" className="text-right py-2 px-2 font-medium">z</th>
            <th scope="col" className="text-right py-2 px-2 font-medium">p Holm</th>
            <th scope="col" className="text-right py-2 px-2 font-medium hidden sm:table-cell">1ª metade</th>
            <th scope="col" className="text-right py-2 px-2 font-medium hidden sm:table-cell">2ª metade</th>
            <th scope="col" className="text-left py-2 px-2 font-medium">Selo</th>
          </tr>
        </thead>
        <tbody>
          {loteria.algoritmos.map((alg, idx) => (
            <tr key={alg.id} className="border-b border-white/5 hover:bg-white/[0.03] align-top">
              <td className="py-2 px-2 text-right text-muted">{idx + 1}</td>
              <td className="py-2 px-2">
                <div className="font-semibold text-fg">{alg.nome}</div>
                <div className="text-[11px] text-muted leading-snug">{alg.descricao}</div>
                {alg.observacao && (
                  <div className="text-[10px] text-amber-200/80 leading-snug mt-0.5">{alg.observacao}</div>
                )}
                {alg.usa_ordem_saida && (
                  <div className="text-[10px] mt-0.5 text-muted">
                    ordem de saída: {alg.ordem_saida_disponivel ? 'disponível' : 'indisponível (usou frequência)'}
                  </div>
                )}
              </td>
              <td className="py-2 px-2 text-muted hidden md:table-cell">{alg.familia}</td>
              <td className="py-2 px-2 text-right font-semibold text-fg whitespace-nowrap">{formatarAcertos(alg.acertos)}</td>
              <td className="py-2 px-2 text-right text-muted whitespace-nowrap">{formatarAcertos(alg.acaso)}</td>
              <td className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${corZ(alg.z)}`}>{formatarZ(alg.z)}</td>
              <td className="py-2 px-2 text-right text-muted whitespace-nowrap">{formatarP(alg.p_holm)}</td>
              <td className="py-2 px-2 text-right text-muted whitespace-nowrap hidden sm:table-cell">{formatarAcertos(alg.metade1.acertos)}</td>
              <td className="py-2 px-2 text-right text-muted whitespace-nowrap hidden sm:table-cell">{formatarAcertos(alg.metade2.acertos)}</td>
              <td className="py-2 px-2 whitespace-nowrap">
                <span className={alg.p_holm < 0.05 && alg.z > 0 ? 'text-emerald-bright font-semibold' : 'text-muted'}>
                  {seloSignificancia(alg)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TabelaRegularidade({ regularidade }: { regularidade: BenchmarkRegularidade }) {
  if (!regularidade.ranking?.length) return null;
  return (
    <div className="mt-6">
      <h4 className="text-sm font-semibold text-ink mb-2">
        Regularidade nas três modalidades
        <span className="ml-2 text-[10px] text-muted font-normal">z somado ÷ √3 · p simulado {formatarP(regularidade.p_melhor_simulado)}</span>
      </h4>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-muted border-b border-white/10">
              <th scope="col" className="text-right py-2 px-2 font-medium">#</th>
              <th scope="col" className="text-left py-2 px-2 font-medium">Método</th>
              {regularidade.loterias.map(lid => (
                <th key={lid} scope="col" className="text-right py-2 px-2 font-medium">{lid}</th>
              ))}
              <th scope="col" className="text-right py-2 px-2 font-medium">z somado</th>
            </tr>
          </thead>
          <tbody>
            {regularidade.ranking.map((item, idx) => (
              <tr key={item.id} className="border-b border-white/5">
                <td className="py-1.5 px-2 text-right text-muted">{idx + 1}</td>
                <td className="py-1.5 px-2 font-semibold text-fg">{item.nome}</td>
                {regularidade.loterias.map(lid => (
                  <td key={lid} className={`py-1.5 px-2 text-right ${corZ(item.z_por_loteria[lid] ?? 0)}`}>
                    {formatarZ(item.z_por_loteria[lid] ?? 0)}
                  </td>
                ))}
                <td className={`py-1.5 px-2 text-right font-semibold ${corZ(item.z_somado)}`}>{formatarZ(item.z_somado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TabelaMesSorte({ loteria }: { loteria: BenchmarkLoteria }) {
  const mes = loteria.mes_da_sorte;
  if (!mes) return null;
  return (
    <div className="mt-6">
      <h4 className="text-sm font-semibold text-ink mb-2">
        Mês da Sorte
        <span className="ml-2 text-[10px] text-muted font-normal">
          {mes.total_previstos} concursos · acaso {formatarPct(mes.acaso_taxa)}
        </span>
      </h4>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-muted border-b border-white/10">
              <th scope="col" className="text-left py-2 px-2 font-medium">Método</th>
              <th scope="col" className="text-left py-2 px-2 font-medium hidden md:table-cell">Descrição</th>
              <th scope="col" className="text-right py-2 px-2 font-medium">Acertos</th>
              <th scope="col" className="text-right py-2 px-2 font-medium">Taxa</th>
              <th scope="col" className="text-right py-2 px-2 font-medium">z</th>
              <th scope="col" className="text-right py-2 px-2 font-medium">p Holm</th>
            </tr>
          </thead>
          <tbody>
            {mes.algoritmos.map(a => (
              <tr key={a.id} className="border-b border-white/5">
                <td className="py-1.5 px-2 font-semibold text-fg">{a.nome}</td>
                <td className="py-1.5 px-2 text-muted hidden md:table-cell">{a.descricao}</td>
                <td className="py-1.5 px-2 text-right">{a.acertos}/{a.previstos}</td>
                <td className="py-1.5 px-2 text-right">{formatarPct(a.taxa)}</td>
                <td className={`py-1.5 px-2 text-right ${corZ(a.z)}`}>{formatarZ(a.z)}</td>
                <td className="py-1.5 px-2 text-right text-muted">{formatarP(a.p_holm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function BenchmarkSection({ loteria }: { loteria: string }) {
  const [dados, setDados] = useState<BenchmarkResposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const suportada = (LOTERIAS_BENCHMARK as readonly string[]).includes(loteria);

  useEffect(() => {
    if (!suportada) {
      setCarregando(false);
      return;
    }
    const ctrl = new AbortController();
    setCarregando(true);
    setErro(null);
    fetch(`/api/benchmark?loteria=${encodeURIComponent(loteria)}`, { signal: ctrl.signal })
      .then(async res => {
        const json = (await res.json()) as BenchmarkResposta;
        if (!res.ok || !json.sucesso) throw new Error(json.error || `HTTP ${res.status}`);
        return json;
      })
      .then(json => setDados(json))
      .catch(err => {
        if (err?.name !== 'AbortError') {
          setErro(err instanceof Error ? err.message : 'Erro ao carregar benchmark');
          setDados(null);
        }
      })
      .finally(() => setCarregando(false));
    return () => ctrl.abort();
  }, [loteria, suportada]);

  const resumo = useMemo(() => {
    if (!dados?.loteria) return null;
    const melhor = melhorPorZ(dados.loteria.algoritmos);
    const aprovados = dados.loteria.algoritmos.filter(a => a.p_holm < 0.05 && a.z > 0);
    return { melhor, aprovados };
  }, [dados]);

  if (!suportada) return null;

  return (
    <section className="mb-6">
      <div className="rounded-xl p-5 border border-white/6 bg-white/3">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h3 className="text-lg font-semibold text-ink">Benchmark walk-forward (3 modalidades)</h3>
          <span className="text-[11px] bg-accent/15 text-accent-2 px-2 py-0.5 rounded font-normal">
            dados reais · previsão só com o passado
          </span>
        </div>
        <p className="text-xs text-muted mb-4">
          Ranking histórico de estratégias no mesmo protocolo do documento de pesquisa: acertos médios por concurso,
          z contra o acaso, metades, correção de Holm e simulação do nulo. O ranking usa o histórico completo
          (não muda com o concurso base selecionado).
        </p>
        {dados?.loteria && dados.loteria.tipo !== 'posicional' && dados.loteria.ordem_sorteio_disponivel !== undefined && (
          <p className="text-[10px] text-muted -mt-3 mb-3">
            Ordem de sorteio preenchida em {dados.loteria.ordem_sorteio_disponivel} de{' '}
            {dados.loteria.total_concursos ?? '?'} concursos (Plackett–Luce usa a ordem onde ela existe; nos
            demais concursos cai na frequência longa).
          </p>
        )}

        {carregando && <p className="text-xs text-muted">Carregando benchmark...</p>}

        {!carregando && erro && (
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">
            {erro}
          </div>
        )}

        {!carregando && dados?.loteria && resumo && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div className="rounded-lg bg-white/[0.03] border border-white/6 p-3">
                <div className="text-[10px] uppercase tracking-wide text-muted">Concursos previstos</div>
                <div className="text-lg font-bold text-fg">{dados.loteria.concursos_previstos}</div>
                <div className="text-[10px] text-muted">
                  {dados.loteria.primeiro_concurso_previsto} a {dados.loteria.ultimo_concurso}
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.03] border border-white/6 p-3">
                <div className="text-[10px] uppercase tracking-wide text-muted">Acaso por concurso</div>
                <div className="text-lg font-bold text-fg">{formatarAcertos(dados.loteria.acaso)}</div>
                <div className="text-[10px] text-muted">hipergeométrico</div>
              </div>
              <div className="rounded-lg bg-white/[0.03] border border-white/6 p-3">
                <div className="text-[10px] uppercase tracking-wide text-muted">Maior z</div>
                <div className="text-sm font-bold text-fg truncate">{resumo.melhor?.nome ?? '—'}</div>
                <div className={`text-[11px] ${corZ(resumo.melhor?.z ?? 0)}`}>
                  z = {formatarZ(resumo.melhor?.z ?? 0)}
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.03] border border-white/6 p-3">
                <div className="text-[10px] uppercase tracking-wide text-muted">p simulado do melhor</div>
                <div className="text-lg font-bold text-fg">{formatarP(dados.loteria.p_melhor_simulado)}</div>
                <div className="text-[10px] text-muted">
                  {dados.protocolo?.simulacoes_nulo ?? 0} sorteios honestos
                </div>
              </div>
            </div>

            <div className={`rounded-lg border p-3 text-xs mb-4 ${
              resumo.aprovados.length === 0
                ? 'border-white/10 bg-white/[0.02] text-muted'
                : 'border-amber-500/25 bg-amber-500/5 text-amber-200'
            }`}>
              {resumo.aprovados.length === 0 ? (
                <>Nenhum método supera o acaso após a correção de Holm-Bonferroni. Diferenças de centésimos no placar
                  são compatíveis com sorteio honesto; confirmação de qualquer vantagem exigiria concursos futuros.</>
              ) : (
                <>Método(s) abaixo de 5% após Holm: {resumo.aprovados.map(a => a.nome).join(', ')}.
                  Trate como hipótese a validar em concursos futuros, não como garantia.</>
              )}
            </div>

            <TabelaAlgoritmos loteria={dados.loteria} />

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-muted">
              <div className="rounded-lg bg-white/[0.02] border border-white/6 p-3">
                <span className="text-fg font-semibold">Persistência (topo da 1ª metade):</span>{' '}
                acertos na 2ª metade {formatarAcertos(dados.loteria.persistencia_top10.acertos_metade2)} · z{' '}
                {formatarZ(dados.loteria.persistencia_top10.z)} · p {formatarP(dados.loteria.persistencia_top10.p)}
              </div>
              <div className="rounded-lg bg-white/[0.02] border border-white/6 p-3">
                <span className="text-fg font-semibold">Protocolo:</span>{' '}
                {dados.protocolo?.metrica}. Nulo: {dados.protocolo?.nulo}.
              </div>
            </div>

            <TabelaRegularidade regularidade={dados.regularidade ?? ({} as BenchmarkRegularidade)} />
            <TabelaMesSorte loteria={dados.loteria} />

            <div className="mt-4">
              <ValorEsperadoCard loteria={loteria} />
            </div>

            {dados.notas && dados.notas.length > 0 && (
              <ul className="mt-4 text-[10px] text-muted list-disc pl-4 space-y-0.5">
                {dados.notas.map((n, i) => <li key={i}>{n}</li>)}
                <li>
                  Gerado em {dados.gerado_em}. Reproduzir: <code className="text-accent-2">python -m tools.benchmark.run</code>
                </li>
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
