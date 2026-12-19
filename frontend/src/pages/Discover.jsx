import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, ScanSearch, ImageOff, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import {
  bookPart,
  createPurchaseOrder,
  searchNearbyParts,
} from '../services/catalogApi';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const RADII = [
  ['5', '5 km'],
  ['10', '10 km'],
  ['25', '25 km'],
  ['50', '50 km'],
  ['100', '100 km'],
];
const PAGE_SIZE = 12;

function money(value) {
  if (value == null || !Number.isFinite(Number(value))) return 'Price not set';
  return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export default function Discover() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [radius, setRadius] = useState('5');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('nearest');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [message, setMessage] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [busy, setBusy] = useState(null);
  const requestId = useRef(0);

  async function run(overrides = {}) {
    const values = {
      q: overrides.q ?? q,
      brand: overrides.brand ?? brand,
      radiusKm: overrides.radiusKm ?? radius,
      category: overrides.category ?? category,
      sort: overrides.sort ?? sort,
      page: overrides.page ?? 1,
    };
    const currentRequest = ++requestId.current;
    setLoading(true);
    setErr(null);
    try {
      const response = await searchNearbyParts({ ...values, pageSize: PAGE_SIZE });
      if (currentRequest === requestId.current) setData(response);
    } catch (error) {
      if (currentRequest === requestId.current) setErr(error);
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    run({});
    return () => {
      requestId.current += 1;
    };
    // Load the marketplace once on mount; subsequent searches are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function quantityFor(part) {
    const value = Number(quantities[part.id] || 1);
    return Number.isInteger(value) && value > 0 ? value : 0;
  }

  async function submitAction(part, action) {
    const quantity = quantityFor(part);
    if (!quantity) {
      setMessage({ ok: false, text: 'Enter a whole quantity greater than zero.' });
      return;
    }
    if (!part.qty_unknown && part.qty != null && quantity > part.qty) {
      setMessage({ ok: false, text: `Only ${part.qty} units are currently available.` });
      return;
    }

    setBusy(`${part.id}:${action}`);
    setMessage(null);
    try {
      if (action === 'reserve') {
        await bookPart(part.id, {
          qty: quantity,
          ...(part.price == null ? {} : { agreed_price: part.price }),
        });
        setMessage({ ok: true, text: `Reservation request sent to ${part.owner_name}.` });
      } else {
        await createPurchaseOrder({ part_id: part.id, quantity });
        setMessage({
          ok: true,
          text: `Purchase request sent to ${part.owner_name}. Payment remains pending until a payment flow is available.`,
        });
      }
      await run({ page: data?.page || 1 });
    } catch (error) {
      setMessage({ ok: false, text: error.message || 'The request could not be submitted.' });
    } finally {
      setBusy(null);
    }
  }

  const pages = Math.max(1, data?.pages || 1);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Discover parts</h1>
          <p className="sub">Browse public inventory from other organisations. Your own and private listings stay hidden.</p>
        </div>
      </div>

      <form
        className="search-bar panel-tight"
        onSubmit={(event) => {
          event.preventDefault();
          run({ page: 1 });
        }}
      >
        <div className="search-field grow">
          <Search size={16} className="search-ico" />
          <input
            className="input"
            placeholder="Search name, part number, category, compatibility, or brand"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            aria-label="Search public parts"
          />
        </div>
        <input
          className="input brand-input"
          placeholder="Brand"
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          aria-label="Filter by brand"
        />
        <select
          className="select"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            run({ category: event.target.value, page: 1 });
          }}
          aria-label="Filter by category"
        >
          <option value="">All categories</option>
          {(data?.categories || []).map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <select
          className="select radius-input"
          value={radius}
          onChange={(event) => {
            setRadius(event.target.value);
            run({ radiusKm: event.target.value, page: 1 });
          }}
          aria-label="Filter by distance"
        >
          {RADII.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select
          className="select"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value);
            run({ sort: event.target.value, page: 1 });
          }}
          aria-label="Sort listings"
        >
          <option value="nearest">Nearest first</option>
          <option value="relevance">Relevance</option>
          <option value="recent">Recently added</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="name_asc">Name</option>
        </select>
        <button className="btn" type="submit" disabled={loading}>
          <ScanSearch size={16} />
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {message && <Alert kind={message.ok ? 'ok' : 'err'}>{message.text}</Alert>}
      {err && (
        <Alert kind="err">
          {err.message}{' '}
          {err.data?.code === 'PROFILE_LOCATION_REQUIRED' && (
            <Link to="/profile">Set your saved location in Profile</Link>
          )}
        </Alert>
      )}
      {loading && !data ? <Spinner label="Loading public inventory…" /> : null}

      {!loading && data?.total === 0 && (
        <EmptyState
          icon={ScanSearch}
          title={`No parts found within ${radius} km`}
          actionLabel={data.expand_radius_km
            ? `Expand search to ${data.expand_radius_km} km`
            : 'Add a listing'}
          onAction={data.expand_radius_km
            ? () => {
                const nextRadius = String(data.expand_radius_km);
                setRadius(nextRadius);
                run({ radiusKm: nextRadius, page: 1 });
              }
            : () => navigate('/inventory/new')}
          actionPending={loading}
        >
          {data.expand_radius_km
            ? 'Matching inventory exists farther away. Expand the radius to include it.'
            : 'Try another search or category, or publish your own inventory.'}
        </EmptyState>
      )}

      <div className="marketplace-grid">
        {(data?.results || []).map((part) => (
          <article key={part.id} className="panel marketplace-card">
            <Link to={`/parts/${part.id}`} className="marketplace-card-link">
              {part.photo ? (
                <img className="marketplace-photo" src={part.photo} alt={part.name} />
              ) : (
                <div className="marketplace-photo marketplace-photo-empty"><ImageOff size={28} /></div>
              )}
              <div className="marketplace-card-body">
                <div className="row between wrap">
                  <h2 className="entity-title">{part.name}</h2>
                  <strong className="marketplace-price">{money(part.price)}</strong>
                </div>
                <div className="entity-sub">
                  {[part.brand, part.part_no].filter(Boolean).join(' · ') || 'No part number'}
                </div>
                {part.compatibility && (
                  <div className="entity-sub">Fits: {part.compatibility}</div>
                )}
                <div className="badge-row mt-2">
                  {part.category && <span className="badge">{part.category}</span>}
                  <span className="badge">{part.condition?.replace(/_/g, ' ') || 'Condition not specified'}</span>
                  <span className="badge">
                    {part.qty_unknown || part.qty == null ? 'Quantity to confirm' : `${part.qty} available`}
                  </span>
                </div>
                {part.description && <p className="marketplace-description">{part.description}</p>}
                <div className="marketplace-seller">
                  <span>{part.seller?.org_name || part.owner_name || 'Seller'}</span>
                  <span>{[part.seller?.city, part.seller?.state].filter(Boolean).join(', ') || 'Location not set'}</span>
                  {part.distance_km != null && (
                    <span><MapPin size={13} /> {part.distance_km.toFixed(1)} km away</span>
                  )}
                </div>
              </div>
            </Link>
            <div className="marketplace-actions">
              <label className="marketplace-quantity">
                <span>Qty</span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  step="1"
                  value={quantities[part.id] ?? 1}
                  onChange={(event) => setQuantities((current) => ({ ...current, [part.id]: event.target.value }))}
                  aria-label={`Quantity for ${part.name}`}
                />
              </label>
              <button
                className="btn small secondary"
                disabled={Boolean(busy) || part.status !== 'available'}
                onClick={() => submitAction(part, 'reserve')}
              >
                {busy === `${part.id}:reserve` ? 'Sending…' : 'Reserve'}
              </button>
              <button
                className="btn small"
                disabled={Boolean(busy) || part.status !== 'available' || part.price == null}
                onClick={() => submitAction(part, 'buy')}
                title={part.price == null ? 'The seller has not set a purchase price' : undefined}
              >
                {busy === `${part.id}:buy` ? 'Sending…' : 'Buy'}
              </button>
            </div>
          </article>
        ))}
      </div>

      {data && data.total > 0 && (
        <div className="marketplace-pagination">
          <span className="tiny faint">{data.total} listing{data.total === 1 ? '' : 's'} · Page {data.page} of {pages}</span>
          <div className="row">
            <button
              className="btn small secondary"
              disabled={loading || data.page <= 1}
              onClick={() => run({ page: data.page - 1 })}
            >
              <ChevronLeft size={15} /> Previous
            </button>
            <button
              className="btn small secondary"
              disabled={loading || data.page >= pages}
              onClick={() => run({ page: data.page + 1 })}
            >
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
