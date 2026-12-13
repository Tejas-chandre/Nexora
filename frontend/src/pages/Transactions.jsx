/**
 * Transactions — completed handovers and the ratings trail.
 * Live from GET /api/requests/mine (closed + picked_up) and
 * GET /api/requests/ratings for the received-rating view.
 */

import { useState } from 'react';
import { ReceiptText } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyRequests, getRatings } from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function Transactions() {
  const reqs = useApiRequest(getMyRequests);
  const ratings = useApiRequest(() => getRatings());

  const [tab, setTab] = useState('closed'); // closed | received

  const closed = (reqs.data?.requests || []).filter((r) =>
    ['closed', 'picked_up'].includes(r.status)
  );
  const ratingsList = ratings.data?.ratings || [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Transactions</h1>
          <p className="sub">
            Completed handovers involving your organisation, with the ratings trail.
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'closed'}
            className={`tab${tab === 'closed' ? ' on' : ''}`}
            onClick={() => setTab('closed')}
          >
            My handovers
          </button>
          <button
            role="tab"
            aria-selected={tab === 'received'}
            className={`tab${tab === 'received' ? ' on' : ''}`}
            onClick={() => setTab('received')}
          >
            Ratings trail
          </button>
        </div>
      </div>

      {reqs.error && <Alert kind="err">{reqs.error.message}</Alert>}

      {tab === 'closed' ? (
        reqs.loading ? (
          <Spinner label="Loading handovers…" />
        ) : closed.length === 0 ? (
          <EmptyState icon={ReceiptText} title="No completed handovers yet">
            Once a reserved part is picked up and closed, the transaction and its
            rating appear here.
          </EmptyState>
        ) : (
          closed.map((r) => (
            <div key={r.id} className="entity-row">
              <div className="entity-main">
                <div className="entity-title">{r.name}</div>
                <div className="entity-sub">
                  {[r.brand, r.part_no].filter(Boolean).join(' · ')}
                </div>
                <div className="tiny faint mt-2">
                  {r.picked_up_at
                    ? `Picked up ${new Date(r.picked_up_at).toLocaleString()}`
                    : 'Awaiting pickup confirmation'}
                  {r.closed_at ? ` · closed ${new Date(r.closed_at).toLocaleString()}` : ''}
                </div>
              </div>
              <div className="entity-side">
                <StatusBadge status={r.status} />
              </div>
            </div>
          ))
        )
      ) : ratings.loading ? (
        <Spinner label="Loading ratings…" />
      ) : ratingsList.length === 0 ? (
        <EmptyState icon={ReceiptText} title="No ratings yet">
          Ratings from completed handovers build your organisation's reliability
          record across the cluster.
        </EmptyState>
      ) : (
        ratingsList.map((rt) => (
          <div key={rt.id} className="entity-row">
            <div className="entity-main">
              <div className="entity-title">{rt.request_name || 'Handover'}</div>
              {rt.comment && <div className="entity-sub">"{rt.comment}"</div>}
              <div className="tiny faint mt-2">
                {new Date(rt.created_at).toLocaleString()}
                {rt.rated_org ? ` · rated ${rt.rated_org.org_name}` : ''}
              </div>
            </div>
            <div className="entity-side">
              <span className="stars-static" aria-label={`${rt.stars} of 5 stars`}>
                {'★'.repeat(rt.stars)}
                <span className="faint">{'★'.repeat(5 - rt.stars)}</span>
              </span>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
