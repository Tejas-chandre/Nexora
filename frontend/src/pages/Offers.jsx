/**
 * Supplier offers — the holder side of the marketplace.
 *
 * Maps to the existing backend concept: open requests from other orgs that
 * my inventory could satisfy (GET /api/requests/broadcasts). Claiming one
 * of these with a part IS the "offer" — it becomes a reservation with a
 * 2-hour lock and a handover code (POST /api/requests/:id/reserve).
 *
 * Grouped by match quality so holders see the requests they can serve best.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getBroadcasts, reservePartForRequest } from '../services/catalogApi';
import { StatusBadge, UrgencyBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function Offers() {
  const [radius, setRadius] = useState(30);
  const feedReq = useApiRequest(() => getBroadcasts(radius), { deps: [radius] });
  const partsReq = useApiRequest(getMyParts);

  const [err, setErr] = useState(null);
  const [reserved, setReserved] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const feeds = feedReq.data?.broadcasts || [];
  const mine = (partsReq.data?.parts || []).filter((p) => p.status === 'available');

  const withMatches = feeds.filter((f) => f.matching_parts > 0);
  const withoutMatches = feeds.filter((f) => f.matching_parts === 0);

  async function offer(feed, partId) {
    setErr(null);
    setBusyId(partId);
    try {
      const d = await reservePartForRequest(feed.id, partId);
      setReserved({ request: feed.name, code: d.reservation?.code });
      feedReq.reload();
    } catch (e) {
      setErr(e);
      feedReq.reload();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Supplier offers</h1>
          <p className="sub">
            Requests your stock can satisfy. Offering a part reserves it for 2 hours
            with a handover code.
          </p>
        </div>
        <label className="row small">
          Look within
          <select
            className="select"
            style={{ width: 'auto' }}
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          >
            {[10, 20, 30, 50].map((k) => (
              <option key={k} value={k}>{k} km</option>
            ))}
          </select>
        </label>
      </div>

      {reserved && (
        <Alert kind="ok">
          Offer made on "{reserved.request}" — reservation code <b className="mono">{reserved.code}</b>.
          The requester can now see your contact details. Manage it in{' '}
          <Link to="/reservations">Reservations</Link>.
        </Alert>
      )}
      {err && <Alert kind="err">{err.message}</Alert>}
      {feedReq.error && <Alert kind="err">{feedReq.error.message}</Alert>}
      {mine.length === 0 && !partsReq.loading && (
        <Alert kind="warn">
          You have no available parts listed — add inventory first, since offers are
          made with parts you hold. <Link to="/inventory/new">Add a part</Link>
        </Alert>
      )}

      {feedReq.loading && !feedReq.data ? (
        <Spinner label="Loading requests…" />
      ) : feeds.length === 0 ? (
        <EmptyState icon={Inbox} title="No open requests within {radius} km">
          When nearby organisations broadcast a need, offers you can make with your
          stock appear here, ranked by match quality.
        </EmptyState>
      ) : (
        <>
          {withMatches.length > 0 && (
            <>
              <h3 className="offer-group-head">Requests your parts match</h3>
              {withMatches.map((f) => (
                <OfferCard key={f.id} feed={f} mine={mine} onOffer={offer} busyId={busyId} highlight />
              ))}
            </>
          )}
          {withoutMatches.length > 0 && (
            <>
              <h3 className="offer-group-head">Other open requests nearby</h3>
              {withoutMatches.map((f) => (
                <OfferCard key={f.id} feed={f} mine={mine} onOffer={offer} busyId={busyId} />
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}

function OfferCard({ feed, mine, onOffer, busyId, highlight }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`panel feed-card${highlight ? ' offer-match' : ''}`}>
      <div className="row between wrap">
        <div className="entity-title">{feed.name}</div>
        <div className="row">
          <UrgencyBadge urgency={feed.urgency} />
          <StatusBadge status={feed.status} />
        </div>
      </div>
      <div className="entity-sub mt-2">
        {[
          [feed.brand, feed.part_no].filter(Boolean).join(' · '),
          feed.org?.org_name,
          feed.distance_km != null ? `${feed.distance_km} km` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {feed.description && <p className="small muted mt-3">{feed.description}</p>}

      <div className="row between wrap mt-4">
        {feed.matching_parts > 0 ? (
          <span className="badge ok">
            {feed.matching_parts} of your part{feed.matching_parts === 1 ? '' : 's'} match
          </span>
        ) : (
          <span className="badge">no exact match in your stock</span>
        )}
        <button
          className="btn small"
          onClick={() => setOpen(!open)}
          disabled={mine.length === 0}
        >
          {open ? 'Hide parts' : 'Offer a part'}
        </button>
      </div>

      {open && (
        <div className="picker mt-3">
          <div className="tiny faint mb-3">Choose which part to offer:</div>
          {mine.map((p) => (
            <div key={p.id} className="picker-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="small">{p.name}</div>
                <div className="tiny faint clamp-1">
                  {[p.brand, p.part_no].filter(Boolean).join(' · ')}
                  {p.qty != null ? ` · ×${p.qty}` : ' · qty unknown'}
                </div>
              </div>
              <button
                className="btn small"
                onClick={() => onOffer(feed, p.id)}
                disabled={busyId === p.id}
              >
                {busyId === p.id ? 'Offering…' : 'Offer'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
