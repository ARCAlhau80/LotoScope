/**
 * Gera e publica tuplas canônicas ausentes no registro da Lotofácil.
 *
 * Uso (a partir de dashboard/):
 *   npx tsx scripts/gen_buracos_fronteira.ts --casos 24,14,14,11 23,13,13,10
 *   npx tsx scripts/gen_buracos_fronteira.ts --casos ... --gravar
 *   npx tsx scripts/gen_buracos_fronteira.ts --casos ... --gravar --tempo 120 --pool 600
 *
 * Sem --gravar é dry-run: constrói e verifica, mas não toca no registro.
 * Nunca piora uma chave existente e só publica o que passa na verificação
 * exaustiva dos C(v,m) sorteios.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import {
  construirLottoDesign,
  construirLottoDesignComplemento,
  verificarLottoDesign,
  limiteInferiorLottoDesign,
  nCombinacoes,
} from '../src/lib/fechamento-combinatorio';

const REGISTRO = './src/data/lotto-lotofacil.json';
const LIMITE_DIRETO = 800_000;

interface Args {
  casos: [number, number, number, number][];
  gravar: boolean;
  tempo: number;
  pool: number;
  restarts: number;
  derivarDe?: [number, number, number, number];
}

/**
 * Deriva L(v−f, k−f, m−f, t−f) de L(v,k,m,t) fixando as dezenas 1..f.
 *
 * Prova: para um bloco B e um sorteio D com |B∩D| >= t, ao remover o fixo p,
 * se p ∈ B a interseção cai 1; se p ∉ B a interseção não cai, e remover uma
 * dezena qualquer de B reduz no máximo 1. Logo o design derivado garante t−1.
 */
function derivarFixos(blocos: number[][], f: number): number[][] {
  const fixos = new Set(Array.from({ length: f }, (_, i) => i + 1));
  const alvo = blocos[0].length - f;
  const out: number[][] = [];
  for (const bloco of blocos) {
    const atual = bloco.filter(n => !fixos.has(n));
    // Bloco que não continha o fixo tem k dezenas e precisa perder uma para
    // chegar a k−f (a interseção cai no máximo 1, então o piso cai no máximo 1).
    while (atual.length > alvo) atual.pop();
    for (let p = 1; atual.length < alvo; p++) {
      if (!fixos.has(p) && !atual.includes(p)) atual.push(p);
    }
    out.push(atual.map(n => n - f).sort((a, b) => a - b));
  }
  return out;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const idx = argv.indexOf('--casos');
  if (idx < 0) throw new Error('informe --casos "v,k,m,t v,k,m,t ..."');
  const casos: [number, number, number, number][] = [];
  for (const bruto of argv.slice(idx + 1)) {
    if (bruto.startsWith('--')) break;
    const partes = bruto.split(',').map(Number);
    if (partes.length !== 4 || partes.some(n => !Number.isInteger(n) || n <= 0)) {
      throw new Error(`tupla inválida: ${bruto}`);
    }
    casos.push(partes as [number, number, number, number]);
  }
  const num = (flag: string, padrao: number) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? Number(argv[i + 1]) : padrao;
  };
  const iDer = argv.indexOf('--derivar-de');
  let derivarDe: [number, number, number, number] | undefined;
  if (iDer >= 0) {
    const partes = argv[iDer + 1].split(',').map(Number);
    if (partes.length !== 4 || partes.some(n => !Number.isInteger(n))) {
      throw new Error('--derivar-de espera v,k,m,t');
    }
    derivarDe = partes as [number, number, number, number];
  }
  return {
    casos,
    gravar: argv.includes('--gravar'),
    tempo: num('--tempo', 90) * 1000,
    pool: num('--pool', 400),
    restarts: num('--restarts', 8),
    derivarDe,
  };
}

async function main() {
  const args = parseArgs();
  const registro: Record<string, any> = existsSync(REGISTRO)
    ? JSON.parse(readFileSync(REGISTRO, 'utf-8'))
    : {};

  console.log(`casos=${args.casos.length} gravar=${args.gravar} tempo=${args.tempo / 1000}s pool=${args.pool}`);

  for (const [v, k, m, t] of args.casos) {
    const chave = `${v},${k},${m},${t}`;
    console.log(`\n=== ${chave} ===`);
    const existente = registro[chave];
    if (existente) {
      console.log(`  já existe: ${existente.blocos.length} blocos`);
      // Só a derivação tenta substituir; ela costuma gerar menos blocos.
      if (!args.derivarDe) continue;
    }
    if (k < m || k > v || m > v || t > Math.min(k, m)) {
      console.log('  inviável');
      continue;
    }

    const universo = Array.from({ length: v }, (_, i) => i + 1);
    const alvos = nCombinacoes(v, m);
    const t0 = Date.now();
    let blocos: number[][] | null = null;
    let fonte = '';
    let metodo = '';

    if (args.derivarDe) {
      const [v0, k0, m0, t0reg] = args.derivarDe;
      const origem = registro[`${v0},${k0},${m0},${t0reg}`];
      const f = m0 - m;
      if (!origem) {
        console.log(`  PULANDO: fonte ${v0},${k0},${m0},${t0reg} ausente`);
        continue;
      }
      if (f <= 0 || v0 - f !== v || k0 - f !== k || t0reg - f !== t) {
        console.log('  PULANDO: tupla incompatível com a fonte');
        continue;
      }
      blocos = derivarFixos(origem.blocos, f);
      fonte = `derivado de L(${v0},${k0},${m0},${t0reg}) fixando ${f} dezena(s)`;
      metodo = 'derivacao_fixos';
      console.log(`  derivar: ${blocos.length} blocos de ${origem.blocos.length} (f=${f})`);
    } else {
      const resultado = alvos <= LIMITE_DIRETO
        ? construirLottoDesign({ universo, k, m, t, seed: 7, limiteTempoMs: args.tempo })
        : construirLottoDesignComplemento({
            universo, k, m, t, seed: 7,
            candidatosPool: args.pool,
            restarts: args.restarts,
            limiteTempoMs: args.tempo,
          });
      console.log(
        `  build: blocos=${resultado.blocos.length} completo=${resultado.completo} ` +
        `falhas=${resultado.falhas}/${resultado.alvos} ${Date.now() - t0}ms`,
      );
      if (!resultado.completo || resultado.blocos.length === 0) {
        console.log('  PULANDO: não fechou');
        continue;
      }
      blocos = resultado.blocos;
      fonte = 'LotoScope (designgen complementos, seed=7)';
      metodo = 'dual_complementos_guloso';
    }

    const ver = verificarLottoDesign(blocos, universo, k, m, t);
    console.log(`  verificar: piso=${ver.piso} falhas=${ver.falhas} completo=${ver.completo}`);
    if (!ver.completo) {
      console.log('  PULANDO: verificação falhou');
      continue;
    }

    const lb = limiteInferiorLottoDesign(v, k, m, t);
    const entrada = {
      v, k, m, t,
      blocos,
      fonte,
      limiteInferior: lb,
      verificado: true,
      metodo,
      seed: 7,
      tempoMs: Date.now() - t0,
    };
    console.log(`  OK: ${entrada.blocos.length} blocos, LB=${lb}, gap=${(entrada.blocos.length / lb).toFixed(2)}×`);

    if (args.gravar) {
      if (existente && existente.blocos.length <= entrada.blocos.length) {
        console.log(`  mantido: ${existente.blocos.length} <= ${entrada.blocos.length}`);
      } else {
        registro[chave] = entrada;
        writeFileSync(REGISTRO, JSON.stringify(registro), 'utf-8');
        console.log('  publicado');
      }
    }
  }

  if (!args.gravar) console.log('\ndry-run: nada gravado');
  else console.log(`\nregistro com ${Object.keys(registro).length} chaves`);
}

main().catch(e => { console.error(e); process.exit(1); });
