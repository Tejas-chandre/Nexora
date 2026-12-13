/**
 * Smart discovery — scored search across nearby organisations' stock.
 * Live from GET /api/parts/nearby?q&brand&radius_km.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ScanSearch, ImageOff, ChevronRight } from 'lucide-react';
import { searchNearbyParts } from '../services/catalogApi';
import { StatusBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const RADII = [5, 15, 30, 50];

export default function Discover() {
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [radius, setRadius] = useState(15);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);

  async function run(overrides = {}) {
    const query = overrides.q ?? q;
    const b = overrides.brand ?? brand;
    const r = overrides.radius ?? radius;
    setLoading(true);
    setErr(null);
    try {
      const d = await searchNearbyParts({ q: query, brand: b, radiusKm: r });
      setResults(d.results || []);
    } catch (e) {
      setErr(e);
      setResults(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    run({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Discover parts</h1>
          <p className="sub">
            Scored by part-number precision, brand, stock freshness and real distance.
          </p>
        </div>
      </div>

      <form
        className="search-bar panel-tight"
        onSubmit={(e) => {
          e.preventDefault();
          run({});
        }}
      >
        <div className="search-field grow">
          <Search size={16} className="search-ico" />
          <input
            className="input"
            placeholder="Part number or name — e.g. 6305, VFD, hydraulic seal"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Part number or name"
          />
        </div>
        <input
          className="input brand-input"
          placeholder="Brand"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          aria-label="Brand"
        />
        <select
          className="select radius-input"
          value={radius}
          onChange={(e) => {
            setRadius(Number(e.target.value));
            run({ radius: Number(e.target.value) });
          }}
          aria-label="Search radius"
        >
          {RADII.map((r) => (
            <option key={r} value={r}>{r} km</option>
          ))}
        </select>
        <button className="btn" type="submit" disabled={loading}>
          <ScanSearch size={16} />
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {err && <Alert kind="err">{err.message}</Alert>}

      {loading && results == null ? (
        <Spinner label="Searching nearby stock…" />
      ) : results && results.length === 0 ? (
        <EmptyState
          icon={ScanSearch}
          title="Nothing matched nearby"
          actionLabel="Broadcast the need"
          to="/requests/new"
        >
          No match within {radius} km? Broadcast an emergency request — organisations
          holding it will see it in their feed.
        </EmptyState>
      ) : (
        results?.map((p) => (
          <Link key={p.id} to={`/parts/${p.id}`} className="entity-row">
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
                {[p.brand, p.part_no].filter(Boolean).join(' · ')}
              </div>
              <div className="badge-row entity-tags">
                <StatusBadge status={p.status} />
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
              <span className="score-pill">{p.score} pts</span>
              <span className="meta">
                {p.distance_km != null ? `${p.distance_km} km` : 'distance n/a'}
              </span>
              <span className="meta">{p.owner_name}</span>
            </div>
          </Link>
        ))
      )}

      {results && results.length > 0 && (
        <p className="tiny faint center mt-3">
          {results.length} result{results.length === 1 ? '' : 's'} within {radius} km —
          ranked by match score
        </p>
      )}
    </div>
  );
}

function freshKind(label) {
  if (label === 'verified recently') return 'ok';
  if (label === 'verified') return 'warn';
  return 'bad';
}
