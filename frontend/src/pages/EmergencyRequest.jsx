/**
 * Emergency request creation — broadcast a need to nearby organisations.
 * Live from POST /api/requests (multipart, optional photo).
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Siren, Send } from 'lucide-react';
import Field from '../components/ui/Field.jsx';
import PhotoInput from '../components/ui/PhotoInput.jsx';
import Alert from '../components/ui/Alert.jsx';
import { createRequest } from '../services/catalogApi';

const URGENCIES = [
  ['normal', 'Normal', 'Planned maintenance, spare on the shelf.'],
  ['high', 'High', 'Machine degraded — need it today.'],
  ['critical', 'Critical — line down', 'Production stopped. Every minute costs.'],
];

export default function EmergencyRequest() {
  const nav = useNavigate();
  const [form, setForm] = useState({
    name: '',
    part_no: '',
    brand: '',
    urgency: 'high',
    deadline_hours: '4',
    description: '',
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
    fd.append('urgency', form.urgency);
    fd.append('deadline_hours', form.deadline_hours);
    fd.append('description', form.description);
    if (file) fd.append('photo', file);
    try {
      await createRequest(fd);
      nav('/requests');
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
          <h1>Broadcast a part need</h1>
          <p className="sub">
            Your request goes to every organisation within your radius that holds a
            plausible match — they claim it with their own stock.
          </p>
        </div>
        <Link to="/requests" className="btn small secondary">Cancel</Link>
      </div>

      <form className="panel" onSubmit={submit} noValidate>
        <Field label="Part name" id="er-name" required>
          <input
            id="er-name"
            className="input"
            placeholder="e.g. VFD 5.5 kW"
            value={form.name}
            onChange={set('name')}
            required
          />
        </Field>

        <div className="form-grid">
          <Field label="Part number (if known)" id="er-no">
            <input id="er-no" className="input mono" placeholder="ATV340-5.5" value={form.part_no} onChange={set('part_no')} />
          </Field>
          <Field label="Brand" id="er-brand">
            <input id="er-brand" className="input" placeholder="Schneider" value={form.brand} onChange={set('brand')} />
          </Field>
        </div>

        <Field label="Urgency" required>
          <div className="urgency-grid" role="radiogroup" aria-label="Urgency">
            {URGENCIES.map(([v, label, desc]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={form.urgency === v}
                className={`urgency-card ${v}${form.urgency === v ? ' on' : ''}`}
                onClick={() => setForm((f) => ({ ...f, urgency: v }))}
              >
                <span className="urgency-label">{label}</span>
                <span className="urgency-desc">{desc}</span>
              </button>
            ))}
          </div>
        </Field>

        <Field label="Need it within (hours)" id="er-deadline" help="1 to 72 hours">
          <input
            id="er-deadline"
            className="input"
            type="number"
            min="1"
            max="72"
            value={form.deadline_hours}
            onChange={set('deadline_hours')}
          />
        </Field>

        <Field label="Notes for the holder" id="er-desc" help="Machine model, failure mode, where you are on site.">
          <textarea
            id="er-desc"
            className="textarea"
            rows={3}
            placeholder="Conveyor line 3 stopped — bearing noise and vibration. Need one unit immediately."
            value={form.description}
            onChange={set('description')}
          />
        </Field>

        <PhotoInput file={file} onChange={setFile} label="Photo of the part or nameplate (optional)" />

        {err && <Alert kind="err">{err.message}</Alert>}

        <button className="btn block" type="submit" disabled={busy || !form.name.trim()}>
          <Send size={17} />
          {busy ? 'Broadcasting…' : 'Broadcast request'}
        </button>
      </form>
    </div>
  );
}
