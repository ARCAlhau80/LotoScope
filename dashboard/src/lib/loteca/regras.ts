import type { Prognostico, RestricaoJogo, VolanteLoteca } from './tipos';
import { PROGNOSTICOS } from './tipos';

/** Preço de uma aposta simples (1 prognóstico por jogo): R$ 2,00. */
export const PRECO_SIMPLES = 2.0;

/** Faixas de premiação oficiais. */
export const FAIXAS_LOTECA = [
  { faixa: 1, acertos: 14, nome: '1ª (14 acertos)' },
  { faixa: 2, acertos: 13, nome: '2ª (13 acertos)' },
] as const;

/** Deriva o prognóstico 1/X/2 a partir do placar. */
export function derivarPrognostico(
  golCasa: number | null | undefined,
  golFora: number | null | undefined,
): Prognostico | null {
  if (golCasa == null || golFora == null) return null;
  if (golCasa > golFora) return '1';
  if (golCasa < golFora) return '2';
  return 'X';
}

/** Data BR (dd/mm/aaaa) ou ISO → ISO (aaaa-mm-dd), ou null. */
export function normalizarData(valor: unknown): string | null {
  if (valor == null) return null;
  if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  const s = String(valor).trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T].*)?$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Normaliza uma restrição: subconjunto não vazio de 1/X/2, sem duplicatas. */
export function normalizarRestricao(valor: unknown): RestricaoJogo {
  const arr = Array.isArray(valor) ? valor : [valor];
  const vistos = new Set<Prognostico>();
  for (const v of arr) {
    const p = String(v).trim().toUpperCase();
    if (p === '1' || p === 'X' || p === '2') vistos.add(p as Prognostico);
  }
  if (vistos.size === 0) return ['1'];
  return PROGNOSTICOS.filter((p) => vistos.has(p));
}

export function contarDuplosTriplos(palpites: RestricaoJogo[]): {
  duplos: number;
  triplos: number;
} {
  let duplos = 0;
  let triplos = 0;
  for (const p of palpites) {
    if (p.length === 2) duplos++;
    else if (p.length === 3) triplos++;
  }
  return { duplos, triplos };
}

/** Custo de um volante: R$ 2,00 × 2^duplos × 3^triplos. */
export function custoBilhete(duplos: number, triplos: number): number {
  return PRECO_SIMPLES * Math.pow(2, duplos) * Math.pow(3, triplos);
}

export function custoVolante(volante: Pick<VolanteLoteca, 'duplos' | 'triplos'>): number {
  return custoBilhete(volante.duplos, volante.triplos);
}

/** Expande um volante (palpites com duplos/triplos) em apostas simples. */
export function expandirVolante(palpites: RestricaoJogo[]): Prognostico[][] {
  let acc: Prognostico[][] = [[]];
  for (const opcoes of palpites) {
    const prox: Prognostico[][] = [];
    for (const prefixo of acc) for (const op of opcoes) prox.push([...prefixo, op]);
    acc = prox;
  }
  return acc;
}

/** Número de acertos de uma aposta simples contra um resultado. */
export function acertosAposta(aposta: Prognostico[], resultado: Prognostico[]): number {
  let n = 0;
  for (let i = 0; i < aposta.length; i++) if (aposta[i] === resultado[i]) n++;
  return n;
}

/** Acertos de um volante (duplos/triplos contam se o resultado está no conjunto). */
export function acertosVolante(palpites: RestricaoJogo[], resultado: Prognostico[]): number {
  let n = 0;
  for (let i = 0; i < palpites.length; i++) if (palpites[i].includes(resultado[i])) n++;
  return n;
}

/** Custo total de um conjunto de apostas simples. */
export function custoApostas(apostas: Prognostico[][]): number {
  return apostas.length * PRECO_SIMPLES;
}
