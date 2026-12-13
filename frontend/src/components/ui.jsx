import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

export function Msg({ err, ok, children }) {
  if (err) return <div className="msg err">{err}</div>;
  if (ok) return <div className="msg ok">{ok}</div>;
  if (children) return <div className="msg">{children}</div>;
  return null;
}

export function Badge({ kind, children }) {
  return <span className={`badge ${kind || ''}`}>{children}</span>;
}

export function StatusBadge({ status }) {
  const kind = { available: 'ok', pending: 'warn', reserved: 'warn', picked_up: 'ok', expired: 'bad', unavailable: 'bad', closed: '' }[status] || '';
  return <Badge kind={kind}>{String(status || '').replace('_', ' ') || '—'}</Badge>;
}

export function UrgencyBadge({ u }) {
  return <Badge kind={u === 'critical' ? 'crit' : u === 'high' ? 'warn' : ''}>{u}</Badge>;
}

export function FreshnessBadge({ f }) {
  const kind = f === 'verified recently' ? 'ok' : f === 'verified' ? 'warn' : f === 'outdated' ? 'bad' : '';
  return <Badge kind={kind}>{f}</Badge>;
}

export function Spinner() {
  return <div className="muted center" style={{ padding: 20 }}>Loading…</div>;
}

export function PhotoInput({ file, setFile }) {
  const ref = useRef(null);
  return (
    <div style={{ marginTop: 10 }}>
      <label>Photo (optional, ≤ 5 MB)</label>
      <div className="photo-drop" onClick={() => ref.current?.click()}>
        {file ? <img className="photo-preview" src={URL.createObjectURL(file)} alt="preview" /> : 'Tap to add a photo'}
      </div>
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => setFile(e.target.files?.[0] || null)} />
    </div>
  );
}

export function PartCard({ p, right }) {
  return (
    <div className="part">
      {p.photo ? <img className="thumb" src={p.photo} alt="" /> : <div className="thumb">⚙️</div>}
      <div className="meta">
        <div className="name">{p.name}</div>
        <div className="sub">{[p.brand, p.part_no].filter(Boolean).join(' · ') || p.owner_name}</div>
        <div className="tags">
          <StatusBadge status={p.status} />
          {p.qty == null ? <Badge kind="warn">qty unknown</Badge> : <Badge>×{p.qty}</Badge>}
          {p.freshness && <FreshnessBadge f={p.freshness} />}
        </div>
      </div>
      <div className="right">
        {right}
        <div>{p.owner_name}</div>
      </div>
    </div>
  );
}

export function Stars({ value, onChange }) {
  return (
    <div className="row" style={{ justifyContent: 'center' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          style={{ background: 'none', border: 0, fontSize: 28, cursor: 'pointer', color: n <= value ? 'var(--warn)' : 'var(--line)', padding: 4 }}
          onClick={() => onChange(n)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export function Handover({ res }) {
  const ref = useRef(null);
  useEffect(() => {
    if (res && ref.current) {
      const payload = JSON.stringify({ code: res.code, request: res.request_id, part: res.part_id, holder: res.holder?.org_name });
      QRCode.toCanvas(ref.current, payload, { width: 180, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }, (e) => e && console.error(e));
    }
  }, [res]);
  if (!res) return null;
  return (
    <div className="card qrbox">
      <h3>Handover code</h3>
      <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 6, color: 'var(--accent)' }}>{res.code}</div>
      <div className="muted">Show this at pickup. Valid for 2 hours.</div>
      <canvas ref={ref} />
      <div className="spacer" />
      <div style={{ textAlign: 'left' }}>
        <div className="card" style={{ marginBottom: 8 }}>
          <div className="muted">Holding org</div>
          <div>{res.holder?.org_name}</div>
          <div className="muted">{[res.holder?.contact_name, res.holder?.contact_phone].filter(Boolean).join(' · ')}</div>
          <div className="muted">{res.holder?.address}</div>
        </div>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="muted">Seeking org</div>
          <div>{res.seeker?.org_name}</div>
          <div className="muted">{[res.seeker?.contact_name, res.seeker?.contact_phone].filter(Boolean).join(' · ')}</div>
          <div className="muted">{res.seeker?.address}</div>
        </div>
      </div>
    </div>
  );
}
