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
