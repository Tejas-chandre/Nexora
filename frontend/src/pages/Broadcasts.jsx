/**
 * Broadcasts — open requests from nearby organisations that my inventory
 * might satisfy. "I Have This Part" opens an inventory-selection modal
 * fetching the logged-in organisation's real parts: pick one manually
 * (even when automatic matching says "no match yet"), enter quantity,
 * price, availability and supplier notes, and submit the offer to MongoDB.
 * Live from GET /api/requests/broadcasts + GET /api/parts + POST /api/offers.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Radio, ChevronRight, X, RefreshCw, ImageOff, PackagePlus, Search } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getBroadcasts, submitOfferForm } from '../services/catalogApi';
import { StatusBadge, UrgencyBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

/** Available parts, exact part-number matches for the request first. */
function rankParts(feed, parts) {
  if (!feed) return parts;
  const want = (feed.part_no || '').trim().toUpperCase();
  if (!want) return parts;
  const isMatch = (p) => p.part_no && p.part_no.toUpperCase() === want;
  return [...parts.filter(isMatch), ...parts.filter((p) => !isMatch(p))];
}

const OFFER_CONDITIONS = [
  ['new', 'New'],
  ['used_good', 'Used — good'],
  ['used_fair', 'Used — fair'],
  ['reconditioned', 'Reconditioned'],
];

export default function Broadcasts() {
  const [radius, setRadius] = useState(30);
  const [f, setF] = useState({ q: '', part_no: '', brand: '', urgency: '', location: '' });
  const feedReq = useApiRequest(
    () => getBroadcasts({ radius_km: radius, ...f }),
    { deps: [radius, f.q, f.part_no, f.brand, f.urgency, f.location] }
  );
  const partsReq = useApiRequest(getMyParts);

  const setFilter = (key) => (e) => setF((prev) => ({ ...prev, [key]: e.target.value }));
  const hasFilters = Object.values(f).some(Boolean);

  const [activeFeed, setActiveFeed] = useState(null); // feed open in inventory modal
  const [invSearch, setInvSearch] = useState('');
  const [offerForm, setOfferForm] = useState({}); // { [feedId]: { part_id, quantity, unit_price, ... } }
  const [offerFile, setOfferFile] = useState({}); // { [feedId]: File }
  const [offerDone, setOfferDone] = useState(null); // last submitted offer
  const [modalErr, setModalErr] = useState(null);
  const [offerBusy, setOfferBusy] = useState(null); // feed id mid-submission

  const dialogRef = useRef(null);

  const setOfferField = (feedId, key) => (e) => {
    const val = e.target.value;
    setModalErr(null);
    setOfferForm((prev) => ({
      ...prev,
      [feedId]: { ...prev[feedId], [key]: val },
    }));
  };

  function openOfferModal(feed) {
    setModalErr(null);
    setInvSearch('');
    setActiveFeed(feed);
    partsReq.reload();
  }

  function closeOfferModal() {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setActiveFeed(null);
    setModalErr(null);
  }

  // Open/close native modal <dialog> cleanly when activeFeed changes.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (activeFeed && !dlg.open) {
      dlg.showModal();
    } else if (!activeFeed && dlg.open) {
      dlg.close();
    }
  }, [activeFeed]);

  // Light-dismiss fallback when <dialog closedby="any"> is unsupported (e.g., Safari).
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

  const feeds = feedReq.data?.broadcasts || [];
  const allParts = partsReq.data?.parts || [];
  const myAvailable = useMemo(
    () =>
      allParts.filter(
        (p) => p.status === 'available' && (p.qty_unknown || p.qty == null || Number(p.qty) > 0)
      ),
    [allParts]
  );

  const filteredModalParts = useMemo(() => {
    const ranked = rankParts(activeFeed, myAvailable);
    const term = invSearch.trim().toLowerCase();
    if (!term) return ranked;
    return ranked.filter((p) =>
      [p.name, p.part_no, p.brand, p.condition].some((v) => String(v || '').toLowerCase().includes(term))
    );
  }, [activeFeed, myAvailable, invSearch]);

  const activeForm = activeFeed ? offerForm[activeFeed.id] || {} : {};
  const selectedPart = activeForm.part_id
    ? myAvailable.find((p) => p.id === activeForm.part_id) || null
    : null;
  const selMaxQty =
    selectedPart && !selectedPart.qty_unknown && selectedPart.qty != null ? Number(selectedPart.qty) : null;
  const selQtyNum = Number(activeForm.quantity);
  const qtyOver =
    selMaxQty != null && activeForm.quantity !== '' && activeForm.quantity != null && selQtyNum > selMaxQty;

  function selectPartForFeed(feed, part) {
    const maxQ = !part.qty_unknown && part.qty != null ? Number(part.qty) : null;
    const defaultQty = Math.max(1, maxQ != null ? Math.min(feed.quantity || 1, maxQ) : feed.quantity || 1);
    setModalErr(null);
    setOfferForm((prev) => {
      const existing = prev[feed.id] || {};
      return {
        ...prev,
        [feed.id]: {
          ...existing,
          part_id: part.id,
          quantity: existing.quantity || String(defaultQty),
          unit_price: existing.unit_price ?? '',
          oem_no: part.part_no || '',
          brand: part.brand || '',
          condition: part.condition || 'used_good',
          delivery_mode: existing.delivery_mode || 'pickup',
          availability: existing.availability || 'In stock — ready for pickup',
        },
      };
    });
  }

  async function submitOffer(feed) {
    const form = offerForm[feed.id] || {};
    if (!form.part_id) {
      setModalErr({ message: 'Select a spare part from your inventory first.' });
      return;
    }
    const qty = Number(form.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setModalErr({ message: 'Enter a valid whole-number quantity of at least 1.' });
      return;
    }
    const selPart = myAvailable.find((p) => p.id === form.part_id);
    const maxQty = selPart && !selPart.qty_unknown && selPart.qty != null ? Number(selPart.qty) : null;
    if (maxQty != null && qty > maxQty) {
      setModalErr({ message: `Offered quantity cannot exceed the available quantity (${maxQty}) for that part.` });
      return;
    }
    if (form.unit_price === '' || form.unit_price == null || !Number.isFinite(Number(form.unit_price)) || Number(form.unit_price) < 0) {
      setModalErr({ message: 'Enter a valid unit price (0 or greater).' });
      return;
    }

    setModalErr(null);
    setOfferBusy(feed.id);
    const fd = new FormData();
    fd.append('request_id', feed.id);
    fd.append('part_id', form.part_id);
    fd.append('quantity', String(qty));
    fd.append('unit_price', String(Number(form.unit_price)));
    if (form.oem_no) fd.append('oem_no', form.oem_no);
    if (form.brand) fd.append('brand', form.brand);
    if (form.condition) fd.append('condition', form.condition);
    if (form.specifications) fd.append('specifications', form.specifications);
    if (form.warranty) fd.append('warranty', form.warranty);
    fd.append('delivery_mode', form.delivery_mode || 'pickup');
    if (form.est_delivery_days !== '' && form.est_delivery_days != null) {
      fd.append('est_delivery_days', form.est_delivery_days);
    }
    if (form.availability) fd.append('availability', form.availability);
    if (form.description) fd.append('description', form.description);
    const file = offerFile[feed.id];
    if (file) fd.append('photo', file);

    try {
      const d = await submitOfferForm(fd);
      setOfferDone({ ...d.offer, request_name: feed.name });
      setOfferForm((prev) => ({ ...prev, [feed.id]: {} }));
      setOfferFile((prev) => ({ ...prev, [feed.id]: null }));
      closeOfferModal();
      feedReq.reload();
      partsReq.reload();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setModalErr(e);
    } finally {
      setOfferBusy(null);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Broadcasts</h1>
          <p className="sub">
            Open requests from nearby organisations. If you hold the part, send an offer —
            the requesting organisation accepts an offer to reserve your stock.
          </p>
        </div>
        <label className="row small" htmlFor="broadcast-radius">
          Look within
          <select
            id="broadcast-radius"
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

      <search className="panel filter-bar">
        <div className="row wrap grow">
          <input
            className="input grow"
            aria-label="Search broadcasts by name, part number, or brand"
            placeholder="Search name / part no / brand"
            value={f.q}
            onChange={setFilter('q')}
          />
          <input
            className="input"
            aria-label="Filter by part number"
            style={{ width: 140 }}
            placeholder="Part no."
            value={f.part_no}
            onChange={setFilter('part_no')}
          />
          <input
            className="input"
            aria-label="Filter by brand"
            style={{ width: 130 }}
            placeholder="Brand"
            value={f.brand}
            onChange={setFilter('brand')}
          />
          <select
            className="select"
            aria-label="Filter by urgency"
            style={{ width: 120 }}
            value={f.urgency}
            onChange={setFilter('urgency')}
          >
            <option value="">Any urgency</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>
          <input
            className="input"
            aria-label="Filter by city or location"
            style={{ width: 130 }}
            placeholder="Location / city"
            value={f.location}
            onChange={setFilter('location')}
          />
          {hasFilters && (
            <button
              type="button"
              className="btn small ghost"
              onClick={() => setF({ q: '', part_no: '', brand: '', urgency: '', location: '' })}
            >
              Clear
            </button>
          )}
        </div>
      </search>

      {offerDone && (
        <Alert kind="ok">
          Offer on “{offerDone.request_name}” submitted ({offerDone.part_name} × {offerDone.quantity}).{' '}
          <Link to="/offers">Track in Offers</Link>
        </Alert>
      )}
      {feedReq.error && <Alert kind="err">{feedReq.error.message}</Alert>}

      {feedReq.loading && !feedReq.data ? (
        <Spinner label="Loading broadcasts…" />
      ) : feeds.length === 0 ? (
        <EmptyState icon={Radio} title="No matching broadcast requests available.">
          When another organisation broadcasts a need within {radius} km, it lands here
          with a count of your parts that match.
        </EmptyState>
      ) : (
        feeds.map((feed) => {
          const location = [feed.city, feed.area].filter(Boolean).join(', ');
          const myPendingCount = feed.my_pending_part_ids?.length || 0;
          return (
            <div key={feed.id} className="panel feed-card">
              <div className="row between wrap">
                <div className="row" style={{ gap: 12, minWidth: 0 }}>
                  {feed.photo && <img className="entity-thumb" src={feed.photo} alt={feed.name} />}
                  <div style={{ minWidth: 0 }}>
                    <div className="entity-title">{feed.name}</div>
                    <div className="entity-sub mt-2">
                      {[
                        [feed.brand, feed.part_no].filter(Boolean).join(' · '),
                        feed.org?.org_name,
                        location,
                        feed.distance_km != null ? `${feed.distance_km} km` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
                <div className="row">
                  <UrgencyBadge urgency={feed.urgency} />
                  <StatusBadge status={feed.status} />
                </div>
              </div>

              <div className="row wrap mt-3" style={{ gap: 8 }}>
                {feed.quantity > 0 && <span className="badge">Qty {feed.quantity}</span>}
                {feed.condition_preference && <span className="badge">Condition: {feed.condition_preference}</span>}
                {feed.deadline_hours > 0 && <span className="badge">Required within {feed.deadline_hours}h</span>}
                {feed.offers_count > 0 && <span className="badge">Offers: {feed.offers_count}</span>}
                {myPendingCount > 0 && (
                  <span className="badge ok">You sent {myPendingCount} offer{myPendingCount === 1 ? '' : 's'}</span>
                )}
                {feed.created_at && <span className="tiny faint">Requested {new Date(feed.created_at).toLocaleDateString()}</span>}
              </div>

              {feed.specifications && <p className="small muted mt-3">{feed.specifications}</p>}
              {feed.description && <p className="small muted mt-3">{feed.description}</p>}

              {feed.matching_parts > 0 && !feed.exact_match && (
                <Alert kind="warn">Possible match — verification required</Alert>
              )}

              <div className="row between wrap mt-4">
                {feed.matching_parts > 0 ? (
                  <span className="badge ok">
                    {feed.exact_match
                      ? `${feed.matching_parts} of your part${feed.matching_parts === 1 ? '' : 's'} match exactly`
                      : `${feed.matching_parts} of your part${feed.matching_parts === 1 ? '' : 's'} may match`}
                  </span>
                ) : (
                  <span className="badge">no match yet</span>
                )}
                <button
                  type="button"
                  className="btn small"
                  onClick={() => openOfferModal(feed)}
                >
                  I Have This Part
                </button>
              </div>
            </div>
          );
        })
      )}

      {/* Native <dialog> inventory-selection & offer submission modal */}
      <dialog
        ref={dialogRef}
        className="inv-modal"
        aria-labelledby="inv-modal-title"
        {...({ closedby: 'any' })}
        onClose={() => {
          if (dialogRef.current) dialogRef.current.returnValue = '';
          setActiveFeed(null);
          setModalErr(null);
        }}
      >
        {activeFeed && (
          <>
            <div className="inv-modal-head">
              <div style={{ minWidth: 0 }}>
                <h1 id="inv-modal-title">Select spare part &amp; send offer</h1>
                <div className="entity-sub mt-1">
                  For <strong>{activeFeed.name}</strong>
                  {activeFeed.part_no ? ` (${activeFeed.part_no})` : ''}
                  {activeFeed.brand ? ` · ${activeFeed.brand}` : ''}
                  {activeFeed.quantity ? ` · Requested qty ${activeFeed.quantity}` : ''}
                  {activeFeed.org?.org_name ? ` · ${activeFeed.org.org_name}` : ''}
                </div>
              </div>
              <button
                type="button"
                className="btn small ghost"
                onClick={closeOfferModal}
                aria-label="Close inventory selection modal"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="inv-modal-body">
              {activeFeed.matching_parts === 0 && (
                <Alert kind="info">
                  Automatic matching says “no match yet” — manual selection remains open. Choose any real part
                  from your organisation&apos;s inventory below.
                </Alert>
              )}

              <div className="row between wrap" style={{ gap: 8 }}>
                <search className="row grow" style={{ gap: 8, minWidth: 220 }}>
                  <Search size={15} className="faint" aria-hidden="true" />
                  <input
                    id="inv-modal-search"
                    type="search"
                    className="input grow"
                    aria-label="Filter your inventory parts"
                    placeholder="Filter your inventory by name, part no. or brand…"
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    autoFocus
                  />
                </search>
                <button
                  type="button"
                  className="btn small secondary"
                  onClick={() => partsReq.reload()}
                  disabled={partsReq.loading}
                >
                  <RefreshCw size={14} className={partsReq.loading ? 'spin-ico' : ''} aria-hidden="true" />
                  Refresh stock
                </button>
              </div>

              {partsReq.loading && !partsReq.data ? (
                <Spinner label="Fetching your organisation's inventory…" />
              ) : partsReq.error ? (
                <Alert kind="err">
                  Could not load your inventory — {partsReq.error.message}
                </Alert>
              ) : myAvailable.length === 0 ? (
                <EmptyState
                  icon={PackagePlus}
                  title={allParts.length === 0 ? 'Your inventory is empty.' : 'No available parts in your inventory.'}
                >
                  {allParts.length === 0
                    ? 'Add a real spare part to your inventory before sending an offer.'
                    : `All ${allParts.length} of your listed parts are currently reserved or marked unavailable.`}
                  <div className="row center-wrap mt-3" style={{ gap: 8 }}>
                    <Link to="/inventory/new" className="btn small" onClick={closeOfferModal}>
                      Add spare part
                    </Link>
                    {allParts.length > 0 && (
                      <Link to="/inventory" className="btn small secondary" onClick={closeOfferModal}>
                        View inventory
                      </Link>
                    )}
                  </div>
                </EmptyState>
              ) : filteredModalParts.length === 0 ? (
                <Alert kind="warn">No available inventory parts match “{invSearch}”.</Alert>
              ) : (
                <div className="inv-modal-list" role="region" aria-label="Your available inventory">
                  {filteredModalParts.map((p) => {
                    const isSel = activeForm.part_id === p.id;
                    const exact =
                      activeFeed.part_no &&
                      p.part_no &&
                      p.part_no.toUpperCase() === activeFeed.part_no.toUpperCase();
                    const alreadyOffered = activeFeed.my_pending_part_ids?.includes(p.id);
                    return (
                      <div key={p.id} className={`picker-row${isSel ? ' is-selected' : ''}`}>
                        <div className="row grow" style={{ minWidth: 0, gap: 10 }}>
                          {p.photo ? (
                            <img className="entity-thumb" src={p.photo} alt={p.name} style={{ width: 44, height: 44 }} />
                          ) : (
                            <div className="entity-thumb" style={{ width: 44, height: 44 }}>
                              <ImageOff size={16} aria-hidden="true" />
                            </div>
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div className="small">
                              <strong>{p.name}</strong>
                              {exact && <span className="badge ok" style={{ marginLeft: 8 }}>Exact part no.</span>}
                              {alreadyOffered && <span className="badge warn" style={{ marginLeft: 8 }}>Pending offer sent</span>}
                            </div>
                            <div className="tiny faint clamp-1">
                              {[p.brand, p.part_no].filter(Boolean).join(' · ') || 'No part no.'}
                              {p.qty_unknown || p.qty == null ? ' · qty unknown' : ` · ${p.qty} available`}
                              {p.condition ? ` · ${p.condition.replace(/_/g, ' ')}` : ''}
                              {p.freshness ? ` · ${p.freshness}` : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`btn small ${isSel ? '' : 'secondary'}`}
                          onClick={() => selectPartForFeed(activeFeed, p)}
                        >
                          {isSel ? 'Selected' : 'Select'}
                          {!isSel && <ChevronRight size={14} aria-hidden="true" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedPart && (
                <form
                  className="panel"
                  style={{ padding: 16 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitOffer(activeFeed);
                  }}
                  noValidate
                >
                  <div className="tiny faint mb-3">
                    Offering <span className="small"><strong>{selectedPart.name}</strong></span>
                    {selectedPart.part_no ? ` (${selectedPart.part_no})` : ''}
                    {selectedPart.qty_unknown || selectedPart.qty == null
                      ? ' — stock quantity unknown'
                      : ` — ${selectedPart.qty} available`}
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="offer-qty">Quantity</label>
                      <input
                        id="offer-qty"
                        className="input"
                        type="number"
                        min="1"
                        max={selMaxQty ?? undefined}
                        value={activeForm.quantity || ''}
                        onChange={setOfferField(activeFeed.id, 'quantity')}
                        placeholder="1"
                        required
                      />
                      {qtyOver && (
                        <div className="tiny" style={{ color: 'var(--bad)' }}>
                          Only {selMaxQty} available — reduce the quantity.
                        </div>
                      )}
                    </div>
                    <div className="field">
                      <label htmlFor="offer-price">Unit price (₹)</label>
                      <input
                        id="offer-price"
                        className="input"
                        type="number"
                        min="0"
                        step="0.01"
                        value={activeForm.unit_price ?? ''}
                        onChange={setOfferField(activeFeed.id, 'unit_price')}
                        placeholder="0.00"
                        required
                      />
                      {!qtyOver &&
                        Number(activeForm.quantity) > 0 &&
                        activeForm.unit_price !== '' &&
                        activeForm.unit_price != null &&
                        Number.isFinite(Number(activeForm.unit_price)) && (
                          <div className="tiny faint">
                            Total: ₹{(Number(activeForm.quantity) * Number(activeForm.unit_price)).toFixed(2)}
                          </div>
                        )}
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="offer-delivery">Fulfillment / availability</label>
                      <select
                        id="offer-delivery"
                        className="select"
                        value={activeForm.delivery_mode || 'pickup'}
                        onChange={setOfferField(activeFeed.id, 'delivery_mode')}
                      >
                        <option value="pickup">Pickup from my location</option>
                        <option value="delivery">Supplier delivery</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="offer-availability">Availability note</label>
                      <input
                        id="offer-availability"
                        className="input"
                        value={activeForm.availability || ''}
                        onChange={setOfferField(activeFeed.id, 'availability')}
                        placeholder="e.g. Ready for immediate pickup"
                      />
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="offer-days">Estimated lead time (days)</label>
                      <input
                        id="offer-days"
                        className="input"
                        type="number"
                        min="0"
                        value={activeForm.est_delivery_days ?? ''}
                        onChange={setOfferField(activeFeed.id, 'est_delivery_days')}
                        placeholder="0 for same day"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="offer-condition">Condition</label>
                      <select
                        id="offer-condition"
                        className="select"
                        value={activeForm.condition || 'used_good'}
                        onChange={setOfferField(activeFeed.id, 'condition')}
                      >
                        {OFFER_CONDITIONS.map(([v, l]) => (
                          <option key={v} value={v}>{l}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="offer-oem">OEM / part no.</label>
                      <input
                        id="offer-oem"
                        className="input mono"
                        value={activeForm.oem_no || ''}
                        onChange={setOfferField(activeFeed.id, 'oem_no')}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="offer-brand">Brand</label>
                      <input
                        id="offer-brand"
                        className="input"
                        value={activeForm.brand || ''}
                        onChange={setOfferField(activeFeed.id, 'brand')}
                      />
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="offer-warranty">Warranty</label>
                      <input
                        id="offer-warranty"
                        className="input"
                        value={activeForm.warranty || ''}
                        onChange={setOfferField(activeFeed.id, 'warranty')}
                        placeholder="e.g. 6-month warranty"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="offer-specs">Technical specs</label>
                      <input
                        id="offer-specs"
                        className="input"
                        value={activeForm.specifications || ''}
                        onChange={setOfferField(activeFeed.id, 'specifications')}
                        placeholder="Voltage, rating, compatibility…"
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="offer-notes">Supplier notes</label>
                    <textarea
                      id="offer-notes"
                      className="textarea"
                      value={activeForm.description || ''}
                      onChange={setOfferField(activeFeed.id, 'description')}
                      placeholder="Handover hours, inspection notes, packaging, or anything the requester should know."
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="offer-photo">Product photo (optional)</label>
                    <input
                      id="offer-photo"
                      className="input"
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        setOfferFile((prev) => ({
                          ...prev,
                          [activeFeed.id]: e.target.files?.[0] || null,
                        }))
                      }
                    />
                    {selectedPart.photo && !offerFile[activeFeed.id] && (
                      <div className="tiny faint mt-1">Using your inventory listing photo if left blank.</div>
                    )}
                  </div>

                  {modalErr && <Alert kind="err">{modalErr.message}</Alert>}

                  <div className="row between wrap mt-3" style={{ gap: 8 }}>
                    <button type="button" className="btn secondary" onClick={closeOfferModal}>
                      Cancel
                    </button>
                    <button
                      className="btn"
                      type="submit"
                      disabled={offerBusy === activeFeed.id || qtyOver}
                    >
                      {offerBusy === activeFeed.id ? 'Sending offer…' : 'Send offer'}
                    </button>
                  </div>
                </form>
              )}

              {!selectedPart && modalErr && <Alert kind="err">{modalErr.message}</Alert>}
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
