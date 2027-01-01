'use client';

import { useEffect, useState } from 'react';

interface ValorEsperadoResposta {
  sucesso: boolean;
  disponivel?: boolean;
  alerta?: string;
  motivo?: string;
  nome?: string;
  valorPremioEstimado?: number;
  acumuladoProximo?: number | null;
  valorEsperadoPremioMaximo?: number;
  retornoPorReal?: number;
  perdaEsperadaPct?: number;
  probabilidadeMaxima?: number;
  custoAposta?: number;
  observacao?: string;
  error?: string;
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ValorEsperadoCard({ loteria }: { loteria: string }) {
  const [dados, setDados] = useState<ValorEsperadoResposta | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const ctrl = new AbortController();
    setCarregando(true);
    setDados(null);
    fetch(`/api/valor-esperado?loteria=${encodeURIComponent(loteria)}`, { signal: ctrl.signal })
      .then(async res => (await res.json()) as ValorEsperadoResposta)
      .then(json => setDados(json))
      .catch(err => {
        if (err?.name !== 'AbortError') {
          setDados({ sucesso: false, error: 'Não foi possível consultar o valor esperado agora.' });
        }
      })
      .finally(() => setCarregando(false));
    return () => ctrl.abort();
  }, [loteria]);

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs">
      <div className="font-semibold text-fg mb-1">
        Valor esperado do próximo concurso
        <span className="ml-2 text-[10px] font-normal text-muted">fonte: API da Caixa · só prêmio máximo</span>
      </div>
      {carregando && <span className="text-muted">Consultando prêmio estimado...</span>}
      {!carregando && dados?.disponivel && (
        <div className="space-y-1 text-muted">
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <span>Prêmio estimado: <strong className="text-fg">{brl.format(dados.valorPremioEstimado ?? 0)}</strong></span>
            {dados.acumuladoProximo ? (
              <span>Acumulado: <strong className="text-fg">{brl.format(dados.acumuladoProximo)}</strong></span>
            ) : null}
            <span>Custo da aposta: <strong className="text-fg">{brl.format(dados.custoAposta ?? 0)}</strong></span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <span>
              Retorno esperado (só prêmio máximo):{' '}
              <strong className="text-fg">R$ {(dados.retornoPorReal ?? 0).toFixed(3).replace('.', ',')} por real</strong>
            </span>
            <span>
              Perda esperada aproximada:{' '}
              <strong className="text-hot-bright">
                {((dados.perdaEsperadaPct ?? 0) * 100).toFixed(1).replace('.', ',')}%
              </strong>
            </span>
          </div>
          <div className="text-[10px] text-muted/90">
            {dados.observacao} Concursos com prêmio acumulado tendem a reduzir a perda esperada; a chance de
            acerto não muda. O valor real varia com arrecadação e rateio.
          </div>
        </div>
      )}
      {!carregando && dados && !dados.disponivel && (
        <div className="text-muted text-[11px]">
          {dados.alerta || dados.error || 'Valor esperado indisponível no momento.'}
        </div>
      )}
    </div>
  );
}
