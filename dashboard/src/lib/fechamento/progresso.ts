/**
 * Armazenamento em memória do progresso do fechamento.
 * Fica em globalThis para ser compartilhado entre as rotas /api/fechamento
 * (POST) e /api/fechamento/progresso (GET) no mesmo processo Node.
 */
export type FechamentoProgressoStatus = 'rodando' | 'concluido' | 'erro';

export interface FechamentoProgresso {
  id: string;
  status: FechamentoProgressoStatus;
  etapa: string;
  mensagem: string | null;
  /** Progresso opcional em etapas contáveis (ex.: seed 2 de 20). */
  atual: number | null;
  total: number | null;
  /** 0..100 ou null quando a barra é indeterminada. */
  pct: number | null;
  iniciadoEm: string;
  atualizadoEm: string;
  tempoMs: number | null;
  erro: string | null;
  resumo: Record<string, unknown> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __lotoScopeFechamentoProgresso: Map<string, FechamentoProgresso> | undefined;
}

function store(): Map<string, FechamentoProgresso> {
  if (!globalThis.__lotoScopeFechamentoProgresso) {
    globalThis.__lotoScopeFechamentoProgresso = new Map();
  }
  return globalThis.__lotoScopeFechamentoProgresso;
}

export function iniciarProgresso(
  id: string | null | undefined,
  dados: Partial<Pick<FechamentoProgresso, 'etapa' | 'mensagem' | 'atual' | 'total' | 'pct'>> = {},
): FechamentoProgresso | null {
  if (!id) return null;
  limparProgressosAntigos();
  const agora = new Date().toISOString();
  const p: FechamentoProgresso = {
    id,
    status: 'rodando',
    etapa: dados.etapa ?? 'Iniciando',
    mensagem: dados.mensagem ?? null,
    atual: dados.atual ?? null,
    total: dados.total ?? null,
    pct: dados.pct ?? null,
    iniciadoEm: agora,
    atualizadoEm: agora,
    tempoMs: null,
    erro: null,
    resumo: null,
  };
  store().set(id, p);
  return p;
}

export function atualizarProgresso(
  id: string | null | undefined,
  dados: Partial<Pick<FechamentoProgresso, 'etapa' | 'mensagem' | 'atual' | 'total' | 'pct'>>,
): FechamentoProgresso | null {
  if (!id) return null;
  const mapa = store();
  const atual = mapa.get(id);
  if (!atual) return iniciarProgresso(id, dados);
  const proximo: FechamentoProgresso = {
    ...atual,
    ...dados,
    status: 'rodando',
    atualizadoEm: new Date().toISOString(),
  };
  mapa.set(id, proximo);
  return proximo;
}

export function finalizarProgresso(
  id: string | null | undefined,
  dados: {
    status: 'concluido' | 'erro';
    etapa?: string;
    mensagem?: string | null;
    erro?: string | null;
    resumo?: Record<string, unknown> | null;
  },
): FechamentoProgresso | null {
  if (!id) return null;
  const mapa = store();
  const atual = mapa.get(id);
  const agora = new Date().toISOString();
  const inicio = atual ? new Date(atual.iniciadoEm).getTime() : Date.now();
  const proximo: FechamentoProgresso = {
    ...(atual ?? {
      id,
      etapa: 'Concluído',
      mensagem: null,
      atual: null,
      total: null,
      pct: 100,
      iniciadoEm: agora,
      resumo: null,
    }),
    status: dados.status,
    etapa: dados.etapa ?? (dados.status === 'concluido' ? 'Concluído' : 'Erro'),
    mensagem: dados.mensagem ?? atual?.mensagem ?? null,
    erro: dados.erro ?? null,
    pct: dados.status === 'concluido' ? 100 : (atual?.pct ?? null),
    resumo: dados.resumo ?? atual?.resumo ?? null,
    atualizadoEm: agora,
    tempoMs: Math.max(0, Date.now() - inicio),
  };
  mapa.set(id, proximo);
  return proximo;
}

export function obterProgresso(id: string): FechamentoProgresso | null {
  return store().get(id) ?? null;
}

/** Evita crescimento indefinido do mapa em memória (mantém 15 min). */
export function limparProgressosAntigos(maxIdadeMs = 15 * 60_000): void {
  const mapa = store();
  if (mapa.size === 0) return;
  const corte = Date.now() - maxIdadeMs;
  for (const [id, p] of mapa) {
    const ts = new Date(p.atualizadoEm).getTime();
    if (Number.isFinite(ts) && ts < corte) mapa.delete(id);
  }
}
