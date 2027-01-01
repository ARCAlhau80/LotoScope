/**
 * Sela no registro os coverings clássicos C(v,k,t) que ainda estão sem
 * verificado:true, rodando a verificação exaustiva `verificarCobertura`
 * (marca todos os C(k,t) subconjuntos de cada bloco e exige 100% de C(v,t)).
 *
 * Uso:
 *   npx tsx scripts/selar_covers.ts
 *   npx tsx scripts/selar_covers.ts covers-megasena.json covers-lotofacil.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { verificarCobertura } from '../src/lib/fechamento-combinatorio';

interface CoverEntry {
  v: number;
  k: number;
  t: number;
  blocos: number[][];
  verificado?: boolean | null;
  metodo?: string;
  [key: string]: unknown;
}

const DATA_DIR = path.resolve(__dirname, '..', 'src', 'data');
const arquivos = process.argv.slice(2).length > 0
  ? process.argv.slice(2)
  : ['covers-megasena.json', 'covers-lotofacil.json'];

for (const nomeArquivo of arquivos) {
  const caminho = path.isAbsolute(nomeArquivo) ? nomeArquivo : path.join(DATA_DIR, nomeArquivo);
  const registro = JSON.parse(fs.readFileSync(caminho, 'utf-8')) as Record<string, CoverEntry>;
  const chaves = Object.keys(registro);
  let selados = 0;
  let jaSelados = 0;
  const falhas: string[] = [];
  const t0 = Date.now();

  for (const chave of chaves) {
    const e = registro[chave];
    if (e.verificado === true) {
      jaSelados++;
      continue;
    }
    const v = e.v;
    const k = e.k;
    const t = e.t;
    if (!Array.isArray(e.blocos) || e.blocos.length === 0) {
      falhas.push(`${chave}: sem blocos`);
      continue;
    }
    const universo = Array.from({ length: v }, (_, i) => i + 1);
    let res;
    try {
      res = verificarCobertura(e.blocos, universo, k, t);
    } catch (err) {
      falhas.push(`${chave}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    if (!res.coberta || res.apostasInvalidas > 0) {
      falhas.push(
        `${chave}: coberta=${res.coberta} garantia=${res.garantiaPercentual}% ` +
        `(${res.tSubsetsCobertos}/${res.tSubsetsTotal}) invalidas=${res.apostasInvalidas}`,
      );
      continue;
    }
    e.verificado = true;
    e.metodo =
      `verificado por verificarCobertura: 100% de C(${v},${t})=${res.tSubsetsTotal} ` +
      `subconjuntos em ${res.totalApostas} blocos (${res.apostasValidas} validos)`;
    e.verificadoEm = new Date().toISOString().slice(0, 10);
    selados++;
  }

  if (selados > 0) {
    const tmp = `${caminho}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(registro), 'utf-8');
    fs.renameSync(tmp, caminho);
  }
  const dt = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `${nomeArquivo}: selados=${selados} ja_selados=${jaSelados} falhas=${falhas.length} ` +
    `(${dt}s, ${(fs.statSync(caminho).size / 1e6).toFixed(2)} MB)`,
  );
  for (const f of falhas.slice(0, 20)) console.log('  FALHA:', f);
  if (falhas.length > 0) process.exitCode = 1;
}
