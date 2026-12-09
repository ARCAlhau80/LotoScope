/** Estado de uma dezena na grade de seleção/exclusão. */
export type NumeroEstado = 'normal' | 'fixo' | 'excluido';

/** Mapa dezena → estado da seleção. Dezenas ausentes são 'normal'. */
export type EstadosSelecao = Record<number, NumeroEstado>;

/**
 * Ciclo usado no painel "Mais sorteados na janela": primeiro clique exclui
 * (vermelho), segundo fixa (verde) e o terceiro limpa. A ordem é intencional —
 * é o inverso do ciclo da grade, que começa fixando.
 */
export function proximoEstadoJanela(atual: NumeroEstado | undefined): NumeroEstado {
  if (!atual || atual === 'normal') return 'excluido';
  if (atual === 'excluido') return 'fixo';
  return 'normal';
}
