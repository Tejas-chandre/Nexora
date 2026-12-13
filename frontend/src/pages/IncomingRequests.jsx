/**
 * My requests — outgoing broadcasts with status and links to detail.
 * Live from GET /api/requests/mine.
 */

import { Link, useLocation } from 'react-router-dom';
import { Siren, ChevronRight } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyRequests } from '../services/catalogApi';
import { StatusBadge, UrgencyBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function IncomingRequests() {
  const { data, error, loading } = useApiRequest(getMyRequests);
  const location = useLocation();
  const justCreated = location.state?.created;

  const list = data?.requests || [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My requests</h1>
          <p className="sub">{loading ? 'Loading…' : `${list.length} broadcast${list.length === 1 ? '' : 's'} — what your organisation has asked the cluster for.`}</p>
        </div>
        <Link to="/requests/new" className="btn">
          <Siren size={16} /> New request
        </Link>
      </div>

      {justCreated && (
        <Alert kind="ok">
          Request broadcast. Nearby holders will see it in their broadcasts feed.
        </Alert>
      )}
      {error && <Alert kind="err">{error.message}</Alert>}

      {loading ? (
        <Spinner label="Loading requests…" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Siren}
          title="No requests yet"
          actionLabel="Broadcast a need"
          to="/requests/new"
        >
          When a part stops a machine, broadcast it — nearby holders see the request
          with a count of their own matching stock.
        </EmptyState>
      ) : (
        list.map((r) => (
          <Link key={r.id} to={`/requests`} className="entity-row">
            <div className="entity-main">
              <div className="entity-title">{r.name}</div>
              <div className="entity-sub">
                {[r.brand, r.part_no].filter(Boolean).join(' · ') || 'no part number'}
                {' · '}need by {r.deadline_hours}h
                {' · '}posted {new Date(r.created_at).toLocaleDateString()}
              </div>
              <div className="badge-row entity-tags">
                <UrgencyBadge urgency={r.urgency} />
                <StatusBadge status={r.status} />
              </div>
            </div>
            <div className="entity-side">
              <ChevronRight size={16} className="faint" />
            </div>
          </Link>
        ))
      )}
    </div>
  );
}
