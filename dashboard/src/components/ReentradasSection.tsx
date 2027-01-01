'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { BlocoCombinacoes as BlocoCombinacoesTipo, CombinacoesReport } from '@/lib/analise-combinacoes';
import type { EstadosSelecao, NumeroEstado } from '@/lib/selecao-numeros';

type Report = {
  total_concursos: number;
  total_numeros?: number;
  numeros_por_jogo: number;
  records: { concurso: number; [k: string]: any }[];
  distribuicao: Record<string, number>;
  distribuicao_pct: Record<string, string>;
  media: number;
  mediana: number;
  moda: number;
  min: number;
  max: number;
  desvio: number;
};

type Aba = 'reentradas' | 'repetidos' | 'persistencia' | 'combinacoes';

const ABA_LABELS: Record<Aba, { titulo: string; desc: string }> = {
  reentradas: { titulo: 'Reentradas', desc: 'Dos não sorteados do anterior, quantos voltam no seguinte?' },
  repetidos: { titulo: 'Repetidos', desc: 'Dos sorteados do anterior, quantos repetem no seguinte?' },
  persistencia: {
    titulo: 'Persistência',
    desc: 'Dos números que REPETIRAM (anterior→atual), quantos persistem no PRÓXIMO?',
  },
  combinacoes: { titulo: 'Duplas/Ternos/Quadras', desc: 'Top combinações de 2, 3 e 4 dezenas.' },
};

export default function ReentradasSection({
  loteria = 'lotofacil',
  janela = 30,
  concursos = [],
  concurso,
  onConcursoChange,
  estados,
  setEstados,
}: {
  loteria?: string;
  janela?: number;
  concursos?: number[];
  concurso?: number;
  onConcursoChange?: (c: number | undefined) => void;
  estados?: EstadosSelecao;
  setEstados?: Dispatch<SetStateAction<EstadosSelecao>>;
}) {
  const abas: Aba[] =
    loteria === 'lotofacil' ? ['reentradas', 'repetidos', 'persistencia', 'combinacoes'] : ['combinacoes'];
  const [aba, setAba] = useState<Aba>(abas[0] ?? 'combinacoes');

  useEffect(() => {
    if (loteria !== 'lotofacil' && aba !== 'combinacoes') setAba('combinacoes');
  }, [loteria, aba]);
  const [data, setData] = useState<Report | null>(null);
  const [combData, setCombData] = useState<CombinacoesReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedAba, setLoadedAba] = useState<Aba | null>(null);
  const [janelaComb, setJanelaComb] = useState(janela);
  const [usarJanela, setUsarJanela] = useState(true);
  const [concursoLocal, setConcursoLocal] = useState<number | undefined>(undefined);
  const [estadosLocal, setEstadosLocal] = useState<EstadosSelecao>({});

  const controlado = onConcursoChange !== undefined;
  // `concurso` é o CONCURSO BASE (último sorteio incluído na análise), igual ao
  // seletor global do topo. O alvo da janela é o PRÓXIMO concurso (base + 1):
  // com base 3854 e janela 3, a janela é 3852–3854 e o alvo é 3855.
  const concursoBase = controlado ? concurso : concursoLocal;
  const ultimoConcursoLista = concursos.length > 0 ? concursos[concursos.length - 1] : undefined;
  const concursoBaseEfetivo = concursoBase ?? ultimoConcursoLista;
  const concursoAlvo = concursoBaseEfetivo !== undefined ? concursoBaseEfetivo + 1 : undefined;
  const alterarConcurso = useCallback(
    (c: number | undefined) => {
      if (controlado) onConcursoChange?.(c);
      else setConcursoLocal(c);
    },
    [controlado, onConcursoChange],
  );

  const estadosSel = estados ?? estadosLocal;
  const setEstadosSel = setEstados ?? setEstadosLocal;
  const ciclarSelecao = useCallback(
    (n: number) => {
      setEstadosSel((prev) => {
        const atual: NumeroEstado = prev[n] ?? 'normal';
        const proximo: NumeroEstado = atual === 'normal' ? 'fixo' : atual === 'fixo' ? 'excluido' : 'normal';
        const next = { ...prev };
        if (proximo === 'normal') delete next[n];
        else next[n] = proximo;
        return next;
      });
    },
    [setEstadosSel],
  );

  useEffect(() => {
    if (aba === 'combinacoes') return;
    setLoading(true);
    setData(null);
    fetch(`/api/reentradas?tipo=${aba}`)
      .then((res) => res.json())
      .then((d) => {
        setData(d as Report);
        setLoadedAba(aba);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [aba]);

  useEffect(() => {
    if (aba !== 'combinacoes') return;
    setLoading(true);
    setCombData(null);
    const qs = new URLSearchParams({ tipo: 'combinacoes', loteria, janela: String(janelaComb) });
    if (usarJanela) {
      if (concursoAlvo) qs.set('alvo', String(concursoAlvo));
    } else {
      qs.set('geral', '1');
    }
    fetch(`/api/reentradas?${qs.toString()}`)
      .then((res) => res.json())
      .then((d) => {
        setCombData(d as CombinacoesReport);
        setLoadedAba('combinacoes');
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [aba, janelaComb, usarJanela, concursoAlvo, loteria]);


  const maxDist = data ? Math.max(...Object.values(data.distribuicao)) : 0;
  const dataOk = data && loadedAba === aba;

  const sortedKeys = data
    ? Object.keys(data.distribuicao)
        .map(Number)
        .sort((a, b) => a - b)
    : [];

  const abaInfo =
    aba === 'combinacoes'
      ? {
          titulo: ABA_LABELS.combinacoes.titulo,
          desc: usarJanela
            ? janelaComb === 0
              ? `Top duplas, ternos e quadras em todos os concursos anteriores ao alvo ${
                  concursoAlvo ?? 'último concurso'
                } (janela total).`
              : `Top duplas, ternos e quadras nos ${janelaComb} concursos anteriores ao alvo ${
                  concursoAlvo ?? 'último concurso'
                }.`
            : 'Top duplas, ternos e quadras em todo o histórico (Geral).',
        }
      : ABA_LABELS[aba];

  function getQtdField(r: any): number {
    if (aba === 'reentradas') return r.qtd_reentraram;
    if (aba === 'persistencia') return r.qtd_persistiram;
    return r.qtd_repetidos;
  }

  function getListField(r: any): number[] {
    if (aba === 'reentradas') return r.nao_sorteados ?? [];
    if (aba === 'persistencia') return r.repetidos_anteriores ?? [];
    return r.anteriores ?? [];
  }

  function getListLabel(): string {
    if (aba === 'reentradas') return 'Não Sorteados';
    if (aba === 'persistencia') return 'Repetidos (anterior)';
    return 'Anterior';
  }

  function getLastCardLabel(): string {
    const npj = data?.numeros_por_jogo ?? 15;
    const total = data?.total_numeros ?? 25;
    if (aba === 'reentradas') return `${total - npj}/${total} Não Sort/Total`;
    if (aba === 'persistencia') return `${npj} Rep Anterior`;
    return `${npj}/${total} Rep/Anterior`;
  }

  const resumoJanela = loading
    ? 'calculando...'
    : combData
      ? combData.total_concursos > 0
        ? `${combData.concursoInicio}–${combData.concursoFim} · alvo ${combData.concursoAlvo ?? '—'}`
        : `sem concursos antes do alvo ${combData.concursoAlvo ?? '—'}`
      : '—';

  return (
    <div
      className="rounded-2xl border border-[rgba(129,140,248,0.12)] overflow-hidden animate-slide-up"
      style={{ background: 'linear-gradient(135deg,#0f1429 0%,#1a1040 50%,#0f1a2e 100%)' }}
    >
      {abas.length > 1 && (
        <div className="flex flex-wrap border-b border-white/6">
          {abas.map((key) => {
            const info = ABA_LABELS[key];
            return (
              <button
                key={key}
                onClick={() => setAba(key)}
                className={`flex-1 min-w-[90px] py-3 px-1.5 text-[11px] sm:text-sm font-semibold text-center leading-tight transition-all ${
                  aba === key
                    ? 'text-white border-b-2 border-[#818cf8] bg-white/4'
                    : 'text-muted hover:text-white hover:bg-white/4'
                }`}
              >
                {info.titulo}
              </button>
            );
          })}
        </div>
      )}

      <div className="p-4 sm:p-6">
        <p className="text-xs text-muted mb-4 italic">{abaInfo.desc}</p>

        {aba === 'combinacoes' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-muted">Concurso base:</span>
                <SeletorConcursoComb
                  concursos={concursos}
                  value={concursoBase}
                  onChange={alterarConcurso}
                  contexto="combinações"
                />
              </div>
              <button
                type="button"
                onClick={() => setUsarJanela((v) => !v)}
                aria-pressed={usarJanela}
                className={`text-xs px-3 py-1 rounded-lg border transition-colors ${
                  usarJanela
                    ? 'bg-accent/20 text-accent-2 border-accent-2/40'
                    : 'bg-white/5 text-muted border-white/10 hover:text-fg hover:bg-white/10'
                }`}
                title="Conta as combinações na janela anterior ao concurso base; desligado = todo o histórico"
              >
                Janela {usarJanela ? '✓' : ''}
              </button>
              {usarJanela ? (
                <>
                  <input
                    type="number"
                    min={0}
                    value={janelaComb}
                    onChange={(e) => {
                      const valor = parseInt(e.target.value, 10);
                      setJanelaComb(Number.isFinite(valor) ? Math.max(0, valor) : 30);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                    className="w-16 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-fg text-center focus:outline-none focus:border-[#818cf8]"
                    title="Quantidade de concursos na janela (0 = janela total: todos os concursos anteriores ao alvo)"
                    aria-label="Tamanho da janela em concursos (0 = janela total)"
                  />
                  <span className="text-[11px] text-muted">0 = total</span>
                  <span className="text-[11px] text-muted">{resumoJanela}</span>
                </>
              ) : (
                <span className="text-[11px] text-muted">
                  {loading ? 'calculando...' : combData ? `Geral · ${combData.total_concursos} concursos` : '—'}
                </span>
              )}
            </div>

            {loading ? (
              <Spinner />
            ) : combData ? (
              <CombinacoesPanel report={combData} estados={estadosSel} onClicarNumero={ciclarSelecao} />
            ) : (
              <p className="text-sm text-hot">Erro ao carregar dados.</p>
            )}
          </>
        ) : loading ? (
          <Spinner />
        ) : dataOk ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mb-6">
              <StatCard value={String(data.total_concursos)} label="Concursos" />
              <StatCard value={String(data.media)} label="Média" />
              <StatCard value={String(data.mediana)} label="Mediana" />
              <StatCard value={`${data.min} – ${data.max}`} label="Range" />
              <StatCard value={String(data.moda)} label={`+Comum (${data.moda}x)`} />
              <StatCard value={String(data.desvio)} label="Desvio" />
              <StatCard value={getLastCardLabel()} label="" />
            </div>

            <div className="space-y-1.5 mb-6">
              {sortedKeys.map((qtd) => {
                const count = data.distribuicao[qtd];
                const pct = data.distribuicao_pct[String(qtd)];
                return (
                  <div key={qtd} className="flex items-center gap-3">
                    <div className="w-6 text-right text-sm font-bold text-white shrink-0">{qtd}</div>
                    <div className="flex-1 h-6 rounded-md bg-white/5 relative overflow-hidden">
                      <div
                        className="h-full rounded-md bg-gradient-to-r from-[#818cf8] to-[#a78bfa] transition-all duration-500 flex items-center px-2"
                        style={{ width: `${(count / maxDist) * 100}%` }}
                      >
                        <span className="text-[11px] text-white font-semibold whitespace-nowrap">{count}x</span>
                      </div>
                    </div>
                    <div className="w-14 text-right text-sm text-muted shrink-0">{pct}</div>
                  </div>
                );
              })}
            </div>

            <details>
              <summary className="text-sm text-muted cursor-pointer hover:text-white transition-colors select-none">
                Detalhamento por concurso ({data.records.length})
              </summary>
              <div className="mt-3 rounded-xl bg-white/4 border border-white/6 overflow-x-auto max-h-[400px] overflow-y-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-[#0f1429] border-b border-white/6">
                    <tr>
                      <th className="px-3 py-2 text-muted font-semibold">Concurso</th>
                      <th className="px-3 py-2 text-muted font-semibold">{getListLabel()}</th>
                      <th className="px-3 py-2 text-muted font-semibold">Qtd</th>
                      <th className="px-3 py-2 text-muted font-semibold">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data.records.slice(0, 200).map((r) => (
                      <tr key={r.concurso} className="hover:bg-white/5 transition-colors">
                        <td className="px-3 py-1.5 text-white font-semibold">{r.concurso}</td>
                        <td className="px-3 py-1.5 text-muted font-mono text-xs max-w-[260px] overflow-hidden text-ellipsis">
                          {getListField(r).join(', ')}
                        </td>
                        <td className="px-3 py-1.5">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                              aba === 'reentradas'
                                ? getQtdField(r) >= 5
                                  ? 'bg-emerald/15 text-emerald'
                                  : getQtdField(r) >= 3
                                    ? 'bg-accent-2/15 text-accent-2'
                                    : 'bg-hot/15 text-hot'
                                : getQtdField(r) >= 9
                                  ? 'bg-emerald/15 text-emerald'
                                  : getQtdField(r) >= 7
                                    ? 'bg-accent-2/15 text-accent-2'
                                    : 'bg-hot/15 text-hot'
                            }`}
                          >
                            {getQtdField(r)}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-muted">{r.pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : (
          <p className="text-sm text-hot">Erro ao carregar dados.</p>
        )}
      </div>
    </div>
  );
}

function SeletorConcursoComb({
  concursos,
  value,
  onChange,
  contexto = 'combinações',
}: {
  concursos: number[];
  value: number | undefined;
  onChange: (c: number | undefined) => void;
  contexto?: string;
}) {
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState(false);
  const cancelarRef = useRef(false);

  const ultimoConcurso = concursos.length > 0 ? concursos[concursos.length - 1] : undefined;
  const podeAnterior = value !== undefined ? value > 1 : concursos.length > 1;
  const podeProximo = value !== undefined && ultimoConcurso !== undefined && value < ultimoConcurso;

  const irPara = useCallback(
    (delta: number) => {
      if (concursos.length === 0) {
        if (value === undefined) return;
        const n = value + delta;
        if (n > 0) onChange(n);
        return;
      }
      const ultimo = concursos[concursos.length - 1];
      if (value === undefined) {
        // "Geral": + vai para o último concurso; − para o penúltimo.
        if (delta > 0) onChange(ultimo);
        else if (concursos.length > 1) onChange(concursos[concursos.length - 2]);
        return;
      }
      const idx = concursos.indexOf(value);
      if (idx < 0) {
        // Valor digitado fora da lista: navega por número, sem passar do último.
        const n = Math.min(ultimo, value + delta);
        if (n > 0) onChange(n);
        return;
      }
      const alvo = idx + delta;
      if (alvo < 0 || alvo >= concursos.length) return;
      onChange(concursos[alvo]);
    },
    [concursos, value, onChange],
  );

  const aplicar = useCallback(() => {
    const digitos = texto.replace(/\D/g, '');
    if (digitos === '') {
      onChange(undefined);
    } else {
      const n = Number(digitos);
      if (Number.isInteger(n) && n > 0) {
        const ultimo = concursos.length > 0 ? concursos[concursos.length - 1] : n;
        onChange(Math.min(n, ultimo));
      }
    }
    setEditando(false);
    setTexto('');
  }, [texto, concursos, onChange]);

  const valorExibido = editando ? texto : value !== undefined ? String(value) : '';
  const btnNav =
    'w-11 h-11 shrink-0 flex items-center justify-center rounded-md bg-white/10 text-muted hover:text-fg hover:bg-white/20 transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-sm';

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => irPara(-1)}
        disabled={!podeAnterior}
        aria-label={`Concurso anterior, ${contexto}`}
        title="Concurso anterior"
        className={btnNav}
      >
        −
      </button>

      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={valorExibido}
        placeholder="último"
        onFocus={(e) => {
          setEditando(true);
          setTexto(value !== undefined ? String(value) : '');
          e.currentTarget.select();
        }}
        onBlur={() => {
          if (cancelarRef.current) {
            cancelarRef.current = false;
            setEditando(false);
            setTexto('');
            return;
          }
          aplicar();
        }}
        onChange={(e) => setTexto(e.target.value.replace(/\D/g, ''))}
        aria-label={`Selecionar concurso base, ${contexto}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            cancelarRef.current = true;
            setEditando(false);
            setTexto('');
            e.currentTarget.blur();
          }
        }}
        className="w-20 h-11 px-2 rounded-md text-xs text-center text-ink bg-white/5 border border-white/10 focus:border-accent-2/50 focus:outline-none focus:ring-1 focus:ring-accent-2/30"
        title="Digite o concurso e pressione Enter"
      />

      <button
        type="button"
        onClick={() => irPara(1)}
        disabled={!podeProximo}
        aria-label={`Próximo concurso, ${contexto}`}
        title="Próximo concurso"
        className={btnNav}
      >
        +
      </button>

      <button
        type="button"
        onClick={() => onChange(undefined)}
        aria-label={`Voltar ao concurso atual, ${contexto}`}
        className={`min-h-11 px-3 py-1 text-[11px] rounded-md border transition-colors ${
          value === undefined
            ? 'bg-accent/20 border-accent/40 text-accent-2 font-semibold'
            : 'bg-white/5 border-white/10 text-muted hover:text-fg hover:bg-white/10'
        }`}
        title="Sem concurso específico: usa o último concurso"
      >
        Geral
      </button>
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="w-6 h-6 rounded-full border-2 border-[rgba(129,140,248,0.15)] border-t-[#818cf8] animate-spin" />
      <span className="ml-3 text-sm text-muted">Analisando...</span>
    </div>
  );
}

function CombinacoesPanel({
  report,
  estados,
  onClicarNumero,
}: {
  report: CombinacoesReport;
  estados: EstadosSelecao;
  onClicarNumero: (n: number) => void;
}) {
  if (report.total_concursos === 0) {
    return (
      <p className="text-sm text-muted">
        {report.usarJanela
          ? `Sem concursos anteriores ao alvo ${report.concursoAlvo ?? '—'} na janela selecionada.`
          : 'Sem concursos no histórico.'}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        {report.usarJanela ? (
          <>
            <span>
              Janela: <strong className="text-white">{report.total_concursos}</strong> concursos
            </span>
            <span>
              Concursos <strong className="text-white">{report.concursoInicio}</strong>–
              <strong className="text-white">{report.concursoFim}</strong>
            </span>
            <span>
              Alvo: <strong className="text-white">{report.concursoAlvo ?? '—'}</strong>
            </span>
          </>
        ) : (
          <span>
            Geral: <strong className="text-white">{report.total_concursos}</strong> concursos (todo o histórico)
          </span>
        )}
        <span>
          Top <strong className="text-white">{report.top}</strong> por tamanho
        </span>
        {report.numerosAlvo.length > 0 ? (
          <span className="flex items-center gap-1 text-[10px] text-emerald-300/80">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
            Verde = sorteado no alvo {report.concursoAlvo}
          </span>
        ) : null}
        <span className="text-[10px] text-muted">1º clique fixa · 2º exclui · 3º limpa</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {report.tamanhos.map((bloco) => (
          <BlocoCombinacoes
            key={bloco.tamanho}
            bloco={bloco}
            numerosAlvo={new Set(report.numerosAlvo)}
            estados={estados}
            onClicarNumero={onClicarNumero}
          />
        ))}
      </div>
    </div>
  );
}

function BlocoCombinacoes({
  bloco,
  numerosAlvo,
  estados,
  onClicarNumero,
}: {
  bloco: BlocoCombinacoesTipo;
  numerosAlvo?: Set<number>;
  estados: EstadosSelecao;
  onClicarNumero: (n: number) => void;
}) {
  return (
    <div className="rounded-xl bg-white/4 border border-white/6 overflow-hidden">
      <div className="px-3 py-2 border-b border-white/6 flex items-center justify-between">
        <span className="text-sm font-semibold text-white">{bloco.rotulo}</span>
        <span className="text-[10px] text-muted">{bloco.totalCombinacoes} combinações</span>
      </div>
      {bloco.itens.length === 0 ? (
        <p className="p-3 text-xs text-muted">Nenhuma combinação na janela.</p>
      ) : (
        <div className="max-h-[360px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0f1429] text-muted">
              <tr>
                <th className="px-3 py-1.5 font-semibold">#</th>
                <th className="px-2 py-1.5 font-semibold">Combinação</th>
                <th className="px-2 py-1.5 font-semibold text-right">Freq</th>
                <th className="px-2 py-1.5 font-semibold text-right">%</th>
                <th className="px-3 py-1.5 font-semibold text-right">Atraso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {bloco.itens.map((item, idx) => (
                <tr key={item.rotulo} className="hover:bg-white/5 transition-colors">
                  <td className="px-3 py-1.5 text-muted">{idx + 1}</td>
                  <td className="px-2 py-1.5">
                    <span className="inline-flex flex-wrap gap-0.5">
                      {item.numeros.map((n) => {
                        const estado = estados[n] ?? 'normal';
                        const marcado = numerosAlvo?.has(n) ?? false;
                        const classes =
                          estado === 'fixo'
                            ? 'bg-emerald-500/30 border-emerald-300 text-white ring-1 ring-emerald-400/60'
                            : estado === 'excluido'
                              ? 'bg-rose-500/20 border-rose-500/40 text-rose-200 line-through'
                              : marcado
                                ? 'bg-emerald-500/10 border-emerald-400/50 text-emerald-200'
                                : 'bg-white/5 border-white/10 text-white';
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => onClicarNumero(n)}
                            aria-pressed={estado !== 'normal'}
                            className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded border font-mono font-bold transition-colors ${classes}`}
                            title={`${String(n).padStart(2, '0')} · ${
                              estado === 'fixo' ? 'fixado' : estado === 'excluido' ? 'excluído' : 'normal'
                            }${marcado ? ' · sorteado no alvo' : ''} · clique: fixar → excluir → limpar`}
                          >
                            {String(n).padStart(2, '0')}
                          </button>
                        );
                      })}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right font-bold text-white">{item.count}x</td>
                  <td className="px-2 py-1.5 text-right text-muted">{item.pct.toFixed(1)}%</td>
                  <td className="px-3 py-1.5 text-right">
                    <AtrasoBadge atraso={item.atraso} ultimoConcurso={item.ultimoConcurso} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AtrasoBadge({ atraso, ultimoConcurso }: { atraso: number; ultimoConcurso: number }) {
  const cor =
    atraso === 0
      ? 'bg-emerald/15 text-emerald'
      : atraso <= 2
        ? 'bg-accent-2/15 text-accent-2'
        : 'bg-white/5 text-muted';
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${cor}`}
      title={`Última aparição: concurso ${ultimoConcurso}`}
    >
      {atraso === 0 ? 'último' : `${atraso}`}
    </span>
  );
}

function StatCard({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-white/4 rounded-xl p-3 border border-white/6 text-center">
      <div className="text-lg font-bold text-white">{value}</div>
      {label && <div className="text-[10px] text-muted uppercase tracking-wide mt-0.5">{label}</div>}
    </div>
  );
}
