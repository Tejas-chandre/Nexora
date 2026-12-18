/**
 * My requests — outgoing broadcasts with status and links to detail.
 * Live from GET /api/requests/mine.
 */

import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Siren, ChevronDown } from 'lucide-react';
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
  const [open, setOpen] = useState(null); // request id whose history is expanded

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
          title="You haven't created any requests yet."
          actionLabel="Broadcast a need"
          to="/requests/new"
        >
          When a part stops a machine, broadcast it — nearby holders see the request
          with a count of their own matching stock.
        </EmptyState>
      ) : (
        list.map((r) => {
          const offers = r.offers || [];
          const isOpen = open === r.id;
          const canExpand = offers.length > 0 || r.reservation;
          return (
            <div key={r.id}>
              <div className="entity-row">
                <div className="entity-main">
                  <div className="entity-title">
                    {r.name}
                    {offers.length > 0 && <span className="badge tiny">Offers: {offers.length}</span>}
                  </div>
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
                  {canExpand ? (
                    <button
                      className="btn small ghost"
                      onClick={() => setOpen(isOpen ? null : r.id)}
                      aria-label={isOpen ? 'Hide request history' : 'Show request history'}
                    >
                      <ChevronDown size={14} className={isOpen ? 'rot' : ''} />
                      {isOpen ? 'Hide' : 'History'}
                    </button>
                  ) : (
                    <span className="tiny faint">No offers yet</span>
                  )}
                </div>
              </div>

              {isOpen && canExpand && (
                <div className="panel history-panel">
                  {r.reservation && (
                    <div className="entity-row" style={{ padding: '8px 0' }}>
                      <div className="entity-main">
                        <div className="entity-title">
                          Reservation {r.reservation.status || ''}
                          {r.reservation.code ? ` · code ${r.reservation.code}` : ''}
                        </div>
                        <div className="entity-sub">
                          {[
                            r.reservation.reserved_qty != null ? `reserving ${r.reservation.reserved_qty} unit${r.reservation.reserved_qty === 1 ? '' : 's'}` : null,
                            r.reservation.agreed_price != null ? `agreed ₹${r.reservation.agreed_price}` : null,
                            r.reservation.delivery_mode ? `delivery: ${r.reservation.delivery_mode}` : null,
                            r.reservation.holder?.org_name ? `holder ${r.reservation.holder.org_name}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <div className="badge-row entity-tags">
                          <StatusBadge status={r.reservation.status} />
                        </div>
                      </div>
                    </div>
                  )}
                  {offers.length === 0 && (
                    <div className="tiny faint">No offers received yet.</div>
                  )}
                  {r.status === 'pending' && offers.some((o) => ['pending', 'negotiating', 'countered', 'accepted'].includes(o.status)) && (
                    <div className="row between wrap mb-3">
                      <span className="tiny faint">Review, negotiate, accept or reserve offers in Offers.</span>
                      <Link to="/offers?tab=incoming" className="btn small">
                        Manage in Offers
                      </Link>
                    </div>
                  )}
                  {offers.map((o) => (
                    <div key={o.id} className="entity-row" style={{ padding: '8px 0' }}>
                      <div className="entity-main">
                        <div className="entity-title">
                          {[o.supplier?.org_name || 'Supplier', o.part_no || o.oem_no || null].filter(Boolean).join(' · ')}
                        </div>
                        <div className="entity-sub">
                          {[
                            `qty ${o.quantity}`,
                            o.unit_price != null ? `₹${o.unit_price} / unit` : null,
                            o.condition ? `condition ${o.condition}` : null,
                            o.delivery_mode ? `delivery: ${o.delivery_mode}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <div className="badge-row entity-tags">
                          <StatusBadge status={o.status} />
                          <span className="tiny faint">received {new Date(o.created_at).toLocaleDateString()}</span>
                        </div>
                        {o.specifications && <div className="tiny faint mt-2">Specs: {o.specifications}</div>}
                        {o.warranty && <div className="tiny faint">Warranty: {o.warranty}</div>}
                        {o.description && <div className="tiny faint">Note: {o.description}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
