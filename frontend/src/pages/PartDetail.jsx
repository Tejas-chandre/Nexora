/**
 * Spare-part detail — GET /api/parts/:id.
 * Contact details of the owner stay hidden until a reservation exists —
 * this page shows only public listing data, exactly as the backend sends it.
 */

import { Link, useParams } from 'react-router-dom';
import { ImageOff, ArrowLeft } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getPart } from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Alert from '../components/ui/Alert.jsx';

export default function PartDetail() {
  const { id } = useParams();
  const { data, error, loading } = useApiRequest(() => getPart(id));

  if (loading) return <Spinner label="Loading part…" />;
  if (error) return <Alert kind="err">{error.message}</Alert>;

  const p = data?.part;
  if (!p) return <Alert kind="warn">Part not found.</Alert>;

  return (
    <div className="narrow-page">
      <Link to="/discover" className="small back-link">
        <ArrowLeft size={14} /> Back to results
      </Link>

      <div className="detail-grid">
        <div className="detail-photo panel-tight">
          {p.photo ? (
            <img src={p.photo} alt={p.name} />
          ) : (
            <div className="photo-fallback">
              <ImageOff size={40} strokeWidth={1.4} />
              <span>No photo provided</span>
            </div>
          )}
        </div>

        <div>
          <h1 className="detail-title">{p.name}</h1>
          <div className="badge-row mt-2">
            <StatusBadge status={p.status} />
            {p.qty == null ? (
              <span className="badge warn">qty unknown — call to confirm</span>
            ) : (
              <span className="badge">quantity ×{p.qty}</span>
            )}
            {p.freshness && (
              <span className={`badge ${freshKind(p.freshness)}`}>{p.freshness}</span>
            )}
          </div>

          <div className="panel mt-4">
            <SpecRow label="Part number" value={p.part_no || '—'} mono />
            <SpecRow label="Brand" value={p.brand || '—'} />
            <SpecRow
              label="Condition"
              value={conditionLabel(p.condition) || '—'}
            />
            <SpecRow label="Held by" value={p.owner_name || '—'} />
            <SpecRow
              label="Last verified"
              value={p.last_verified_at ? new Date(p.last_verified_at).toLocaleDateString() : '—'}
            />
            <SpecRow
              label="Listed"
              value={p.created_at ? new Date(p.created_at).toLocaleDateString() : '—'}
            />
          </div>

          <Alert kind="info">
            Reserve this part by claiming a broadcast that needs it — from the{' '}
            <Link to="/broadcasts">broadcasts feed</Link> or{' '}
            <Link to="/discover">discovery</Link>. Contact details of both
            organisations are revealed only after a reservation.
          </Alert>
        </div>
      </div>
    </div>
  );
}

function SpecRow({ label, value, mono }) {
  return (
    <div className="spec-row">
      <span className="spec-label">{label}</span>
      <span className={`spec-value${mono ? ' mono' : ''}`}>{value}</span>
    </div>
  );
}

function freshKind(label) {
  if (label === 'verified recently') return 'ok';
  if (label === 'verified') return 'warn';
  return 'bad';
}

function conditionLabel(c) {
  return {
    new: 'New',
    used_good: 'Used — good',
    used_fair: 'Used — fair',
    reconditioned: 'Reconditioned',
  }[c] || c;
}
