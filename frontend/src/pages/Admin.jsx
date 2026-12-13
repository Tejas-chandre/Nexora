import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Msg, Spinner } from '../components/ui';

export default function Admin() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/api/admin/summary')
      .then(setD)
      .catch((e) => setErr(e.message));
  }, []);

  if (err) return <Msg err={err} />;
  if (!d) return <Spinner />;

  const cards = [
    ['Users', d.users],
    ['Orgs', d.orgs],
    ['Parts listed', d.parts],
    ['Open requests', d.open_requests],
    ['Active reservations', d.active_reservations],
    ['Closed (avg min to find)', d.closed ? `${d.closed} · ${d.avg_time_to_found_min ?? '–'}m` : '–'],
  ];

  return (
    <div>
      <h1>Admin overview</h1>
      <div className="grid2">
        {cards.map(([k, v]) => (
          <div className="card" key={k}>
            <div className="muted">{k}</div>
            <div className="big">{v}</div>
          </div>
        ))}
      </div>

      {d.top_search_terms?.length > 0 && (
        <div className="card">
          <h3>Top search terms</h3>
          {d.top_search_terms.map((t) => (
            <div className="row" key={t.term}>
              <span>{t.term}</span>
              <span className="muted">×{t.count}</span>
            </div>
          ))}
        </div>
      )}

      {d.orgs_by_parts?.length > 0 && (
        <div className="card">
          <h3>Orgs by inventory</h3>
          {d.orgs_by_parts.map((o) => (
            <div className="row" key={o.id}>
              <span>
                {o.org_name} <small className="muted">{o.org_type}</small>
              </span>
              <span>{o.parts}</span>
            </div>
          ))}
        </div>
      )}

      {d.users?.length > 0 && (
        <div className="card">
          <h3>Users</h3>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span>Org</span>
            <span>Type</span>
            <span>Parts</span>
          </div>
          {d.users.map((u) => (
            <div className="row" key={u.id} style={{ justifyContent: 'space-between' }}>
              <span>{u.org_name || u.phone}</span>
              <span className="muted">{u.org_type || u.role}</span>
              <span>{u.parts ?? 0}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
