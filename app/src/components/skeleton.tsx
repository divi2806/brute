export function SkeletonValue({ label = "Loading" }: { label?: string }) {
  return <span className="sk-value"><span className="sr-only">{label}</span></span>;
}

export function SkeletonRows({ label, rows = 3, columns = 3 }: { label: string; rows?: number; columns?: number }) {
  return (
    <div className="sk-rows" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="sk-row" aria-hidden="true">
          {Array.from({ length: columns }, (_, column) => <i key={column} />)}
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton({ symbol, compact = false }: { symbol: string; compact?: boolean }) {
  return (
    <div className={compact ? "sk-chart sk-spark" : "sk-chart"} role="status">
      <span className="sk-chart-caption">Loading {symbol} history</span>
      <div className="sk-plot" aria-hidden="true">
        {Array.from({ length: 40 }, (_, index) => {
          const wave = Math.sin(index * 0.38) + Math.cos(index * 0.91) * 0.45;
          return <i key={index} style={{ bottom: (48 + wave * 13) + "%", height: (5 + Math.abs(Math.sin(index * 1.62)) * 9) + "%" }} />;
        })}
      </div>
      <div className="sk-axis" aria-hidden="true"><i /><i /><i /><i /></div>
    </div>
  );
}
