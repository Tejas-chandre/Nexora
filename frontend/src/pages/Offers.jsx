/**
 * Offers — two-sided view over the /api/offers backend.
 *
 * "Incoming": offers suppliers made on my open requests — I can accept (which
 * atomically reserves the supplier's stock and starts a 2-hour handover) or
 * reject. "My offers": offers I submitted as a supplier — pending ones can be
 * withdrawn.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getMyRequests,
  getIncomingOffers,
  getMyOffers,
  acceptOffer,
  rejectOffer,
  withdrawOffer,
} from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function Offers() {
  const [tab, setTab] = useState('incoming');
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const requests = useApiRequest(getMyRequests);
  const incoming = useApiRequest(getIncomingOffers, { deps: [tab] });
  const mine = useApiRequest(getMyOffers, { deps: [tab] });

  const requestsByName = new Map(
    (requests.data?.requests || []).map((r) => [String(r.id), r])
  );

  function requestName(offer) {
    const r = requestsByName.get(String(offer.request_id));
    return r?.name || 'A request';
  }

  async function act(offer, fn, okText) {
    setMsg(null);
    setBusyId(offer.id);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      incoming.reload();
      mine.reload();
      requests.reload();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
      incoming.reload();
      mine.reload();
    } finally {
      setBusyId(null);
    }
  }

  const incomingList = incoming.data?.offers || [];
  const myList = mine.data?.offers || [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Offers</h1>
          <p className="sub">
            Supplier offers on your requests, and the offers you have put out with
            your stock.
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'incoming'}
            className={`tab${tab === 'incoming' ? ' on' : ''}`}
            onClick={() => setTab('incoming')}
          >
            Incoming
          </button>
          <button
            role="tab"
            aria-selected={tab === 'mine'}
            className={`tab${tab === 'mine' ? ' on' : ''}`}
            onClick={() => setTab('mine')}
          >
            My offers
          </button>
        </div>
      </div>

      {msg && <Alert kind={msg.ok ? 'ok' : 'err'}>{msg.text}</Alert>}

      {tab === 'incoming' ? (
        incoming.loading ? (
          <Spinner label="Loading incoming offers…" />
        ) : incoming.error ? (
          <Alert kind="err">{incoming.error.message}</Alert>
        ) : incomingList.length === 0 ? (
          <EmptyState icon={Inbox} title="No offers on your requests yet">
            When a nearby organisation offers a part to match a request you have
            broadcast, it lands here and you can accept or reject it.
          </EmptyState>
        ) : (
          incomingList.map((o) => (
            <div key={o.id} className="panel feed-card">
              <div className="row between wrap">
                <div className="entity-title">{requestName(o)}</div>
                <StatusBadge status={o.status} />
              </div>
              <div className="entity-sub mt-2">
                <b>{o.part_name || 'Part'}</b>
                {o.part_no ? ` (${o.part_no})` : ''} × {o.quantity}
                {o.unit_price ? ` · ₹${o.unit_price}/unit` : ''}
              </div>
              {o.message && <p className="small muted mt-2">{o.message}</p>}
              <div className="row between wrap mt-2">
                <span className="tiny faint">
                  {o.delivery_mode === 'delivery' ? 'Delivery' : 'Pickup'}
                  {o.est_delivery_days != null ? ` · ~${o.est_delivery_days} days` : ''}
                </span>
                <span className="tiny faint">{o.created_at ? new Date(o.created_at).toLocaleString() : ''}</span>
              </div>

              {o.status === 'pending' && (
                <div className="row mt-4">
                  <button
                    className="btn small"
                    onClick={() => act(o, () => acceptOffer(o.id), 'Offer accepted — part reserved for 2 hours. Manage it in Reservations.')}
                    disabled={busyId === o.id}
                  >
                    {busyId === o.id ? 'Working…' : 'Accept offer'}
                  </button>
                  <button
                    className="btn small secondary"
                    onClick={() => act(o, () => rejectOffer(o.id), 'Offer rejected — the supplier has been notified.')}
                    disabled={busyId === o.id}
                  >
                    Reject
                  </button>
                  <span className="tiny faint">Accepting reserves the stock and locks the deal for 2 hours.</span>
                </div>
              )}
            </div>
          ))
        )
      ) : mine.loading ? (
        <Spinner label="Loading your offers…" />
      ) : mine.error ? (
        <Alert kind="err">{mine.error.message}</Alert>
      ) : myList.length === 0 ? (
        <EmptyState icon={Inbox} title="You have not submitted any offers">
          Browse open requests in <Link to="/discover">Discover</Link> — when a
          request matches your stock you can offer a part with quantity, price and
          delivery terms.
        </EmptyState>
      ) : (
        myList.map((o) => (
          <div key={o.id} className="panel feed-card">
            <div className="row between wrap">
              <div className="entity-title">{requestName(o)}</div>
              <StatusBadge status={o.status} />
            </div>
            <div className="entity-sub mt-2">
              <b>{o.part_name || 'Part'}</b>
              {o.part_no ? ` (${o.part_no})` : ''} × {o.quantity}
              {o.unit_price ? ` · ₹${o.unit_price}/unit` : ''}
            </div>
            <div className="tiny faint mt-2">
              Updated {o.updated_at ? new Date(o.updated_at).toLocaleString() : '—'}
            </div>
            {o.status === 'pending' && (
              <div className="row mt-4">
                <button
                  className="btn small secondary"
                  onClick={() => act(o, () => withdrawOffer(o.id), 'Offer withdrawn.')}
                  disabled={busyId === o.id}
                >
                  {busyId === o.id ? 'Working…' : 'Withdraw offer'}
                </button>
                <span className="tiny faint">Withdraw releases the part for other buyers.</span>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
