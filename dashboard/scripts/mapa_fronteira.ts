/**
 * Mapa de cobertura da fronteira por loteria: quais celulas (k,t) tem ao menos
 * um design publicado no universo cheio (sem fixos/excluidos).
 */
import { getFechamentoConfig } from '../src/lib/fechamento/config';
import { montarFronteira } from '../src/lib/fechamento/fronteira';

const LOTERIAS = ['lotofacil', 'megasena', 'diadesorte', 'quina', 'duplasena', 'lotomania', 'timemania'];

for (const id of LOTERIAS) {
  const cfg = getFechamentoConfig(id);
  const disponiveis: string[] = [];
  const completas: string[] = [];
  const turan: string[] = [];
  let celulas = 0;

  for (let k = cfg.kMin; k <= cfg.kMax; k++) {
    for (let t = 1; t <= Math.min(cfg.tMax, k); t++) {
      celulas++;
      const f = montarFronteira(id, k, t, 0, 0);
      const linha = f.linhas[0];
      if (!linha) continue;
      if (linha.classe === 'completa') completas.push(`${k}/${t}`);
      else if (linha.classe === 'turan') turan.push(`${k}/${t}`);
      else if (linha.disponivel) disponiveis.push(`${k}/${t}=${linha.apostas}`);
    }
  }

  console.log(`\n== ${id} (v=${cfg.totalNumeros}, m=${cfg.dezenasSorteadas}, preco=${cfg.precoBase}) ==`);
  console.log(`celulas (k,t): ${celulas}`);
  console.log(`  design publicado: ${disponiveis.length}${disponiveis.length ? ' -> ' + disponiveis.slice(0, 12).join(', ') + (disponiveis.length > 12 ? ' ...' : '') : ''}`);
  console.log(`  cobertura completa: ${completas.length}${completas.length ? ' -> ' + completas.slice(0, 10).join(', ') : ''}`);
  console.log(`  turan: ${turan.length}${turan.length ? ' -> ' + turan.slice(0, 10).join(', ') : ''}`);
}
