import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { Msg, PhotoInput } from '../components/ui';

const urgencies = [
  ['normal', 'Normal'],
  ['high', 'High'],
  ['critical', 'Critical — line down'],
];

export default function NeedPart() {
  const [form, setForm] = useState({
    name: '',
    part_no: '',
    brand: '',
    urgency: 'normal',
    description: '',
    deadline_hours: '4',
  });
  const [file, setFile] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit() {
    setErr('');
    setBusy(true);
    const fd = new FormData();
    fd.append('name', form.name);
    fd.append('part_no', form.part_no);
    fd.append('brand', form.brand);
    fd.append('urgency', form.urgency);
    fd.append('description', form.description);
    fd.append('deadline_hours', form.deadline_hours);
    if (file) fd.append('photo', file);
    try {
      const d = await api.postForm('/api/requests', fd);
      nav(`/my-requests`, { state: { created: d.request?.id } });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2>I need a part</h2>
      <p className="muted">
        Your request is broadcast to nearby orgs. Any org that holds a matching part sees it in their <b>Broadcasts</b> feed and can claim it — reserving one of their own parts for your request.
      </p>

      <label>Part name *</label>
      <input value={form.name} onChange={set('name')} placeholder="e.g. VFD 5.5 kW" />
      <div className="grid2">
        <div>
          <label>Part no.</label>
          <input value={form.part_no} onChange={set('part_no')} placeholder="ATV340-5.5" />
        </div>
        <div>
          <label>Brand</label>
          <input value={form.brand} onChange={set('brand')} placeholder="Schneider" />
        </div>
      </div>

      <div className="grid2">
        <div>
          <label>Urgency</label>
          <select value={form.urgency} onChange={set('urgency')}>
            {urgencies.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label>Need by (hours)</label>
          <input type="number" min="1" max="72" value={form.deadline_hours} onChange={set('deadline_hours')} />
        </div>
      </div>

      <label>Notes for the holder</label>
      <textarea rows="3" value={form.description} onChange={set('description')} placeholder="Machine model, failure mode, where to find it…" />

      <PhotoInput file={file} setFile={setFile} />

      <Msg err={err} />
      <button className="btn" onClick={submit} disabled={busy || !form.name.trim()}>
        {busy ? 'Broadcasting…' : 'Broadcast request'}
      </button>
    </div>
  );
}
