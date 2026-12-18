
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Handshake } from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getMyReservations,
  cancelReservation,
  markPickedUp,
  rateRequest,
} from '../services/catalogApi';

import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Stars from '../components/ui/Stars.jsx';

const TABS = [
  { key: 'active', label: 'Active' },
  { key: 'picked_up', label: 'Picked up' },
  { key: 'closed', label: 'Expired / cancelled' },
];

function expiresIn(expiresAt, now) {
  if (!expiresAt) return null;

  const ms = new Date(expiresAt).getTime() - now;

  if (ms <= 0) return 'Expired';

  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);

  return hours > 0
    ? `${hours}h ${minutes}m left`
    : `${minutes}m left`;
}

export default function Reservations() {
  const { user } = useAuth();
  return <ReservationsForAccount key={user?.id || 'anonymous'} userId={user?.id} />;
}

function ReservationsForAccount({ userId }) {
  const [tab, setTab] = useState('active');
  const [message, setMessage] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [now, setNow] = useState(Date.now());

  // The endpoint derives ownership from the current JWT; remount on account changes.
  const {
    data,
    loading,
    error,
    reload,
  } = useApiRequest(() => getMyReservations(null), { skip: !userId, deps: [userId] });

  // Update reservation expiry countdown.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Refresh when the user returns to the page.
  useEffect(() => {
    const refresh = () => {
      if (userId) reload();
    };

    const onVisibilityChange = () => {
      if (userId && document.visibilityState === 'visible') {
        reload();
      }
    };

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [reload, userId]);

  const reservations = data?.reservations || [];

  const list = reservations.filter((reservation) => {
    if (tab === 'active') {
      return reservation.status === 'active';
    }

    if (tab === 'picked_up') {
      return reservation.status === 'picked_up';
    }

    return ['expired', 'cancelled', 'closed'].includes(
      reservation.status
    );
  });

  async function handleAction(reservation, action, successMessage) {
    setBusyId(reservation.id);
    setMessage(null);

    try {
      await action();

      setMessage({
        ok: true,
        text: successMessage,
      });

      await reload();
    } catch (err) {
      setMessage({
        ok: false,
        text: err.message || 'Something went wrong.',
      });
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
            Manage your reservations as a buyer or supplier.
            Use the handover code when meeting in person.
          </p>
        </div>

        <div className="tabs" role="tablist">
          {TABS.map((item) => (
            <button
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              className={`tab${tab === item.key ? ' on' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {message && (
        <Alert kind={message.ok ? 'ok' : 'err'}>
          {message.text}
        </Alert>
      )}

      {error && (
        <Alert kind="err">
          {error.message || 'Unable to load reservations.'}
        </Alert>
      )}

      {loading ? (
        <Spinner label="Loading reservations…" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title={
            tab === 'active'
              ? 'No active reservations'
              : tab === 'picked_up'
                ? 'Nothing picked up yet'
                : 'No expired or cancelled reservations'
          }
        >
          {tab === 'active'
            ? 'Your active reservations will appear here.'
            : 'Your completed, expired, or cancelled reservations will appear here.'}
        </EmptyState>
      ) : (
        list.map((r) => (
          <div key={r.id} className="panel feed-card">
            <div className="row between wrap">
              <div className="entity-title">
                {r.part_name || 'Part'}
                {r.part_no ? ` (${r.part_no})` : ''}
              </div>

              <div className="row">
                <span className="badge">
                  {r.role === 'buyer' ? 'You: buyer' : 'You: supplier'}
                </span>

                <StatusBadge status={r.status} />
              </div>
            </div>

            <div className="entity-sub mt-2">
              {r.reserved_qty != null && `× ${r.reserved_qty}`}
              {r.agreed_price != null &&
                ` · ₹${r.agreed_price}/unit`}
              {' · '}
              {r.delivery_mode === 'delivery' ? 'Delivery' : 'Pickup'}
            </div>

            <div className="row between wrap mt-2">
              <span className="tiny faint">
                {r.role === 'buyer' ? 'Supplier' : 'Buyer'}:{' '}
                {(r.role === 'buyer'
                  ? r.supplier?.org_name
                  : r.buyer?.org_name) ||
                  r.holder?.org_name ||
                  '—'}
              </span>

              <span className="tiny faint mono">
                Code {r.code || '—'}
              </span>
            </div>

            {r.status === 'active' && (
              <>
                <div className="row between wrap mt-2">
                  <span className="tiny faint">
                    {expiresIn(r.expires_at, now)}
                    {r.created_at &&
                      ` · Reserved ${new Date(
                        r.created_at
                      ).toLocaleString()}`}
                  </span>
                </div>

                <div className="row mt-4 wrap">
                {r.request_id && (
                  <button
                    className="btn small"
                    disabled={busyId === r.id}
                    onClick={() =>
                      handleAction(
                        r,
                        () => markPickedUp(r.request_id),
                        r.offer_id
                          ? 'Transaction completed. See Transactions.'
                          : 'Marked picked up.'
                      )
                    }
                  >
                    {busyId === r.id ? 'Working…' : 'Mark picked up'}
                  </button>
                )}

                  <button
                    className="btn small secondary"
                    disabled={busyId === r.id}
                    onClick={() =>
                      handleAction(
                        r,
                        () => cancelReservation(r.id),
                        'Reservation cancelled.'
                      )
                    }
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {r.status === 'picked_up' && (
              <div className="row mt-4 wrap">
                {r.offer_id && (
                  <Link
                    to="/transactions"
                    className="btn small secondary"
                  >
                    View transaction
                  </Link>
                )}

                {r.role === 'buyer' && r.request_id && (
                  <RateFlow
                    reservation={r}
                    onDone={reload}
                    setMessage={setMessage}
                  />
                )}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function RateFlow({ reservation, onDone, setMessage }) {
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  async function submitRating() {
    setBusy(true);
    setMessage(null);

    try {
      await rateRequest(reservation.request_id, {
        stars,
        comment,
      });

      setMessage({
        ok: true,
        text: 'Thanks — rating submitted.',
      });

      setOpen(false);
      await onDone();
    } catch (err) {
      setMessage({
        ok: false,
        text: err.message || 'Unable to submit rating.',
      });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        className="btn small secondary"
        onClick={() => setOpen(true)}
      >
        Rate the supplier
      </button>
    );
  }

  return (
    <div className="mt-4">
      <div className="tiny faint mb-2">
        Rate the supplier organisation
      </div>

      <Stars value={stars} onChange={setStars} />

      <textarea
        className="textarea mt-2"
        rows={2}
        placeholder="Comment (optional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />

      <button
        className="btn small mt-3"
        onClick={submitRating}
        disabled={busy}
      >
        {busy ? 'Submitting…' : 'Submit rating'}
      </button>
    </div>
  );
}
