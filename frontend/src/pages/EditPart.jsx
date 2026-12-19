/**
 * Edit spare part — PATCH /api/parts/:id with live data from GET /api/parts.
 */

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Save } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, updatePart, updatePartForm } from '../services/catalogApi';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import PhotoInput from '../components/ui/PhotoInput.jsx';
import { useAuth } from '../context/AuthContext';

const CONDITIONS = [
  ['new', 'New'],
  ['used_good', 'Used — good'],
  ['used_fair', 'Used — fair'],
  ['reconditioned', 'Reconditioned'],
];
const STATUSES = [
  ['available', 'Available'],
  ['reserved', 'Reserved'],
  ['unavailable', 'Unavailable'],
];

export default function EditPart() {
  const { id } = useParams();
  const nav = useNavigate();
  const { refreshUser } = useAuth();
  const { data, error, loading } = useApiRequest(getMyParts);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState(null);
  const [file, setFile] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);

  const part = data?.parts?.find((p) => p.id === id);

  // Form state lives in a single object keyed by part id so the hook order
  // is stable regardless of whether the part has loaded yet.
  const [forms, setForms] = useState({});
  const f = forms[id] || {
    name: part?.name ?? '',
    part_no: part?.part_no ?? '',
    brand: part?.brand ?? '',
    compatibility: part?.compatibility ?? '',
    category: part?.category ?? '',
    description: part?.description ?? '',
    price: part?.price ?? '',
    qty: part?.qty ?? '',
    qty_unknown: !!part?.qty_unknown || part?.qty == null,
    condition: part?.condition ?? 'used_good',
    status: part?.status ?? 'available',
    is_public: part?.is_public !== false,
  };

  const set = (k) => (e) =>
    setForms((prev) => ({ ...prev, [id]: { ...f, [k]: e.target.value } }));

  const setUnknown = (checked) =>
    setForms((prev) => ({ ...prev, [id]: { ...f, qty_unknown: checked } }));

  async function submit(e) {
    e.preventDefault();
    setSaveErr(null);
    setBusy(true);
    try {
      const base = {
        name: f.name,
        part_no: f.part_no,
        brand: f.brand,
        compatibility: f.compatibility,
        category: f.category,
        description: f.description,
        price: f.price,
        qty: f.qty_unknown ? undefined : f.qty,
        qty_unknown: f.qty_unknown,
        condition: f.condition,
        status: f.status,
        is_public: f.is_public,
      };

      if (file) {
        const fd = new FormData();
        for (const [k, v] of Object.entries(base)) {
          if (v !== undefined) fd.append(k, v);
        }
        fd.append('photo', file);
        await updatePartForm(id, fd);
      } else if (removePhoto) {
        await updatePart(id, { ...base, photo: 'remove' });
      } else {
        await updatePart(id, base);
      }

      await refreshUser();
      nav('/inventory');
    } catch (e2) {
      setSaveErr(e2);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner label="Loading part…" />;
  if (error) return <Alert kind="err">{error.message}</Alert>;
  if (!part) {
    return (
      <Alert kind="warn">
        That listing wasn't found in your inventory.{' '}
        <Link to="/inventory">Back to inventory</Link>
      </Alert>
    );
  }

  return (
    <div className="narrow-page">
      <div className="page-head">
        <div>
          <h1>Edit listing</h1>
          <p className="sub">{part.name}</p>
        </div>
        <Link to="/inventory" className="btn small secondary">Cancel</Link>
      </div>

      <form className="panel" onSubmit={submit} noValidate>
        <Field label="Part name" id="ep-name" required>
          <input id="ep-name" className="input" value={f.name} onChange={set('name')} required />
        </Field>

        <div className="form-grid">
          <Field label="Part / item number" id="ep-no">
            <input id="ep-no" className="input mono" value={f.part_no} onChange={set('part_no')} />
          </Field>
          <Field label="Brand" id="ep-brand">
            <input id="ep-brand" className="input" value={f.brand} onChange={set('brand')} />
          </Field>
        </div>

        <div className="form-grid">
          <Field label="Category" id="ep-category">
            <input id="ep-category" className="input" value={f.category} onChange={set('category')} />
          </Field>
          <Field label="Unit price (₹)" id="ep-price">
            <input id="ep-price" className="input" type="number" min="0" step="0.01" value={f.price} onChange={set('price')} />
          </Field>
        </div>

        <Field label="Compatibility" id="ep-compatibility" help="Models, machines, or OEM references this part fits.">
          <input id="ep-compatibility" className="input" value={f.compatibility} onChange={set('compatibility')} />
        </Field>

        <Field label="Description" id="ep-description">
          <textarea id="ep-description" className="textarea" rows={3} maxLength={1000} value={f.description} onChange={set('description')} />
        </Field>

        <div className="form-grid">
          <Field label="Quantity" id="ep-qty">
            <input
              id="ep-qty"
              className="input"
              type="number"
              min="1"
              disabled={f.qty_unknown}
              value={f.qty}
              onChange={set('qty')}
              style={{ opacity: f.qty_unknown ? 0.4 : 1 }}
            />
          </Field>
          <div className="field" style={{ alignSelf: 'end' }}>
            <label className="checkbox-row" htmlFor="ep-unk">
              <input
                id="ep-unk"
                type="checkbox"
                checked={f.qty_unknown}
                onChange={(e) => setUnknown(e.target.checked)}
              />
              Quantity unknown
            </label>
          </div>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={f.is_public}
            onChange={(e) => setForms((prev) => ({ ...prev, [id]: { ...f, is_public: e.target.checked } }))}
          />
          Public listing — visible to other users in Discover
        </label>

        <div className="form-grid">
          <Field label="Condition" id="ep-cond">
            <select id="ep-cond" className="select" value={f.condition} onChange={set('condition')}>
              {CONDITIONS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Availability" id="ep-status">
            <select id="ep-status" className="select" value={f.status} onChange={set('status')}>
              {STATUSES.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
        </div>

        {part?.photo && !removePhoto && (
          <div className="field">
            <label>Current photo</label>
            <img src={part.photo} alt={f.name} style={{ maxWidth: 160, borderRadius: 'var(--r-md)', border: '1px solid var(--line-strong)' }} />
          </div>
        )}

        <PhotoInput
          file={file}
          onChange={(v) => {
            setFile(v);
            if (v) setRemovePhoto(false);
          }}
          label={file ? 'New photo (replaces current)' : 'Replace photo (optional, max 5 MB)'}
        />

        {part?.photo && (
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={removePhoto}
              onChange={(e) => {
                setRemovePhoto(e.target.checked);
                if (e.target.checked) setFile(null);
              }}
            />
            Remove photo
          </label>
        )}

        {saveErr && <Alert kind="err">{saveErr.message}</Alert>}

        <button className="btn block" type="submit" disabled={busy || !f.name.trim()}>
          <Save size={17} />
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </form>
    </div>
  );
}
