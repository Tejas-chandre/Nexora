import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { Msg, Spinner, Handover, Stars, UrgencyBadge, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';

const STEPS = [
  ['pending', 'Broadcast'],
  ['reserved', 'Reserved'],
  ['picked_up', 'Picked up'],
  ['closed', 'Closed'],
];

export default function RequestDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const d = await api.get(`/api/requests/${id}`);
      setData(d.request);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function run(fn) {
    setErr('');
    setOk('');
    setBusy(true);
    fn()
      .then((m) => {
        if (m) setOk(m);
        load();
      })
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false));
  }

  if (!data) return <Spinner />;
  const r = data;
  const stepIdx = STEPS.findIndex(([s]) => s === r.status);
  const isRequester = r.mine;
  const isHolder = !!(r.holder && user && r.holder.id === user.id);
  const isAdmin = user?.role === 'admin';
  const canAct = isRequester || isHolder || isAdmin;

  return (
    <div>
      <h1>{r.name} <small>{[r.brand, r.part_no].filter(Boolean).join(' · ')}</small></h1>
      <div className="row" style={{ gap: 6 }}>
        <UrgencyBadge u={r.urgency} />
        <StatusBadge status={r.status} />
        <span className="muted">need by {r.deadline_hours}h</span>
      </div>

      <div className="card">
        <div className="stepper">
          {STEPS.map(([s, label], i) => (
            <span key={s} className={`step ${i < stepIdx ? 'done' : i === stepIdx ? 'on' : ''}`}>
              {i < stepIdx ? '✓ ' : ''}{label}
            </span>
          ))}
        </div>
        {r.found_at && <div className="muted">Match found {new Date(r.found_at).toLocaleString()}.</div>}
        {r.description && <div style={{ marginTop: 8 }}>{r.description}</div>}
      </div>

      {(r.full_org || r.holder) && (
        <div className="card">
          <h3>Both parties</h3>
          <div className="muted">Seeker</div>
          <div>{r.full_org?.org_name}</div>
          <div className="muted">{[r.full_org?.contact_name, r.full_org?.contact_phone].filter(Boolean).join(' · ')}</div>
          <div className="muted">{r.full_org?.address}</div>
          {r.holder && (
            <>
              <div className="spacer" />
              <div className="muted">Holder</div>
              <div>{r.holder.org_name}</div>
              <div className="muted">{[r.holder.contact_name, r.holder.contact_phone].filter(Boolean).join(' · ')}</div>
              <div className="muted">{r.holder.address}</div>
            </>
          )}
        </div>
      )}

      {r.reservation && <Handover res={r.reservation} />}

      <Msg err={err} ok={ok} />

      {canAct && (
        <div className="card">
          <h3>Actions</h3>
          {r.status === 'reserved' && (
            <button className="btn" disabled={busy} onClick={() => run(() => api.post(`/api/requests/${id}/pickup`).then(() => 'Marked as picked up.'))}>
              Mark picked up
            </button>
          )}
          {['pending', 'reserved'].includes(r.status) && isRequester && (
            <button className="btn secondary" disabled={busy} onClick={() => run(() => api.post(`/api/requests/${id}/close`).then(() => 'Request closed.'))}>
              Close request
            </button>
          )}
          {r.status === 'picked_up' && isRequester && (
            <div>
              <label>Rate the holding org</label>
              <Stars value={stars} onChange={setStars} />
              <textarea rows="2" style={{ marginTop: 10 }} placeholder="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  run(() => api.post(`/api/requests/${id}/rate`, { stars, comment }).then(() => 'Thanks — request closed with your rating.'))
                }
              >
                Submit rating
              </button>
            </div>
          )}
          {['pending', 'reserved', 'picked_up'].includes(r.status) && !isRequester && !isHolder && !isAdmin && (
            <p className="muted">Watching as {r.org?.org_name || 'another org'}. You can't act on this request.</p>
          )}
        </div>
      )}
    </div>
  );
}
