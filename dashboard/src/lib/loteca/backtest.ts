import { acertosAposta, FAIXAS_LOTECA, PRECO_SIMPLES } from './regras';
import type { ConcursoLoteca, Prognostico } from './tipos';
import { JOGOS_LOTECA } from './tipos';

export interface DistribuicaoAcertos {
  acertos: number;
  ocorrencias: number;
  percentual: number;
}

export interface FaixaBacktest {
  faixa: number;
  acertos: number;
  nome: string;
  concursos: number;
  percentual: number;
}

export interface BacktestLotecaResultado {
  concursos: number;
  custoPorConcurso: number;
  /** Distribuição do MELHOR acerto de alguma aposta em cada concurso. */
  distribuicao: DistribuicaoAcertos[];
  faixas: FaixaBacktest[];
  melhor: number;
  pior: number;
  media: number;
}

/** Melhor número de acertos entre as apostas contra um resultado. */
export function melhorAcertoDoConcurso(apostas: Prognostico[][], resultado: Prognostico[]): number {
  let melhor = 0;
  for (const ap of apostas) {
    const n = acertosAposta(ap, resultado);
    if (n > melhor) melhor = n;
  }
  return melhor;
}

export function backtestSistema(
  apostas: Prognostico[][],
  concursos: ConcursoLoteca[],
): BacktestLotecaResultado {
  const finais = concursos.filter(c => c.finalizado && c.resultados.length === JOGOS_LOTECA);
  const contagem = new Map<number, number>();
  let soma = 0;
  let melhor = -1;
  let pior = JOGOS_LOTECA + 1;

  for (const c of finais) {
    const m = melhorAcertoDoConcurso(apostas, c.resultados);
    contagem.set(m, (contagem.get(m) ?? 0) + 1);
    soma += m;
    if (m > melhor) melhor = m;
    if (m < pior) pior = m;
  }

  const n = finais.length;
  const distribuicao: DistribuicaoAcertos[] = [];
  for (let a = 0; a <= JOGOS_LOTECA; a++) {
    const ocorrencias = contagem.get(a) ?? 0;
    if (ocorrencias > 0) {
      distribuicao.push({
        acertos: a,
        ocorrencias,
        percentual: n > 0 ? (ocorrencias / n) * 100 : 0,
      });
    }
  }

  const faixas: FaixaBacktest[] = FAIXAS_LOTECA.map(f => {
    // "Pelo menos" o acerto da faixa (14 e 13).
    const concursos = finais.filter(c => melhorAcertoDoConcurso(apostas, c.resultados) >= f.acertos).length;
    return {
      faixa: f.faixa,
      acertos: f.acertos,
      nome: f.nome,
      concursos,
      percentual: n > 0 ? (concursos / n) * 100 : 0,
    };
  });

  return {
    concursos: n,
    custoPorConcurso: apostas.length * PRECO_SIMPLES,
    distribuicao,
    faixas,
    melhor: n > 0 ? melhor : -1,
    pior: n > 0 ? pior : -1,
    media: n > 0 ? soma / n : 0,
  };
}
