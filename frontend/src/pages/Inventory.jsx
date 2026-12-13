/**
 * Inventory — my organisation's listings with freshness, edit, re-verify.
 * Live from GET /api/parts, verify via POST /api/parts/:id/verify.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Boxes, PackagePlus, RefreshCw, Pencil, ImageOff } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, verifyPart } from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Alert from '../components/ui/Alert.jsx';

export default function Inventory() {
  const { data, error, loading, reload } = useApiRequest(getMyParts);
  const [verifyMsg, setVerifyMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const parts = data?.parts || [];

  async function reverify(p) {
    setBusyId(p.id);
    setVerifyMsg(null);
    try {
      await verifyPart(p.id);
      setVerifyMsg({ ok: true, text: `Re-verified "${p.name}".` });
      reload();
    } catch (e) {
      setVerifyMsg({ ok: false, text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Inventory</h1>
          <p className="sub">
            {loading ? 'Loading…' : `${parts.length} listing${parts.length === 1 ? '' : 's'}`} —
            what nearby organisations can find and reserve from you.
          </p>
        </div>
        <Link to="/inventory/new" className="btn">
          <PackagePlus size={16} /> Add part
        </Link>
      </div>

      {error && <Alert kind="err">{error.message}</Alert>}
      {verifyMsg && <Alert kind={verifyMsg.ok ? 'ok' : 'err'}>{verifyMsg.text}</Alert>}

      {loading ? (
        <Spinner label="Loading inventory…" />
      ) : parts.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No parts listed yet"
          actionLabel="Add your first part"
          to="/inventory/new"
        >
          Photo, name, part number, brand, quantity — messy data is fine. Nearby buyers
          can only find what's listed.
        </EmptyState>
      ) : (
        parts.map((p) => (
          <div key={p.id} className="entity-row">
            {p.photo ? (
              <img className="entity-thumb" src={p.photo} alt="" />
            ) : (
              <div className="entity-thumb">
                <ImageOff size={22} strokeWidth={1.6} />
              </div>
            )}
            <div className="entity-main">
              <div className="entity-title">{p.name}</div>
              <div className="entity-sub">
                {[p.brand, p.part_no].filter(Boolean).join(' · ') || 'no part number'}
              </div>
              <div className="badge-row entity-tags">
                <StatusBadge status={p.status} />
                {p.qty == null ? (
                  <span className="badge warn">qty unknown</span>
                ) : (
                  <span className="badge">×{p.qty}</span>
                )}
                {p.freshness && (
                  <span className={`badge ${freshKind(p.freshness)}`}>{p.freshness}</span>
                )}
              </div>
            </div>
            <div className="entity-side">
              <div className="row">
                <Link to={`/inventory/${p.id}/edit`} className="btn small secondary">
                  <Pencil size={13} /> Edit
                </Link>
                <button
                  className="btn small"
                  onClick={() => reverify(p)}
                  disabled={busyId === p.id}
                >
                  <RefreshCw size={13} className={busyId === p.id ? 'spin-ico' : ''} />
                  {busyId === p.id ? 'Verifying…' : 'Re-verify'}
                </button>
              </div>
              <span className="meta">
                {p.condition ? conditionLabel(p.condition) : ''}
              </span>
            </div>
          </div>
        ))
      )}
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
