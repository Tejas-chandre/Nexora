/**
 * Broadcasts — open requests from nearby organisations that my inventory
 * might satisfy. Claim with "I have it": pick one of my parts to reserve
 * against the request (2-hour lock + handover code).
 * Live from GET /api/requests/broadcasts + GET /api/parts + POST reserve.
 */

import { useEffect, useState } from 'react';
import { Radio, ChevronDown } from 'lucide-react';
import QRCode from 'qrcode';
import { useRef } from 'react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getBroadcasts, reservePartForRequest } from '../services/catalogApi';
import { StatusBadge, UrgencyBadge } from '../components/ui/Badge.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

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

  const [choosing, setChoosing] = useState(null); // feed id with part picker open
  const [res, setRes] = useState(null); // successful reservation
  const [err, setErr] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const feeds = feedReq.data?.broadcasts || [];
  const myAvailable = (partsReq.data?.parts || []).filter((p) => p.status === 'available');

  async function reserve(feed, partId) {
    setErr(null);
    setBusyId(partId);
    try {
      const d = await reservePartForRequest(feed.id, partId);
      setRes({
        ...d.reservation,
        match_quality: d.match_quality,
        stock_unknown: d.stock_unknown,
        reserved_qty: d.reserved_qty,
        request_id: feed.id,
      });
      setChoosing(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
          <h1>Broadcasts</h1>
          <p className="sub">
            Open requests from nearby organisations. Claim one with a part you actually hold.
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

      <div className="panel filter-bar">
        <div className="row wrap grow">
          <input className="input grow" placeholder="Search name / part no / brand" value={f.q} onChange={setFilter('q')} />
          <input className="input" style={{ width: 140 }} placeholder="Part no." value={f.part_no} onChange={setFilter('part_no')} />
          <input className="input" style={{ width: 130 }} placeholder="Brand" value={f.brand} onChange={setFilter('brand')} />
          <select className="select" style={{ width: 120 }} value={f.urgency} onChange={setFilter('urgency')}>
            <option value="">Any urgency</option>
            <option value="emergency">Emergency</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
          </select>
          <input className="input" style={{ width: 130 }} placeholder="Location / city" value={f.location} onChange={setFilter('location')} />
          {hasFilters && (
            <button className="btn small ghost" onClick={() => setF({ q: '', part_no: '', brand: '', urgency: '', location: '' })}>
              Clear
            </button>
          )}
        </div>
      </div>

      {res && <HandoverCard res={res} />}
      {err && <Alert kind="err">{err.message}</Alert>}
      {feedReq.error && <Alert kind="err">{feedReq.error.message}</Alert>}

      {feedReq.loading && !feedReq.data ? (
        <Spinner label="Loading broadcasts…" />
      ) : feeds.length === 0 ? (
        <EmptyState icon={Radio} title="No open requests nearby right now">
          When another organisation broadcasts a need within {radius} km, it lands here
          with a count of your parts that match.
        </EmptyState>
      ) : (
        feeds.map((f) => {
          const open = choosing === f.id;
          return (
            <div key={f.id} className="panel feed-card">
              <div className="row between wrap">
                <div className="entity-title">{f.name}</div>
                <div className="row">
                  <UrgencyBadge urgency={f.urgency} />
                  <StatusBadge status={f.status} />
                </div>
              </div>
              <div className="entity-sub mt-2">
                {[
                  [f.brand, f.part_no].filter(Boolean).join(' · '),
                  f.org?.org_name,
                  f.city || f.org?.city || null,
                  f.distance_km != null ? `${f.distance_km} km` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>

              <div className="row wrap mt-3" style={{ gap: 8 }}>
                {f.quantity > 0 && <span className="badge">Qty {f.quantity}</span>}
                {f.condition_preference && <span className="badge">Condition: {f.condition_preference}</span>}
                {f.specifications && <span className="badge">{f.specifications}</span>}
                {f.created_at && <span className="tiny faint">Requested {new Date(f.created_at).toLocaleDateString()}</span>}
              </div>

              {f.specifications && <p className="small muted mt-3">{f.specifications}</p>}
              {f.description && <p className="small muted mt-3">{f.description}</p>}

              {f.matching_parts > 0 && !f.exact_match && (
                <Alert kind="warn">Possible match — verification required</Alert>
              )}

              <div className="row between wrap mt-4">
                {f.matching_parts > 0 ? (
                  <span className="badge ok">
                    {f.exact_match
                      ? `${f.matching_parts} of your part${f.matching_parts === 1 ? '' : 's'} match exactly`
                      : `${f.matching_parts} of your part${f.matching_parts === 1 ? '' : 's'} may match`}
                  </span>
                ) : (
                  <span className="badge">no match yet</span>
                )}
                <button
                  className="btn small"
                  onClick={() => setChoosing(open ? null : f.id)}
                  disabled={myAvailable.length === 0}
                >
                  <ChevronDown size={14} />
                  Reserve Part
                </button>
              </div>

              {open && (
                <div className="picker mt-3">
                  <div className="tiny faint mb-3">
                    Which of your available parts covers this request?
                  </div>
                  {myAvailable.map((p) => (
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
                        onClick={() => reserve(f, p.id)}
                        disabled={busyId === p.id}
                      >
                        {busyId === p.id ? 'Reserving…' : 'Reserve Part'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

/** Handover code + QR — the reservation lock receipt. */
function HandoverCard({ res }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (res && canvasRef.current) {
      const payload = JSON.stringify({
        code: res.code,
        request: res.request_id,
        part: res.part_id,
        holder: res.holder?.org_name,
      });
      QRCode.toCanvas(
        canvasRef.current,
        payload,
        { width: 180, margin: 1, color: { dark: '#e8ecf1', light: '#1a1f26' } },
        (e) => e && console.error(e)
      );
    }
  }, [res]);

  if (!res) return null;
  return (
    <div className="panel handover-card">
      <h3>Handover code</h3>
      {res.match_quality === 'possible' && (
        <Alert kind="warn">
          {res.stock_unknown ? 'Stock quantity unknown — ' : ''}
          Possible match — verify part compatibility with the requesting organisation
          before handover.
        </Alert>
      )}
      {res.reserved_qty != null && res.reserved_qty > 0 && (
        <div className="tiny faint">Reserving {res.reserved_qty} unit{res.reserved_qty === 1 ? '' : 's'}.</div>
      )}
      <div className="handover-code">{res.code}</div>
      <div className="tiny faint">Show this at pickup — the 2-hour lock is active.</div>
      <canvas ref={canvasRef} className="handover-qr" />
      <div className="party-grid">
        <div className="party">
          <div className="tiny faint">Holding org</div>
          <div>{res.holder?.org_name}</div>
          <div className="tiny faint">
            {[res.holder?.contact_name, res.holder?.contact_phone].filter(Boolean).join(' · ')}
          </div>
          <div className="tiny faint">{res.holder?.address}</div>
        </div>
        <div className="party">
          <div className="tiny faint">Seeking org</div>
          <div>{res.seeker?.org_name}</div>
          <div className="tiny faint">
            {[res.seeker?.contact_name, res.seeker?.contact_phone].filter(Boolean).join(' · ')}
          </div>
          <div className="tiny faint">{res.seeker?.address}</div>
        </div>
      </div>
    </div>
  );
}
