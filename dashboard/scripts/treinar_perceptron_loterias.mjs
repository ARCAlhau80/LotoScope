// Treina o perceptron (neurônio único) para cada loteria numérica e gera
// relatório comparando com aleatório e baseline de frequência (30 concursos).
//
// Uso (dashboard rodando em LOTO_API_URL):
//   node scripts/treinar_perceptron_loterias.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, '../..');
const API = (process.env.LOTO_API_URL || 'http://localhost:3003').replace(/\/$/, '');
const LOTERIAS = ['lotofacil', 'megasena', 'quina', 'duplasena', 'lotomania', 'diadesorte', 'timemania', 'maismilionaria'];

const resultados = [];
for (const loteria of LOTERIAS) {
  const t0 = Date.now();
  try {
    const res = await fetch(`${API}/api/perceptron?loteria=${loteria}`, { signal: AbortSignal.timeout(120_000) });
    const j = await res.json();
    if (!res.ok || !j.sucesso) {
      console.error(`${loteria}: ERRO ${res.status} ${j.error || ''}`);
      resultados.push({ loteria, ok: false, status: res.status, erro: j.error || `HTTP ${res.status}`, ms: Date.now() - t0 });
      continue;
    }
    const { sucesso, ...dados } = j;
    resultados.push({ ok: true, ms: Date.now() - t0, ...dados });
    const a = dados.avaliacao;
    console.log(
      `${loteria}: ${dados.totalConcursos} concursos (teste ${dados.concursosTeste}) · ` +
      `top${a.topD}=${a.perceptron.mediaAcertosTopD.toFixed(3)} (esp ${a.perceptron.esperadoTopD.toFixed(3)}, lift ${a.perceptron.liftTopD}) · ` +
      `AUC ${a.perceptron.auc.toFixed(4)} (freq30 ${a.freq30.auc.toFixed(4)}) · ` +
      `excl ${a.exclusaoX}: ${a.perceptron.mediaAcertosExcluidos.toFixed(3)} (esp ${a.perceptron.esperadoExcluidos.toFixed(3)}) · ` +
      `${Date.now() - t0} ms`,
    );
  } catch (err) {
    console.error(`${loteria}: ERRO ${String(err?.message || err)}`);
    resultados.push({ loteria, ok: false, erro: String(err?.message || err), ms: Date.now() - t0 });
  }
}

const pct = (x) => `${(x * 100).toFixed(2)}%`;
const num = (x, d = 3) => (x === null || x === undefined ? '—' : Number(x).toFixed(d));

const linhas = [];
linhas.push('# Relatório — Perceptron (neurônio único) por loteria');
linhas.push('');
linhas.push(`Gerado em ${new Date().toISOString().slice(0, 10)} · API \`${API}\` · seed 7`);
linhas.push('');
linhas.push('## Modelo');
linhas.push('');
linhas.push('Neurônio único `y = f(Σ wᵢxᵢ + b)` com ativação sigmoide (perceptron logístico). Para cada concurso e cada dezena, as features são calculadas **somente com o histórico anterior** e o alvo é 1 se a dezena saiu no concurso. A avaliação é temporal walk-forward: treina no passado, prevê o próximo concurso (até 500 recentes, ~25% do histórico) e só depois atualiza com o resultado real.');
linhas.push('');
linhas.push('- **TopD**: dezenas escolhidas = tamanho da aposta simples (15 Lotofácil, 6 Mega-Sena etc.).');
linhas.push('- **Exclusão X**: pior ~20% do ranking excluído; mede quantos números sorteados caíram no excluído (menor é melhor; aleatório = X·m/v).');
linhas.push('- Baseline **freq30**: ordena pela frequência nos últimos 30 concursos. **Aleatório**: esperado matemático (AUC 0,5).');
linhas.push('- **Sem ganho preditivo relevante** significa que o histórico analisado se comporta como sorteio uniforme para estas features; o modelo fica como apoio exploratório e nunca substitui a garantia do fechamento.');
linhas.push('');

for (const r of resultados) {
  if (!r.ok) {
    linhas.push(`## ${r.loteria}`);
    linhas.push('');
    linhas.push(`❌ ERRO: ${r.erro}`);
    linhas.push('');
    continue;
  }
  const a = r.avaliacao;
  linhas.push(`## ${r.nome} (${r.loteria})`);
  linhas.push('');
  linhas.push(`v=${r.totalNumeros} · m=${r.dezenasSorteadas} · aposta simples=${r.dezenasAposta} · ${r.totalConcursos} concursos · treino ${r.concursosTreino} · teste ${r.concursosTeste} (${a.concursoInicioTeste}–${a.concursoFimTeste})`);
  linhas.push('');
  linhas.push('| Métrica | Perceptron | Freq30 | Aleatório |');
  linhas.push('|---|---:|---:|---:|');
  linhas.push(`| Acertos no Top${a.topD} por concurso | ${num(a.perceptron.mediaAcertosTopD)} | ${num(a.freq30.mediaAcertosTopD)} | ${num(a.aleatorio.mediaAcertosTopD)} |`);
  linhas.push(`| Lift sobre o aleatório (Top${a.topD}) | ${num(a.perceptron.liftTopD, 4)} | ${num(a.freq30.liftTopD, 4)} | 1,0000 |`);
  linhas.push(`| Sorteados dentro dos ${a.exclusaoX} excluídos | ${num(a.perceptron.mediaAcertosExcluidos)} | ${num(a.freq30.mediaAcertosExcluidos)} | ${num(a.aleatorio.mediaAcertosExcluidos)} |`);
  linhas.push(`| Taxa de exclusão correta | ${pct(a.perceptron.taxaExclusaoCorreta)} | ${pct(a.freq30.taxaExclusaoCorreta)} | ${pct(a.aleatorio.taxaExclusaoCorreta)} |`);
  linhas.push(`| AUC | ${num(a.perceptron.auc, 4)} | ${num(a.freq30.auc, 4)} | 0,5000 |`);
  linhas.push(`| Brier | ${num(a.perceptron.brier, 4)} | — | — |`);
  linhas.push('');
  linhas.push(`**Conclusão:** ${r.conclusao}`);
  linhas.push('');
  linhas.push(`Próximo concurso (${r.proximoConcurso ?? '—'}): fixos sugeridos (top 5) **${r.fixosSugeridos.join(', ')}** · excluídos sugeridos (bottom 5) **${r.excluidosSugeridos.join(', ')}**`);
  linhas.push('');
  linhas.push('| Feature | Peso |');
  linhas.push('|---|---:|');
  for (const f of r.features) linhas.push(`| ${f.nome} — ${f.descricao} | ${num(f.peso, 4)} |`);
  linhas.push(`| bias | ${num(r.bias, 4)} |`);
  linhas.push('');
  linhas.push('Ranking completo: ' + r.ranking.map(x => `${x.rank}º ${String(x.numero).padStart(2, '0')} (${(x.probabilidade * 100).toFixed(1)}%)`).join(' · '));
  linhas.push('');
}

linhas.push('## Limitações');
linhas.push('');
linhas.push('- Features são simples e univariadas por dezena; o perceptron é linear (não captura interações entre dezenas).');
linhas.push('- Em loterias reguladas por sorteio aleatório sem memória, o esperado é AUC ≈ 0,5 e lift ≈ 1; ganhos pequenos podem ser ruído da amostra de teste.');
linhas.push('- O modelo não altera a garantia do fechamento; pode ser usado apenas como sugestão/filtro auxiliar, sempre com validação em holdout e opção de desligar.');
linhas.push('');

writeFileSync(resolve(RAIZ, 'dados/perceptron-loterias.json'), JSON.stringify({ geradoEm: new Date().toISOString(), api: API, resultados }, null, 2), 'utf-8');
writeFileSync(resolve(RAIZ, 'RELATORIO-PERCEPTRON-LOTERIAS.md'), linhas.join('\n'), 'utf-8');
console.log(`\nRelatório: RELATORIO-PERCEPTRON-LOTERIAS.md\nJSON: dados/perceptron-loterias.json`);
