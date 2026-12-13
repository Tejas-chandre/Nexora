import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { PartCard, Msg, Spinner } from '../components/ui';

export default function MyParts() {
  const [parts, setParts] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({});

  async function load() {
    try {
      const d = await api.get('/api/parts');
      setParts(d.parts);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function verify(p) {
    setErr('');
    try {
      await api.post(`/api/parts/${p.id}/verify`, {});
      setOk(`Re-verified ${p.name}.`);
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

  function openEdit(p) {
    setEditing(p.id);
    setEditForm({ name: p.name, part_no: p.part_no, brand: p.brand, qty: p.qty ?? '', qty_unknown: p.qty_unknown });
  }

  async function saveEdit() {
    setErr('');
    try {
      await api.patch(`/api/parts/${editing}`, editForm);
      setEditing(null);
      setOk('Listing updated.');
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!parts) return <Spinner />;

  return (
    <div>
      <h1>My parts <small>{parts.length} listing{parts.length === 1 ? '' : 's'}</small></h1>
      <Msg err={err} ok={ok} />
      {parts.length === 0 && (
        <div className="card center">
          <div style={{ fontSize: 34 }}>📦</div>
          <div>No parts listed yet.</div>
          <a className="btn" href="/add-part" style={{ display: 'inline-block' }}>Add your first part</a>
        </div>
      )}
      {parts.map((p) => (
        <div key={p.id}>
          <PartCard
            p={p}
            right={
              <>
                <div>
                  <button className="btn small secondary" style={{ margin: 0, marginRight: 4 }} onClick={() => openEdit(p)}>Edit</button>
                  <button className="btn small" style={{ margin: 0 }} onClick={() => verify(p)}>Re-verify</button>
                </div>
                {p.freshness && <span className="muted">{p.freshness}</span>}
              </>
            }
          />
          {editing === p.id && (
            <div className="card">
              <h3>Edit {p.name}</h3>
              <label>Name</label>
              <input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
              <div className="grid2">
                <div>
                  <label>Part no.</label>
                  <input value={editForm.part_no || ''} onChange={(e) => setEditForm((f) => ({ ...f, part_no: e.target.value }))} />
                </div>
                <div>
                  <label>Brand</label>
                  <input value={editForm.brand || ''} onChange={(e) => setEditForm((f) => ({ ...f, brand: e.target.value }))} />
                </div>
              </div>
              <div className="grid2">
                <div>
                  <label>Qty</label>
                  <input
                    type="number"
                    disabled={editForm.qty_unknown}
                    value={editForm.qty}
                    onChange={(e) => setEditForm((f) => ({ ...f, qty: e.target.value }))}
                  />
                </div>
                <label className="row" style={{ justifyContent: 'space-between', marginTop: 22 }}>
                  <span style={{ fontSize: 13 }}>
                    <input type="checkbox" checked={!!editForm.qty_unknown} onChange={(e) => setEditForm((f) => ({ ...f, qty_unknown: e.target.checked }))} style={{ width: 'auto', marginRight: 6 }} />
                    qty unknown
                  </span>
                </label>
              </div>
              <button className="btn" onClick={saveEdit}>Save changes</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
