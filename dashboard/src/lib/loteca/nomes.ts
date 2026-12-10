/** Normalização e casamento de nomes de times entre fontes (Caixa × ESPN). */

const STOP = new Set(['FC', 'CF', 'SC', 'AC', 'AF', 'CD', 'EC', 'SE', 'SP', 'DE', 'DO', 'DA', 'DOS', 'DAS']);

/** Exônimos/grafias que a Caixa usa e a ESPN não (ou vice-versa). */
const EXONIMOS: Record<string, string> = {
  MILAO: 'MILAN',
  MARSELHA: 'MARSEILLE',
  MUNIQUE: 'MUNICH',
  TURIM: 'TURIN',
  GENOVA: 'GENOA',
  NAPOLES: 'NAPOLI',
  SEVILHA: 'SEVILLA',
  LISBOA: 'LISBON',
  VARSOVIA: 'WARSAW',
  ATENAS: 'ATHENS',
  OLYMP: 'OLYMPIQUE',
  BORDEO: 'BORDEAUX',
  PRAGA: 'PRAGUE',
};

/** Nomes completos equivalentes (sigla → nome usado pela ESPN). */
const ALIAS: Record<string, string> = {
  PSG: 'PARIS SAINT GERMAIN',
  'PARIS SG': 'PARIS SAINT GERMAIN',
};

export function normalizarNomeTime(nome: string): string {
  const base = (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ');
  const canon = base
    .split(/\s+/)
    .filter((t) => t && !STOP.has(t))
    .map((t) => EXONIMOS[t] ?? t)
    .join(' ')
    .trim();
  return ALIAS[canon] ?? canon;
}

export function tokensNome(nome: string): string[] {
  return normalizarNomeTime(nome)
    .split(' ')
    .filter((t) => t.length >= 3);
}

function tokenCasa(a: string, b: string): boolean {
  if (a === b) return true;
  // Prefixo comum (ex.: OLYMP × OLYMPIQUE), só para tokens longos.
  if (a.length >= 4 && b.length >= 4) return a.startsWith(b) || b.startsWith(a);
  return false;
}

/** Similaridade 0..1 entre dois nomes de time. */
export function pontuarNome(a: string, b: string): number {
  const na = normalizarNomeTime(a);
  const nb = normalizarNomeTime(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.9;
  const ta = tokensNome(a);
  const tb = tokensNome(b);
  if (!ta.length || !tb.length) return 0;
  const inter = ta.filter((x) => tb.some((y) => tokenCasa(x, y))).length;
  return inter / Math.min(ta.length, tb.length);
}

export function casarNomeTime(a: string, b: string): boolean {
  return pontuarNome(a, b) >= 0.6;
}
