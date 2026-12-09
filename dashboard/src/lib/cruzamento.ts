import { buscarPoolCover } from './fechamento/pool';
import { separarJanela } from './otimizado2';

/**
 * Cruzamento A × fechamento do pool, com fillers independentes por ausente.
 *
 * Para cada dezena ausente a (que não saiu na janela), combina a com os blocos
 * do fechamento L(|P|,5,5,t) do pool P (união da janela sem os DOIS últimos
 * sorteios). Cada ausente recebe sua própria permutação aleatória do pool, então
 * os blocos de um ausente não são os mesmos blocos dos outros — os grupos ficam
 * menos correlacionados. O resultado tem |A| × blocos apostas de 6 dezenas.
 *
 * Garantia: em cada grupo de ausente, se 5 das 6 sorteadas estiverem no pool,
 * algum bloco (permutado) tem pelo menos t acertos; como o grupo inteiro é
 * incluído, pelo menos uma aposta garante t acertos do pool (a ausente pode
 * somar +1).
 */
/** Teto de segurança para não travar a UI ao expandir A × fechamento. */
export const LIMITE_CRUZAMENTO = 120_000;

export interface CruzamentoOpcao {
  t: number;
  disponivel: boolean;
  motivo?: string;
  blocosPool: number;
  apostas: number;
  custo: number;
}

export interface CruzamentoPrevia {
  ausentes: number;
  pool: number;
  opcoes: CruzamentoOpcao[];
}

export interface CruzamentoResultado {
  ok: boolean;
  motivo?: string;
  t: number;
  ausentes: number[];
  pool: number[];
  blocosPool: number;
  apostas: number[][];
}

function opcao(
  ausentes: number,
  pool: number,
  t: number,
  precoAposta: number,
): CruzamentoOpcao {
  const cover = buscarPoolCover(pool, t);
  if (!cover) {
    return {
      t,
      disponivel: false,
      motivo: `Sem fechamento L(${pool},5,5,${t}) no registro.`,
      blocosPool: 0,
      apostas: 0,
      custo: 0,
    };
  }
  const apostas = ausentes * cover.blocos.length;
  return {
    t,
    disponivel: true,
    blocosPool: cover.blocos.length,
    apostas,
    custo: apostas * precoAposta,
  };
}

export function preverCruzamento(
  universo: number[],
  janela: number[][],
  precoAposta: number,
): CruzamentoPrevia {
  const { ausentes, pool } = separarJanela(universo, janela);
  return {
    ausentes: ausentes.length,
    pool: pool.length,
    opcoes: [3, 4].map(t => opcao(ausentes.length, pool.length, t, precoAposta)),
  };
}

export function gerarApostasCruzamento(
  universo: number[],
  janela: number[][],
  t: number,
  sortear: (itens: number[], quantidade: number) => number[],
): CruzamentoResultado {
  const { ausentes, pool } = separarJanela(universo, janela);
  if (ausentes.length === 0) {
    return {
      ok: false,
      motivo: 'Todas as dezenas do universo saíram na janela; não há ausente para cruzar.',
      t,
      ausentes,
      pool,
      blocosPool: 0,
      apostas: [],
    };
  }
  const cover = buscarPoolCover(pool.length, t);
  if (!cover) {
    return {
      ok: false,
      motivo: `Sem fechamento L(${pool.length},5,5,${t}) no registro para o pool de ${pool.length} dezenas.`,
      t,
      ausentes,
      pool,
      blocosPool: 0,
      apostas: [],
    };
  }

  // Os pontos 1..v do design viram as dezenas reais do pool.
  const total = ausentes.length * cover.blocos.length;
  if (total > LIMITE_CRUZAMENTO) {
    return {
      ok: false,
      motivo:
        `O cruzamento geraria ${total.toLocaleString('pt-BR')} apostas, acima do limite de ` +
        `${LIMITE_CRUZAMENTO.toLocaleString('pt-BR')}. Reduza a janela ou o número de ausentes.`,
      t,
      ausentes,
      pool,
      blocosPool: cover.blocos.length,
      apostas: [],
    };
  }

  const apostas: number[][] = [];
  for (const ausente of ausentes) {
    // Permutação independente do pool para este ausente: os mesmos blocos do
    // fechamento, mas mapeados para outras dezenas. Mantém a garantia dentro do
    // grupo e reduz a correlação entre grupos.
    const poolPerm = sortear(pool, pool.length);
    for (const bloco of cover.blocos) {
      const mapped = bloco
        .map(ponto => poolPerm[ponto - 1])
        .filter((n): n is number => n !== undefined)
        .sort((a, b) => a - b);
      apostas.push([ausente, ...mapped].sort((a, b) => a - b));
    }
  }
  return {
    ok: true,
    t,
    ausentes,
    pool,
    blocosPool: cover.blocos.length,
    apostas,
  };
}
