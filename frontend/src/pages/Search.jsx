import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PartCard, Msg, Spinner } from '../components/ui';

const radii = [5, 15, 30, 50];

export default function Search() {
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [radius, setRadius] = useState(15);
  const [results, setResults] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [logged, setLogged] = useState(false);

  async function run(overrides = {}) {
    const query = overrides.q ?? q;
    const b = overrides.brand ?? brand;
    const r = overrides.radius ?? radius;
    setLoading(true);
    setErr('');
    try {
      const d = await api.get(`/api/parts/nearby?q=${encodeURIComponent(query)}&brand=${encodeURIComponent(b)}&radius_km=${r}`);
      setResults(d.results);
      setLogged(!!d.logged);
    } catch (e) {
      setErr(e.message);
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
      <h1>Search nearby parts <small>Results are scored by part number, brand, freshness and distance.</small></h1>
      <div className="card">
        <label>Part number / name</label>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 6305-2RS, VFD, ball bearing" />
        <div className="grid2">
          <div>
            <label>Brand</label>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="SKF, Bosch, Schneider…" />
          </div>
          <div>
            <label>Radius</label>
            <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
              {radii.map((r) => (
                <option key={r} value={r}>{r} km</option>
              ))}
            </select>
          </div>
        </div>
        <button className="btn" onClick={() => run({})} disabled={loading}>
          {loading ? 'Searching…' : 'Search'}
        </button>
        <Msg err={err} ok={logged && results ? `Searched “${q}” — ${results.length} match${results.length === 1 ? '' : 'es'} within ${radius} km.` : null} />
      </div>

      {loading && results == null ? (
        <Spinner />
      ) : results && results.length === 0 ? (
        <div className="card center">
          <div style={{ fontSize: 34 }}>🔎</div>
          <div>Nothing matched nearby.</div>
          <p className="muted">
            No match within {radius} km? Post it — <a href="/need-part">request the part</a> and nearby orgs that hold it will see it in their broadcasts.
          </p>
        </div>
      ) : (
        results?.map((p) => (
          <PartCard
            key={p.id}
            p={p}
            right={
              <>
                <span className="score">
                  {p.score} pts{p.distance_km != null ? ` · ${p.distance_km} km` : ''}
                </span>
                {p.call_to_confirm && <span className="muted">call to confirm</span>}
              </>
            }
          />
        ))
      )}
    </div>
  );
}
