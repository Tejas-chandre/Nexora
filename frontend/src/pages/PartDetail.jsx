/**
 * Spare-part detail — GET /api/parts/:id.
 * Shows public listing data and a booking modal for authenticated buyers.
 */

import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ImageOff, ArrowLeft, X } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getPart, bookPart } from '../services/catalogApi';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from '../components/ui/Badge.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Alert from '../components/ui/Alert.jsx';

function formatMoney(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const num = Number(n);
  return Number.isInteger(num) ? `₹${num}` : `₹${num.toFixed(2)}`;
}

export default function PartDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiRequest(() => getPart(id));

  // ── booking modal state ──────────────────────────────────────────────
  const [bookOpen, setBookOpen]     = useState(false);
  const [bookForm, setBookForm]     = useState({
    qty: '', unit_price: '', delivery_mode: 'pickup', delivery_location: '', notes: '',
  });
  const [bookErr,   setBookErr]     = useState(null);
  const [bookBusy,  setBookBusy]    = useState(false);
  const [booked,    setBooked]      = useState(null); // { reservation, expires_in_minutes }
  const dialogRef   = useRef(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (bookOpen && !dlg.open) dlg.showModal();
    else if (!bookOpen && dlg.open) dlg.close();
  }, [bookOpen]);

  const isOwn = user && data?.part?.owner_id
    ? String(user.id) === String(data.part.owner_id)
    : false;

  if (loading) return <Spinner label="Loading part…" />;
  if (error)   return <Alert kind="err">{error.message}</Alert>;

  const p = data?.part;
  if (!p) return <Alert kind="warn">Part not found.</Alert>;

  const qtyTracked = p.qty != null && !p.qty_unknown;
  const signedIn   = Boolean(user);

  function openBook() {
    setBookErr(null);
    setBookForm({
      qty: '',
      unit_price: p.price == null ? '' : String(p.price),
      delivery_mode: 'pickup',
      delivery_location: '',
      notes: '',
    });
    setBookOpen(true);
  }

  function closeBook() {
    if (dialogRef.current) dialogRef.current.returnValue = '';
    setBookOpen(false);
    setBookErr(null);
  }

  function updField(key, val) {
    setBookForm((f) => ({ ...f, [key]: val }));
  }

  const qtyNum   = Number(bookForm.qty);
  const priceNum = bookForm.unit_price === '' ? null : Number(bookForm.unit_price);
  const totalShow =
    priceNum != null && Number.isFinite(priceNum) && priceNum >= 0 &&
    Number.isInteger(qtyNum) && qtyNum > 0
      ? priceNum * qtyNum
      : null;

  async function handleBookSubmit(e) {
    e.preventDefault();

    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      setBookErr({ message: 'Quantity must be a whole number greater than 0.' });
      return;
    }
    if (qtyTracked && qtyNum > p.qty) {
      setBookErr({ message: `Quantity exceeds available stock (max ${p.qty}).` });
      return;
    }
    if (priceNum != null && (priceNum < 0 || !Number.isFinite(priceNum))) {
      setBookErr({ message: 'Unit price must be a non-negative number.' });
      return;
    }
    if (bookForm.delivery_mode === 'delivery' && !bookForm.delivery_location.trim()) {
      setBookErr({ message: 'Delivery location is required for delivery mode.' });
      return;
    }

    setBookBusy(true);
    setBookErr(null);

    try {
      const body = { qty: qtyNum, delivery_mode: bookForm.delivery_mode };
      if (priceNum != null) body.agreed_price = priceNum;
      if (bookForm.delivery_mode === 'delivery') body.delivery_location = bookForm.delivery_location.trim();
      if (bookForm.notes.trim()) body.notes = bookForm.notes.trim();

      const res = await bookPart(p.id, body);
      setBooked({ reservation: res.reservation, expires_in_hours: res.expires_in_hours ?? 48 });
      await reload();
      setBookOpen(false);
    } catch (err) {
      setBookErr({ message: err.message || 'Booking failed.' });
    } finally {
      setBookBusy(false);
    }
  }

  return (
    <div className="narrow-page">
      <Link to="/discover" className="small back-link">
        <ArrowLeft size={14} /> Back to results
      </Link>

      <div className="detail-grid">
        <div className="detail-photo panel-tight">
          {p.photo ? (
            <img src={p.photo} alt={p.name} />
          ) : (
            <div className="photo-fallback">
              <ImageOff size={40} strokeWidth={1.4} />
              <span>No photo provided</span>
            </div>
          )}
        </div>

        <div>
          <h1 className="detail-title">{p.name}</h1>
          <div className="badge-row mt-2">
            <StatusBadge status={p.status} />
            {p.qty == null ? (
              <span className="badge warn">qty unknown — call to confirm</span>
            ) : (
              <span className="badge">quantity ×{p.qty}</span>
            )}
            {p.freshness && (
              <span className={`badge ${freshKind(p.freshness)}`}>{p.freshness}</span>
            )}
          </div>

          <div className="panel mt-4">
            <SpecRow label="Part number" value={p.part_no || '—'} mono />
            <SpecRow label="Brand" value={p.brand || '—'} />
            <SpecRow label="Category" value={p.category || '—'} />
            <SpecRow label="Condition" value={conditionLabel(p.condition) || '—'} />
            <SpecRow label="Unit price" value={formatMoney(p.price)} />
            <SpecRow label="Held by" value={p.owner_name || '—'} />
            {p.owner_location && <SpecRow label="Location" value={p.owner_location} />}
            <SpecRow
              label="Last verified"
              value={p.last_verified_at ? new Date(p.last_verified_at).toLocaleDateString() : '—'}
            />
            <SpecRow
              label="Listed"
              value={p.created_at ? new Date(p.created_at).toLocaleDateString() : '—'}
            />
            {p.description && <SpecRow label="Description" value={p.description} />}
          </div>

          {/* ── Book This Part action ────────────────────────────── */}
          {!signedIn ? (
            <div style={{ marginTop: 12 }}>
              <Alert kind="info">
                <Link to="/login">Sign in</Link> to book this part.
              </Alert>
            </div>
          ) : isOwn ? (
            <div style={{ marginTop: 12 }}>
              <Alert kind="info">This is your own inventory — you cannot book your own part.</Alert>
            </div>
          ) : p.status !== 'available' ? (
            <div style={{ marginTop: 12 }}>
              <Alert kind="warn">This part is currently unavailable.</Alert>
            </div>
          ) : (
            <button className="btn large block" style={{ marginTop: 12 }} onClick={openBook}>
              Request Reservation
            </button>
          )}
        </div>
      </div>

      {/* ── Booking success panel ───────────────────────────────── */}
      {booked && (
        <Alert kind="ok" style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <strong>Reservation request sent.</strong> The seller must approve it before stock is held.{' '}
              It expires in {booked.expires_in_hours} hours if unanswered.
              <br />
              This reservation appears on your{' '}
              <Link to="/reservations">Reservations</Link> page.
            </div>
            <button
              type="button"
              className="btn small ghost"
              onClick={() => setBooked(null)}
              aria-label="Dismiss"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </Alert>
      )}

      {/* ── Booking modal (native <dialog>) ────────────────────── */}
      <dialog
        ref={dialogRef}
        className="inv-modal"
        aria-labelledby="book-modal-title"
        {...({ closedby: 'any' })}
        onClose={closeBook}
      >
        {bookOpen && (() => (
          <>
            <div className="inv-modal-head">
              <div style={{ minWidth: 0 }}>
                <h1 id="book-modal-title">Request a Reservation</h1>
                <div className="entity-sub mt-1">
                  {p.name}
                  {p.part_no ? ` (${p.part_no})` : ''}
                  {' · '}{p.owner_name || 'Supplier'}
                  {qtyTracked ? ` · Available ×${p.qty}` : ' · Qty unknown — call to confirm'}
                </div>
              </div>
              <button
                type="button"
                className="btn small ghost"
                onClick={closeBook}
                aria-label="Close modal"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form className="inv-modal-body" onSubmit={handleBookSubmit} noValidate>
              {/* Summary strip */}
              <div className="panel" style={{ padding: 12, background: 'var(--bg-1)' }}>
                <div className="form-grid">
                  <div>
                    <div className="tiny faint">Supplier</div>
                    <div>{p.owner_name || '—'}</div>
                  </div>
                  <div>
                    <div className="tiny faint">Available quantity</div>
                    <div>{qtyTracked ? <strong>× {p.qty}</strong> : 'Unknown — call to confirm'}</div>
                  </div>
                </div>
              </div>

              {/* Quantity */}
              <div className="field">
                <label htmlFor="book-qty">
                  Quantity required{qtyTracked ? ` (max ${p.qty})` : ''}
                </label>
                <input
                  id="book-qty"
                  className="input"
                  type="number"
                  min={1}
                  step={1}
                  required
                  placeholder="1"
                  value={bookForm.qty}
                  onChange={(e) => updField('qty', e.target.value)}
                />
              </div>

              {/* Unit price (optional) */}
              <div className="field">
                <label htmlFor="book-price">Unit price (optional, ₹)</label>
                <input
                  id="book-price"
                  className="input"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Leave blank to agree later"
                  value={bookForm.unit_price}
                  onChange={(e) => updField('unit_price', e.target.value)}
                />
              </div>

              {/* Auto-calculated total */}
              {totalShow != null && (
                <div className="tiny faint">
                  Total: <strong style={{ color: 'var(--ok, #2ecc71)' }}>{formatMoney(totalShow)}</strong>
                </div>
              )}

              {/* Fulfilment mode */}
              <div className="field">
                <label className="tiny faint" style={{ display: 'block', marginBottom: 6 }}>
                  Fulfilment
                </label>
                <div className="row wrap" style={{ gap: 16 }}>
                  <label>
                    <input
                      type="radio"
                      name="book-delivery-mode"
                      checked={bookForm.delivery_mode === 'pickup'}
                      onChange={() => updField('delivery_mode', 'pickup')}
                    />{' '}
                    Pickup
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="book-delivery-mode"
                      checked={bookForm.delivery_mode === 'delivery'}
                      onChange={() => updField('delivery_mode', 'delivery')}
                    />{' '}
                    Delivery
                  </label>
                </div>
              </div>

              {/* Delivery location (required for delivery) */}
              {bookForm.delivery_mode === 'delivery' && (
                <div className="field">
                  <label htmlFor="book-del-loc">Delivery location</label>
                  <input
                    id="book-del-loc"
                    className="input"
                    required
                    placeholder="Street, area, city"
                    value={bookForm.delivery_location}
                    onChange={(e) => updField('delivery_location', e.target.value)}
                  />
                </div>
              )}

              {/* Notes */}
              <div className="field">
                <label htmlFor="book-notes">Notes (optional)</label>
                <textarea
                  id="book-notes"
                  className="textarea"
                  rows={2}
                  placeholder="Anything the supplier should know."
                  value={bookForm.notes}
                  onChange={(e) => updField('notes', e.target.value)}
                />
              </div>

              {bookErr && <Alert kind="err">{bookErr.message}</Alert>}

              <div className="row between wrap" style={{ gap: 8 }}>
                <button type="button" className="btn secondary" onClick={closeBook}>
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={bookBusy}>
                  {bookBusy ? 'Sending…' : 'Send Reservation Request'}
                </button>
              </div>
            </form>
          </>
        ))()}
      </dialog>
    </div>
  );
}

/* ── small helpers ─────────────────────────────────────────────────── */

function SpecRow({ label, value, mono }) {
  return (
    <div className="spec-row">
      <span className="spec-label">{label}</span>
      <span className={`spec-value${mono ? ' mono' : ''}`}>{value}</span>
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
