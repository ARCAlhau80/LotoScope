export default function AvisoExploratorio({ texto }: { texto?: string }) {
  return (
    <div className="mb-4 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-[11px] text-muted">
      <span className="text-amber-200/90 font-semibold">Exploratório: </span>
      {texto ?? 'sem vantagem preditiva comprovada no benchmark walk-forward; use como leitura histórica, não como garantia.'}
    </div>
  );
}
