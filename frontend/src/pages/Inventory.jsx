/**
 * Inventory — my organisation's listings with freshness, edit, re-verify.
 * Live from GET /api/parts, verify via POST /api/parts/:id/verify.
 */

import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Boxes, PackagePlus, RefreshCw, Pencil, ImageOff, Trash2, Globe, Lock } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getMyParts,
  verifyPart,
  deletePart,
  updatePart,
  getMyReservations,
  approveReservation,
  rejectReservation,
  getIncomingOrders,
  confirmPurchaseOrder,
  rejectPurchaseOrder,
} from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Alert from '../components/ui/Alert.jsx';

export default function Inventory() {
  const { data, error, loading, reload } = useApiRequest(getMyParts);
  const reservationsApi = useApiRequest(() => getMyReservations('pending'));
  const ordersApi = useApiRequest(() => getIncomingOrders('pending'));
  const [verifyMsg, setVerifyMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const location = useLocation();
  const added = location.state?.added;

  // Reload inventory when the page regains focus so listing changes made
  // elsewhere (edit/delete/verify) are reflected without a manual refresh.
  useEffect(() => {
    const onFocus = () => reload();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') reload();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [reload]);

  const parts = data?.parts || [];
  const pendingReservations = (reservationsApi.data?.reservations || []).filter(
    (reservation) => reservation.role === 'supplier' && reservation.status === 'pending'
  );
  const pendingOrders = ordersApi.data?.orders || [];

  async function updateMarketplace(action, id, successText) {
    setBusyId(id);
    setVerifyMsg(null);
    try {
      await action();
      setVerifyMsg({ ok: true, text: successText });
      await Promise.all([reload(), reservationsApi.reload(), ordersApi.reload()]);
    } catch (e) {
      setVerifyMsg({ ok: false, text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  async function togglePublic(part) {
    const makePublic = part.is_public === false;
    await updateMarketplace(
      () => updatePart(part.id, { is_public: makePublic }),
      part.id,
      makePublic ? 'Listing is now public in Discover.' : 'Listing is private and hidden from Discover.'
    );
  }

  async function reverify(p) {
    setBusyId(p.id);
    setVerifyMsg(null);
    try {
      await verifyPart(p.id);
      setVerifyMsg({ ok: true, text: `Re-verified "${p.name}".` });
      reload();
    } catch (e) {
      setVerifyMsg({ ok: false, text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(p) {
    setBusyId(p.id);
    setVerifyMsg(null);
    try {
      await deletePart(p.id);
      setVerifyMsg({ ok: true, text: `Deleted "${p.name}".` });
      reload();
    } catch (e) {
      setVerifyMsg({ ok: false, text: e.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Inventory</h1>
          <p className="sub">
            {loading ? 'Loading…' : `${parts.length} listing${parts.length === 1 ? '' : 's'}`} —
            what nearby organisations can find and reserve from you.
          </p>
        </div>
        <div className="row">
          <button className="btn secondary" onClick={reload} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'spin-ico' : ''} /> Refresh
          </button>
          <Link to="/inventory/new" className="btn">
            <PackagePlus size={16} /> Add part
          </Link>
        </div>
      </div>

      {added && <Alert kind="ok">Added "{added}" to your inventory.</Alert>}
      {error && <Alert kind="err">{error.message}</Alert>}
      {verifyMsg && <Alert kind={verifyMsg.ok ? 'ok' : 'err'}>{verifyMsg.text}</Alert>}

      {loading ? (
        <Spinner label="Loading inventory…" />
      ) : parts.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No parts listed yet"
          actionLabel="Add your first part"
          to="/inventory/new"
        >
          Photo, name, part number, brand, quantity — messy data is fine. Nearby buyers
          can only find what's listed.
        </EmptyState>
      ) : (
        parts.map((p) => (
          <div key={p.id} className="entity-row">
            {p.photo ? (
              <img className="entity-thumb" src={p.photo} alt="" />
            ) : (
              <div className="entity-thumb">
                <ImageOff size={22} strokeWidth={1.6} />
              </div>
            )}
            <div className="entity-main">
              <div className="entity-title">{p.name}</div>
              <div className="entity-sub">
                {[p.brand, p.part_no].filter(Boolean).join(' · ') || 'no part number'}
              </div>
              <div className="badge-row entity-tags">
                <StatusBadge status={p.status} />
                <span className={`badge ${p.is_public === false ? '' : 'ok'}`}>
                  {p.is_public === false ? 'Private' : 'Public'}
                </span>
                {p.price != null && <span className="badge">₹{Number(p.price).toLocaleString('en-IN')}</span>}
                {p.category && <span className="badge">{p.category}</span>}
                {p.qty == null ? (
                  <span className="badge warn">qty unknown</span>
                ) : (
                  <span className="badge">×{p.qty}</span>
                )}
                {p.freshness && (
                  <span className={`badge ${freshKind(p.freshness)}`}>{p.freshness}</span>
                )}
              </div>
            </div>
            <div className="entity-side">
              <div className="row">
                <Link to={`/inventory/${p.id}/edit`} className="btn small secondary">
                  <Pencil size={13} /> Edit
                </Link>
                <button
                  className="btn small secondary"
                  onClick={() => togglePublic(p)}
                  disabled={busyId === p.id}
                >
                  {p.is_public === false ? <Globe size={13} /> : <Lock size={13} />}
                  {p.is_public === false ? 'Publish' : 'Make private'}
                </button>
                <button
                  className="btn small"
                  onClick={() => reverify(p)}
                  disabled={busyId === p.id}
                >
                  <RefreshCw size={13} className={busyId === p.id ? 'spin-ico' : ''} />
                  {busyId === p.id ? 'Verifying…' : 'Re-verify'}
                </button>
                <button
                  className="btn small danger"
                  onClick={() => {
                    if (window.confirm(`Delete "${p.name}"? This cannot be undone.`)) remove(p);
                  }}
                  disabled={busyId === p.id}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <span className="meta">
                {p.condition ? conditionLabel(p.condition) : ''}
              </span>
            </div>
          </div>
        ))
      )}

      <section className="panel mt-4">
        <div className="panel-head">
          <h3>Reservation requests</h3>
          <span className="badge">{pendingReservations.length} pending</span>
        </div>
        {reservationsApi.error && <Alert kind="err">{reservationsApi.error.message}</Alert>}
        {reservationsApi.loading ? (
          <Spinner label="Loading reservation requests…" />
        ) : pendingReservations.length === 0 ? (
          <p className="tiny faint">No reservation requests need your response.</p>
        ) : (
          pendingReservations.map((reservation) => (
            <div key={reservation.id} className="entity-row">
              <div className="entity-main">
                <div className="entity-title">{reservation.part_name || 'Part'}</div>
                <div className="entity-sub">
                  {reservation.buyer?.org_name || 'Buyer'} · quantity {reservation.reserved_qty}
                  {reservation.agreed_price != null && ` · ₹${reservation.agreed_price}/unit`}
                </div>
              </div>
              <div className="row">
                <button
                  className="btn small"
                  disabled={busyId === reservation.id}
                  onClick={() => updateMarketplace(
                    () => approveReservation(reservation.id),
                    reservation.id,
                    'Reservation approved and stock held.'
                  )}
                >
                  Approve
                </button>
                <button
                  className="btn small danger"
                  disabled={busyId === reservation.id}
                  onClick={() => updateMarketplace(
                    () => rejectReservation(reservation.id),
                    reservation.id,
                    'Reservation request rejected.'
                  )}
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="panel mt-4">
        <div className="panel-head">
          <h3>Purchase requests</h3>
          <span className="badge">{pendingOrders.length} pending</span>
        </div>
        {ordersApi.error && <Alert kind="err">{ordersApi.error.message}</Alert>}
        {ordersApi.loading ? (
          <Spinner label="Loading purchase requests…" />
        ) : pendingOrders.length === 0 ? (
          <p className="tiny faint">No purchase requests need your response.</p>
        ) : (
          pendingOrders.map((order) => (
            <div key={order.id} className="entity-row">
              <div className="entity-main">
                <div className="entity-title">{order.part?.name || 'Part'}</div>
                <div className="entity-sub">
                  {order.buyer?.org_name || 'Buyer'} · {order.quantity} × ₹{Number(order.unit_price).toLocaleString('en-IN')}
                  {' · payment pending'}
                </div>
              </div>
              <div className="row">
                <button
                  className="btn small"
                  disabled={busyId === order.id}
                  onClick={() => updateMarketplace(
                    () => confirmPurchaseOrder(order.id),
                    order.id,
                    'Purchase request confirmed. Payment remains pending.'
                  )}
                >
                  Confirm
                </button>
                <button
                  className="btn small danger"
                  disabled={busyId === order.id}
                  onClick={() => updateMarketplace(
                    () => rejectPurchaseOrder(order.id),
                    order.id,
                    'Purchase request rejected.'
                  )}
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function freshKind(label) {
  if (label === 'verified recently') return 'ok';
  if (label === 'verified') return 'warn';
  return 'bad';
}

function conditionLabel(c) {
  return {
    new: 'New',
    used_good: 'Used — good',
    used_fair: 'Used — fair',
    reconditioned: 'Reconditioned',
  }[c] || c;
}
