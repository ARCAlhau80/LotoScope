import { construirLottoDesignComplemento, verificarLottoDesign } from '../src/lib/fechamento-combinatorio';
import { writeFileSync, readFileSync, existsSync } from 'fs';

// Executar a partir de dashboard/: npx tsx scripts/gen_duais_faltantes.ts
// Use --pesquisar-t14 para tentar também os quatro casos lentos de t=14.
const REGISTRO = './src/data/lotto-lotofacil.json';

function lbVolume(v: number, k: number, m: number, t: number): number {
  let porBloco = 0;
  for (let i = t; i <= Math.min(k, m); i++) {
    if (m - i >= 0 && m - i <= v - k) {
      porBloco += comb(k, i) * comb(v - k, m - i);
    }
  }
  if (porBloco <= 0) return 0;
  return Math.ceil(comb(v, m) / porBloco);
}

function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  k = Math.min(k, n - k);
  let res = 1n;
  for (let i = 0; i < k; i++) res = res * BigInt(n - i) / BigInt(i + 1);
  return Number(res);
}

async function main() {
  const casos: [number, number][] = [
    [16, 8], [16, 9], [16, 10],
    [17, 9], [17, 10],
    [18, 10],
  ];
  // Estes quatro t=14 são pesquisa lenta e não fecharam no orçamento testado.
  // Só os tenta quando solicitado explicitamente.
  if (process.argv.includes('--pesquisar-t14')) {
    casos.push([16, 14], [17, 14], [18, 14], [19, 14]);
  }
  const v = 25, m = 15, seed = 7;

  let registro: Record<string, any> = {};
  if (existsSync(REGISTRO)) {
    registro = JSON.parse(readFileSync(REGISTRO, 'utf-8'));
  }

    for (const [k, t] of casos) {
    console.log(`\\n=== k=${k} t=${t} ===`);
    const chave = `${v},${k},${m},${t}`;
    const existente = registro[chave];
    if (existente) {
      console.log(`  já existe: ${existente.blocos.length} blocos, LB=${existente.limiteInferior}`);
      continue;
    }

    // Constrói diretamente via complementos (ignora registro)
    const tStar = t - (k + m - v);
    const resultado = construirLottoDesignComplemento({
      universo: Array.from({ length: v }, (_, i) => i + 1),
      k, m, t,
      seed,
      candidatosPool: 200,
      restarts: 8,
      topK: 5,
      limiteTempoMs: 110_000,
    });

    console.log(`  construir: blocos=${resultado.blocos.length} completo=${resultado.completo} piso=${resultado.piso} falhas=${resultado.falhas} tempo=${resultado.tempoMs}ms`);

    if (!resultado.completo || resultado.blocos.length === 0) {
      console.log(`  PULANDO: incompleto`);
      continue;
    }

    // Verificação exaustiva
    const tVerifica = Date.now();
    const ver = verificarLottoDesign(resultado.blocos, Array.from({ length: v }, (_, i) => i + 1), k, m, t);
    const verifyMs = Date.now() - tVerifica;
    console.log(`  verificar: piso=${ver.piso} falhas=${ver.falhas} alvos=${ver.alvos} completo=${ver.completo} tempo=${verifyMs}ms`);

    if (!ver.completo) {
      console.log(`  PULANDO: verificação falhou`);
      continue;
    }

    const lb = lbVolume(v, k, m, t);
    const entrada = {
      v, k, m, t,
      blocos: resultado.blocos,
      fonte: 'LotoScope (designgen complementos, tsx)',
      limiteInferior: lb,
      verificado: true,
      metodo: 'dual_complementos_guloso',
      seed,
      tempoMs: resultado.tempoMs + verifyMs,
    };
    registro[chave] = entrada;
    console.log(`  PUBLICADO: ${entrada.blocos.length} blocos, LB=${lb}`);
  }

  // Registro mantido compacto como o arquivo versionado original.
  writeFileSync(REGISTRO, JSON.stringify(registro), 'utf-8');
  console.log(`\\nRegistro salvo: ${Object.keys(registro).length} chaves`);
}

main().catch(e => { console.error(e); process.exit(1); });
