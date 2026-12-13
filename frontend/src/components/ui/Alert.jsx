import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

const ICONS = {
  err: XCircle,
  ok: CheckCircle2,
  warn: AlertTriangle,
  info: Info,
};

/** Inline status message. `<Alert kind="err">…</Alert>` */
export default function Alert({ kind = 'info', children }) {
  if (!children) return null;
  const Icon = ICONS[kind] || Info;
  return (
    <div className={`alert ${kind}`} role={kind === 'err' ? 'alert' : 'status'}>
      <Icon size={17} strokeWidth={2} style={{ flexShrink: 0, marginTop: 1 }} />
      <div>{children}</div>
    </div>
  );
}

// Named export: some call sites import { Alert }.
export { Alert };
