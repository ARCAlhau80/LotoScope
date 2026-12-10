import type { OddsJogo } from '@/lib/loteca/odds';
import { custoBilhete } from '@/lib/loteca/regras';
import type { ConcursoLoteca, Prognostico, RestricaoJogo, VolanteLoteca } from '@/lib/loteca/tipos';
import { JOGOS_LOTECA } from '@/lib/loteca/tipos';

export const NUM = (n: number) =>
  n.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function rotuloConjunto(p: RestricaoJogo): string {
  return p.length === 1 ? p[0] : p.join('');
}

function rotuloPalpite(p: Prognostico | RestricaoJogo): string {
  return Array.isArray(p) ? (p.length === 1 ? p[0] : p.join('')) : p;
}

export function LinhaOdds({ odd }: { odd: OddsJogo }) {
  const itens: { p: '1' | 'X' | '2'; odd: number; prob: number }[] = [
    { p: '1', odd: odd.oddCasa, prob: odd.casa },
    { p: 'X', odd: odd.oddEmpate, prob: odd.empate },
    { p: '2', odd: odd.oddFora, prob: odd.fora },
  ];
  return (
    <div className="mt-1 ml-8 flex flex-wrap items-center gap-3 text-[10px] text-muted">
      <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">
        odds: {odd.fonte}
        {odd.neutro ? ' · neutro' : ''}
      </span>
      {itens.map((it) => (
        <span key={it.p} className={odd.favorito === it.p ? 'text-accent-2 font-semibold' : ''}>
          {it.p} {it.odd.toFixed(2)} <span className="opacity-70">({(it.prob * 100).toFixed(0)}%)</span>
        </span>
      ))}
    </div>
  );
}

export function Card({ titulo, valor, sub, destaque }: { titulo: string; valor: string; sub?: string; destaque?: 'ok' | 'warn' }) {
  return (
    <div className="rounded-xl bg-white/5 p-3 text-center">
      <div className="text-[10px] text-muted">{titulo}</div>
      <div className={`text-base font-bold ${destaque === 'warn' ? 'text-amber-200' : 'text-fg'}`}>{valor}</div>
      {sub && <div className={`text-[10px] ${destaque === 'warn' ? 'text-amber-200' : 'text-muted'}`}>{sub}</div>}
    </div>
  );
}

export function LinhaConferencia({
  rotulo,
  palpites,
  acertos,
}: {
  rotulo: string;
  palpites: (Prognostico | RestricaoJogo)[];
  acertos: number;
}) {
  const cor = acertos >= 14 ? 'text-emerald-300' : acertos >= 13 ? 'text-amber-200' : 'text-muted';
  return (
    <div className="flex items-center gap-2 rounded border border-white/10 bg-white/[0.02] px-2 py-1">
      <span className="text-[10px] text-muted w-16 shrink-0">{rotulo}</span>
      <div className="flex flex-wrap gap-0.5">
        {palpites.map((p, i) => (
          <span
            key={i}
            className="min-w-[18px] h-5 px-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-fg flex items-center justify-center"
            title={`Jogo ${i + 1}`}
          >
            {rotuloPalpite(p)}
          </span>
        ))}
      </div>
      <span className={`ml-auto text-xs font-bold ${cor}`}>{acertos}</span>
    </div>
  );
}

export function Volante({ indice, volante }: { indice: number; volante: VolanteLoteca }) {
  const custo = custoBilhete(volante.duplos, volante.triplos);
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] px-2 py-1.5">
      <div className="flex items-center justify-between text-[11px] text-muted mb-1">
        <span className="font-semibold text-ink">#{indice}</span>
        <span>
          {volante.triplos > 0 ? `${volante.triplos}T ` : ''}
          {volante.duplos > 0 ? `${volante.duplos}D ` : ''}· {volante.apostasSimples} apostas · R$ {NUM(custo)}
        </span>
      </div>
      <div className="flex flex-wrap gap-1">
        {volante.palpites.map((p, i) => (
          <span
            key={i}
            className={`min-w-[24px] h-6 px-1 rounded text-[11px] font-bold flex items-center justify-center border ${
              p.length > 1 ? 'bg-[#818cf8]/20 text-accent-2 border-[#818cf8]/40' : 'bg-white/5 text-fg border-white/10'
            }`}
            title={`Jogo ${i + 1}`}
          >
            {rotuloConjunto(p)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Painel compacto do resultado parcial (concurso em execução). */
export function PainelParcial({ concurso }: { concurso: ConcursoLoteca }) {
  if (!concurso.parcial || concurso.finalizado) return null;
  return (
    <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-semibold text-amber-200">Resultado parcial · ESPN</span>
        <span className="text-[11px] text-muted">
          {concurso.jogosEncerrados ?? 0}/{JOGOS_LOTECA} encerrados
          {concurso.jogosAoVivo ? ` · ${concurso.jogosAoVivo} em andamento` : ''}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {concurso.jogos.map((j, i) => (
          <span
            key={i}
            title={`Jogo ${i + 1}: ${j.mandante} × ${j.visitante}${j.situacao ? ` · ${j.situacao}` : ''}`}
            className={[
              'w-7 h-7 rounded-md border text-xs font-bold flex items-center justify-center',
              j.resultado
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : j.situacao === 'em_andamento'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : 'bg-white/5 border-white/10 text-muted',
            ].join(' ')}
          >
            {j.resultado ?? '–'}
          </span>
        ))}
      </div>
      <div className="mt-2 text-[10px] text-muted">
        Jogos encerrados já mostram o 1/X/2; em andamento exibem o placar sem fechar a posição. O resultado oficial e os prêmios continuam
        vindo da Caixa.
      </div>
    </div>
  );
}
