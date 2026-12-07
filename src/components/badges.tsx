import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus } from "@/lib/orders/calc";

const ORDER_STATUS_CLS: Record<OrderStatus, string> = {
  DEVIS: "bg-violet-50 text-violet-700",
  EN_ATTENTE: "bg-slate-100 text-slate-700",
  EN_COURS: "bg-blue-50 text-brand",
  EN_PAUSE: "bg-amber-50 text-warn",
  TERMINEE: "bg-emerald-50 text-pos",
  ANNULEE: "bg-red-50 text-neg",
};

const PAYMENT_CLS: Record<PaymentStatus, string> = {
  NON_PAYE: "bg-red-50 text-neg",
  PARTIEL: "bg-amber-50 text-warn",
  PAYE: "bg-emerald-50 text-pos",
};

export function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge className={ORDER_STATUS_CLS[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  return <Badge className={PAYMENT_CLS[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}

export function AlertBadge({ children }: { children: React.ReactNode }) {
  return <Badge className="bg-red-600 text-white">{children}</Badge>;
}

export function ProgressBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-xs text-muted">Aucune étape</span>;
  return (
    <div className="flex items-center gap-2" aria-label={`Progression ${value} %`}>
      <div className="h-2 w-full min-w-16 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-brand" style={{ width: `${value}%` }} />
      </div>
      <span className="tabular whitespace-nowrap text-xs text-muted">{value} %</span>
    </div>
  );
}
