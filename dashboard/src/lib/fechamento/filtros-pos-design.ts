/**
 * Filtros aplicados DEPOIS do design (pós-design).
 *
 * O design L(v,k,m,t) é gerado/validado primeiro; só então as apostas prontas
 * passam pelos filtros de tela (repetidas do último concurso, categorias,
 * comparativo etc.). Cada filtro é aplicado em sequência e o quantitativo de
 * apostas removidas é registrado, para que a UI saiba exatamente qual filtro
 * esvaziou o conjunto em vez de mostrar só "nenhuma aposta sobrou".
 *
 * Importante: podar apostas de um design mínimo reduz a cobertura sobre o
 * universo de sorteios. Este módulo só faz a filtragem e o diagnóstico; a
 * decisão de reparar a cobertura (reamostrar blocos válidos) fica no chamador.
 */

export interface EtapaFiltro {
  /** Rótulo exibido na UI/diagnóstico (ex.: "Repetidas do último concurso (7-10)"). */
  nome: string;
  /** true se a aposta passa neste filtro. */
  aceita: (aposta: number[]) => boolean;
}

export interface EtapaFiltroResultado {
  nome: string;
  removidas: number;
  restantes: number;
}

export interface FiltragemResultado {
  apostas: number[][];
  etapas: EtapaFiltroResultado[];
  /** Nome do filtro que zerou o conjunto (ou null quando sobrou ao menos 1). */
  vazioEm: string | null;
}

/**
 * Aplica os filtros em ordem, parando no primeiro que zerar o conjunto.
 * Não muta a entrada.
 */
export function aplicarFiltrosSequencial(
  apostas: number[][],
  etapas: EtapaFiltro[],
): FiltragemResultado {
  let atual = apostas;
  const resultado: EtapaFiltroResultado[] = [];
  let vazioEm: string | null = null;

  for (const etapa of etapas) {
    const antes = atual.length;
    const filtradas = atual.filter(etapa.aceita);
    resultado.push({
      nome: etapa.nome,
      removidas: antes - filtradas.length,
      restantes: filtradas.length,
    });
    atual = filtradas;
    if (atual.length === 0) {
      vazioEm = etapa.nome;
      break;
    }
  }

  return { apostas: atual, etapas: resultado, vazioEm };
}
