/**
 * Offers — two-sided view over the /api/offers backend.
 *
 * "Incoming": offers submitted by OTHER organisations against my requests —
 * compare them, Accept (distinct confirmation step), Reject (optional reason),
 * Negotiate (multi-round counteroffers), and Reserve an accepted offer.
 * "My offers": offers my organisation submitted against OTHER organisations'
 * requests — respond to requester counteroffers or withdraw pending offers.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Inbox, Scale, X, MessageSquare, Check, Ban, Handshake } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getMyRequests,
  getIncomingOffers,
  getMyOffers,
  getRatings,
  acceptOffer,
  reserveOffer,
  rejectOffer,
  negotiateOffer,
  respondNegotiation,
  withdrawOffer,
} from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const SORTS = [
  ['default', 'Recommended'],
  ['price', 'Lowest total price'],
  ['delivery', 'Fastest availability'],
  ['match', 'Best matching part'],
  ['rating', 'Supplier rating'],
];

const effectiveTermsOf = (o) => {
  if (['negotiating', 'countered'].includes(o.status) && o.active_proposal) {
    return {
      quantity: o.active_proposal.quantity ?? o.quantity,
      unit_price: o.active_proposal.unit_price ?? o.unit_price,
      delivery_mode: o.active_proposal.delivery_mode || o.delivery_mode,
      est_delivery_days:
        o.active_proposal.est_delivery_days != null ? o.active_proposal.est_delivery_days : o.est_delivery_days,
      availability: o.active_proposal.availability || o.availability || '',
    };
  }
  return {
    quantity: o.quantity,
    unit_price: o.unit_price,
    delivery_mode: o.delivery_mode,
    est_delivery_days: o.est_delivery_days,
    availability: o.availability || '',
  };
};

const totalOf = (o) => {
  const t = effectiveTermsOf(o);
  return t.unit_price != null && t.quantity != null ? Number(t.quantity) * Number(t.unit_price) : null;
};

const deliveryDays = (o) => {
  const t = effectiveTermsOf(o);
  return t.est_delivery_days != null
    ? Number(t.est_delivery_days)
    : t.delivery_mode === 'pickup'
      ? 0
      : null;
};

const exactMatch = (o) =>
  o.part_no && o.request?.part_no && o.part_no.toUpperCase() === String(o.request.part_no).toUpperCase();

function formatMoney(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const num = Number(n);
  return Number.isInteger(num) ? `₹${num}` : `₹${num.toFixed(2)}`;
}

function formatAvailability(terms) {
  const days =
    terms.est_delivery_days != null
      ? Number(terms.est_delivery_days)
      : terms.delivery_mode === 'pickup'
        ? 0
        : null;
  const modeLabel =
    terms.delivery_mode === 'delivery'
      ? `Delivery${days != null ? ` (~${days} day${days === 1 ? '' : 's'})` : ''}`
      : `Pickup${days != null && days > 0 ? ` (ready in ${days}d)` : ''}`;
  return terms.availability ? `${terms.availability} · ${modeLabel}` : modeLabel;
}

function sortOffers(list, sortBy, ratingOf) {
  const arr = [...list];
  if (sortBy === 'price') {
    arr.sort((a, b) => (totalOf(a) ?? Infinity) - (totalOf(b) ?? Infinity));
  } else if (sortBy === 'delivery') {
    arr.sort((a, b) => {
      const da = deliveryDays(a);
      const db = deliveryDays(b);
      if (da == null && db == null) return 0;
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });
  } else if (sortBy === 'match') {
    arr.sort((a, b) => Number(exactMatch(b)) - Number(exactMatch(a)));
  } else if (sortBy === 'rating') {
    arr.sort((a, b) => (ratingOf(b) ?? 0) - (ratingOf(a) ?? 0));
  }
  return arr;
}

function NegotiationTimeline({ offer }) {
  const history = offer.negotiations || [];
  if (history.length === 0) return null;
  const orig = offer.original_quote || offer;

  return (
    <div className="mt-3" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      <div className="tiny faint mb-2">
        <strong>Original quotation:</strong>{' '}
        {formatMoney(orig.unit_price)}/unit × {orig.quantity} · {formatAvailability(orig)}
        {orig.description ? ` · "${orig.description}"` : ''}
      </div>
      <div className="tiny faint mb-1"><strong>Negotiation history ({history.length})</strong></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {history.map((h, idx) => (
          <div
            key={h.id || `${h.round}-${idx}`}
            className="tiny"
            style={{
              background: 'var(--bg-1)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--r-sm)',
              padding: '6px 10px',
            }}
          >
            <div className="row between wrap" style={{ gap: 6 }}>
              <span>
                <strong>Round {h.round}:</strong>{' '}
                {h.sender_name || (h.sender_role === 'requester' ? 'Requester' : 'Supplier')}{' '}
                <span className="faint">({h.sender_role})</span> —{' '}
                <span className="mono">{h.action}</span>
                {h.proposed_price != null && ` · ${formatMoney(h.proposed_price)}/unit`}
                {h.proposed_qty != null && ` × ${h.proposed_qty}`}
                {h.availability && ` · ${h.availability}`}
              </span>
              <span className="faint">
                {h.created_at ? new Date(h.created_at).toLocaleString() : ''}
              </span>
            </div>
            {h.message && <div className="muted mt-1">{h.message}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Offers() {
  const { user } = useAuth();
  return <OffersForAccount key={user?.id || 'anonymous'} userId={user?.id} />;
}

function OffersForAccount({ userId }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab') === 'mine' ? 'mine' : 'incoming';
  const focusOfferId = searchParams.get('offerId') || '';

  const [tab, setTab] = useState(paramTab);
  const [sortBy, setSortBy] = useState('default');
  const [reqFilter, setReqFilter] = useState('');
  const [compareOn, setCompareOn] = useState(true);
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // Modal state: { mode: 'accept' | 'reject' | 'negotiate' | 'supplier-reject' | 'supplier-counter', offer }
  const [modal, setModal] = useState(null);
  const [modalForm, setModalForm] = useState({});
  const [modalErr, setModalErr] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    setTab(paramTab);
  }, [paramTab]);

  useEffect(() => {
    setMsg(null);
    setReqFilter('');
    setModal(null);
  }, [userId]);

  function switchTab(next) {
    setTab(next);
    setSearchParams({ tab: next });
  }

  const requests = useApiRequest(getMyRequests, { skip: !userId, deps: [userId] });
  const incoming = useApiRequest(() => getIncomingOffers(), { skip: !userId, deps: [tab, userId] });
  const mine = useApiRequest(getMyOffers, { skip: !userId, deps: [tab, userId] });
  const ratings = useApiRequest(getRatings, { skip: !userId, deps: [userId] });

  const requestsByName = useMemo(
    () => new Map((requests.data?.requests || []).map((r) => [String(r.id), r])),
    [requests.data?.requests]
  );

  const ratingOf = useMemo(() => {
    const sums = {};
    for (const rt of ratings.data?.ratings || []) {
      const key = rt.rated_org?.id;
      if (!key) continue;
      sums[key] = sums[key] || { n: 0, s: 0 };
      sums[key].n += 1;
      sums[key].s += Number(rt.stars) || 0;
    }
    return (offer) => {
      const k = offer.supplier_org?.id;
      const a = k && sums[k];
      return a ? a.s / a.n : null;
    };
  }, [ratings.data?.ratings]);

  function requestName(offer) {
    const r = requestsByName.get(String(offer.request_id));
    return r?.name || offer.request?.name || 'A request';
  }

  // Open/close native modal <dialog>.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (modal && !dlg.open) dlg.showModal();
    else if (!modal && dlg.open) dlg.close();
  }, [modal]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg || 'closedBy' in HTMLDialogElement.prototype) return undefined;
    const isOutside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e) => {
      if (pressedOutside && isOutside(e)) dlg.close();
      pressedOutside = false;
    };
    dlg.addEventListener('pointerdown', onDown);
    dlg.addEventListener('pointerup', onUp);
    return () => {
      dlg.removeEventListener('pointerdown', onDown);
      dlg.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Reload offers when the page regains focus so changes made elsewhere
  // (accept/reject/reserve/withdraw, counteroffers, reservations) are
  // reflected without a manual refresh.
  useEffect(() => {
    const onFocus = () => reloadAll();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') reloadAll();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [reloadAll]);

  function openModal(mode, offer) {
    const terms = effectiveTermsOf(offer);
    setModalErr(null);
    setModal({ mode, offer });
    if (mode === 'negotiate' || mode === 'supplier-counter') {
      setModalForm({
        proposed_price: terms.unit_price ?? '',
        proposed_qty: terms.quantity ?? 1,
        delivery_mode: terms.delivery_mode || 'pickup',
        est_delivery_days: terms.est_delivery_days ?? '',
        availability: terms.availability || '',
        message: '',
      });
    } else if (mode === 'reject' || mode === 'supplier-reject') {
      setModalForm({ reason: '' });
    } else {
      setModalForm({ message: '' });
    }
  }

  function closeModal() {
    if (dialogRef.current?.open) dialogRef.current.close();
    setModal(null);
    setModalErr(null);
  }

  async function reloadAll() {
    incoming.reload();
    mine.reload();
    requests.reload();
  }

  async function act(offer, fn, buildOk) {
    setMsg(null);
    setBusyId(offer.id);
    try {
      const result = await fn();
      const ok = typeof buildOk === 'function' ? buildOk(result) : { text: buildOk };
      setMsg({ ok: true, ...ok });
      reloadAll();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e.message });
      reloadAll();
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleModalSubmit(e) {
    e.preventDefault();
    if (!modal) return;
    const { mode, offer } = modal;
    setModalErr(null);
    setBusyId(offer.id);

    try {
      if (mode === 'accept') {
        await acceptOffer(offer.id, { message: modalForm.message || '' });
        closeModal();
        setMsg({
          ok: true,
          text: 'Offer accepted and supplier notified. Click "Reserve Offer" when ready to lock stock and create the reservation.',
        });
      } else if (mode === 'reject') {
        await rejectOffer(offer.id, modalForm.reason || '');
        closeModal();
        setMsg({ ok: true, text: 'Offer rejected — the supplier has been notified.' });
      } else if (mode === 'supplier-reject') {
        await respondNegotiation(offer.id, { action: 'reject', reason: modalForm.reason || '' });
        closeModal();
        setMsg({ ok: true, text: 'Counteroffer declined — the requester has been notified.' });
      } else if (mode === 'negotiate' || mode === 'supplier-counter') {
        const p = Number(modalForm.proposed_price);
        const q = Number(modalForm.proposed_qty);
        if (modalForm.proposed_price === '' || !Number.isFinite(p) || p < 0) {
          setModalErr({ message: 'Enter a valid counter price (0 or greater).' });
          setBusyId(null);
          return;
        }
        if (!Number.isInteger(q) || q < 1) {
          setModalErr({ message: 'Enter a valid whole-number quantity of at least 1.' });
          setBusyId(null);
          return;
        }
        const payload = {
          proposed_price: p,
          proposed_qty: q,
          delivery_mode: modalForm.delivery_mode || 'pickup',
          est_delivery_days: modalForm.est_delivery_days === '' ? null : Number(modalForm.est_delivery_days),
          availability: modalForm.availability || '',
          message: modalForm.message || '',
        };
        if (mode === 'negotiate') {
          await negotiateOffer(offer.id, payload);
          closeModal();
          setMsg({ ok: true, text: 'Counteroffer sent to the supplier.' });
        } else {
          await respondNegotiation(offer.id, { action: 'counter', ...payload });
          closeModal();
          setMsg({ ok: true, text: 'Counteroffer sent to the requester.' });
        }
      }
      reloadAll();
    } catch (err) {
      setModalErr(err);
    } finally {
      setBusyId(null);
    }
  }

  const incomingList = incoming.data?.offers || [];
  const myList = mine.data?.offers || [];

  const incomingRequestOptions = useMemo(() => {
    const seen = new Map();
    for (const o of incomingList) {
      const id = String(o.request_id);
      if (!seen.has(id)) seen.set(id, o.request?.name || requestName(o));
    }
    return [...seen.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingList, requestsByName]);

  const filteredIncoming = useMemo(
    () => (reqFilter ? incomingList.filter((o) => String(o.request_id) === reqFilter) : incomingList),
    [incomingList, reqFilter]
  );

  // Comparison groups: requests with 2+ open (pending / countered / negotiating) offers.
  const compareGroups = useMemo(() => {
    const byReq = new Map();
    for (const o of filteredIncoming) {
      if (!['pending', 'countered', 'negotiating'].includes(o.status)) continue;
      const key = String(o.request_id);
      if (!byReq.has(key)) byReq.set(key, []);
      byReq.get(key).push(o);
    }
    return [...byReq.entries()]
      .filter(([, list]) => list.length >= 2)
      .map(([reqId, list]) => [reqId, sortOffers(list, sortBy, ratingOf)]);
  }, [filteredIncoming, sortBy, ratingOf]);

  const canCompare = compareGroups.length > 0;
  const shownIncoming = sortOffers(filteredIncoming, sortBy, ratingOf);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Offers</h1>
          <p className="sub">
            Incoming offers received on your requests, and offers your organisation has
            submitted on other organisations&apos; broadcasts.
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'incoming'}
            className={`tab${tab === 'incoming' ? ' on' : ''}`}
            onClick={() => switchTab('incoming')}
          >
            Incoming{incoming.data ? ` (${incomingList.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            className={`tab${tab === 'mine' ? ' on' : ''}`}
            onClick={() => switchTab('mine')}
          >
            My offers{mine.data ? ` (${myList.length})` : ''}
          </button>
        </div>
      </div>

      {msg && (
        <Alert kind={msg.ok ? 'ok' : 'err'}>
          {msg.text}
          {msg.reservationCode && (
            <>
              {' '}Handover code <span className="mono"><strong>{msg.reservationCode}</strong></span>.{' '}
              <Link to="/reservations">View in Reservations</Link>
            </>
          )}
        </Alert>
      )}

      {tab === 'incoming' ? (
        incoming.loading && !incoming.data ? (
          <Spinner label="Loading incoming offers…" />
        ) : incoming.error ? (
          <Alert kind="err">{incoming.error.message}</Alert>
        ) : incomingList.length === 0 ? (
          <EmptyState icon={Inbox} title="No incoming offers yet.">
            When another organisation selects a spare part from their inventory and sends an
            offer for your request, it appears here so you can accept, reject, negotiate, and reserve it.
          </EmptyState>
        ) : (
          <>
            <div className="panel" style={{ padding: 12 }}>
              <div className="row wrap" style={{ gap: 12 }}>
                <label className="row small" htmlFor="offers-sort">
                  Sort
                  <select
                    id="offers-sort"
                    className="select"
                    style={{ width: 'auto' }}
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                  >
                    {SORTS.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </label>
                {incomingRequestOptions.length > 1 && (
                  <label className="row small" htmlFor="offers-req-filter">
                    Request
                    <select
                      id="offers-req-filter"
                      className="select"
                      style={{ width: 'auto', maxWidth: 240 }}
                      value={reqFilter}
                      onChange={(e) => setReqFilter(e.target.value)}
                    >
                      <option value="">All requests ({incomingList.length})</option>
                      {incomingRequestOptions.map(([id, name]) => (
                        <option key={id} value={id}>{name}</option>
                      ))}
                    </select>
                  </label>
                )}
                {canCompare && (
                  <button
                    type="button"
                    className="btn small secondary"
                    onClick={() => setCompareOn((v) => !v)}
                  >
                    <Scale size={14} aria-hidden="true" />
                    {compareOn
                      ? 'Hide comparison'
                      : `Compare ${compareGroups.length} request${compareGroups.length === 1 ? '' : 's'}`}
                  </button>
                )}
                <span className="tiny faint grow">
                  Accept an offer first to confirm terms, or negotiate a counteroffer — then click Reserve Offer to lock stock.
                </span>
              </div>
            </div>

            {compareOn &&
              compareGroups.map(([reqId, group]) => {
                const head = group[0];
                const reqLabel = head.request?.name || requestName(head);
                return (
                  <div key={reqId} className="panel">
                    <div className="row between wrap mb-3">
                      <div>
                        <div className="entity-title">Compare offers — {reqLabel}</div>
                        {(head.request?.part_no || head.request?.quantity) && (
                          <div className="entity-sub mt-2">
                            Requested: {head.request.brand ? `${head.request.brand} · ` : ''}
                            {head.request.part_no || 'Any part no.'}
                            {head.request.quantity ? ` × ${head.request.quantity}` : ''}
                          </div>
                        )}
                      </div>
                      <span className="badge">{group.length} active offers</span>
                    </div>
                    <div className="table-wrap">
                      <table className="data">
                        <caption className="visually-hidden">
                          Comparison of supplier offers for {reqLabel}
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Supplier</th>
                            <th scope="col">Part</th>
                            <th scope="col">Status</th>
                            <th scope="col">Qty</th>
                            <th scope="col">Unit price</th>
                            <th scope="col">Total</th>
                            <th scope="col">Availability</th>
                            <th scope="col">Rating</th>
                            <th scope="col">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.map((o) => {
                            const terms = effectiveTermsOf(o);
                            const total = totalOf(o);
                            const canAcceptOrNeg = ['pending', 'countered'].includes(o.status);
                            return (
                              <tr key={o.id}>
                                <td data-label="Supplier">
                                  <div>{o.supplier_org?.org_name || '—'}</div>
                                  <div className="tiny faint">{o.supplier_org?.city || o.supplier_org?.org_type || ''}</div>
                                </td>
                                <td data-label="Part">
                                  <div className="small">{o.part_name || 'Part'}</div>
                                  <div className="tiny faint mono">{o.part_no || o.oem_no || ''}</div>
                                  {exactMatch(o) && <span className="badge ok">Exact part no.</span>}
                                </td>
                                <td data-label="Status"><StatusBadge status={o.status} /></td>
                                <td data-label="Qty">{terms.quantity}</td>
                                <td data-label="Unit price">{formatMoney(terms.unit_price)}</td>
                                <td data-label="Total"><strong>{formatMoney(total)}</strong></td>
                                <td data-label="Availability" className="small">{formatAvailability(terms)}</td>
                                <td data-label="Rating">
                                  {(() => {
                                    const r = ratingOf(o);
                                    return r != null ? `${r.toFixed(1)} ★` : '—';
                                  })()}
                                </td>
                                <td data-label="Actions">
                                  <div className="row wrap" style={{ gap: 6 }}>
                                    {canAcceptOrNeg && (
                                      <>
                                        <button
                                          type="button"
                                          className="btn small"
                                          onClick={() => openModal('accept', o)}
                                          disabled={busyId === o.id}
                                        >
                                          Accept
                                        </button>
                                        <button
                                          type="button"
                                          className="btn small secondary"
                                          onClick={() => openModal('negotiate', o)}
                                          disabled={busyId === o.id}
                                        >
                                          Negotiate
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      className="btn small secondary"
                                      onClick={() => openModal('reject', o)}
                                      disabled={busyId === o.id}
                                    >
                                      Reject
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}

            {shownIncoming.map((o) => {
              const terms = effectiveTermsOf(o);
              const total = totalOf(o);
              const canAcceptOrNeg = ['pending', 'countered'].includes(o.status);
              const canReject = ['pending', 'negotiating', 'countered'].includes(o.status);
              const highlighted = focusOfferId && String(o.id) === String(focusOfferId);

              return (
                <div
                  key={o.id}
                  id={`offer-${o.id}`}
                  className={`panel feed-card${highlighted ? ' offer-match' : ''}`}
                >
                  <div className="row between wrap">
                    <div className="entity-title">
                      {requestName(o)}
                    </div>
                    <div className="row">
                      {exactMatch(o) && <span className="badge ok">Exact part no.</span>}
                      <StatusBadge status={o.status} />
                    </div>
                  </div>

                  <div className="entity-sub mt-2">
                    <b>{o.part_name || 'Part'}</b>
                    {o.part_no ? ` (${o.part_no})` : ''}
                    {o.oem_no && o.oem_no !== o.part_no ? ` · OEM ${o.oem_no}` : ''} × {terms.quantity}
                    {terms.unit_price != null ? ` · ${formatMoney(terms.unit_price)}/unit` : ''}
                    {o.brand ? ` · ${o.brand}` : ''}
                    {o.condition ? ` · ${o.condition.replace(/_/g, ' ')}` : ''}
                  </div>

                  {total != null && terms.unit_price != null && (
                    <div className="small muted mt-1">
                      Total: <strong>{formatMoney(total)}</strong>
                      {o.status === 'countered' && ' (supplier counteroffer)'}
                      {o.status === 'negotiating' && ' (your proposed counteroffer)'}
                    </div>
                  )}

                  {o.part && (
                    <div className="tiny faint mt-1">
                      Inventory stock: {o.part.qty_unknown || o.part.qty == null ? 'qty unknown' : `${o.part.qty} available`} ({o.part.status})
                    </div>
                  )}
                  {o.specifications && <div className="small muted mt-2">Specs: {o.specifications}</div>}
                  {o.warranty && <div className="tiny faint mt-1">Warranty: {o.warranty}</div>}
                  {o.description && <p className="small muted mt-2">Supplier notes: {o.description}</p>}
                  {o.photo && (
                    <img
                      src={o.photo}
                      alt={o.part_name || 'Part photo'}
                      className="entity-thumb mt-2"
                      style={{ maxWidth: 160, borderRadius: 8, objectFit: 'cover' }}
                    />
                  )}
                  <div className="row between wrap mt-2">
                    <span className="tiny faint">{formatAvailability(terms)}</span>
                    <span className="tiny faint">{o.created_at ? new Date(o.created_at).toLocaleString() : ''}</span>
                  </div>
                  <div className="tiny faint mt-2">
                    Received from supplier: <strong>{o.supplier_org?.org_name || 'Supplier'}</strong>
                    {o.supplier_org?.city ? ` · ${[o.supplier_org.city, o.supplier_org.area].filter(Boolean).join(', ')}` : ''}
                    {(() => {
                      const r = ratingOf(o);
                      return r != null ? ` · ★ ${r.toFixed(1)}` : '';
                    })()}
                  </div>

                  {o.status === 'rejected' && o.rejection_reason && (
                    <div className="tiny mt-2" style={{ color: 'var(--bad)' }}>
                      Rejection reason: {o.rejection_reason}
                    </div>
                  )}

                  <NegotiationTimeline offer={o} />

                  {o.status === 'negotiating' && (
                    <div className="row between wrap mt-3">
                      <span className="tiny faint">Counteroffer sent — waiting for supplier to accept, reject, or counter.</span>
                      {canReject && (
                        <button
                          type="button"
                          className="btn small secondary"
                          onClick={() => openModal('reject', o)}
                          disabled={busyId === o.id}
                        >
                          Reject Offer
                        </button>
                      )}
                    </div>
                  )}

                  {canAcceptOrNeg && (
                    <div className="row wrap mt-4" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => openModal('accept', o)}
                        disabled={busyId === o.id}
                      >
                        <Check size={14} aria-hidden="true" />
                        Accept Offer
                      </button>
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() => openModal('negotiate', o)}
                        disabled={busyId === o.id}
                      >
                        <MessageSquare size={14} aria-hidden="true" />
                        Negotiate
                      </button>
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() => openModal('reject', o)}
                        disabled={busyId === o.id}
                      >
                        <Ban size={14} aria-hidden="true" />
                        Reject Offer
                      </button>
                    </div>
                  )}

                  {o.status === 'accepted' && (
                    <div className="row wrap mt-4" style={{ gap: 10 }}>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() =>
                          act(o, () => reserveOffer(o.id), (res) => ({
                            text: 'Offer reserved for 2 hours and stock locked.',
                            reservationCode: res?.reservation?.code,
                          }))
                        }
                        disabled={busyId === o.id}
                      >
                        <Handshake size={14} aria-hidden="true" />
                        {busyId === o.id ? 'Reserving…' : 'Reserve Offer'}
                      </button>
                      <span className="tiny faint">
                        Offer accepted — reserve to deduct inventory and generate the handover code.
                      </span>
                    </div>
                  )}

                  {o.status === 'reserved' && o.reservation && (
                    <div className="row between wrap mt-3">
                      <span className="small">
                        Reservation <StatusBadge status={o.reservation.status} />{' '}
                        <span className="mono">Code {o.reservation.code}</span>
                      </span>
                      <Link to="/reservations" className="btn small secondary">
                        View reservation
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )
      ) : mine.loading && !mine.data ? (
        <Spinner label="Loading your offers…" />
      ) : mine.error ? (
        <Alert kind="err">{mine.error.message}</Alert>
      ) : myList.length === 0 ? (
        <EmptyState icon={Inbox} title="You haven't submitted any offers yet.">
          Browse open requests in <Link to="/broadcasts">Broadcasts</Link> — click
          &ldquo;I Have This Part&rdquo; to select a spare part from your inventory and send an offer.
        </EmptyState>
      ) : (
        myList.map((o) => {
          const terms = effectiveTermsOf(o);
          const total = totalOf(o);
          const req = o.request;
          const highlighted = focusOfferId && String(o.id) === String(focusOfferId);

          return (
            <div
              key={o.id}
              id={`offer-${o.id}`}
              className={`panel feed-card${highlighted ? ' offer-match' : ''}`}
            >
              <div className="row between wrap">
                <div className="entity-title">{req?.name || requestName(o)}</div>
                <StatusBadge status={o.status} />
              </div>

              <div className="entity-sub mt-2">
                <b>{o.part_name || 'Part'}</b>
                {o.part_no ? ` (${o.part_no})` : ''}
                {o.oem_no && o.oem_no !== o.part_no ? ` · OEM ${o.oem_no}` : ''} × {terms.quantity}
                {terms.unit_price != null ? ` · ${formatMoney(terms.unit_price)}/unit` : ''}
                {total != null && terms.unit_price != null ? ` · Total ${formatMoney(total)}` : ''}
                {o.condition ? ` · ${o.condition.replace(/_/g, ' ')}` : ''}
              </div>

              <div className="tiny faint mt-2">
                Submitted to requester: <strong>{o.requester_org?.org_name || 'Requester'}</strong>
                {o.requester_org?.city ? ` · ${[o.requester_org.city, o.requester_org.area].filter(Boolean).join(', ')}` : ''}
              </div>

              {(req?.part_no || req?.quantity) && (
                <div className="small muted mt-2">
                  Requested part: {req.brand ? `${req.brand} · ` : ''}{req.part_no || 'Any part no.'}
                  {req.quantity ? ` × ${req.quantity}` : ''}
                </div>
              )}
              {o.specifications && <div className="small muted mt-2">Specs: {o.specifications}</div>}
              {o.warranty && <div className="tiny faint mt-1">Warranty: {o.warranty}</div>}
              {o.description && <p className="small muted mt-2">Your notes: {o.description}</p>}
              {o.photo && (
                <img
                  src={o.photo}
                  alt={o.part_name || 'Part photo'}
                  className="offer-photo mt-2"
                  style={{ maxWidth: 160, borderRadius: 8, objectFit: 'cover' }}
                />
              )}
              <div className="tiny faint mt-2">
                Availability: {formatAvailability(terms)}
                {' · '}Submitted {o.created_at ? new Date(o.created_at).toLocaleString() : '—'}
              </div>

              {o.status === 'rejected' && o.rejection_reason && (
                <div className="tiny mt-2" style={{ color: 'var(--bad)' }}>
                  Rejection reason: {o.rejection_reason}
                </div>
              )}

              <NegotiationTimeline offer={o} />

              {o.status === 'negotiating' && (
                <div className="panel mt-3" style={{ padding: 12, background: 'var(--bg-1)' }}>
                  <div className="small mb-2">
                    <strong>Requester sent a counteroffer:</strong>{' '}
                    {formatMoney(terms.unit_price)}/unit × {terms.quantity} · {formatAvailability(terms)}
                  </div>
                  {o.active_proposal?.message && (
                    <div className="tiny muted mb-3">Message: &ldquo;{o.active_proposal.message}&rdquo;</div>
                  )}
                  <div className="row wrap" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() =>
                        act(o, () => respondNegotiation(o.id, { action: 'accept' }), 'Counteroffer accepted — requester can now reserve the offer.')
                      }
                      disabled={busyId === o.id}
                    >
                      <Check size={14} aria-hidden="true" />
                      Accept Counteroffer
                    </button>
                    <button
                      type="button"
                      className="btn small secondary"
                      onClick={() => openModal('supplier-counter', o)}
                      disabled={busyId === o.id}
                    >
                      <MessageSquare size={14} aria-hidden="true" />
                      Send Counteroffer
                    </button>
                    <button
                      type="button"
                      className="btn small secondary"
                      onClick={() => openModal('supplier-reject', o)}
                      disabled={busyId === o.id}
                    >
                      <Ban size={14} aria-hidden="true" />
                      Reject Counteroffer
                    </button>
                  </div>
                </div>
              )}

              {o.status === 'countered' && (
                <div className="tiny faint mt-3">
                  Counteroffer sent — waiting for requester response.
                </div>
              )}

              {o.status === 'accepted' && (
                <div className="row between wrap mt-3">
                  <span className="badge ok">Accepted — eligible for reservation by requester</span>
                </div>
              )}

              {o.status === 'reserved' && o.reservation && (
                <div className="row between wrap mt-3">
                  <span className="small">
                    Reservation <StatusBadge status={o.reservation.status} />{' '}
                    <span className="mono">Code {o.reservation.code}</span>
                  </span>
                  <Link to="/reservations" className="btn small secondary">
                    View reservation
                  </Link>
                </div>
              )}

              {['pending', 'negotiating', 'countered'].includes(o.status) && (
                <div className="row mt-4">
                  <button
                    type="button"
                    className="btn small secondary"
                    onClick={() => act(o, () => withdrawOffer(o.id), 'Offer withdrawn.')}
                    disabled={busyId === o.id}
                  >
                    {busyId === o.id ? 'Working…' : 'Withdraw offer'}
                  </button>
                  <span className="tiny faint">Withdrawing removes this offer before acceptance.</span>
                </div>
              )}
            </div>
          );
        })
      )}

      {/* Native <dialog> modal for Accept confirmation, Reject reason, and Negotiation */}
      <dialog
        ref={dialogRef}
        className="inv-modal"
        aria-labelledby="offer-action-modal-title"
        {...({ closedby: 'any' })}
        onClose={() => {
          if (dialogRef.current) dialogRef.current.returnValue = '';
          setModal(null);
          setModalErr(null);
        }}
      >
        {modal && (() => {
          const { mode, offer } = modal;
          const terms = effectiveTermsOf(offer);
          const orig = offer.original_quote || offer;
          const isNeg = mode === 'negotiate' || mode === 'supplier-counter';
          const isRej = mode === 'reject' || mode === 'supplier-reject';
          const title =
            mode === 'accept'
              ? 'Confirm offer acceptance'
              : mode === 'reject'
                ? 'Reject incoming offer'
                : mode === 'supplier-reject'
                  ? 'Decline requester counteroffer'
                  : mode === 'supplier-counter'
                    ? 'Send counteroffer to requester'
                    : 'Negotiate offer';

          return (
            <>
              <div className="inv-modal-head">
                <div style={{ minWidth: 0 }}>
                  <h1 id="offer-action-modal-title">{title}</h1>
                  <div className="entity-sub mt-1">
                    {offer.part_name || 'Part'}
                    {offer.part_no ? ` (${offer.part_no})` : ''} · For {offer.request?.name || requestName(offer)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={closeModal}
                  aria-label="Close modal"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <form className="inv-modal-body" onSubmit={handleModalSubmit} noValidate>
                <div className="panel" style={{ padding: 12, background: 'var(--bg-1)' }}>
                  <div className="tiny faint">Supplier original quotation</div>
                  <div className="small mt-1">
                    <strong>{formatMoney(orig.unit_price)}/unit</strong> × {orig.quantity}{' '}
                    (Total {formatMoney((orig.unit_price ?? 0) * (orig.quantity ?? 1))}) · {formatAvailability(orig)}
                  </div>
                  {(offer.negotiations || []).length > 0 && (
                    <div className="tiny faint mt-2">
                      Current active terms: <strong>{formatMoney(terms.unit_price)}/unit × {terms.quantity}</strong> · {formatAvailability(terms)}
                    </div>
                  )}
                </div>

                {mode === 'accept' && (
                  <>
                    <div className="form-grid">
                      <div>
                        <div className="tiny faint">Supplier</div>
                        <div>{offer.supplier_org?.org_name || '—'}</div>
                      </div>
                      <div>
                        <div className="tiny faint">Condition</div>
                        <div>{(offer.condition || '—').replace(/_/g, ' ')}</div>
                      </div>
                      <div>
                        <div className="tiny faint">Selected quantity</div>
                        <div><strong>× {terms.quantity}</strong></div>
                      </div>
                      <div>
                        <div className="tiny faint">Agreed unit price &amp; total</div>
                        <div>
                          <strong>{formatMoney(terms.unit_price)}/unit</strong> · Total{' '}
                          <strong>{formatMoney((terms.unit_price ?? 0) * (terms.quantity ?? 1))}</strong>
                        </div>
                      </div>
                      <div>
                        <div className="tiny faint">Availability</div>
                        <div>{formatAvailability(terms)}</div>
                      </div>
                      <div>
                        <div className="tiny faint">Warranty / specs</div>
                        <div>{[offer.warranty, offer.specifications].filter(Boolean).join(' · ') || '—'}</div>
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor="accept-note">Note to supplier (optional)</label>
                      <input
                        id="accept-note"
                        className="input"
                        value={modalForm.message || ''}
                        onChange={(e) => setModalForm((f) => ({ ...f, message: e.target.value }))}
                        placeholder="Confirming terms; proceeding to reservation."
                      />
                    </div>
                  </>
                )}

                {isRej && (
                  <div className="field">
                    <label htmlFor="reject-reason">Reason (optional)</label>
                    <textarea
                      id="reject-reason"
                      className="textarea"
                      rows={3}
                      value={modalForm.reason || ''}
                      onChange={(e) => setModalForm((f) => ({ ...f, reason: e.target.value }))}
                      placeholder="Price above budget, delivery too late, or another offer selected."
                      autoFocus
                    />
                  </div>
                )}

                {isNeg && (
                  <>
                    <NegotiationTimeline offer={offer} />
                    <div className="form-grid">
                      <div className="field">
                        <label htmlFor="neg-price">Proposed counter price (₹/unit)</label>
                        <input
                          id="neg-price"
                          type="number"
                          min="0"
                          step="0.01"
                          className="input"
                          value={modalForm.proposed_price ?? ''}
                          onChange={(e) => setModalForm((f) => ({ ...f, proposed_price: e.target.value }))}
                          required
                          autoFocus
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="neg-qty">Proposed quantity</label>
                        <input
                          id="neg-qty"
                          type="number"
                          min="1"
                          max={offer.part && !offer.part.qty_unknown && offer.part.qty != null ? offer.part.qty : undefined}
                          className="input"
                          value={modalForm.proposed_qty ?? ''}
                          onChange={(e) => setModalForm((f) => ({ ...f, proposed_qty: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-grid">
                      <div className="field">
                        <label htmlFor="neg-mode">Delivery / pickup</label>
                        <select
                          id="neg-mode"
                          className="select"
                          value={modalForm.delivery_mode || 'pickup'}
                          onChange={(e) => setModalForm((f) => ({ ...f, delivery_mode: e.target.value }))}
                        >
                          <option value="pickup">Pickup from supplier</option>
                          <option value="delivery">Supplier delivery</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="neg-days">Lead time (days)</label>
                        <input
                          id="neg-days"
                          type="number"
                          min="0"
                          className="input"
                          value={modalForm.est_delivery_days ?? ''}
                          onChange={(e) => setModalForm((f) => ({ ...f, est_delivery_days: e.target.value }))}
                          placeholder="0 for same day"
                        />
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor="neg-avail">Availability / delivery terms</label>
                      <input
                        id="neg-avail"
                        className="input"
                        value={modalForm.availability || ''}
                        onChange={(e) => setModalForm((f) => ({ ...f, availability: e.target.value }))}
                        placeholder="e.g. Need same-day pickup"
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="neg-msg">Message</label>
                      <textarea
                        id="neg-msg"
                        className="textarea"
                        rows={3}
                        value={modalForm.message || ''}
                        onChange={(e) => setModalForm((f) => ({ ...f, message: e.target.value }))}
                        placeholder="Explain your counteroffer terms."
                      />
                    </div>
                  </>
                )}

                {modalErr && <Alert kind="err">{modalErr.message}</Alert>}

                <div className="row between wrap" style={{ gap: 8 }}>
                  <button type="button" className="btn secondary" onClick={closeModal}>
                    Cancel
                  </button>
                  <button type="submit" className="btn" disabled={busyId === offer.id}>
                    {busyId === offer.id
                      ? 'Submitting…'
                      : mode === 'accept'
                        ? 'Confirm Acceptance'
                        : isRej
                          ? 'Confirm Reject'
                          : 'Send Counteroffer'}
                  </button>
                </div>
              </form>
            </>
          );
        })()}
      </dialog>
    </div>
  );
}
