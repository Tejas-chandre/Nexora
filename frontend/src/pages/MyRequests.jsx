import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { Msg, Spinner, StatusBadge, UrgencyBadge } from '../components/ui';

export default function MyRequests() {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const loc = useLocation();

  useEffect(() => {
    api
      .get('/api/requests/mine')
      .then((d) => setList(d.requests))
      .catch((e) => setErr(e.message));
  }, []);

  if (!list) return <Spinner />;

  return (
    <div>
      <h1>My requests <small>{list.length} total</small></h1>
      {loc.state?.created && <Msg ok="Request broadcast. Nearby holders will see it in their Broadcasts." />}
      {err && <Msg err={err} />}
      {list.length === 0 && (
        <div className="card center">
          <div style={{ fontSize: 34 }}>📢</div>
          <div>No requests yet.</div>
          <a className="btn" href="/need-part" style={{ display: 'inline-block' }}>Broadcast a request</a>
        </div>
      )}
      {list.map((r) => (
        <a key={r.id} className="card" href={`/requests/${r.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="name" style={{ fontWeight: 600 }}>{r.name}</div>
            <div className="row" style={{ gap: 4 }}>
              <UrgencyBadge u={r.urgency} />
              <StatusBadge status={r.status} />
            </div>
          </div>
          <div className="sub muted">
            {[r.brand, r.part_no].filter(Boolean).join(' · ')} · need by {r.deadline_hours}h · {new Date(r.created_at).toLocaleDateString()}
          </div>
          {r.status === 'reserved' && <div className="msg" style={{ color: 'var(--warn)' }}>Reserved — handover code shared between both orgs.</div>}
        </a>
      ))}
    </div>
  );
}
