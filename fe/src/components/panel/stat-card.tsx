import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "default" | "positive" | "warning" | "danger";
}) {
  const toneClass = {
    default: "text-primary bg-primary/10",
    positive: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400",
    warning: "text-amber-600 bg-amber-500/10 dark:text-amber-400",
    danger: "text-rose-600 bg-rose-500/10 dark:text-rose-400",
  }[tone];

  return (
    <Card className="gap-0 py-4">
      <CardContent className="flex items-start gap-3 px-4">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", toneClass)}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 grid gap-0.5">
          <span className="text-muted-foreground text-xs">{label}</span>
          <span className="text-2xl leading-tight font-semibold tabular-nums">{value}</span>
          {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
