/**
 * Add spare part — photo-first listing form.
 * Live from POST /api/parts (multipart with photo).
 */

import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { PackagePlus } from 'lucide-react';
import Field from '../components/ui/Field.jsx';
import PhotoInput from '../components/ui/PhotoInput.jsx';
import Alert from '../components/ui/Alert.jsx';
import { addPart } from '../services/catalogApi';

const CONDITIONS = [
  ['new', 'New'],
  ['used_good', 'Used — good'],
  ['used_fair', 'Used — fair'],
  ['reconditioned', 'Reconditioned'],
];

export default function AddPart() {
  const nav = useNavigate();
  const [form, setForm] = useState({
    name: '',
    part_no: '',
    brand: '',
    compatibility: '',
    category: '',
    description: '',
    price: '',
    qty: '1',
    qty_unknown: false,
    condition: 'used_good',
    is_public: true,
  });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const fd = new FormData();
    fd.append('name', form.name);
    fd.append('part_no', form.part_no);
    fd.append('brand', form.brand);
    fd.append('compatibility', form.compatibility);
    fd.append('category', form.category);
    fd.append('description', form.description);
    fd.append('price', form.price);
    fd.append('is_public', form.is_public);
    fd.append('condition', form.condition);
    fd.append('qty_unknown', form.qty_unknown);
    if (!form.qty_unknown) fd.append('qty', form.qty);
    if (file) fd.append('photo', file);
    try {
      const res = await addPart(fd);
      nav('/inventory', { state: { added: res?.part?.name || form.name.trim() } });
    } catch (e2) {
      setErr(e2);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="narrow-page">
      <div className="page-head">
        <div>
          <h1>Add a spare part</h1>
          <p className="sub">
            Add the inventory details and choose whether to publish it in Discover.
          </p>
        </div>
        <Link to="/inventory" className="btn small secondary">Cancel</Link>
      </div>

      <form className="panel" onSubmit={submit} noValidate>
        <Field label="Part name" id="ap-name" required>
          <input
            id="ap-name"
            className="input"
            placeholder="e.g. Ball bearing 6305-2RS"
            value={form.name}
            onChange={set('name')}
            required
          />
        </Field>

        <div className="form-grid">
          <Field label="Part / item number" id="ap-no" help="Partial numbers are fine — search forgives them.">
            <input id="ap-no" className="input mono" placeholder="6305-2RS" value={form.part_no} onChange={set('part_no')} />
          </Field>
          <Field label="Brand" id="ap-brand">
            <input id="ap-brand" className="input" placeholder="SKF" value={form.brand} onChange={set('brand')} />
          </Field>
        </div>

        <div className="form-grid">
          <Field label="Category" id="ap-category">
            <input id="ap-category" className="input" placeholder="Bearings" value={form.category} onChange={set('category')} />
          </Field>
          <Field label="Unit price (₹)" id="ap-price" help="Optional; required to accept purchase requests.">
            <input id="ap-price" className="input" type="number" min="0" step="0.01" value={form.price} onChange={set('price')} />
          </Field>
        </div>

        <Field label="Compatibility" id="ap-compatibility" help="Models, machines, or OEM references this part fits.">
          <input id="ap-compatibility" className="input" placeholder="e.g. XYZ-200, Model A" value={form.compatibility} onChange={set('compatibility')} />
        </Field>

        <Field label="Description" id="ap-description">
          <textarea id="ap-description" className="textarea" rows={3} maxLength={1000} value={form.description} onChange={set('description')} />
        </Field>

        <div className="form-grid">
          <Field label="Quantity" id="ap-qty">
            <input
              id="ap-qty"
              className="input"
              type="number"
              min="1"
              disabled={form.qty_unknown}
              value={form.qty}
              onChange={set('qty')}
              style={{ opacity: form.qty_unknown ? 0.4 : 1 }}
            />
          </Field>
          <Field label="Condition" id="ap-cond">
            <select id="ap-cond" className="select" value={form.condition} onChange={set('condition')}>
              {CONDITIONS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.qty_unknown}
            onChange={(e) => setForm((f) => ({ ...f, qty_unknown: e.target.checked }))}
          />
          Quantity unknown — buyers call to confirm
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.is_public}
            onChange={(e) => setForm((f) => ({ ...f, is_public: e.target.checked }))}
          />
          List publicly in Discover (buyers can request a reservation or purchase)
        </label>

        <PhotoInput file={file} onChange={setFile} />

        {err && <Alert kind="err">{err.message}</Alert>}

        <button className="btn block" type="submit" disabled={busy || !form.name.trim()}>
          <PackagePlus size={17} />
          {busy ? 'Adding…' : 'Add part'}
        </button>
      </form>
    </div>
  );
}
