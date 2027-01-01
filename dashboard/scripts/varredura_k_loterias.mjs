// Varredura de k acima da aposta simples para TODAS as loterias com fechamento.
//
// Usa a API real (POST /api/fechamento) com cenários reduzidos por loteria
// (exclusões condicionais) para permitir comparar k até o máximo jogável em
// tempo razoável. Registra bilhetes, custo, jogos simples equivalentes, LB,
// tempo, modo, piso garantido e probabilidades por faixa de prêmio.
//
// Uso (com o dashboard rodando em API_URL):
//   node scripts/varredura_k_loterias.mjs
// Saída:
//   ../dados/varredura-k-loterias.json
//   ../RELATORIO-VARREDURA-K-LOTERIAS.md
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { LOTERIAS } from '../src/lib/lottery-config.ts';
import { FECHAMENTOS } from '../src/lib/fechamento/config.ts';
import { nCombinacoes } from '../src/lib/fechamento-combinatorio.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, '../..');
const SAIDA_JSON = resolve(RAIZ, 'dados/varredura-k-loterias.json');
const SAIDA_MD = resolve(RAIZ, 'RELATORIO-VARREDURA-K-LOTERIAS.md');
const API_URL = (process.env.LOTO_API_URL || 'http://localhost:3003').replace(/\/$/, '');
const SEED = 7;

// Cenários: exclusões condicionais para reduzir o universo e manter a
// varredura executável em tempo real. v' = total de dezenas − exclusões.
const CENARIOS = {
  lotofacil: { excluidos: 0, t: 11, nota: 'universo cheio v=25, 0 exclusões' },
  megasena: { excluidos: 40, t: 4, nota: 'v=20, 40 exclusões' },
  quina: { excluidos: 55, t: 3, nota: 'v=25, 55 exclusões' },
  duplasena: { excluidos: 30, t: 4, nota: 'v=20, 30 exclusões' },
  diadesorte: { excluidos: 11, t: 5, nota: 'v=20, 11 exclusões' },
  lotomania: { excluidos: 50, t: 15, nota: 'v=50, 50 exclusões (k único=50)' },
  timemania: { excluidos: 60, t: 3, nota: 'v=20, 60 exclusões (k único=10)' },
  maismilionaria: { excluidos: 30, t: 3, trevosAlvo: 0, nota: 'v=20, 30 exclusões, trevos s=0 (1 par/bloco)' },
};

const ORDEM = ['lotofacil', 'megasena', 'quina', 'duplasena', 'diadesorte', 'maismilionaria', 'timemania', 'lotomania'];

function opcoesDeK(loteria, v) {
  const cfg = LOTERIAS[loteria];
  const fcfg = FECHAMENTOS[loteria];
  const base = fcfg.dezenasPorAposta;
  let ks;
  if (loteria === 'maismilionaria') {
    ks = Array.from({ length: fcfg.kMax - fcfg.kMin + 1 }, (_, i) => fcfg.kMin + i);
  } else {
    const opts = cfg.dezenas_opcoes ?? [cfg.numeros_por_aposta ?? cfg.numeros_por_jogo];
    ks = opts.filter(k => k >= base && k >= fcfg.kMin && k <= fcfg.kMax);
  }
  return ks.filter(k => k <= v).sort((a, b) => a - b);
}

async function rodarCelula(loteria, k, cen, v) {
  const fcfg = FECHAMENTOS[loteria];
  const excluidos = Array.from({ length: cen.excluidos }, (_, i) => i + 1);
  const body = {
    loteria, k, t: cen.t, excluidos, maxApostas: 0, seed: SEED,
    ...(cen.trevosAlvo !== undefined ? { trevosAlvo: cen.trevosAlvo } : {}),
  };
  const t0 = Date.now();
  try {
    const res = await fetch(`${API_URL}/api/fechamento`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify(body),
    });
    const j = await res.json();
    const ms = Date.now() - t0;
    if (!res.ok || !j.sucesso) {
      return {
        loteria, k, t: cen.t, v, status: res.status, ok: false,
        erro: (j.error || `HTTP ${res.status}`).slice(0, 220), ms,
        parcial: Boolean(j.parcial), totalApostas: j.totalApostas ?? null,
      };
    }
    const totalApostas = j.totalApostas;
    const fatorSimples = nCombinacoes(k, fcfg.dezenasPorAposta);
    const jogosSimples = totalApostas * fatorSimples;
    const faixasConfig = fcfg.faixasPremio.filter(h => h > 0);
    const linhasDist = j.distribuicaoAcertos?.linhas ?? [];
    const faixas = {};
    for (const h of faixasConfig) {
      const linha = linhasDist.find(l => l.acertos === h);
      faixas[h] = linha ? linha.probabilidade : null;
    }
    return {
      loteria, k, t: cen.t, v, status: res.status, ok: true,
      ms,
      tempoGeracaoMs: j.tempoGeracaoMs ?? null,
      totalApostas,
      precoPorJogo: j.custo?.precoPorJogo ?? null,
      custoTotal: j.custo?.custoTotal ?? null,
      fatorSimples,
      jogosSimples,
      limiteInferior: j.limiteInferior ?? null,
      gap: j.limiteInferior > 0 ? Math.round((totalApostas / j.limiteInferior) * 100) / 100 : null,
      modo: j.modo ?? null,
      piso: j.garantia?.piso ?? j.lottoDesign?.pisoTotal ?? null,
      coberturaPct: j.cobertura?.garantiaPercentual ?? null,
      design: j.lottoDesign
        ? `L(${j.lottoDesign.v},${j.lottoDesign.k},${j.lottoDesign.m},${j.lottoDesign.t})`
        : j.coverConhecido
          ? `C(${j.coverConhecido.v},${j.coverConhecido.k},${j.coverConhecido.t})`
          : (j.modo ?? null),
      faixas,
    };
  } catch (err) {
    return { loteria, k, t: cen.t, v, status: 'timeout/erro', ok: false, erro: String(err?.name || err), ms: Date.now() - t0 };
  }
}

const resultados = [];
const anteriores = process.env.LOTO_RESUME === '1' && existsSync(SAIDA_JSON)
  ? (JSON.parse(readFileSync(SAIDA_JSON, 'utf-8')).resultados ?? [])
  : [];
const mapaAnteriores = new Map(anteriores.map(r => [`${r.loteria}:${r.k}`, r]));
for (const loteria of ORDEM) {
  if (!FECHAMENTOS[loteria]) continue;
  const fcfg = FECHAMENTOS[loteria];
  const cfg = LOTERIAS[loteria];
  const cen = CENARIOS[loteria];
  const v = cfg.total_numeros - cen.excluidos;
  const ks = opcoesDeK(loteria, v);
  console.log(`\n== ${loteria} (m=${cfg.numeros_por_jogo}, base=${fcfg.dezenasPorAposta}, ${cen.nota}, t=${cen.t}) k=${ks.join(',')}`);
  for (const k of ks) {
    const anterior = mapaAnteriores.get(`${loteria}:${k}`);
    if (anterior?.ok) {
      resultados.push(anterior);
      console.log(`  k=${k}: [reaproveitado] ${anterior.totalApostas} bilhetes · ${anterior.jogosSimples} jogos simples · R$ ${anterior.custoTotal}`);
      continue;
    }
    const r = await rodarCelula(loteria, k, cen, v);
    resultados.push(r);
    console.log(
      `  k=${k}: ` + (r.ok
        ? `${r.totalApostas} bilhetes · ${r.jogosSimples} jogos simples · R$ ${r.custoTotal} · LB ${r.limiteInferior} · ${r.ms} ms (motor ${r.tempoGeracaoMs} ms) · ${r.design}`
        : `ERRO ${r.status}: ${r.erro}`),
    );
    // grava incremental para não perder progresso
    writeFileSync(SAIDA_JSON, JSON.stringify({ geradoEm: new Date().toISOString(), api: API_URL, seed: SEED, cenarios: CENARIOS, resultados }, null, 2), 'utf-8');
  }
}

function pct(p) {
  if (p === null || p === undefined) return '—';
  if (p >= 0.99999) return '100%';
  if (p >= 0.01) return `${(p * 100).toFixed(2)}%`;
  return `${(p * 100).toFixed(3)}%`;
}
function brl(n) {
  if (n === null || n === undefined) return '—';
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const linhas = [];
linhas.push('# Relatório — varredura de `k` (apostas com mais dezenas) em todas as loterias');
linhas.push('');
linhas.push(`Gerado em ${new Date().toISOString().slice(0, 10)} · seed ${SEED} · API \`${API_URL}\``);
linhas.push('');
linhas.push('## Metodologia');
linhas.push('');
linhas.push('- Para cada loteria com fechamento, varreu-se **k da aposta simples até o máximo jogável** (opções oficiais de dezenas), mantendo `t` padrão da configuração, mesma seed e universo reduzido por exclusões condicionais (para tornar o cálculo viável no request).');
linhas.push('- **Bilhetes** = `totalApostas` (cada aposta de `k` dezenas). **Jogos simples equivalentes** = bilhetes × `C(k, base)`. **Custo total** = jogos simples × preço da aposta simples.');
linhas.push('- **P(≥h)** = probabilidade de pelo menos um bilhete acertar ≥ h dezenas no universo reduzido (não é a probabilidade do universo cheio; serve para comparar k na mesma condição).');
linhas.push('- `+Milionária`: varredura com `trevosAlvo=0` (1 par de trevos por bloco, fator 1×); no default `s=1` os bilhetes e custos são multiplicados por 3.');
linhas.push('- **Loteca** e **Super Sete** não têm fechamento no sistema (não entram). **Lotomania** e **Timemania** têm k único na Caixa (50 e 10), sem curva de k.');
linhas.push('- **Referência do caso citado pelo usuário** (Mega-Sena, 31 exclusões → v=29, t=4, seed 7): k=6 → 361 bilhetes (R$ 2.166,00; LB 167); k=7 → 161 bilhetes (R$ 6.762,00; LB 72); k=8 → 186 bilhetes (R$ 31.248,00; LB 30; ~29 s; o teste do usuário citou 188). A varredura completa da Mega-Sena abaixo usa v=20 para conseguir todos os k de 6 a 20 em tempo viável.');
linhas.push('');

for (const loteria of ORDEM) {
  const fcfg = FECHAMENTOS[loteria];
  const cfg = LOTERIAS[loteria];
  const cen = CENARIOS[loteria];
  const linhasLot = resultados.filter(r => r.loteria === loteria);
  if (!linhasLot.length) continue;
  const v = cfg.total_numeros - cen.excluidos;
  linhas.push(`## ${fcfg.nome}`);
  linhas.push('');
  linhas.push(`Cenário: **${cen.nota}** · v'=${v} dezenas · m=${cfg.numeros_por_jogo} sorteadas · t=${cen.t} · base k=${fcfg.dezenasPorAposta} · prêmio simples R$ ${brl(fcfg.precoBase)}`);
  linhas.push('');
  const faixas = fcfg.faixasPremio.filter(h => h > 0);
  linhas.push(`| k | Bilhetes | R$/bilhete | Jogos simples | Custo total R$ | LB | gap | Piso | Tempo motor | Modo/design | ${faixas.map(h => `P(≥${h})`).join(' | ')} |`);
  linhas.push(`|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|`);
  for (const r of linhasLot) {
    if (!r.ok) {
      linhas.push(`| ${r.k} | — | — | — | — | — | — | — | — | ❌ ${r.status} | ${faixas.map(() => '—').join(' | ')} |`);
      continue;
    }
    const tempo = r.tempoGeracaoMs !== null ? `${(r.tempoGeracaoMs / 1000).toFixed(2)}s` : `${(r.ms / 1000).toFixed(2)}s`;
    const probs = faixas.map(h => pct(r.faixas?.[h])).join(' | ');
    linhas.push(`| ${r.k} | ${r.totalApostas} | ${brl(r.precoPorJogo)} | ${r.jogosSimples} | ${brl(r.custoTotal)} | ${r.limiteInferior ?? '—'} | ${r.gap ?? '—'} | ${r.piso ?? '—'} | ${tempo} | ${r.design} | ${probs} |`);
  }
  const ok = linhasLot.filter(r => r.ok && r.totalApostas > 0);
  if (ok.length) {
    const menosCusto = [...ok].sort((a, b) => a.custoTotal - b.custoTotal)[0];
    const menosBilhetes = [...ok].sort((a, b) => a.totalApostas - b.totalApostas || a.custoTotal - b.custoTotal)[0];
    const base = ok.find(r => r.k === fcfg.dezenasPorAposta);
    linhas.push('');
    linhas.push(`- **Menor custo total:** k=${menosCusto.k} (${brl(menosCusto.custoTotal)}; ${menosCusto.jogosSimples} jogos simples).`);
    linhas.push(`- **Menos bilhetes:** k=${menosBilhetes.k} (${menosBilhetes.totalApostas} bilhetes; ${brl(menosBilhetes.custoTotal)}; ${menosBilhetes.jogosSimples} jogos simples).`);
    if (base && menosCusto.k !== base.k) {
      linhas.push(`- ⚠️ k>base reduz custo total vs k=${base.k}: ${brl(base.custoTotal)} → ${brl(menosCusto.custoTotal)}.`);
    }
    const variacao = ok.map(r => `${r.k}:${r.totalApostas}`).join(' → ');
    linhas.push(`- Bilhetes por k: ${variacao}.`);
  }
  linhas.push('');
}

linhas.push('## Leitura geral / oportunidades');
linhas.push('');
linhas.push('- Em geral **o custo total cresce com k** mesmo quando o número de bilhetes cai, porque o preço de um bilhete cresce como `C(k, base)`. A escolha de `k>base` precisa ser comparada em **jogos simples equivalentes/custo**, não só em quantidade de bilhetes.');
linhas.push('- Onde o custo aumenta mas os bilhetes caem, `k>base` pode fazer sentido para quem quer **menos bilhetes para conferir/apostar** ou maior probabilidade por bilhete — decisão de produto, não de cobertura mínima.');
linhas.push('- Os pontos de aumento de bilhetes ao subir k (ex.: Mega-Sena `v=29`, k=7→8: 161→186/188) indicam folga do heurístico/seed e baixo aproveitamento do LB; candidatos naturais a busca local/LNS/CP-SAT e a registro offline.');
linhas.push('- Próximo passo sugerido: usar estes dados para definir a métrica oficial (custo total vs nº de bilhetes vs redundância de prêmios máximos) e então prototipar o otimizador multiobjetivo.');
linhas.push('');

writeFileSync(SAIDA_MD, linhas.join('\n'), 'utf-8');
writeFileSync(SAIDA_JSON, JSON.stringify({ geradoEm: new Date().toISOString(), api: API_URL, seed: SEED, cenarios: CENARIOS, resultados }, null, 2), 'utf-8');
console.log(`\nRelatório: ${SAIDA_MD}\nJSON: ${SAIDA_JSON}`);
