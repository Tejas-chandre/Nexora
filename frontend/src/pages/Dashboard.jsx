/**
 * Organisation dashboard — live overview from the current backend:
 * inventory counts, open requests, broadcast feed snapshot. All stats come
 * from real API responses; when the backend is unreachable, honest empty
 * states show instead.
 */

import { Link } from 'react-router-dom';
import {
  Boxes, Siren, Radio, Handshake, ArrowRight, PackagePlus, Search, AlertTriangle, Inbox,
} from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getMyRequests, getBroadcasts } from '../services/catalogApi';
import { useAuth } from '../context/AuthContext';
import { StatusBadge, UrgencyBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Alert from '../components/ui/Alert.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const parts = useApiRequest(getMyParts);
  const requests = useApiRequest(getMyRequests);
  const broadcasts = useApiRequest(() => getBroadcasts(20));

  const loading = parts.loading || requests.loading;
  const anyError = parts.error || requests.error;
  const myParts = parts.data?.parts || [];
  const myRequests = requests.data?.requests || [];
  const available = myParts.filter((p) => p.status === 'available').length;
  const openReqs = myRequests.filter((r) => ['pending', 'reserved'].includes(r.status));
  const feed = broadcasts.data?.broadcasts || [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="sub">
            {user?.org_name || 'Your organisation'} — live view of inventory, requests and nearby needs.
          </p>
        </div>
        <div className="row">
          <Link to="/inventory/new" className="btn">
            <PackagePlus size={16} /> Add part
          </Link>
          <Link to="/requests/new" className="btn secondary">
            <Siren size={16} /> Need a part
          </Link>
        </div>
      </div>

      {anyError && (
        <Alert kind="warn">
          Some dashboard data couldn't load{anyError.message ? ` — ${anyError.message}` : ''}. Values
          below reflect what did load.
        </Alert>
      )}

      {/* Stat cards */}
      <div className="stat-row">
        <Stat icon={Boxes} label="Listed parts" value={loading ? '…' : myParts.length} hint={`${available} available now`} />
        <Stat icon={Siren} label="Open requests" value={loading ? '…' : openReqs.length} hint="yours, awaiting match or handover" />
        <Stat icon={Radio} label="Broadcasts nearby" value={broadcasts.loading ? '…' : feed.length} hint="open needs within 20 km" />
        <Stat icon={Handshake} label="Reserved" value={loading ? '…' : myRequests.filter((r) => r.status === 'reserved').length} hint="locked for handover" />
      </div>

      <div className="dash-cols">
        {/* My open requests */}
        <section className="panel">
          <div className="panel-head">
            <h3>
              <Siren size={16} /> Your open requests
            </h3>
            <Link to="/requests" className="small">
              All requests <ArrowRight size={13} style={{ verticalAlign: '-2px' }} />
            </Link>
          </div>
          {requests.loading ? (
            <Spinner label="Loading requests…" />
          ) : openReqs.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No open requests"
              actionLabel="Broadcast a need"
              to="/requests/new"
            >
              When a part stops a machine, broadcast the need — nearby holders see it in minutes.
            </EmptyState>
          ) : (
            openReqs.slice(0, 4).map((r) => (
              <Link key={r.id} to={`/requests`} className="entity-row compact">
                <div className="entity-main">
                  <div className="entity-title">{r.name}</div>
                  <div className="entity-sub">
                    {[r.brand, r.part_no].filter(Boolean).join(' · ') || 'no part number'}
                  </div>
                </div>
                <div className="entity-side">
                  <UrgencyBadge urgency={r.urgency} />
                  <StatusBadge status={r.status} />
                </div>
              </Link>
            ))
          )}
        </section>

        {/* Broadcast feed */}
        <section className="panel">
          <div className="panel-head">
            <h3>
              <Radio size={16} /> Nearby needs
            </h3>
            <Link to="/broadcasts" className="small">
              Full feed <ArrowRight size={13} style={{ verticalAlign: '-2px' }} />
            </Link>
          </div>
          {broadcasts.loading ? (
            <Spinner label="Loading broadcasts…" />
          ) : feed.length === 0 ? (
            <EmptyState icon={Radio} title="No open requests nearby">
              When organisations within 20 km broadcast a need, it lands here with a count of your parts that match.
            </EmptyState>
          ) : (
            feed.slice(0, 4).map((f) => (
              <Link key={f.id} to="/broadcasts" className="entity-row compact">
                <div className="entity-main">
                  <div className="entity-title">{f.name}</div>
                  <div className="entity-sub">
                    {f.org?.org_name || 'Nearby organisation'}
                    {f.distance_km != null ? ` · ${f.distance_km} km` : ''}
                  </div>
                </div>
                <div className="entity-side">
                  <UrgencyBadge urgency={f.urgency} />
                  {f.matching_parts > 0 && (
                    <span className="badge ok">{f.matching_parts} of yours match</span>
                  )}
                </div>
              </Link>
            ))
          )}
        </section>
      </div>

      {/* Quick actions */}
      <section className="panel mt-4">
        <div className="panel-head">
          <h3>Quick actions</h3>
        </div>
        <div className="quick-grid">
          <Link to="/inventory/new" className="quick-card">
            <PackagePlus size={20} />
            <div>
              <b>List a spare part</b>
              <p>Photo, part number, quantity — two minutes.</p>
            </div>
          </Link>
          <Link to="/discover" className="quick-card">
            <Search size={20} />
            <div>
              <b>Search nearby stock</b>
              <p>Scored by part number, brand, freshness, distance.</p>
            </div>
          </Link>
          <Link to="/requests/new" className="quick-card">
            <AlertTriangle size={20} />
            <div>
              <b>Broadcast an emergency</b>
              <p>Line down? Reach every holder within your radius.</p>
            </div>
          </Link>
        </div>
      </section>
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <div className="stat">
      <div className="label">
        <Icon size={15} /> {label}
      </div>
      <div className="value">{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
