import { carregarConcursoLotecaDb, carregarHistoricoLotecaDb } from '../database';
import { derivarPrognostico, normalizarData } from './regras';
import type { ConcursoLoteca, JogoLoteca, PremioFaixaLoteca, Prognostico } from './tipos';
import { JOGOS_LOTECA } from './tipos';

/**
 * Cliente da API pública da Caixa para a Loteca.
 *
 * Endpoint validado:
 *   GET https://servicebus2.caixa.gov.br/portaldeloterias/api/loteca
 *   GET https://servicebus2.caixa.gov.br/portaldeloterias/api/loteca/{concurso}
 *
 * A Caixa NÃO devolve `listaDezenas` para a Loteca; o resultado 1/X/2 é
 * derivado do placar (`nuGolEquipeUm` × `nuGolEquipeDois`).
 */

const BASE = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/loteca';
const TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  at: number;
  data: ConcursoLoteca;
  ttl: number;
}

const TTL_FINALIZADO_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, CacheEntry>();

function chaveCache(concurso?: number): string {
  return concurso ? String(concurso) : 'latest';
}

let histCache: { at: number; data: ConcursoLoteca[] } | null = null;
const HIST_TTL_MS = 30 * 60 * 1000;

let progCache: { at: number; data: ConcursoLoteca[] } | null = null;
const PROG_TTL_MS = 10 * 60 * 1000;

export function limparCacheLoteca(): void {
  cache.clear();
  histCache = null;
  progCache = null;
}

async function fetchJson(url: string): Promise<any> {
  let ultimoErro: Error | null = null;
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LotoScope/1.0)',
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (res.ok) return res.json();
    ultimoErro = new Error(`Caixa respondeu HTTP ${res.status} para ${url}`);
    // 403 é bloqueio de WAF: repetir não ajuda. 429/5xx podem ser transitórios.
    if (res.status !== 429 && res.status < 500) throw ultimoErro;
    await new Promise(r => setTimeout(r, 600 * (tentativa + 1)));
  }
  throw ultimoErro ?? new Error(`Falha ao consultar ${url}`);
}

export function parseConcursoCaixa(j: any): ConcursoLoteca {
  const numero = Number(j?.numero ?? 0);
  const data = normalizarData(j?.dataApuracao);
  const rawJogos: any[] = Array.isArray(j?.listaResultadoEquipeEsportiva)
    ? j.listaResultadoEquipeEsportiva
    : [];

  const jogos: JogoLoteca[] = rawJogos
    .map((g: any) => {
      const golCasa = g?.nuGolEquipeUm == null ? null : Number(g.nuGolEquipeUm);
      const golFora = g?.nuGolEquipeDois == null ? null : Number(g.nuGolEquipeDois);
      return {
        sequencial: Number(g?.nuSequencial ?? 0),
        mandante: String(g?.nomeEquipeUm ?? '').trim(),
        visitante: String(g?.nomeEquipeDois ?? '').trim(),
        campeonato: String(g?.nomeCampeonato ?? '').trim(),
        data: normalizarData(g?.dtJogo),
        golCasa,
        golFora,
        resultado: derivarPrognostico(golCasa, golFora),
        sorteado: Number(g?.icSorteioResultado ?? 0) === 1,
      };
    })
    .sort((a, b) => a.sequencial - b.sequencial);

  const hoje = new Date().toISOString().slice(0, 10);
  const todosComPlacar = jogos.length === JOGOS_LOTECA && jogos.every(g => g.resultado !== null);
  const finalizado = Boolean(data && data <= hoje && todosComPlacar);

  const resultados: Prognostico[] = finalizado
    ? jogos.map(g => g.resultado as Prognostico)
    : [];

  const premios: PremioFaixaLoteca[] = (Array.isArray(j?.listaRateioPremio) ? j.listaRateioPremio : [])
    .map((p: any) => ({
      faixa: Number(p?.faixa ?? 0),
      descricao: String(p?.descricaoFaixa ?? '').trim(),
      ganhadores: Number(p?.numeroDeGanhadores ?? 0),
      valor: Number(p?.valorPremio ?? 0),
    }))
    .sort((a: PremioFaixaLoteca, b: PremioFaixaLoteca) => a.faixa - b.faixa);

  return {
    concurso: numero,
    data,
    concursoProximo: j?.numeroConcursoProximo == null ? null : Number(j.numeroConcursoProximo),
    dataProximo: normalizarData(j?.dataProximoConcurso),
    jogos,
    resultados,
    finalizado,
    premios,
    origem: 'caixa',
  };
}

/**
 * Programação dos próximos concursos (fixtures sem resultado).
 * GET .../api/loteca/programacao → array com `listaJogos` de cada concurso.
 */
export function parseProgramacaoCaixa(arr: any): ConcursoLoteca[] {
  const items: any[] = Array.isArray(arr) ? arr : [];
  const saida: ConcursoLoteca[] = [];

  for (const it of items) {
    const rawJogos: any[] = Array.isArray(it?.listaJogos) ? it.listaJogos : [];
    const jogos: JogoLoteca[] = rawJogos
      .map((g: any) => ({
        sequencial: Number(g?.nuSequencial ?? 0),
        mandante: String(g?.nomeEquipeUm ?? '').trim(),
        visitante: String(g?.nomeEquipeDois ?? '').trim(),
        campeonato: String(g?.nomeCampeonato ?? '').trim(),
        data: normalizarData(g?.dtJogo),
        // Jogo futuro ainda não tem placar: não tratar 0×0 como resultado.
        golCasa: null,
        golFora: null,
        resultado: null,
        sorteado: false,
      }))
      .sort((a, b) => a.sequencial - b.sequencial);

    const concurso = Number(it?.nuConcurso ?? 0);
    if (!concurso || jogos.length !== JOGOS_LOTECA) continue;

    saida.push({
      concurso,
      data: normalizarData(it?.dataProximoConcurso ?? it?.dataFimRealizacaoJogos),
      concursoProximo: null,
      dataProximo: null,
      jogos,
      resultados: [],
      finalizado: false,
      premios: [],
      origem: 'caixa',
      dataFimApostas: normalizarData(it?.dataFimApostas),
      horarioFimApostas: it?.horarioFimApostas == null ? null : String(it.horarioFimApostas),
      dataInicioRealizacaoJogos: normalizarData(it?.dataInicioRealizacaoJogos),
      dataFimRealizacaoJogos: normalizarData(it?.dataFimRealizacaoJogos),
      programado: true,
    });
  }

  saida.sort((a, b) => a.concurso - b.concurso);
  for (let i = 0; i < saida.length; i++) {
    saida[i].concursoProximo = saida[i + 1]?.concurso ?? null;
    saida[i].dataProximo = saida[i + 1]?.data ?? null;
  }
  return saida;
}

export async function fetchProgramacao(opts?: { refresh?: boolean }): Promise<ConcursoLoteca[]> {
  const agora = Date.now();
  if (!opts?.refresh && progCache && agora - progCache.at < PROG_TTL_MS) return progCache.data;
  const json = await fetchJson(`${BASE}/programacao`);
  const data = parseProgramacaoCaixa(json);
  progCache = { at: agora, data };
  return data;
}

/**
 * Concurso "atual": o primeiro da programação cuja janela de apostas ainda não
 * fechou; se todos fecharam, o mais recente. Cai no último sorteado se a
 * programação estiver indisponível.
 */
export async function fetchConcursoAtual(): Promise<ConcursoLoteca> {
  try {
    const prog = await fetchProgramacao();
    if (prog.length) {
      const agora = new Date();
      const hoje = agora.toLocaleDateString('en-CA'); // YYYY-MM-DD local
      const hora = agora.getHours();
      const aberto = prog.find(c => {
        const fim = c.dataFimApostas ?? c.dataFimRealizacaoJogos ?? c.data ?? '';
        if (fim > hoje) return true;
        if (fim < hoje) return false;
        // No mesmo dia, respeita a hora de fechamento (ex.: 13h).
        const h = Number(c.horarioFimApostas);
        return Number.isFinite(h) && c.horarioFimApostas != null ? hora < h : true;
      });
      if (aberto) return aberto;
      // Programação inteira já fechou: cai no último concurso sorteado.
    }
  } catch {
    /* cai no último sorteado */
  }
  try {
    return await fetchConcursoCaixa();
  } catch {
    const db = await carregarHistoricoLotecaDb(1);
    if (db.length) return db[db.length - 1];
    throw new Error('Sem programação e sem histórico no banco.');
  }
}

/**
 * Último concurso efetivamente sorteado. A API "latest" às vezes fica um
 * concurso atrás; aqui sondamos a programação e checamos o anterior.
 */
export async function fetchUltimoSorteado(): Promise<ConcursoLoteca> {
  try {
    const prog = await fetchProgramacao();
    if (prog.length) {
      const candidato = prog[0].concurso - 1;
      if (candidato > 0) {
        try {
          const d = await fetchConcursoCaixa(candidato);
          if (d.finalizado) return d;
        } catch {
          /* segue */
        }
      }
    }
  } catch {
    /* segue */
  }
  try {
    return await fetchConcursoCaixa();
  } catch {
    const db = await carregarHistoricoLotecaDb(1);
    if (db.length) return db[db.length - 1];
    throw new Error('Sem concurso sorteado disponível (Caixa e banco vazios).');
  }
}

export async function fetchConcursoCaixa(concurso?: number, opts?: { cache?: boolean }): Promise<ConcursoLoteca> {
  const usarCache = opts?.cache !== false;
  const key = chaveCache(concurso);
  const agora = Date.now();
  if (usarCache) {
    const hit = cache.get(key);
    if (hit && agora - hit.at < hit.ttl) return { ...hit.data, origem: 'cache' };
  }

  const url = concurso ? `${BASE}/${concurso}` : BASE;
  let json: any;
  try {
    json = await fetchJson(url);
  } catch (e) {
    if (concurso) {
      // Concurso futuro ainda não tem endpoint próprio: busca na programação.
      try {
        const prog = await fetchProgramacao();
        const achado = prog.find(c => c.concurso === concurso);
        if (achado) {
          cache.set(key, { at: agora, data: achado, ttl: TTL_MS });
          return achado;
        }
      } catch {
        /* tenta o banco */
      }
      // Concurso passado: histórico persistido no banco (funciona sem a Caixa).
      const doBanco = await carregarConcursoLotecaDb(concurso);
      if (doBanco) {
        cache.set(key, { at: agora, data: doBanco, ttl: TTL_FINALIZADO_MS });
        return doBanco;
      }
    }
    throw e;
  }
  const data = parseConcursoCaixa(json);
  if (data.jogos.length !== JOGOS_LOTECA) {
    throw new Error(`Concurso ${data.concurso} veio com ${data.jogos.length} jogos (esperado ${JOGOS_LOTECA}).`);
  }
  // Só a chave pedida é cacheada. NÃO sobrescrever 'latest' ao buscar um
  // concurso específico: isso corromperia o histórico/modelo de odds.
  // Resultados finalizados não mudam: cache longo (6h) reduz chamadas à Caixa.
  cache.set(key, { at: agora, data, ttl: data.finalizado ? TTL_FINALIZADO_MS : TTL_MS });
  return data;
}

/**
 * Histórico recente com cache de 30 min (usado pelo modelo de odds e backtest).
 * A primeira chamada baixa os concursos da Caixa; as seguintes reaproveitam.
 */
export async function fetchHistoricoRecente(quantidade = 50): Promise<ConcursoLoteca[]> {
  const agora = Date.now();
  if (histCache && agora - histCache.at < HIST_TTL_MS && histCache.data.length >= quantidade) {
    return histCache.data.slice(-quantidade);
  }
  // Banco primeiro: histórico estável e independente da disponibilidade da Caixa.
  const doBanco = await carregarHistoricoLotecaDb(Math.max(quantidade, 50));
  if (doBanco.length >= Math.min(quantidade, 10)) {
    histCache = { at: agora, data: doBanco };
    return doBanco.slice(-quantidade);
  }
  const ultimo = await fetchUltimoSorteado();
  const data = await fetchHistoricoCaixa(ultimo.concurso, Math.max(quantidade, 50));
  histCache = { at: agora, data };
  return data.slice(-quantidade);
}

/** Busca os N concursos anteriores (para backtest). Falhas pontuais são ignoradas. */
export async function fetchHistoricoCaixa(
  ultimo: number,
  quantidade: number,
  opts?: { delayMs?: number; concorrencia?: number },
): Promise<ConcursoLoteca[]> {
  const inicio = Math.max(1, ultimo - quantidade + 1);
  const numeros: number[] = [];
  for (let c = inicio; c <= ultimo; c++) numeros.push(c);

  const concorrencia = Math.max(1, Math.min(8, opts?.concorrencia ?? 4));
  const delayMs = opts?.delayMs ?? 0;
  const saida: ConcursoLoteca[] = [];

  for (let i = 0; i < numeros.length; i += concorrencia) {
    const bloco = numeros.slice(i, i + concorrencia);
    const resultados = await Promise.allSettled(bloco.map(c => fetchConcursoCaixa(c)));
    for (const r of resultados) {
      if (r.status === 'fulfilled' && r.value.finalizado) saida.push(r.value);
    }
    if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
  }

  return saida.sort((a, b) => a.concurso - b.concurso);
}
