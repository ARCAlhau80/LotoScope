/**
 * Otimizado 2 — gera uma aposta por dezena ausente na janela.
 *
 * Regra:
 * - universo = todas as dezenas da loteria;
 * - janela = sorteios anteriores ao concurso alvo (o último é o mais recente);
 * - A = dezenas do universo que NÃO saíram em nenhum sorteio da janela;
 * - L2 = união dos DOIS últimos sorteios da janela;
 * - P = (união da janela) \ L2 — dezenas que saíram na janela, exceto as dos
 *   dois últimos sorteios;
 * - cada aposta fixa uma dezena distinta de A e completa com (k − 1) dezenas de P.
 *
 * O preenchimento usa uma ordem circular de P, sem repetir dezena dentro da
 * mesma aposta. A ordem é reembaralhada periodicamente para variar as combinações.
 * O resultado inclui a cobertura de pares de P (métrica do "design": quantos
 * pares de dezenas da janela aparecem juntos em alguma aposta).
 */
/**
 * Monta a janela imediatamente anterior ao concurso alvo.
 *
 * A API `/api/janela-alvo?concurso=base` devolve os sorteios anteriores ao
 * `base`; como o alvo da geração é `base + 1`, o próprio `base` entra como o
 * sorteio mais recente da janela. `slice(-tamanho)` mantém o tamanho pedido.
 */
export function janelaDoAlvo(
  concursos: number[][],
  alvo: number[] | null,
  tamanho: number,
): number[][] {
  const janela = [...concursos];
  if (alvo) janela.push(alvo);
  return janela.slice(-Math.max(1, tamanho));
}

export interface JanelaDraw {
  concurso: number;
  numeros: number[];
}

/**
 * Mesma janela de `janelaDoAlvo`, mas preservando o número do concurso.
 * A janela termina no concurso base (alvo da API de janela = base), que é o
 * sorteio mais recente conhecido para prever base + 1.
 */
export function janelaDrawsDoAlvo(
  concursos: JanelaDraw[],
  alvo: JanelaDraw | null | undefined,
  tamanho: number,
): JanelaDraw[] {
  const janela = [...concursos];
  if (alvo) janela.push(alvo);
  return janela.slice(-Math.max(1, tamanho));
}

export interface SeparacaoJanela {
  uniao: number[];
  ultimoSorteio: number[];
  /** União dos dois últimos sorteios da janela (até 12 dezenas). */
  ultimos2: number[];
  ausentes: number[];
  pool: number[];
}

/**
 * Separa o universo em ausentes (fora da janela) e pool (união da janela sem
 * os DOIS últimos sorteios). Base comum do Otimizado 2 e do Cruzamento.
 */
export function separarJanela(universo: number[], janela: number[][]): SeparacaoJanela {
  const uniaoSet = new Set<number>();
  for (const sorteio of janela) {
    for (const n of sorteio) uniaoSet.add(n);
  }
  const ultimoSorteio = janela[janela.length - 1] ?? [];
  const penultimoSorteio = janela[janela.length - 2] ?? [];
  const ultimos2Set = new Set([...penultimoSorteio, ...ultimoSorteio]);
  return {
    uniao: [...uniaoSet].sort((a, b) => a - b),
    ultimoSorteio: [...ultimoSorteio].sort((a, b) => a - b),
    ultimos2: [...ultimos2Set].sort((a, b) => a - b),
    ausentes: universo.filter(n => !uniaoSet.has(n)).sort((a, b) => a - b),
    pool: [...uniaoSet].filter(n => !ultimos2Set.has(n)).sort((a, b) => a - b),
  };
}

export interface Otimizado2Resultado {
  ok: boolean;
  motivo?: string;
  ausentes: number[];
  ultimoSorteio: number[];
  ultimos2: number[];
  pool: number[];
  apostas: number[][];
  paresCobertos: number;
  paresTotal: number;
}

function preencherBalanceado(
  ausentes: number[],
  pool: number[],
  preencher: number,
  sortear: (itens: number[], quantidade: number) => number[],
): number[][] {
  const apostas: number[][] = [];
  const m = pool.length;
  let ordem = sortear(pool, m);
  let pos = 0;

  for (const ausente of ausentes) {
    const fillers: number[] = [];
    if (pos + preencher <= m) {
      for (let j = 0; j < preencher; j++) fillers.push(ordem[pos + j]);
      pos += preencher;
      if (pos === m) {
        pos = 0;
        ordem = sortear(pool, m);
      }
    } else {
      // Bloco que atravessa o fim da ordem: usa a cauda + o começo e renova
      // a ordem para a próxima aposta. Como o bloco tem no máximo m posições
      // consecutivas (módulo m), não há dezena repetida dentro da aposta.
      for (let j = 0; j < preencher; j++) fillers.push(ordem[(pos + j) % m]);
      pos = 0;
      ordem = sortear(pool, m);
    }
    apostas.push([ausente, ...fillers].sort((a, b) => a - b));
  }
  return apostas;
}

function coberturaPares(apostas: number[][], pool: number[]): { cobertos: number; total: number } {
  const poolSet = new Set(pool);
  const pares = new Set<string>();
  for (const aposta of apostas) {
    const fillers = aposta.filter(n => poolSet.has(n));
    for (let i = 0; i < fillers.length; i++) {
      for (let j = i + 1; j < fillers.length; j++) {
        const a = Math.min(fillers[i], fillers[j]);
        const b = Math.max(fillers[i], fillers[j]);
        pares.add(`${a},${b}`);
      }
    }
  }
  const total = (pool.length * (pool.length - 1)) / 2;
  return { cobertos: pares.size, total };
}

export function gerarApostasOtimizado2(
  universo: number[],
  janela: number[][],
  dezenasPorAposta: number,
  sortear: (itens: number[], quantidade: number) => number[],
): Otimizado2Resultado {
  const base: Otimizado2Resultado = {
    ok: false,
    ausentes: [],
    ultimoSorteio: [],
    ultimos2: [],
    pool: [],
    apostas: [],
    paresCobertos: 0,
    paresTotal: 0,
  };

  if (!Number.isInteger(dezenasPorAposta) || dezenasPorAposta < 2) {
    return { ...base, motivo: 'A aposta precisa ter ao menos 2 dezenas.' };
  }
  if (janela.length === 0) {
    return { ...base, motivo: 'Janela vazia: escolha ao menos um concurso anterior ao alvo.' };
  }

  const { ultimoSorteio, ultimos2, ausentes, pool } = separarJanela(universo, janela);
  const preencher = dezenasPorAposta - 1;

  if (ausentes.length === 0) {
    return {
      ...base,
      ausentes,
      ultimoSorteio,
      ultimos2,
      pool,
      motivo: 'Todas as dezenas do universo saíram na janela; não há ausente para fixar.',
    };
  }
  if (pool.length < preencher) {
    return {
      ...base,
      ausentes,
      ultimoSorteio,
      ultimos2,
      pool,
      motivo:
        `A janela sem os dois últimos sorteios tem ${pool.length} dezena(s); ` +
        `são necessárias ${preencher} para completar cada aposta.`,
    };
  }

  const apostas = preencherBalanceado(ausentes, pool, preencher, sortear);
  const { cobertos, total } = coberturaPares(apostas, pool);
  return {
    ok: true,
    ausentes,
    ultimoSorteio,
    ultimos2,
    pool,
    apostas,
    paresCobertos: cobertos,
    paresTotal: total,
  };
}
