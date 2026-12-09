'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BacktestLotecaResultado } from '@/lib/loteca/backtest';
import { resolverConfronto } from '@/lib/loteca/classificacao';
import type { OddsJogo } from '@/lib/loteca/odds';
import { acertosAposta, custoBilhete, PRECO_SIMPLES } from '@/lib/loteca/regras';
import type { ClassificacaoTime, ConcursoLoteca, Prognostico, RestricaoJogo, SistemaLoteca, VolanteLoteca } from '@/lib/loteca/tipos';
import { JOGOS_LOTECA, PROGNOSTICOS } from '@/lib/loteca/tipos';

interface RespostaSistema {
  sucesso: boolean;
  error?: string;
  sistema?: SistemaLoteca;
  integral?: { totalApostas: number; custo: number };
  aviso?: string;
}

interface RespostaOdds {
  sucesso: boolean;
  error?: string;
  disponivel?: boolean;
  fonte?: 'modelo' | 'mercado';
  concurso?: number;
  motivo?: string;
  usouClassificacao?: boolean;
  classificacaoFonte?: 'db' | 'espn' | null;
  jogos?: Record<string, OddsJogo>;
}

interface RespostaClassificacao {
  sucesso: boolean;
  fonte?: 'db' | 'espn';
  temporada?: string;
  times?: ClassificacaoTime[];
}

interface RespostaConferir {
  sucesso: boolean;
  error?: string;
  concurso: number | null;
  data: string | null;
  resultado: Prognostico[];
  apostas: { indice: number; palpites: Prognostico[]; acertos: number }[];
  volantes: { indice: number; palpites: RestricaoJogo[]; acertos: number }[];
  melhorAcerto: number;
  distribuicao: { acertos: number; ocorrencias: number }[];
  faixas: { acertos: number; quantidade: number }[];
  totalApostas: number;
  totalVolantes: number;
}

type ModoClassificacao = 'auto' | 'on' | 'off';

const NUM = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function palpitesIniciais(): RestricaoJogo[] {
  return Array.from({ length: JOGOS_LOTECA }, () => ['1'] as RestricaoJogo);
}

function rotuloConjunto(p: RestricaoJogo): string {
  return p.length === 1 ? p[0] : p.join('');
}

function favoritosDe(odds: Record<string, OddsJogo> | null): RestricaoJogo[] {
  return Array.from({ length: JOGOS_LOTECA }, (_, i) => {
    const o = odds?.[String(i + 1)];
    return o ? [o.favorito] as RestricaoJogo : ['1'] as RestricaoJogo;
  });
}

export default function LotecaSection() {
  const [dados, setDados] = useState<ConcursoLoteca | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [concursoInput, setConcursoInput] = useState('');
  const [listaConcursos, setListaConcursos] = useState<number[]>([]);
  const [futuros, setFuturos] = useState<number[]>([]);
  const [ultimoConcurso, setUltimoConcurso] = useState<number | null>(null);

  const [palpites, setPalpites] = useState<RestricaoJogo[]>(palpitesIniciais);
  const [garantia, setGarantia] = useState(13);
  const [seed, setSeed] = useState(7);
  const [maxApostas, setMaxApostas] = useState(0);

  const [odds, setOdds] = useState<Record<string, OddsJogo> | null>(null);
  const [oddsFonte, setOddsFonte] = useState<'modelo' | 'mercado' | null>(null);
  const [oddsMotivo, setOddsMotivo] = useState<string | null>(null);
  const [oddsLoading, setOddsLoading] = useState(false);
  const [oddsErro, setOddsErro] = useState<string | null>(null);
  const customizadoRef = useRef(false);

  const [classificacao, setClassificacao] = useState<ClassificacaoTime[] | null>(null);
  const [classificacaoFonte, setClassificacaoFonte] = useState<'db' | 'espn' | null>(null);
  const [usarClassificacao, setUsarClassificacao] = useState<ModoClassificacao>('auto');
  const usarClassificacaoRef = useRef<ModoClassificacao>('auto');
  const [mostrarClassificacao, setMostrarClassificacao] = useState(false);
  const [oddsUsouClassificacao, setOddsUsouClassificacao] = useState(false);

  const [confConcurso, setConfConcurso] = useState('');
  const [confResultado, setConfResultado] = useState('');
  const [conferencia, setConferencia] = useState<RespostaConferir | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [erroConferir, setErroConferir] = useState<string | null>(null);
  const [apostaManual, setApostaManual] = useState('');

  const [syncQtd, setSyncQtd] = useState(50);
  const [sincronizando, setSincronizando] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const [sistema, setSistema] = useState<SistemaLoteca | null>(null);
  const [integral, setIntegral] = useState<{ totalApostas: number; custo: number } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erroGeracao, setErroGeracao] = useState<string | null>(null);

  const [backtest, setBacktest] = useState<BacktestLotecaResultado | null>(null);
  const [rodandoBacktest, setRodandoBacktest] = useState(false);

  const carregarOdds = useCallback(async (concurso: number) => {
    setOddsLoading(true);
    setOddsErro(null);
    setOddsMotivo(null);
    try {
      const modo = usarClassificacaoRef.current;
      const res = await fetch(`/api/loteca/odds?concurso=${concurso}&usarClassificacao=${modo}`);
      const json = (await res.json()) as RespostaOdds;
      if (!res.ok || !json.sucesso) throw new Error(json.error || `HTTP ${res.status}`);
      setOddsUsouClassificacao(Boolean(json.usouClassificacao));
      if (json.classificacaoFonte) setClassificacaoFonte(json.classificacaoFonte);
      if (json.disponivel && json.jogos && Object.keys(json.jogos).length > 0) {
        setOdds(json.jogos);
        setOddsFonte(json.fonte ?? 'modelo');
        setOddsMotivo(json.motivo ?? null);
        if (!customizadoRef.current) {
          setPalpites(favoritosDe(json.jogos));
        }
      } else {
        setOdds(null);
        setOddsFonte(json.fonte ?? null);
        setOddsMotivo(json.motivo ?? 'Odds indisponíveis para este concurso.');
      }
    } catch (e: any) {
      setOdds(null);
      setOddsErro(e?.message || 'Falha ao carregar as odds.');
    } finally {
      setOddsLoading(false);
    }
  }, []);

  const carregarClassificacao = useCallback(async (data: string | null) => {
    try {
      const temporada = data ? String(data).slice(0, 4) : String(new Date().getFullYear());
      const res = await fetch(`/api/loteca/classificacao?temporada=${temporada}`);
      const json = (await res.json()) as RespostaClassificacao;
      if (res.ok && json.sucesso) {
        setClassificacao(json.times ?? []);
        setClassificacaoFonte(json.fonte ?? null);
      }
    } catch {
      /* classificação é complementar; não bloqueia o dash */
    }
  }, []);

  const carregar = useCallback(async (concurso?: number) => {
    setLoading(true);
    setError(null);
    setSistema(null);
    setIntegral(null);
    setAviso(null);
    setBacktest(null);
    setOdds(null);
    setOddsFonte(null);
    setOddsUsouClassificacao(false);
    customizadoRef.current = false;
    try {
      const qs = concurso ? `?concurso=${concurso}` : '';
      const res = await fetch(`/api/loteca/concurso${qs}`);
      const json = await res.json();
      if (!res.ok || !json.sucesso) throw new Error(json.error || `HTTP ${res.status}`);
      setDados(json as ConcursoLoteca);
      setConcursoInput(String(json.concurso));
      setPalpites(palpitesIniciais());
      void carregarOdds(json.concurso);
      void carregarClassificacao(json.data ?? null);
    } catch (e: any) {
      setError(e?.message || 'Falha ao carregar a Loteca.');
      setDados(null);
    } finally {
      setLoading(false);
    }
  }, [carregarOdds, carregarClassificacao]);

  useEffect(() => { void carregar(); }, [carregar]);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const res = await fetch('/api/loteca/concursos?ultimos=120');
        const json = await res.json();
        if (!cancelado && res.ok && json.sucesso) {
          setListaConcursos(Array.isArray(json.concursos) ? json.concursos : []);
          setFuturos(Array.isArray(json.futuros) ? json.futuros : []);
          setUltimoConcurso(Number(json.ultimo) || null);
        }
      } catch { /* seletor fica só com o campo manual */ }
    })();
    return () => { cancelado = true; };
  }, []);

  const { duplos, triplos } = useMemo(() => {
    let d = 0;
    let t = 0;
    for (const p of palpites) {
      if (p.length === 2) d++;
      else if (p.length === 3) t++;
    }
    return { duplos: d, triplos: t };
  }, [palpites]);

  const apostasIntegral = Math.pow(2, duplos) * Math.pow(3, triplos);
  const custoIntegral = custoBilhete(duplos, triplos);
  const semFechamento = duplos === 0 && triplos === 0;

  const alternar = useCallback((jogo: number, p: Prognostico) => {
    customizadoRef.current = true;
    setPalpites(prev => {
      const next = prev.map(x => [...x] as RestricaoJogo);
      const atual = new Set(next[jogo]);
      if (atual.has(p)) {
        if (atual.size > 1) atual.delete(p);
      } else {
        atual.add(p);
      }
      next[jogo] = PROGNOSTICOS.filter(x => atual.has(x));
      return next;
    });
  }, []);

  const definirSimples = useCallback((jogo: number, p: Prognostico) => {
    customizadoRef.current = true;
    setPalpites(prev => prev.map((x, i) => (i === jogo ? [p] as RestricaoJogo : x)));
  }, []);

  const usarFavoritos = useCallback(() => {
    customizadoRef.current = false;
    setPalpites(favoritosDe(odds));
  }, [odds]);

  const gerar = useCallback(async () => {
    setGerando(true);
    setErroGeracao(null);
    setAviso(null);
    try {
      const res = await fetch('/api/loteca/sistema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ palpites, garantia, seed, maxApostas }),
      });
      const json = (await res.json()) as RespostaSistema;
      if (!res.ok || !json.sucesso || !json.sistema) throw new Error(json.error || `HTTP ${res.status}`);
      setSistema(json.sistema);
      setIntegral(json.integral ?? null);
      setAviso(json.aviso ?? null);
      setBacktest(null);
    } catch (e: any) {
      setErroGeracao(e?.message || 'Falha ao gerar o sistema.');
      setSistema(null);
    } finally {
      setGerando(false);
    }
  }, [palpites, garantia, seed, maxApostas]);

  const rodarBacktest = useCallback(async () => {
    if (!sistema?.apostas?.length) return;
    setRodandoBacktest(true);
    try {
      const res = await fetch('/api/loteca/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apostas: sistema.apostas, ultimos: 20 }),
      });
      const json = await res.json();
      if (!res.ok || !json.sucesso) throw new Error(json.error || `HTTP ${res.status}`);
      setBacktest(json as BacktestLotecaResultado);
    } catch (e: any) {
      setErroGeracao(e?.message || 'Falha no backtest.');
    } finally {
      setRodandoBacktest(false);
    }
  }, [sistema]);

  const baixarTxt = useCallback((tipo: 'volantes' | 'simples') => {
    if (!sistema) return;
    const linhas: string[] = [
      `# LotoScope - Loteca - Concurso ${dados?.concurso ?? ''}`,
      `# Garantia: ${sistema.garantia} (${sistema.condicional ? 'condicional ao volante' : 'incondicional'}) | ${sistema.totalApostas} apostas | R$ ${NUM(sistema.custo)}`,
      tipo === 'volantes'
        ? '# Um volante por linha. Duplos/triplos aparecem juntos (ex.: 1X). 1=mandante, X=empate, 2=visitante.'
        : '# Apostas simples (uma linha por aposta). 1=mandante, X=empate, 2=visitante.',
    ];
    if (tipo === 'volantes') {
      for (const v of sistema.volantes) linhas.push(v.palpites.map(p => p.join('')).join(' '));
    } else {
      for (const a of sistema.apostas) linhas.push(a.join(' '));
    }
    const blob = new Blob([linhas.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loteca-${dados?.concurso ?? 'concurso'}-${tipo}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [sistema, dados]);

  const conferir = useCallback(async (params: {
    apostas?: Prognostico[][];
    volantes?: RestricaoJogo[][];
    manual?: string;
    resultado?: string;
  }) => {
    setConferindo(true);
    setErroConferir(null);
    setConferencia(null);
    try {
      const body: any = {};
      const resManual = (params.resultado ?? confResultado).trim().toUpperCase();
      if (resManual.length === JOGOS_LOTECA && /^[1X2]+$/.test(resManual)) {
        body.resultado = resManual;
      } else {
        const n = Number(confConcurso) || ultimoConcurso || 0;
        if (!n) throw new Error('Informe o concurso ou um resultado manual de 14 posições.');
        body.concurso = n;
      }
      if (params.manual) {
        body.apostas = [params.manual.trim().toUpperCase()];
      } else {
        if (params.apostas?.length) body.apostas = params.apostas;
        if (params.volantes?.length) body.volantes = params.volantes;
      }
      const res = await fetch('/api/loteca/conferir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.sucesso) throw new Error(json.error || `HTTP ${res.status}`);
      setConferencia(json as RespostaConferir);
    } catch (e: any) {
      setErroConferir(e?.message || 'Falha ao conferir a aposta.');
    } finally {
      setConferindo(false);
    }
  }, [confConcurso, confResultado, ultimoConcurso]);

  useEffect(() => {
    if (!confConcurso && ultimoConcurso) setConfConcurso(String(ultimoConcurso));
  }, [confConcurso, ultimoConcurso]);

  const sincronizarHistorico = useCallback(async () => {
    setSincronizando(true);
    setSyncMsg(null);
    try {
      const res = await fetch('/api/loteca/sincronizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ultimos: syncQtd }),
      });
      const json = await res.json();
      if (!res.ok || !json.sucesso) throw new Error(json.error || `HTTP ${res.status}`);
      setSyncMsg(`Banco: ${json.total} concursos · +${json.ok} agora (${json.falhas} falha(s))`);
    } catch (e: any) {
      setSyncMsg(e?.message || 'Falha ao sincronizar o histórico.');
    } finally {
      setSincronizando(false);
    }
  }, [syncQtd]);

  const melhorAcertoAtual = useMemo(() => {
    if (!dados?.finalizado || !sistema) return null;
    const res = dados.resultados;
    let melhor = 0;
    for (const ap of sistema.apostas) melhor = Math.max(melhor, acertosAposta(ap, res));
    return melhor;
  }, [dados, sistema]);

  const opcoesConcursos = useMemo(() => {
    const set = new Set<number>(listaConcursos);
    if (dados?.concurso) set.add(dados.concurso);
    return [...set].sort((a, b) => b - a);
  }, [listaConcursos, dados]);

  const timesDoConcurso = useMemo(() => {
    if (!classificacao || !dados) return [] as ClassificacaoTime[];
    const map = new Map<string, ClassificacaoTime>();
    for (const jogo of dados.jogos) {
      const c = resolverConfronto(jogo, classificacao);
      if (!c) continue;
      map.set(`${c.casa.liga}|${c.casa.time}`, c.casa);
      map.set(`${c.fora.liga}|${c.fora.time}`, c.fora);
    }
    return [...map.values()].sort((a, b) => a.liga.localeCompare(b.liga) || a.posicao - b.posicao);
  }, [classificacao, dados]);

  const maxConcurso = Math.max(
    ultimoConcurso ?? 0,
    ...(futuros.length ? futuros : [0]),
    dados?.concurso ?? 0,
  );

  return (
    <div className="animate-fade-in space-y-4">
      {/* Header + navegação */}
      <div className="rounded-2xl border border-[rgba(129,140,248,0.18)] bg-white/[0.02] p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted">Loteca · loteria esportiva</div>
            <div className="text-xl font-bold text-fg">
              {dados ? `Concurso ${dados.concurso}` : 'Carregando...'}
              {dados?.data ? <span className="ml-2 text-sm font-normal text-muted">{dados.data}</span> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              onClick={() => dados && void carregar(Math.max(1, dados.concurso - 1))}
              disabled={!dados || dados.concurso <= 1}
              className="px-2.5 py-2 rounded-lg text-xs font-semibold text-muted border border-white/10 hover:bg-white/5 disabled:opacity-40"
              title="Concurso anterior"
            >
              ◀ Anterior
            </button>
            <select
              value={dados?.concurso ?? ''}
              onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n > 0) void carregar(n); }}
              className="px-2 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg min-w-[110px]"
              title="Navegar pelos concursos"
            >
              {opcoesConcursos.map(c => (
                <option key={c} value={c}>
                  {c}
                  {futuros.includes(c) ? ' (futuro)' : c === ultimoConcurso ? ' (último sorteado)' : ''}
                </option>
              ))}
            </select>
            <button
              onClick={() => dados && void carregar(Math.min(maxConcurso || dados.concurso + 1, dados.concurso + 1))}
              disabled={!dados || (maxConcurso > 0 && dados.concurso >= maxConcurso)}
              className="px-2.5 py-2 rounded-lg text-xs font-semibold text-muted border border-white/10 hover:bg-white/5 disabled:opacity-40"
              title="Próximo concurso"
            >
              Próximo ▶
            </button>
            <input
              value={concursoInput}
              onChange={e => setConcursoInput(e.target.value)}
              placeholder="nº"
              className="w-20 px-2 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg focus:outline-none focus:border-[#818cf8]"
            />
            <button
              onClick={() => { const n = Number(concursoInput); if (Number.isInteger(n) && n > 0) void carregar(n); }}
              className="px-3 py-2 rounded-lg text-xs font-semibold text-accent-2 border border-[rgba(129,140,248,0.35)] hover:bg-[#818cf8]/10"
            >
              Buscar
            </button>
            <button
              onClick={() => void carregar()}
              className="px-3 py-2 rounded-lg text-xs font-semibold text-muted border border-white/10 hover:bg-white/5"
            >
              Atual
            </button>
          </div>
        </div>

        {dados && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span>{dados.jogos.length} jogos</span>
            <span>
              {dados.finalizado
                ? '✅ resultado publicado'
                : dados.programado
                  ? '📅 programação (aguardando resultado)'
                  : '⏳ aguardando resultado'}
            </span>
            {dados.programado && dados.dataFimApostas ? (
              <span className="text-amber-200">Apostas até {dados.dataFimApostas}</span>
            ) : null}
            {dados.programado && (dados.dataInicioRealizacaoJogos || dados.dataFimRealizacaoJogos) ? (
              <span>
                Jogos {dados.dataInicioRealizacaoJogos ?? '?'} a {dados.dataFimRealizacaoJogos ?? '?'}
              </span>
            ) : null}
            {dados.concursoProximo ? (
              <button onClick={() => void carregar(dados.concursoProximo as number)} className="text-accent-2 hover:underline">
                Próximo oficial: {dados.concursoProximo}{dados.dataProximo ? ` (${dados.dataProximo})` : ''}
              </button>
            ) : null}
            {oddsLoading ? (
              <span className="text-muted">calculando odds...</span>
            ) : odds ? (
              <span className="text-accent-2">
                odds: {oddsFonte}{oddsFonte === 'modelo' ? ' (histórico)' : ' (casas de aposta)'}
                {oddsUsouClassificacao && classificacaoFonte ? ` · classificação: ${classificacaoFonte.toUpperCase()}` : ''}
              </span>
            ) : oddsErro ? (
              <span className="text-amber-200">odds indisponíveis: {oddsErro}</span>
            ) : oddsMotivo ? (
              <span className="text-amber-200">{oddsMotivo}</span>
            ) : null}
            <span className="ml-auto inline-flex items-center gap-2">
              <span className="text-[10px]">Banco</span>
              <input
                type="number"
                min={1}
                max={300}
                value={syncQtd}
                onChange={e => setSyncQtd(Math.max(1, Math.min(300, Number(e.target.value) || 1)))}
                className="w-16 px-2 py-1 rounded bg-white/5 border border-white/10 text-fg"
                title="Quantos concursos recentes salvar no banco"
              />
              <button
                onClick={() => void sincronizarHistorico()}
                disabled={sincronizando}
                className="px-2 py-1 rounded text-[10px] font-semibold text-accent-2 border border-[rgba(129,140,248,0.35)] hover:bg-[#818cf8]/10 disabled:opacity-50"
              >
                {sincronizando ? 'Sincronizando...' : 'Salvar histórico'}
              </button>
              {syncMsg && <span className="text-[10px]">{syncMsg}</span>}
            </span>
          </div>
        )}
      </div>

      {loading && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-muted">
          Carregando concurso da Caixa...
        </div>
      )}

      {error && !loading && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</div>
      )}

      {dados && !loading && (
        <>
          {/* Jogos */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] overflow-hidden">
            <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-white/10">
              <span className="font-semibold text-ink">
                Palpites — clique em 1/X/2. Clique de novo no mesmo para remover (mínimo 1 por jogo).
              </span>
              {odds && (
                <button
                  onClick={usarFavoritos}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold text-accent-2 border border-[rgba(129,140,248,0.35)] hover:bg-[#818cf8]/10"
                  title="Define o prognóstico mais provável (menor odd) em cada jogo"
                >
                  Usar favoritos das odds
                </button>
              )}
            </div>
            <div className="divide-y divide-white/5">
              {dados.jogos.map((jogo, i) => {
                const conjunto = palpites[i] ?? ['1'];
                const oficial = jogo.resultado;
                const acertou = dados.finalizado && oficial ? conjunto.includes(oficial) : null;
                const odd = odds?.[String(jogo.sequencial)];
                const conf = classificacao ? resolverConfronto(jogo, classificacao) : null;
                return (
                  <div key={jogo.sequencial} className="px-3 py-2">
                    <div className="grid grid-cols-[28px_1fr_auto_1fr_auto] items-center gap-2">
                      <div className="text-[11px] text-muted font-mono">{jogo.sequencial}</div>
                      <div className={`text-right text-sm ${acertou === true ? 'text-emerald-300' : 'text-fg'}`}>
                        {jogo.mandante}
                        {conf ? (
                          <span className="ml-1 text-[10px] font-normal text-muted" title={`${conf.casa.time} · ${conf.casa.liga} · ${conf.casa.pontos} pts em ${conf.casa.jogos} jogos`}>
                            {conf.casa.posicao}º·{conf.casa.pontos}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted text-center min-w-[46px]">
                        {dados.finalizado && jogo.golCasa != null && jogo.golFora != null
                          ? `${jogo.golCasa}×${jogo.golFora}`
                          : '×'}
                        {oficial ? <div className="text-[10px] text-accent-2">{oficial}{jogo.sorteado ? ' (sorteio)' : ''}</div> : null}
                      </div>
                      <div className={`text-sm ${acertou === true ? 'text-emerald-300' : 'text-fg'}`}>
                        {jogo.visitante}
                        {conf ? (
                          <span className="ml-1 text-[10px] font-normal text-muted" title={`${conf.fora.time} · ${conf.fora.liga} · ${conf.fora.pontos} pts em ${conf.fora.jogos} jogos`}>
                            {conf.fora.posicao}º·{conf.fora.pontos}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex gap-1">
                        {PROGNOSTICOS.map(p => {
                          const ativo = conjunto.includes(p);
                          const ehOficial = dados.finalizado && oficial === p;
                          const favorito = odd?.favorito === p;
                          return (
                            <button
                              key={p}
                              onClick={() => alternar(i, p)}
                              onDoubleClick={() => definirSimples(i, p)}
                              title="Clique: liga/desliga · duplo clique: fixa simples"
                              className={[
                                'w-8 h-8 rounded-md text-xs font-bold border transition-colors relative',
                                ativo
                                  ? 'bg-[#818cf8] text-white border-[#818cf8]'
                                  : 'bg-white/5 text-muted border-white/10 hover:bg-white/10',
                                ehOficial ? 'ring-2 ring-emerald-400/60' : '',
                                favorito && !ativo ? 'border-dashed border-[#818cf8]/60' : '',
                              ].join(' ')}
                            >
                              {p}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {odd && <LinhaOdds odd={odd} />}
                  </div>
                );
              })}
            </div>
          </div>

          {timesDoConcurso.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <button
                onClick={() => setMostrarClassificacao(v => !v)}
                className="text-xs font-semibold text-ink"
              >
                {mostrarClassificacao ? '▾' : '▸'} Classificação formal
                <span className="ml-2 font-normal text-muted">
                  {classificacaoFonte ? classificacaoFonte.toUpperCase() : ''} · {timesDoConcurso.length} times do concurso
                </span>
              </button>
              {mostrarClassificacao && (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="text-muted">
                        <th className="pb-1 pr-3 font-normal">Liga</th>
                        <th className="pb-1 pr-3 font-normal">Pos</th>
                        <th className="pb-1 pr-3 font-normal">Time</th>
                        <th className="pb-1 pr-3 font-normal">Pts</th>
                        <th className="pb-1 pr-3 font-normal">J</th>
                        <th className="pb-1 pr-3 font-normal">V-E-D</th>
                        <th className="pb-1 pr-3 font-normal">GP:GC</th>
                        <th className="pb-1 font-normal">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {timesDoConcurso.map(t => (
                        <tr key={`${t.liga}|${t.time}`} className="border-t border-white/5">
                          <td className="py-0.5 pr-3 text-muted">{t.liga}</td>
                          <td className="py-0.5 pr-3 text-fg font-medium">{t.posicao}º</td>
                          <td className="py-0.5 pr-3 text-fg">{t.time}</td>
                          <td className="py-0.5 pr-3">{t.pontos}</td>
                          <td className="py-0.5 pr-3">{t.jogos}</td>
                          <td className="py-0.5 pr-3">{t.vitorias}-{t.empates}-{t.derrotas}</td>
                          <td className="py-0.5 pr-3">{t.golsPro}:{t.golsContra}</td>
                          <td className="py-0.5">{t.saldo > 0 ? `+${t.saldo}` : t.saldo}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Controles */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">Garantia de acertos</span>
                <select
                  value={garantia}
                  onChange={e => setGarantia(Number(e.target.value))}
                  className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg"
                >
                  {[14, 13, 12, 11, 10, 9].map(g => <option key={g} value={g}>{g} acertos</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">Seed</span>
                <input
                  type="number"
                  value={seed}
                  onChange={e => setSeed(Number(e.target.value) || 0)}
                  className="w-20 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">Máx. apostas (0 = auto)</span>
                <input
                  type="number"
                  value={maxApostas}
                  min={0}
                  onChange={e => setMaxApostas(Math.max(0, Number(e.target.value) || 0))}
                  className="w-24 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted">Classificação no modelo</span>
                <select
                  value={usarClassificacao}
                  onChange={e => {
                    const v = e.target.value as ModoClassificacao;
                    setUsarClassificacao(v);
                    usarClassificacaoRef.current = v;
                    if (dados) void carregarOdds(dados.concurso);
                  }}
                  className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg"
                  title="Auto: usa no concurso atual/próximo e não em concursos passados (evita lookahead)."
                >
                  <option value="auto">Auto</option>
                  <option value="on">Usar</option>
                  <option value="off">Não usar</option>
                </select>
              </label>
              <div className="ml-auto flex items-center gap-3">
                <div className="text-right text-xs text-muted">
                  <div>Seu volante: <strong className="text-fg">{apostasIntegral.toLocaleString('pt-BR')}</strong> apostas</div>
                  <div>R$ {NUM(custoIntegral)}</div>
                </div>
                <button
                  onClick={() => void gerar()}
                  disabled={gerando}
                  className="px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg,#6366f1,#818cf8)' }}
                >
                  {gerando ? 'Gerando...' : 'Gerar sistema reduzido'}
                </button>
              </div>
            </div>
            <div className="mt-2 text-[11px] text-muted">
              {duplos} duplo(s) · {triplos} triplo(s) · preço oficial R$ {PRECO_SIMPLES.toFixed(2)} por aposta simples
              (2^duplos × 3^triplos).
            </div>
            {erroGeracao && (
              <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-200">
                {erroGeracao}
              </div>
            )}
          </div>

          {/* Resultado */}
          {sistema && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
              {semFechamento && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                  Você marcou <strong>1 prognóstico por jogo</strong> (nenhum duplo/triplo). Isso é{' '}
                  <strong>1 aposta simples</strong> — não é um fechamento. Para gerar um sistema reduzido, crie
                  duplos/triplos: clique de novo em um prognóstico para um <strong>duplo</strong> (2 opções) ou marque
                  os três para um <strong>triplo</strong>. Ex.: 5 duplos → volante de 32 apostas; o sistema reduzido
                  costuma cair para ~8 apostas garantindo 13 acertos <em>dentro</em> do volante.
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Card titulo="Apostas reduzidas" valor={sistema.totalApostas.toLocaleString('pt-BR')} />
                <Card titulo="Custo reduzido" valor={`R$ ${NUM(sistema.custo)}`} />
                <Card
                  titulo="Integral (seu volante)"
                  valor={`${(integral?.totalApostas ?? apostasIntegral).toLocaleString('pt-BR')} · R$ ${NUM(integral?.custo ?? custoIntegral)}`}
                />
                <Card
                  titulo="Garantia"
                  valor={semFechamento ? 'volante único' : `${sistema.garantia} acertos`}
                  sub={semFechamento ? '1 aposta simples' : sistema.condicional ? 'condicional ao volante' : 'incondicional'}
                  destaque={semFechamento ? 'warn' : sistema.verificado ? 'ok' : 'warn'}
                />
              </div>

              {semFechamento ? (
                <div className="text-xs text-muted">
                  Cobertura: 1 ponto (o seu palpite). Se acertar os 14, são 14 acertos; cada erro reduz 1.
                  Para ter garantia de 13 com margem, marque duplos/triplos.
                </div>
              ) : (
                <div className="text-xs text-muted">
                  Cobertura verificada: <strong className="text-fg">{sistema.cobertura.cobertos.toLocaleString('pt-BR')}</strong>
                  {' / '}{sistema.cobertura.total.toLocaleString('pt-BR')}
                  {' '}({sistema.cobertura.completo ? '100%' : `${((sistema.cobertura.cobertos / Math.max(1, sistema.cobertura.total)) * 100).toFixed(2)}%`})
                  {sistema.cobertura.piorAcertos >= 0 ? ` · pior caso: ${sistema.cobertura.piorAcertos} acertos` : ''}
                  {sistema.jogosLivres.length > 0 ? ` · jogos livres: ${sistema.jogosLivres.join(', ')}` : ''}
                </div>
              )}

              {!semFechamento && (
                <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2">
                  Garantia CONDICIONAL ao volante: vale para qualquer resultado <em>dentro</em> dos palpites marcados
                  (simples precisam estar certos; duplos/triplos precisam conter o resultado). Cobrir 13 acertos em
                  <em> todos</em> os resultados possíveis exigiria ~165 mil apostas simples (inviável).
                  {aviso ? ` · ${aviso}` : ''}
                </div>
              )}

              {sistema.volantes.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-ink mb-2">Volantes para preencher ({sistema.volantes.length})</div>
                  <div className="max-h-80 overflow-y-auto space-y-1">
                    {sistema.volantes.map((v, idx) => <Volante key={idx} indice={idx + 1} volante={v} />)}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => baixarTxt('volantes')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-all hover:brightness-110"
                  style={{ background: 'linear-gradient(135deg,#10b981,#34d399)' }}
                >
                  ⬇ Baixar .txt (volantes)
                </button>
                <button
                  onClick={() => baixarTxt('simples')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-ink bg-white/5 border border-white/10 hover:bg-white/10"
                >
                  ⬇ Baixar .txt (apostas simples)
                </button>
                <button
                  onClick={() => void rodarBacktest()}
                  disabled={rodandoBacktest}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-ink bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-50"
                >
                  {rodandoBacktest ? 'Rodando backtest...' : 'Backtest (últimos 20 concursos)'}
                </button>
                {melhorAcertoAtual !== null && (
                  <span className="text-xs text-muted">
                    Melhor acerto deste sistema no concurso {dados.concurso}:{' '}
                    <strong className="text-fg">{melhorAcertoAtual}</strong>
                  </span>
                )}
              </div>

              {backtest && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs">
                  <div className="font-semibold text-ink mb-2">
                    Backtest · {backtest.concursos} concursos · custo R$ {NUM(backtest.custoPorConcurso)}/concurso
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
                    <span>Média: <strong className="text-fg">{backtest.media.toFixed(2)}</strong></span>
                    <span>Melhor: <strong className="text-fg">{backtest.melhor}</strong></span>
                    <span>Pior: <strong className="text-fg">{backtest.pior}</strong></span>
                    {backtest.faixas.map(f => (
                      <span key={f.faixa}>≥{f.acertos}: <strong className="text-fg">{f.concursos}</strong> ({f.percentual.toFixed(1)}%)</span>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
                    {backtest.distribuicao.map(d => (
                      <span key={d.acertos}>{d.acertos} acertos: {d.ocorrencias}× ({d.percentual.toFixed(1)}%)</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Conferir contra um concurso (por posição, independente dos times) */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink">Conferir contra um concurso</span>
              <input
                value={confConcurso}
                onChange={e => setConfConcurso(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="nº"
                className="w-24 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg"
              />
              <button
                onClick={() => void conferir({ apostas: sistema?.apostas })}
                disabled={!sistema || conferindo}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg,#6366f1,#818cf8)' }}
              >
                {conferindo ? 'Conferindo...' : 'Conferir sistema'}
              </button>
              <button
                onClick={() => void conferir({ volantes: [palpites] })}
                disabled={conferindo}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-accent-2 border border-[rgba(129,140,248,0.35)] hover:bg-[#818cf8]/10 disabled:opacity-50"
              >
                Conferir meu volante
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={confResultado}
                onChange={e => setConfResultado(e.target.value.toUpperCase().replace(/[^1X2]/g, '').slice(0, JOGOS_LOTECA))}
                placeholder="resultado manual 1X2… (14)"
                className="w-56 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg font-mono tracking-widest"
              />
              <span className="text-[10px] text-muted">
                Opcional: se a Caixa estiver indisponível, cole o resultado oficial (14 posições).
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={apostaManual}
                onChange={e => setApostaManual(e.target.value.toUpperCase().replace(/[^1X2]/g, '').slice(0, JOGOS_LOTECA))}
                placeholder="aposta manual 1X2… (14)"
                className="w-56 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-fg font-mono tracking-widest"
              />
              <button
                onClick={() => void conferir({ manual: apostaManual })}
                disabled={conferindo || apostaManual.length !== JOGOS_LOTECA}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-ink bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-50"
              >
                Conferir aposta manual
              </button>
              <span className="text-[10px] text-muted">
                Comparação por posição (jogo 1..14), independente dos times.
              </span>
            </div>

            {erroConferir && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-200">{erroConferir}</div>
            )}

            {conferencia && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-xs text-muted">
                    Concurso <strong className="text-fg">{conferencia.concurso ?? 'manual'}</strong>
                    {conferencia.data ? ` · ${conferencia.data}` : ''}
                  </span>
                  <span className="text-xs text-muted">
                    melhor acerto: <strong className="text-fg">{conferencia.melhorAcerto}</strong>
                  </span>
                  {conferencia.faixas.map(f => (
                    <span key={f.acertos} className="text-xs text-muted">
                      {f.acertos === 14 ? '14 acertos' : '≥13'}: <strong className="text-fg">{f.quantidade}</strong>
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {conferencia.resultado.map((r, i) => (
                    <span key={i} className="w-7 h-7 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-200 flex items-center justify-center">
                      {r}
                    </span>
                  ))}
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1">
                  {conferencia.apostas.map(a => (
                    <LinhaConferencia key={`a${a.indice}`} rotulo={`Aposta ${a.indice}`} palpites={a.palpites} acertos={a.acertos} />
                  ))}
                  {conferencia.volantes.map(v => (
                    <LinhaConferencia key={`v${v.indice}`} rotulo={`Volante ${v.indice}`} palpites={v.palpites} acertos={v.acertos} />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Resultado oficial */}
          {dados.finalizado && dados.resultados.length === JOGOS_LOTECA && (
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
              <div className="text-xs font-semibold text-emerald-200 mb-1">Resultado oficial</div>
              <div className="flex flex-wrap gap-1.5">
                {dados.resultados.map((r, i) => (
                  <span key={i} className="w-7 h-7 rounded-md bg-white/5 border border-white/10 text-xs font-bold text-fg flex items-center justify-center">
                    {r}
                  </span>
                ))}
              </div>
              {dados.premios.length > 0 && (
                <div className="mt-2 text-[11px] text-muted">
                  {dados.premios.map(p => (
                    <div key={p.faixa}>{p.descricao}: {p.ganhadores.toLocaleString('pt-BR')} ganhador(es) · R$ {NUM(p.valor)}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LinhaOdds({ odd }: { odd: OddsJogo }) {
  const itens: { p: '1' | 'X' | '2'; odd: number; prob: number }[] = [
    { p: '1', odd: odd.oddCasa, prob: odd.casa },
    { p: 'X', odd: odd.oddEmpate, prob: odd.empate },
    { p: '2', odd: odd.oddFora, prob: odd.fora },
  ];
  return (
    <div className="mt-1 ml-8 flex flex-wrap items-center gap-3 text-[10px] text-muted">
      <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">
        odds: {odd.fonte}{odd.neutro ? ' · neutro' : ''}
      </span>
      {itens.map(it => (
        <span key={it.p} className={odd.favorito === it.p ? 'text-accent-2 font-semibold' : ''}>
          {it.p} {it.odd.toFixed(2)} <span className="opacity-70">({(it.prob * 100).toFixed(0)}%)</span>
        </span>
      ))}
    </div>
  );
}

function Card({ titulo, valor, sub, destaque }: { titulo: string; valor: string; sub?: string; destaque?: 'ok' | 'warn' }) {
  return (
    <div className="rounded-xl bg-white/5 p-3 text-center">
      <div className="text-[10px] text-muted">{titulo}</div>
      <div className={`text-base font-bold ${destaque === 'warn' ? 'text-amber-200' : 'text-fg'}`}>{valor}</div>
      {sub && <div className={`text-[10px] ${destaque === 'warn' ? 'text-amber-200' : 'text-muted'}`}>{sub}</div>}
    </div>
  );
}

function rotuloPalpite(p: Prognostico | RestricaoJogo): string {
  return Array.isArray(p) ? (p.length === 1 ? p[0] : p.join('')) : p;
}

function LinhaConferencia({
  rotulo,
  palpites,
  acertos,
}: {
  rotulo: string;
  palpites: (Prognostico | RestricaoJogo)[];
  acertos: number;
}) {
  const cor = acertos >= 14 ? 'text-emerald-300' : acertos >= 13 ? 'text-amber-200' : 'text-muted';
  return (
    <div className="flex items-center gap-2 rounded border border-white/10 bg-white/[0.02] px-2 py-1">
      <span className="text-[10px] text-muted w-16 shrink-0">{rotulo}</span>
      <div className="flex flex-wrap gap-0.5">
        {palpites.map((p, i) => (
          <span
            key={i}
            className="min-w-[18px] h-5 px-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-fg flex items-center justify-center"
            title={`Jogo ${i + 1}`}
          >
            {rotuloPalpite(p)}
          </span>
        ))}
      </div>
      <span className={`ml-auto text-xs font-bold ${cor}`}>{acertos}</span>
    </div>
  );
}

function Volante({ indice, volante }: { indice: number; volante: VolanteLoteca }) {
  const custo = custoBilhete(volante.duplos, volante.triplos);
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5">
      <div className="flex items-center justify-between text-[11px] text-muted mb-1">
        <span className="font-semibold text-ink">#{indice}</span>
        <span>
          {volante.triplos > 0 ? `${volante.triplos}T ` : ''}
          {volante.duplos > 0 ? `${volante.duplos}D ` : ''}
          · {volante.apostasSimples} apostas · R$ {NUM(custo)}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {volante.palpites.map((p, i) => (
          <span
            key={i}
            className={`min-w-[24px] h-6 px-1 rounded text-[11px] font-bold flex items-center justify-center border ${
              p.length > 1 ? 'bg-[#818cf8]/20 text-accent-2 border-[#818cf8]/40' : 'bg-white/5 text-fg border-white/10'
            }`}
            title={`Jogo ${i + 1}`}
          >
            {rotuloConjunto(p)}
          </span>
        ))}
      </div>
    </div>
  );
}
