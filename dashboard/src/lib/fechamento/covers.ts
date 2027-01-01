import { COVERS_CONHECIDOS, type CoverConhecido } from '../fechamento-combinatorio';
import coversLotofacil from '@/data/covers-lotofacil.json';
import coversMegasena from '@/data/covers-megasena.json';
import coversMegasenaProprios from '@/data/covers-megasena-proprios.json';
import coversMegasenaPropriosFixo2 from '@/data/covers-megasena-proprios-fixo2.json';
import coversMegasenaPropriosFixo3 from '@/data/covers-megasena-proprios-fixo3.json';
import coversMegasenaPropriosSemFixos from '@/data/covers-megasena-proprios-sem-fixos.json';
import coversMaisMilionaria from '@/data/covers-maismilionaria.json';

const coversLotofacilJson = coversLotofacil as unknown as Record<string, CoverConhecido>;
const coversMegasenaJson = coversMegasena as unknown as Record<string, CoverConhecido>;
const coversMegasenaPropriosJson = coversMegasenaProprios as unknown as Record<string, CoverConhecido>;
const coversMegasenaPropriosFixo2Json = coversMegasenaPropriosFixo2 as unknown as Record<string, CoverConhecido>;
const coversMegasenaPropriosFixo3Json = coversMegasenaPropriosFixo3 as unknown as Record<string, CoverConhecido>;
const coversMegasenaPropriosSemFixosJson = coversMegasenaPropriosSemFixos as unknown as Record<string, CoverConhecido>;
const coversMaisMilionariaJson = coversMaisMilionaria as unknown as Record<string, CoverConhecido>;

const REGISTRY: Record<string, Record<string, CoverConhecido>> = {
  lotofacil: {
    ...Object.fromEntries(COVERS_CONHECIDOS.map(c => [`${c.v},${c.k},${c.t}`, c])),
    ...coversLotofacilJson,
  },
  megasena: {
    ...coversMegasenaJson,
    ...coversMegasenaPropriosJson,
    ...coversMegasenaPropriosFixo2Json,
    ...coversMegasenaPropriosFixo3Json,
    ...coversMegasenaPropriosSemFixosJson,
  },
  maismilionaria: {
    ...coversMaisMilionariaJson,
  },
};

export function buscarCover(
  loteriaId: string,
  v: number,
  k: number,
  t: number,
): CoverConhecido | null {
  return REGISTRY[loteriaId]?.[`${v},${k},${t}`] ?? null;
}

export function temCovers(loteriaId: string): boolean {
  return Object.keys(REGISTRY[loteriaId] ?? {}).length > 0;
}

/** Lista todos os coverings conhecidos de uma loteria (com metadados). */
export function listarCovers(loteriaId: string): CoverConhecido[] {
  return Object.values(REGISTRY[loteriaId] ?? {});
}
