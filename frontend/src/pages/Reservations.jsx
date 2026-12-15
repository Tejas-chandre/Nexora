/**
 * Reservations — live view of every handover this organisation is party to.
 * Backed by GET /api/reservations/mine (buyer, supplier, or legacy holder).
 * Active deals can be cancelled (stock is released) or, by the supplier,
 * marked picked up — which finalises the transaction.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Handshake } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getMyReservations,
  cancelReservation,
  markPickedUp,
  rateRequest,
} from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Stars from '../components/ui/Stars.jsx';

const TABS = [
  { key: 'active', label: 'Active' },
  { key: 'picked_up', label: 'Picked up' },
  { key: 'closed', label: 'Expired / cancelled' },
];

function expiresIn(expiresAt, now) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return 'expired';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
}

export default function Reservations() {
  const [tab, setTab] = useState('active');
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const status = tab === 'active' ? 'active' : tab === 'picked_up' ? 'picked_up' : null;
  const all = useApiRequest(() => getMyReservations(null), { deps: [tab] });
  const req = useApiRequest(() => getMyReservations(status), {
    skip: tab !== 'active' && tab !== 'picked_up',
    deps: [tab],
  });

  async function act(r, fn, okText) {
    setBusyId(r.id);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      req.reload();
      all.reload();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
      req.reload();
    } finally {
      setBusyId(null);
    }
  }

  const list =
    tab === 'active'
      ? (all.data?.reservations || []).filter((r) => r.status === 'active')
      : (req.data?.reservations || []);

  const activeReq = tab === 'active' ? all : tab === 'picked_up' ? req : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reservations</h1>
          <p className="sub">
            Handovers you are part of — as the buyer, the supplier, or a legacy
            holder. The handover code is what both parties show in person.
          </p>
        </div>
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`tab${tab === t.key ? ' on' : ''}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {msg && <Alert kind={msg.ok ? 'ok' : 'err'}>{msg.text}</Alert>}

      {tab === 'closed' && !req.skip && req.error && <Alert kind="err">{req.error.message}</Alert>}
      {tab !== 'closed' && activeReq?.error && <Alert kind="err">{activeReq.error.message}</Alert>}

      {(tab === 'active' ? all.loading : req.loading) ? (
        <Spinner label="Loading reservations…" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title={
            tab === 'active'
              ? 'No active reservations'
              : tab === 'picked_up'
                ? 'Nothing picked up yet'
                : 'No expired or cancelled reservations'
          }
        >
          {tab === 'active'
            ? 'When you accept an offer, or a nearby organisation claims one of your requests, the handover appears here with its code.'
            : 'Completed handovers are listed here with ratings and transaction links.'}
        </EmptyState>
      ) : (
        list.map((r) => (
          <div key={r.id} className="panel feed-card">
            <div className="row between wrap">
              <div className="entity-title">
                {r.part_name || 'Part'}
                {r.part_no ? ` (${r.part_no})` : ''}
              </div>
              <div className="row">
                <span className="badge">{r.role === 'buyer' ? 'You: buyer' : 'You: supplier'}</span>
                <StatusBadge status={r.status} />
              </div>
            </div>

            <div className="entity-sub mt-2">
              {r.reserved_qty != null ? `× ${r.reserved_qty}` : ''}
              {r.agreed_price != null ? ` · ₹${r.agreed_price}/unit` : ''} ·{' '}
              {r.delivery_mode === 'delivery' ? 'Delivery' : 'Pickup'}
            </div>

            <div className="row between wrap mt-2">
              <span className="tiny faint">
                {r.role === 'buyer' ? 'Supplier' : 'Buyer'}:{' '}
                {(r.role === 'buyer' ? r.supplier?.org_name : r.buyer?.org_name) ||
                  r.holder?.org_name ||
                  '—'}
              </span>
              <span className="tiny faint mono">Code {r.code}</span>
            </div>

            {r.status === 'active' && (
              <div className="row between wrap mt-2">
                <span className="tiny faint">
                  {expiresIn(r.expires_at, now)}
                  {r.created_at ? ` · reserved ${new Date(r.created_at).toLocaleString()}` : ''}
                </span>
                {r.offer_id ? (
                  <span className="tiny faint">Deal from an offer</span>
                ) : (
                  <span className="tiny faint">Legacy claim</span>
                )}
              </div>
            )}

            {r.status === 'active' && (
              <div className="row mt-4 wrap">
                <button
                  className="btn small"
                  onClick={() =>
                    act(
                      r,
                      () => markPickedUp(r.request_id),
                      r.offer_id
                        ? 'Marked picked up — transaction completed. See it in Transactions.'
                        : 'Marked picked up.'
                    )
                  }
                  disabled={busyId === r.id}
                >
                  {busyId === r.id ? 'Working…' : 'Mark picked up'}
                </button>
                <button
                  className="btn small secondary"
                  onClick={() =>
                    act(r, () => cancelReservation(r.id), 'Reservation cancelled — stock released.')
                  }
                  disabled={busyId === r.id}
                >
                  Cancel
                </button>
                <span className="tiny faint">
                  Picking up a deal finalises the transaction; cancelling releases the part.
                </span>
              </div>
            )}

            {r.status === 'picked_up' && (
              <div className="row mt-4 wrap">
                {r.offer_id && (
                  <Link to="/transactions" className="btn small secondary">
                    View transaction
                  </Link>
                )}
                {r.role === 'buyer' && <RateFlow reservation={r} onDone={() => req.reload()} setMsg={setMsg} />}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function RateFlow({ reservation, onDone, setMsg }) {
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button className="btn small secondary" onClick={() => setOpen(true)}>
        Rate the supplier
      </button>
    );
  }

  async function rate() {
    setBusy(true);
    setMsg(null);
    try {
      await rateRequest(reservation.request_id, { stars, comment });
      setMsg({ ok: true, text: 'Thanks — rating submitted.' });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="tiny faint mb-2">Rate the supplier organisation</div>
      <Stars value={stars} onChange={setStars} />
      <textarea
        className="textarea mt-2"
        rows={2}
        placeholder="Comment (optional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <button className="btn small mt-3" onClick={rate} disabled={busy}>
        {busy ? 'Submitting…' : 'Submit rating'}
      </button>
    </div>
  );
}
