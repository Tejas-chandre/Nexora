/**
 * Organisation profile.
 *
 * PENDING BACKEND: the profile fields below are what the auth/org backend
 * will provide (email, category, verification status). Inventory and
 * request history come from the live API where available.
 */

import { Link } from 'react-router-dom';
import { useState } from 'react';
import { MapPin, Phone, Mail, BadgeCheck, Clock3, ArrowRight, Edit2, Check, X, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getMyRequests } from '../services/catalogApi';
import { submitAddress } from '../services/authApi';
import Alert from '../components/ui/Alert.jsx';

export default function Profile() {
  const { user, logout, updateUser } = useAuth();
  const [editingAddress, setEditingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState({
    unit_number: user?.unit_number || '',
    address: user?.address || '',
    locality: user?.locality || '',
    area: user?.area || '',
    city: user?.city || '',
    district: user?.district || '',
    state: user?.state || '',
    pincode: user?.pincode || '',
    country: user?.country || 'India',
    maps_url: user?.maps_url || '',
  });
  const parts = useApiRequest(getMyParts);
  const reqs = useApiRequest(getMyRequests);

  const saveAddress = async () => {
    try {
      const savedUser = await submitAddress({
        orgName: user?.org_name,
        city: addressForm.city,
        area: addressForm.area,
        address: addressForm.address,
        unitNumber: addressForm.unit_number,
        locality: addressForm.locality,
        district: addressForm.district,
        state: addressForm.state,
        pincode: addressForm.pincode,
        country: addressForm.country,
        mapsUrl: addressForm.maps_url,
      });
      if (savedUser && savedUser.user) updateUser(savedUser.user);
      setEditingAddress(false);
    } catch (err) {
      alert('Failed to save address. Try again.');
    }
  };

  const category = {
    factory: 'Factory / Manufacturing Unit',
    dealer: 'Spare-parts Dealer',
    repair_shop: 'Repair and Maintenance Workshop',
    admin: 'Platform administrator',
  }[user?.org_category || user?.org_type] || 'Organisation';

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Organisation profile</h1>
          <p className="sub">Your identity on the network — shown to organisations you trade with.</p>
        </div>
        <button className="btn small secondary" onClick={logout}>Sign out</button>
      </div>

      <div className="profile-grid">
        <div className="panel">
          <div className="profile-head">
            <div className="org-avatar big">
              {(user?.org_name || user?.email || '?').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="profile-name">{user?.org_name || user?.email || 'Organisation'}</div>
              <div className="muted small">{category}</div>
            </div>
          </div>

          <div className="mt-4">
            <SpecRow icon={Mail} label="Email" value={user?.email || '—'} />
            <SpecRow icon={Phone} label="Contact phone" value={user?.contact_phone || user?.phone || '—'} />
            <SpecRow
              icon={MapPin}
              label="Location"
              value={[user?.area, user?.city].filter(Boolean).join(', ') || 'Not set'}
            />
            <SpecRow
              icon={BadgeCheck}
              label="Verification"
              value={user?.role === 'admin' ? 'Administrator' : 'Administrator review'}
            />

            <div className="address-section mt-4">
              <div className="section-head">
                <h4>Address</h4>
                {editingAddress ? (
                  <>
                    <button className="btn small ghost" onClick={() => setEditingAddress(false)}>
                      <X size={16} /> Cancel
                    </button>
                    <button className="btn small" onClick={saveAddress}>
                      <Check size={16} /> Save
                    </button>
                  </>
                ) : (
                  <button className="btn small ghost" onClick={() => setEditingAddress(true)}>
                    <Edit2 size={16} /> Edit
                  </button>
                )}
              </div>
              {editingAddress ? (
                <AddressEditForm form={addressForm} onChange={setAddressForm} />
              ) : (
                <AddressViewBlock addr={user} />
              )}
            </div>

            <Alert kind="info">
              Profile editing, and the buyer/supplier capability toggles, land with the
              auth/org backend phase.
            </Alert>
          </div>
        </div>

        <div>
          <div className="panel">
            <div className="panel-head">
              <h3>Activity</h3>
            </div>
            <div className="activity-row">
              <span className="activity-num">{parts.data?.parts?.length ?? '…'}</span>
              <div className="grow">
                <div className="small">Parts listed</div>
                <Link to="/inventory" className="tiny">
                  Manage inventory <ArrowRight size={11} style={{ verticalAlign: '-1px' }} />
                </Link>
              </div>
            </div>
            <div className="activity-row">
              <span className="activity-num">{reqs.data?.requests?.length ?? '…'}</span>
              <div className="grow">
                <div className="small">Requests broadcast</div>
                <Link to="/requests" className="tiny">
                  View requests <ArrowRight size={11} style={{ verticalAlign: '-1px' }} />
                </Link>
              </div>
            </div>
            <div className="activity-row">
              <span className="activity-num">—</span>
              <div className="grow">
                <div className="small">Completed handovers</div>
                <Link to="/transactions" className="tiny">
                  View transactions <ArrowRight size={11} style={{ verticalAlign: '-1px' }} />
                </Link>
              </div>
            </div>
          </div>

          <div className="panel mt-4">
            <div className="panel-head">
              <h3>
                <Clock3 size={16} /> Member since
              </h3>
            </div>
            <p className="small muted">
              {user?.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SpecRow({ icon: Icon, label, value }) {
  return (
    <div className="spec-row">
      <span className="spec-label">
        <Icon size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
        {label}
      </span>
      <span className="spec-value">{value}</span>
    </div>
  );
}

function AddressViewBlock({ addr }) {
  const addressParts = [
    addr?.unit_number,
    addr?.address,
    addr?.locality || addr?.area,
    addr?.city,
    addr?.district,
    addr?.state,
    addr?.pincode,
    addr?.country,
  ].filter(Boolean);

  return (
    <div className="address-card">
      <div className="address-card-label">
        <MapPin size={14} />
        <span>Shop / Factory address</span>
      </div>
      <p className="address-card-value">
        {addressParts.length > 0 ? addressParts.join(', ') : 'Not set'}
      </p>
      {addr?.maps_url && (
        <a className="address-maps-link" href={addr.maps_url} target="_blank" rel="noopener noreferrer">
          View on Maps
          <ExternalLink size={13} />
        </a>
      )}
    </div>
  );
}

const ADDRESS_FIELDS = [
  { name: 'unit_number', label: 'Unit / Building number' },
  { name: 'address', label: 'Street address' },
  { name: 'locality', label: 'Area / Locality' },
  { name: 'area', label: 'Area / Neighborhood (legacy)' },
  { name: 'city', label: 'City' },
  { name: 'district', label: 'District' },
  { name: 'state', label: 'State' },
  { name: 'pincode', label: 'Pincode' },
  { name: 'country', label: 'Country' },
  { name: 'maps_url', label: 'Maps URL' },
];

function AddressEditForm({ form, onChange }) {
  return (
    <div className="address-form">
      {ADDRESS_FIELDS.map(({ name, label }) => (
        <div key={name}>
          <label className="form-label">{label}</label>
          <input
            className="form-input"
            value={form[name] || ''}
            onChange={(e) => onChange({ ...form, [name]: e.target.value })}
          />
        </div>
      ))}
    </div>
  );
}
