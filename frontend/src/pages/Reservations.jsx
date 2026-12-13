/**
 * Reservations — requests I broadcast that were reserved, with handover
 * codes and pickup/close actions. Live from GET /api/requests/mine +
 * GET /api/requests/:id (contact reveal after reservation).
 */

import { useState } from 'react';
import { Handshake } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyRequests, closeRequest, rateRequest } from '../services/catalogApi';
import { StatusBadge, UrgencyBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Stars from '../components/ui/Stars.jsx';

export default function Reservations() {
  const reqs = useApiRequest(getMyRequests);
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const reserved = (reqs.data?.requests || []).filter((r) =>
    ['reserved', 'picked_up'].includes(r.status)
  );

  async function close(r) {
    setBusyId(r.id);
    setMsg(null);
    try {
      await closeRequest(r.id);
      setMsg({ ok: true, text: 'Request closed.' });
      reqs.reload();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reservations</h1>
          <p className="sub">
            Requests of yours that a nearby holder has claimed. Contact details appear
            once a reservation is active.
          </p>
        </div>
      </div>

      {msg && <Alert kind={msg.ok ? 'ok' : 'err'}>{msg.text}</Alert>}
      {reqs.error && <Alert kind="err">{reqs.error.message}</Alert>}

      {reqs.loading ? (
        <Spinner label="Loading reservations…" />
      ) : reserved.length === 0 ? (
        <EmptyState icon={Handshake} title="No active reservations">
          When a holder claims one of your broadcast requests, the handover code and
          both parties' contact details appear here.
        </EmptyState>
      ) : (
        reserved.map((r) => (
          <div key={r.id} className="panel feed-card">
            <div className="row between wrap">
              <div className="entity-title">{r.name}</div>
              <div className="row">
                <UrgencyBadge urgency={r.urgency} />
                <StatusBadge status={r.status} />
              </div>
            </div>
            <div className="entity-sub mt-2">
              {[r.brand, r.part_no].filter(Boolean).join(' · ')}
              {r.reserved_at ? ` · reserved ${new Date(r.reserved_at).toLocaleString()}` : ''}
            </div>

            {r.status === 'picked_up' && <PickupFlow request={r} onDone={reqs.reload} setMsg={setMsg} />}

            {r.status === 'reserved' && (
              <div className="row mt-4">
                <button
                  className="btn small secondary"
                  onClick={() => close(r)}
                  disabled={busyId === r.id}
                >
                  {busyId === r.id ? 'Closing…' : 'Close request'}
                </button>
                <span className="tiny faint">Closing releases the holder's part back to available.</span>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function PickupFlow({ request, onDone, setMsg }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  async function rate() {
    setBusy(true);
    setMsg(null);
    try {
      await rateRequest(request.id, { stars, comment });
      setMsg({ ok: true, text: 'Thanks — request closed with your rating.' });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="tiny faint mb-2">Rate the holding organisation</div>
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
