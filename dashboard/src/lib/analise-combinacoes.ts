/**
 * Top combinações (duplas, ternos e quadras) dentro de uma janela de concursos.
 *
 * Função pura: recebe os sorteios, a janela e o alvo; não acessa banco/rede.
 * Segue o mesmo conceito do "Concurso base / Janela" do dashboard: a janela são
 * os N concursos imediatamente ANTERIORES ao alvo (o alvo não entra na contagem).
 * Sem janela ("Geral"), conta todo o histórico.
 */

export interface SorteioCombinacoes {
  concurso: number;
  numeros: number[];
}

export interface CombinacaoItem {
  numeros: number[];
  /** Representação "01-02-03". */
  rotulo: string;
  /** Quantos concursos da janela continham a combinação. */
  count: number;
  /** % dos concursos da janela que continham a combinação. */
  pct: number;
  /** Concurso da última aparição dentro da janela. */
  ultimoConcurso: number;
  /** Quantos concursos atrás foi a última aparição (0 = último concurso). */
  atraso: number;
}

export interface BlocoCombinacoes {
  tamanho: number;
  rotulo: string;
  /** Quantas combinações distintas apareceram na janela. */
  totalCombinacoes: number;
  itens: CombinacaoItem[];
}

export interface CombinacoesReport {
  /** Janela efetivamente usada (limitada ao histórico disponível). */
  janela: number;
  /** Janela pedida pela UI. */
  janelaSolicitada: number;
  /** false = "Geral" (todo o histórico, sem alvo). */
  usarJanela: boolean;
  total_concursos: number;
  numeros_por_jogo: number;
  total_numeros: number;
  concursoInicio: number;
  concursoFim: number;
  /** Alvo (concurso base); null em "Geral". */
  concursoAlvo: number | null;
  /** Dezenas sorteadas no concurso alvo (para destacar nas combinações). */
  numerosAlvo: number[];
  top: number;
  tamanhos: BlocoCombinacoes[];
}

const TAMANHOS = [
  { tamanho: 2, rotulo: 'Duplas' },
  { tamanho: 3, rotulo: 'Ternos' },
  { tamanho: 4, rotulo: 'Quadras' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

function gerarCombinacoes(nums: number[], tamanho: number, cb: (combo: number[]) => void): void {
  const combo: number[] = [];
  const rec = (inicio: number) => {
    if (combo.length === tamanho) {
      cb([...combo]);
      return;
    }
    const faltam = tamanho - combo.length;
    for (let i = inicio; i <= nums.length - faltam; i++) {
      combo.push(nums[i]);
      rec(i + 1);
      combo.pop();
    }
  };
  rec(0);
}

export function analisarCombinacoes(
  resultados: SorteioCombinacoes[],
  totalNumeros: number,
  janela: number,
  top = 20,
  alvo?: number,
  usarJanela = true,
): CombinacoesReport {
  // janela = 0 → janela TOTAL: todos os concursos anteriores ao alvo
  // (sem teto). Sem alvo, vale tudo antes do último concurso.
  const janelaNormalizada = Number.isFinite(janela) ? Math.floor(janela) : 30;
  const janelaTotal = janelaNormalizada <= 0;
  const janelaSolicitada = janelaTotal ? 0 : janelaNormalizada >= 2 ? janelaNormalizada : 30;
  const limiteTop = Number.isFinite(top) && top >= 1 ? Math.floor(top) : 20;
  const ultimo = resultados.length > 0 ? resultados[resultados.length - 1].concurso : 0;
  const alvoEfetivo = usarJanela
    ? Number.isFinite(alvo) && (alvo as number) > 0
      ? Math.floor(alvo as number)
      : ultimo || null
    : null;
  const anteriores = alvoEfetivo != null ? resultados.filter((r) => r.concurso < alvoEfetivo) : resultados;
  const usados = usarJanela
    ? (janelaTotal ? anteriores : anteriores.slice(-janelaSolicitada))
    : resultados;
  const n = usados.length;

  if (n === 0) {
    return {
      janela: 0,
      janelaSolicitada,
      usarJanela,
      total_concursos: 0,
      numeros_por_jogo: 0,
      total_numeros: totalNumeros,
      concursoInicio: 0,
      concursoFim: 0,
      concursoAlvo: alvoEfetivo,
      numerosAlvo: [],
      top: limiteTop,
      tamanhos: TAMANHOS.map(({ tamanho, rotulo }) => ({
        tamanho,
        rotulo,
        totalCombinacoes: 0,
        itens: [],
      })),
    };
  }

  const sorteioAlvo = alvoEfetivo != null ? resultados.find((r) => r.concurso === alvoEfetivo) : undefined;
  const numerosAlvo = sorteioAlvo ? [...new Set(sorteioAlvo.numeros)].sort((a, b) => a - b) : [];

  const tamanhos = TAMANHOS.map(({ tamanho, rotulo }) => {
    const mapa = new Map<string, { numeros: number[]; count: number; lastIndex: number }>();

    for (let i = 0; i < usados.length; i++) {
      const nums = [...new Set(usados[i].numeros)].sort((a, b) => a - b);
      if (nums.length < tamanho) continue;
      gerarCombinacoes(nums, tamanho, (combo) => {
        const chave = combo.join('-');
        const atual = mapa.get(chave);
        if (atual) {
          atual.count++;
          atual.lastIndex = i;
        } else {
          mapa.set(chave, { numeros: combo, count: 1, lastIndex: i });
        }
      });
    }

    const itens: CombinacaoItem[] = [...mapa.values()]
      .map((v) => ({
        numeros: v.numeros,
        rotulo: v.numeros.map(pad2).join('-'),
        count: v.count,
        pct: Math.round((v.count / n) * 10000) / 100,
        ultimoConcurso: usados[v.lastIndex].concurso,
        atraso: n - 1 - v.lastIndex,
      }))
      .sort((a, b) => b.count - a.count || a.atraso - b.atraso || a.rotulo.localeCompare(b.rotulo))
      .slice(0, limiteTop);

    return { tamanho, rotulo, totalCombinacoes: mapa.size, itens };
  });

  return {
    janela: n,
    janelaSolicitada,
    usarJanela,
    total_concursos: n,
    numeros_por_jogo: usados[0]?.numeros.length ?? 0,
    total_numeros: totalNumeros,
    concursoInicio: usados[0].concurso,
    concursoFim: usados[n - 1].concurso,
    concursoAlvo: alvoEfetivo,
    numerosAlvo,
    top: limiteTop,
    tamanhos,
  };
}
