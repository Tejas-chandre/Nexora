/** Status pill. Maps known statuses to semantic colors. */
export default function Badge({ kind, children }) {
  return <span className={`badge ${kind || ''}`}>{children}</span>;
}

// Named export: some call sites import { Badge }.
export { Badge };

const STATUS_KIND = {
  available: 'ok',
  pending: 'warn',
  reserved: 'warn',
  picked_up: 'info',
  closed: '',
  expired: 'bad',
  unavailable: 'bad',
  approved: 'ok',
  confirmed: 'ok',
  rejected: 'bad',
  verified: 'ok',
  accepted: 'ok',
  withdrawn: 'bad',
};

export function StatusBadge({ status }) {
  if (!status) return null;
  return (
    <Badge kind={STATUS_KIND[status] || ''}>
      {String(status).replace(/_/g, ' ')}
    </Badge>
  );
}

export function UrgencyBadge({ urgency }) {
  const kind = urgency === 'critical' ? 'crit' : urgency === 'high' ? 'warn' : '';
  return <Badge kind={kind}>{urgency || 'normal'}</Badge>;
}
