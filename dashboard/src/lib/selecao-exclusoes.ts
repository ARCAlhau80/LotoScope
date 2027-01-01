/**
 * Inverte a seleção de dezenas excluídas mantendo o mesmo tamanho.
 *
 * Regras:
 * - preserva os números fixos;
 * - prefere dezenas que ainda não estão excluídas nem fixas;
 * - se o universo disponível não for suficiente (ex.: excluir mais da metade),
 *   completa com dezenas sorteadas entre as que já estavam excluídas;
 * - devolve em ordem crescente.
 *
 * O sorteio é injetado para permitir teste determinístico.
 */
export function inverterExclusoes(
  todos: number[],
  fixos: number[],
  excluidos: number[],
  sortear: (itens: number[], quantidade: number) => number[],
): number[] {
  const alvo = excluidos.length;
  if (alvo === 0) return [];

  const fixosSet = new Set(fixos);
  const excluidosSet = new Set(excluidos);
  const disponiveis = todos.filter(n => !fixosSet.has(n) && !excluidosSet.has(n));

  const novos: number[] = [];
  const usarDisponiveis = Math.min(alvo, disponiveis.length);
  if (usarDisponiveis > 0) {
    novos.push(...sortear(disponiveis, usarDisponiveis));
  }

  if (novos.length < alvo) {
    const reaproveitaveis = excluidos.filter(n => !fixosSet.has(n));
    novos.push(...sortear(reaproveitaveis, alvo - novos.length));
  }

  return [...new Set(novos)].sort((a, b) => a - b);
}

export interface SelecaoInvertida {
  fixos: number[];
  excluidos: number[];
}

/**
 * Inverte a seleção completa (fixos e excluídos) mantendo os tamanhos.
 *
 * Regras:
 * - troca fixos e excluídos por outras dezenas do mesmo tamanho;
 * - prioriza dezenas que ainda não estão fixas nem excluídas;
 * - quando o universo disponível não basta, completa cada grupo com dezenas
 *   do próprio grupo (nunca reaproveita uma dezena do grupo oposto);
 * - os dois grupos resultantes nunca se sobrepõem;
 * - devolve em ordem crescente.
 *
 * O sorteio é injetado para permitir teste determinístico.
 */
export function inverterSelecao(
  todos: number[],
  fixos: number[],
  excluidos: number[],
  sortear: (itens: number[], quantidade: number) => number[],
): SelecaoInvertida {
  const totalFixos = fixos.length;
  const totalExcluidos = excluidos.length;
  if (totalFixos === 0 && totalExcluidos === 0) {
    return { fixos: [], excluidos: [] };
  }

  const fixosSet = new Set(fixos);
  const excluidosSet = new Set(excluidos);
  let disponiveis = todos.filter(n => !fixosSet.has(n) && !excluidosSet.has(n));

  const novosFixos: number[] = [];
  if (totalFixos > 0) {
    const usarDisponiveis = Math.min(totalFixos, disponiveis.length);
    if (usarDisponiveis > 0) {
      const escolhidos = sortear(disponiveis, usarDisponiveis);
      novosFixos.push(...escolhidos);
      const escolhidosSet = new Set(escolhidos);
      disponiveis = disponiveis.filter(n => !escolhidosSet.has(n));
    }
    if (novosFixos.length < totalFixos) {
      novosFixos.push(...sortear(fixos, totalFixos - novosFixos.length));
    }
  }

  const novosExcluidos: number[] = [];
  if (totalExcluidos > 0) {
    const usarDisponiveis = Math.min(totalExcluidos, disponiveis.length);
    if (usarDisponiveis > 0) {
      novosExcluidos.push(...sortear(disponiveis, usarDisponiveis));
    }
    if (novosExcluidos.length < totalExcluidos) {
      novosExcluidos.push(...sortear(excluidos, totalExcluidos - novosExcluidos.length));
    }
  }

  return {
    fixos: [...new Set(novosFixos)].sort((a, b) => a - b),
    excluidos: [...new Set(novosExcluidos)].sort((a, b) => a - b),
  };
}
