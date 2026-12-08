export function MetricMini({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md border border-border/50 bg-background/40 p-2">
      <p className="font-sans text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-mono text-[11px] font-bold text-foreground">{value}</p>
    </div>
  );
}
