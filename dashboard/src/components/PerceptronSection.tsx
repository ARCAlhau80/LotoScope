'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { RelatorioPerceptron } from '@/lib/perceptron';
import type { EstadosSelecao, NumeroEstado } from '@/lib/selecao-numeros';

export default function PerceptronSection({
  loteria,
  estados,
  setEstados,
}: {
  loteria: string;
  estados: EstadosSelecao;
  setEstados: Dispatch<SetStateAction<EstadosSelecao>>;
}) {
  const [data, setData] = useState<RelatorioPerceptron | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qtd, setQtd] = useState(5);
  const [concursoInput, setConcursoInput] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const carregar = useCallback(
    (corte?: number) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);
      setData(null);
      const query = `loteria=${encodeURIComponent(loteria)}${
        corte !== undefined ? `&concurso=${corte}` : ''
      }`;
      fetch(`/api/perceptron?${query}`, { signal: ctrl.signal, cache: 'no-store' })
        .then(r => r.json())
        .then(j => {
          if (ctrl.signal.aborted) return;
          if (!j?.sucesso) throw new Error(j?.error || 'Erro ao treinar o perceptron');
          const rel = j as RelatorioPerceptron;
          setData(rel);
          setConcursoInput(String(rel.ultimoConcursoConsiderado));
        })
        .catch(err => {
          if (ctrl.signal.aborted || (err as { name?: string })?.name === 'AbortError') return;
          setError(err instanceof Error ? err.message : 'Erro ao carregar o perceptron');
        })
        .finally(() => {
          if (abortRef.current === ctrl) {
            abortRef.current = null;
            if (!ctrl.signal.aborted) setLoading(false);
          }
        });
    },
    [loteria],
  );

  useEffect(() => {
    setConcursoInput('');
    setQtd(5);
    carregar(undefined);
    return () => abortRef.current?.abort();
  }, [carregar]);

  const analisarCorte = () => {
    const raw = concursoInput.trim();
    if (raw === '') {
      carregar(undefined);
      return;
    }
    const corte = Number(raw);
    if (!Number.isInteger(corte) || corte <= 0) {
      setError('Informe um concurso válido (inteiro maior que zero).');
      return;
    }
    carregar(corte);
  };

  const usarUltimo = () => {
    setConcursoInput('');
    carregar(undefined);
  };

  const corteDigitado = (() => {
    const raw = concursoInput.trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  })();
  const corteExibido = corteDigitado ?? data?.ultimoConcursoConsiderado ?? null;
  const alvoExibido = corteDigitado !== null ? corteDigitado + 1 : data?.proximoConcurso ?? null;

  const ciclar = useCallback((n: number) => {
    setEstados(prev => {
      const atual: NumeroEstado = prev[n] ?? 'normal';
      const proximo: NumeroEstado = atual === 'normal' ? 'fixo' : atual === 'fixo' ? 'excluido' : 'normal';
      const next = { ...prev };
      if (proximo === 'normal') delete next[n];
      else next[n] = proximo;
      return next;
    });
  }, [setEstados]);

  const aplicarTop = () => {
    if (!data) return;
    setEstados(prev => {
      const next = { ...prev };
      for (const r of data.ranking.slice(0, qtd)) next[r.numero] = 'fixo';
      return next;
    });
  };
  const aplicarBottom = () => {
    if (!data) return;
    setEstados(prev => {
      const next = { ...prev };
      const total = data.ranking.length;
      for (const r of data.ranking.slice(Math.max(0, total - qtd))) next[r.numero] = 'excluido';
      return next;
    });
  };
  const limpar = () => setEstados({});

  const maxQtd = data ? Math.max(1, Math.min(15, Math.floor(data.totalNumeros / 2))) : 15;

  const pctProb = (p: number) => `${(p * 100).toFixed(1)}%`;
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

  return (
    <section
      className="rounded-2xl border border-[rgba(129,140,248,0.15)] overflow-hidden mb-6"
      style={{ background: 'linear-gradient(135deg,#10152b 0%,#17143a 50%,#101a2e 100%)' }}
    >
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
          <div>
            <h3 className="text-lg font-semibold text-ink">Perceptron — escolher / excluir dezenas</h3>
            <p className="text-xs text-muted mt-1">
              Neurônio único <code className="text-accent-2">y = f(Σ wᵢxᵢ + b)</code> com sigmoide. Treino temporal
              walk-forward: aprende só com o passado, prevê o próximo concurso e depois atualiza com o resultado real.
              Informe um concurso de corte para analisar a janela até ele e prever o seguinte (ex.: até 3500 → previsão para 3501).
              {data && <> · {data.nome} · análise até {data.ultimoConcursoConsiderado} · previsão para {data.proximoConcurso ?? '—'}</>}
            </p>
          </div>
          <span className="text-[10px] px-2 py-1 rounded-full bg-white/5 border border-white/10 text-muted">
            apoio exploratório — não altera a garantia do fechamento
          </span>
        </div>

        <form
          className="mt-4 flex flex-wrap items-end gap-2 rounded-xl bg-white/5 border border-white/10 p-3"
          onSubmit={e => {
            e.preventDefault();
            analisarCorte();
          }}
        >
          <label htmlFor="perceptron-concurso" className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-muted">
            Concurso alvo (corte)
            <input
              id="perceptron-concurso"
              type="number"
              min={1}
              value={concursoInput}
              onChange={e => setConcursoInput(e.target.value)}
              placeholder="ex.: 3500"
              title="Último concurso considerado no histórico; a previsão é feita para o concurso seguinte."
              className="w-32 px-2 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-fg text-center focus:outline-none focus:border-[#818cf8]"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-100 bg-indigo-500/20 border border-indigo-400/40 hover:bg-indigo-500/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Analisar
          </button>
          <button
            type="button"
            onClick={usarUltimo}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg text-xs text-muted bg-white/5 border border-white/10 hover:text-fg hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Último concurso
          </button>
          <span className="text-[11px] text-muted pb-0.5">
            Análise até <strong className="text-fg">{corteExibido ?? '—'}</strong> → previsão para{' '}
            <strong className="text-fg">{alvoExibido ?? '—'}</strong>
            {corteDigitado !== null && data?.ultimoConcursoConsiderado !== corteDigitado && (
              <span className="block text-[10px]">Clique em Analisar (ou pressione Enter) para treinar com esse corte.</span>
            )}
          </span>
        </form>

        {loading && (
          <div className="flex items-center gap-2 py-6 text-sm text-muted">
            <span className="w-4 h-4 rounded-full border-2 border-white/20 border-t-[#818cf8] animate-spin" />
            Treinando perceptron para {loteria}
            {corteDigitado !== null ? ` (histórico até o concurso ${corteDigitado})` : ''}...
          </div>
        )}

        {error && (
          <div className="mt-3 p-3 rounded-lg bg-hot/10 border border-hot/20 text-hot text-sm">{error}</div>
        )}

        {data && (
          <>
            <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="rounded-xl bg-white/5 p-3 text-center">
                <div className="text-[10px] text-muted uppercase tracking-wide">Teste temporal</div>
                <div className="text-base font-bold text-fg">{data.avaliacao.concursosTeste} concursos</div>
                <div className="text-[10px] text-muted">
                  {data.avaliacao.concursoInicioTeste ?? '—'}–{data.avaliacao.concursoFimTeste ?? '—'} · treino {data.concursosTreino}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 p-3 text-center">
                <div className="text-[10px] text-muted uppercase tracking-wide">Top{data.avaliacao.topD} acertos</div>
                <div className="text-base font-bold text-fg">{data.avaliacao.perceptron.mediaAcertosTopD.toFixed(2)}</div>
                <div className="text-[10px] text-muted">
                  esperado {data.avaliacao.perceptron.esperadoTopD.toFixed(2)} · lift {data.avaliacao.perceptron.liftTopD.toFixed(3)}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 p-3 text-center">
                <div className="text-[10px] text-muted uppercase tracking-wide">Exclusão ({data.avaliacao.exclusaoX})</div>
                <div className="text-base font-bold text-fg">{data.avaliacao.perceptron.mediaAcertosExcluidos.toFixed(2)}</div>
                <div className="text-[10px] text-muted">
                  sorteados no excluído · esp. {data.avaliacao.perceptron.esperadoExcluidos.toFixed(2)} · correta {pct(data.avaliacao.perceptron.taxaExclusaoCorreta)}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 p-3 text-center">
                <div className="text-[10px] text-muted uppercase tracking-wide">AUC</div>
                <div className="text-base font-bold text-fg">{data.avaliacao.perceptron.auc.toFixed(4)}</div>
                <div className="text-[10px] text-muted">
                  freq30 {data.avaliacao.freq30.auc.toFixed(4)} · aleatório 0,5000
                </div>
              </div>
            </div>

            <div className={`mt-3 rounded-lg border p-3 text-xs ${
              data.avaliacao.perceptron.auc > 0.51 || data.avaliacao.perceptron.liftTopD > 1.03
                ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/5 text-amber-100'
            }`}>
              {data.conclusao}
            </div>

            {data.resultadoAlvo && (
              <div className="mt-3 rounded-lg border border-indigo-400/25 bg-indigo-500/5 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-muted">
                    Resultado real do concurso <strong className="text-fg">{data.resultadoAlvo.concurso}</strong>:
                  </span>
                  <span className="font-mono text-fg">
                    {data.resultadoAlvo.numeros.map(n => String(n).padStart(2, '0')).join(' · ')}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-muted">
                  <span>
                    Top{data.avaliacao.topD}:{' '}
                    <strong className="text-fg">
                      {data.resultadoAlvo.acertosTopD}/{data.avaliacao.topD}
                    </strong>{' '}
                    (esp. {data.avaliacao.perceptron.esperadoTopD.toFixed(2)})
                  </span>
                  <span>
                    Fixos sugeridos:{' '}
                    <strong className="text-fg">
                      {data.resultadoAlvo.acertosFixos}/{data.fixosSugeridos.length}
                    </strong>
                  </span>
                  <span>
                    Excluídos sorteados:{' '}
                    <strong className="text-fg">
                      {data.resultadoAlvo.excluidosSorteados}/{data.excluidosSugeridos.length}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted">
                Sugestão para o concurso {data.proximoConcurso ?? 'próximo'} (histórico até {data.ultimoConcursoConsiderado}):
              </span>
              <label className="flex items-center gap-1 text-muted">
                N
                <input
                  type="number"
                  min={1}
                  max={maxQtd}
                  value={qtd}
                  onChange={e => {
                    const v = parseInt(e.target.value, 10);
                    setQtd(Number.isFinite(v) ? Math.max(1, Math.min(maxQtd, v)) : 5);
                  }}
                  className="w-14 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-fg text-center focus:outline-none focus:border-[#818cf8]"
                />
              </label>
              <button
                type="button"
                onClick={aplicarTop}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-100 bg-emerald-500/15 border border-emerald-400/40 hover:bg-emerald-500/25 transition-colors"
              >
                Fixar top {Math.min(qtd, data.totalNumeros)}
              </button>
              <button
                type="button"
                onClick={aplicarBottom}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-100 bg-rose-500/15 border border-rose-400/40 hover:bg-rose-500/25 transition-colors"
              >
                Excluir bottom {Math.min(qtd, data.totalNumeros)}
              </button>
              <button
                type="button"
                onClick={limpar}
                className="px-3 py-1.5 rounded-lg text-xs text-muted bg-white/5 border border-white/10 hover:text-fg hover:bg-white/10 transition-colors"
              >
                Limpar seleção
              </button>
              <span className="text-[10px] text-muted">
                ranking (probabilidade prevista): top N em verde-claro, bottom N em vermelho-claro · clique alterna fixo → excluído → normal
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {data.ranking.map((r, idx) => {
                const estado = estados[r.numero] ?? 'normal';
                const top = idx < qtd;
                const bottom = idx >= data.ranking.length - qtd;
                const base = estado === 'fixo'
                  ? 'bg-emerald-500/30 border-emerald-300 text-white ring-1 ring-emerald-400/60'
                  : estado === 'excluido'
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200 line-through'
                    : top
                      ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-100'
                      : bottom
                        ? 'bg-rose-500/10 border-rose-400/30 text-rose-100'
                        : 'bg-white/5 border-white/10 text-fg';
                return (
                  <button
                    key={r.numero}
                    type="button"
                    onClick={() => ciclar(r.numero)}
                    title={`#${r.rank} · dezena ${String(r.numero).padStart(2, '0')} · p=${pctProb(r.probabilidade)} · score=${r.score.toFixed(4)}`}
                    className={`flex flex-col items-center justify-center min-w-[42px] px-1.5 py-1 rounded-lg border transition-colors hover:brightness-125 ${base}`}
                  >
                    <span className="font-mono font-bold text-sm leading-none">{String(r.numero).padStart(2, '0')}</span>
                    <span className="text-[9px] opacity-75 leading-tight mt-0.5">{pctProb(r.probabilidade)}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
              <span>Fixos sugeridos (top 5): <strong className="text-fg">{data.fixosSugeridos.join(', ') || '—'}</strong></span>
              <span>Excluídos sugeridos (bottom 5): <strong className="text-fg">{data.excluidosSugeridos.join(', ') || '—'}</strong></span>
              <span>Brier: <strong className="text-fg">{data.avaliacao.perceptron.brier.toFixed(4)}</strong></span>
            </div>

            <details className="mt-3 text-xs">
              <summary className="text-muted cursor-pointer hover:text-fg select-none">
                Pesos do neurônio ({data.features.length} features + bias)
              </summary>
              <div className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {data.features.map(f => (
                  <div key={f.nome} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1">
                    <span className="text-muted truncate" title={f.descricao}>{f.nome}</span>
                    <span className={`font-mono ${f.peso >= 0 ? 'text-emerald-200' : 'text-rose-200'}`}>
                      {f.peso >= 0 ? '+' : ''}{f.peso.toFixed(4)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1">
                  <span className="text-muted">bias</span>
                  <span className={`font-mono ${data.bias >= 0 ? 'text-emerald-200' : 'text-rose-200'}`}>
                    {data.bias >= 0 ? '+' : ''}{data.bias.toFixed(4)}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[10px] text-muted">
                As features são normalizadas (0..1) e calculadas só com concursos anteriores ao alvo. Em sorteios
                aproximadamente uniformes, o esperado é AUC ≈ 0,5 e pesos próximos de zero.
              </p>
            </details>
          </>
        )}
      </div>
    </section>
  );
}
