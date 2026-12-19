/** Organisation profile, saved locations, and activity. */

import { Link } from 'react-router-dom';
import { useState } from 'react';
import {
  MapPin,
  Phone,
  Mail,
  BadgeCheck,
  Clock3,
  ArrowRight,
  Edit2,
  Check,
  X,
  ExternalLink,
  LocateFixed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getMyRequests } from '../services/catalogApi';
import { submitAddress } from '../services/authApi';
import Alert from '../components/ui/Alert.jsx';
import { getBrowserLocation } from '../lib/location';

const EMPTY_STATUS = { kind: '', text: '' };
const EMPTY_PROFILE_LOCATION = {
  city: '',
  state: '',
  pincode: '',
  address: '',
  locality: '',
  district: '',
};
const EMPTY_BUSINESS_LOCATION = {
  unit_number: '',
  address: '',
  locality: '',
  area: '',
  city: '',
  district: '',
  state: '',
  pincode: '',
  country: 'India',
  maps_url: '',
};

function profileLocationFromUser(user) {
  const location = user?.profileLocation || {};
  return {
    city: location.city || user?.city || '',
    state: location.state || user?.state || '',
    pincode: location.pincode || user?.pincode || '',
    address: location.address || '',
    locality: location.locality || '',
    district: location.district || '',
  };
}

function businessLocationFromUser(user) {
  const location = user?.businessLocation || {};
  return {
    unit_number: location.unitNumber || user?.unit_number || '',
    address: location.address || user?.address || '',
    locality: location.locality || user?.locality || '',
    area: location.area || user?.area || '',
    city: location.city || user?.city || '',
    district: location.district || user?.district || '',
    state: location.state || user?.state || '',
    pincode: location.pincode || user?.pincode || '',
    country: location.country || user?.country || 'India',
    maps_url: location.mapsUrl || user?.maps_url || '',
  };
}

function validManualLocation(location) {
  return Boolean(
    location.city.trim() &&
    location.state.trim() &&
    /^[1-9]\d{5}$/.test(location.pincode.trim())
  );
}

export default function Profile() {
  const { user, logout, updateUser } = useAuth();
  const [editingAddress, setEditingAddress] = useState(false);
  const [editingProfileLocation, setEditingProfileLocation] = useState(false);
  const [addressForm, setAddressForm] = useState(() => businessLocationFromUser(user));
  const [profileLocationForm, setProfileLocationForm] = useState(() => profileLocationFromUser(user));
  const [locationSource, setLocationSource] = useState('manual');
  const [profileLocationSource, setProfileLocationSource] = useState('manual');
  const [coordinates, setCoordinates] = useState(null);
  const [profileCoordinates, setProfileCoordinates] = useState(null);
  const [locationMessage, setLocationMessage] = useState(EMPTY_STATUS);
  const [profileLocationMessage, setProfileLocationMessage] = useState(EMPTY_STATUS);
  const [addressError, setAddressError] = useState('');
  const [profileLocationError, setProfileLocationError] = useState('');
  const [businessGpsLoading, setBusinessGpsLoading] = useState(false);
  const [profileGpsLoading, setProfileGpsLoading] = useState(false);
  const [businessSaving, setBusinessSaving] = useState(false);
  const [profileLocationSaving, setProfileLocationSaving] = useState(false);
  const parts = useApiRequest(getMyParts);
  const reqs = useApiRequest(getMyRequests);

  async function captureLocation(kind) {
    const isProfile = kind === 'profile';
    const setLoading = isProfile ? setProfileGpsLoading : setBusinessGpsLoading;
    const setMessage = isProfile ? setProfileLocationMessage : setLocationMessage;
    setMessage(EMPTY_STATUS);
    setLoading(true);
    try {
      const {
        coordinates: nextCoordinates,
        location: detectedLocation,
        reverseGeocodeError,
      } = await getBrowserLocation();
      const location = detectedLocation || {};
      const missing = [
        !location.city && 'city',
        !location.state && 'state',
        !/^[1-9]\d{5}$/.test(location.pincode) && '6-digit PIN code',
      ].filter(Boolean);

      if (isProfile) {
        setProfileCoordinates(nextCoordinates);
        setProfileLocationSource('gps');
        setProfileLocationForm((current) => ({
          city: location.city || current.city,
          state: location.state || current.state,
          pincode: location.pincode || current.pincode,
          address: location.displayName || location.address || current.address,
          locality: location.locality || current.locality,
          district: location.district || current.district,
        }));
      } else {
        setCoordinates(nextCoordinates);
        setLocationSource('gps');
        setAddressForm((current) => ({
          ...EMPTY_BUSINESS_LOCATION,
          ...current,
          unit_number: location.unitNumber || current.unit_number,
          address: location.displayName || location.address || current.address,
          locality: location.locality || current.locality,
          area: location.locality || current.area,
          city: location.city || current.city,
          district: location.district || current.district,
          state: location.state || current.state,
          pincode: location.pincode || current.pincode,
          country: location.country || current.country || 'India',
        }));
      }

      setMessage(reverseGeocodeError
        ? {
            kind: 'warn',
            text: `GPS captured, but the address lookup failed. ${reverseGeocodeError} Enter city, state, and PIN code if available; GPS can still be saved.`,
          }
        : missing.length
        ? {
            kind: 'warn',
            text: `Location found, but the address lookup did not include ${missing.join(', ')}. Enter the missing details if available; GPS can still be saved.`,
          }
        : {
            kind: 'ok',
            text: 'Current location and address found. Save to update this location.',
          });
    } catch (error) {
      setMessage({ kind: 'err', text: error.message || 'Could not get your location.' });
    } finally {
      setLoading(false);
    }
  }

  function changeProfileLocation(next) {
    setProfileLocationForm(next);
    if (profileLocationSource !== 'gps' || !profileCoordinates) {
      setProfileLocationSource('manual');
      setProfileCoordinates(null);
    }
    setProfileLocationMessage(EMPTY_STATUS);
  }

  function changeBusinessLocation(next) {
    setAddressForm(next);
    setLocationSource('manual');
    setCoordinates(null);
    setLocationMessage(EMPTY_STATUS);
  }

  async function saveProfileLocation() {
    const gpsLocationValid =
      profileLocationSource === 'gps' &&
      Boolean(profileCoordinates) &&
      (!profileLocationForm.pincode.trim() || /^[1-9]\d{5}$/.test(profileLocationForm.pincode.trim()));
    if (!gpsLocationValid && !validManualLocation(profileLocationForm)) {
      setProfileLocationError('Enter a city, state, and valid 6-digit PIN code.');
      return;
    }
    setProfileLocationError('');
    setProfileLocationSaving(true);
    try {
      const saved = await submitAddress({
        city: profileLocationForm.city.trim(),
        state: profileLocationForm.state.trim(),
        pincode: profileLocationForm.pincode.trim(),
        address: profileLocationForm.address.trim(),
        locality: profileLocationForm.locality.trim(),
        district: profileLocationForm.district.trim(),
        country: 'India',
        locationType: 'profile',
        locationSource: profileLocationSource,
        ...(profileLocationSource === 'gps' && profileCoordinates
          ? { lat: profileCoordinates.latitude, lng: profileCoordinates.longitude }
          : {}),
      });
      if (saved?.user) updateUser(saved.user);
      setEditingProfileLocation(false);
      setProfileLocationMessage({ kind: 'ok', text: 'Saved search location updated.' });
    } catch (error) {
      setProfileLocationError(error.message || 'Failed to save your search location.');
    } finally {
      setProfileLocationSaving(false);
    }
  }

  async function saveBusinessLocation() {
    if (!validManualLocation(addressForm)) {
      setAddressError('Enter a city, state, and valid 6-digit PIN code.');
      return;
    }
    setAddressError('');
    setBusinessSaving(true);
    try {
      const saved = await submitAddress({
        orgName: user?.org_name,
        city: addressForm.city.trim(),
        area: addressForm.area.trim(),
        address: addressForm.address.trim(),
        unitNumber: addressForm.unit_number.trim(),
        locality: addressForm.locality.trim(),
        district: addressForm.district.trim(),
        state: addressForm.state.trim(),
        pincode: addressForm.pincode.trim(),
        country: addressForm.country.trim(),
        mapsUrl: addressForm.maps_url.trim(),
        locationType: 'business',
        locationSource,
        ...(locationSource === 'gps' && coordinates
          ? { lat: coordinates.latitude, lng: coordinates.longitude }
          : {}),
      });
      if (saved?.user) updateUser(saved.user);
      setEditingAddress(false);
      setLocationMessage({ kind: 'ok', text: 'Shop / Factory location updated.' });
    } catch (error) {
      setAddressError(error.message || 'Failed to save the business location.');
    } finally {
      setBusinessSaving(false);
    }
  }

  const category = {
    factory: 'Factory / Manufacturing Unit',
    dealer: 'Spare-parts Dealer',
    repair_shop: 'Repair and Maintenance Workshop',
    admin: 'Platform administrator',
  }[user?.org_category || user?.org_type] || 'Organisation';
  const businessAddress = businessLocationFromUser(user);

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
              label="Profile location"
              value={[user?.profileLocation?.city || user?.city, user?.profileLocation?.state || user?.state]
                .filter(Boolean).join(', ') || 'Not set'}
            />
            <SpecRow
              icon={BadgeCheck}
              label="Verification"
              value={user?.role === 'admin' ? 'Administrator' : 'Administrator review'}
            />

            <LocationCard
              title="Saved search location"
              summary={(
                <div>
                  <div>
                    {[
                      user?.profileLocation?.city || user?.city,
                      user?.profileLocation?.state || user?.state,
                      user?.profileLocation?.pincode || user?.pincode,
                    ].filter(Boolean).join(', ') || 'Not set'}
                  </div>
                  {user?.profileLocation?.address && (
                    <p className="small muted">{user.profileLocation.address}</p>
                  )}
                  {user?.profileLocation?.source === 'gps' && (
                    <p className="small muted">
                      GPS location saved
                      {Number.isFinite(user.profileLocation.latitude) &&
                      Number.isFinite(user.profileLocation.longitude)
                        ? ` (${user.profileLocation.latitude}, ${user.profileLocation.longitude})`
                        : ''}
                    </p>
                  )}
                </div>
              )}
              editing={editingProfileLocation}
              onEdit={() => {
                setProfileLocationForm(profileLocationFromUser(user));
                setProfileLocationError('');
                setProfileLocationMessage(EMPTY_STATUS);
                setEditingProfileLocation(true);
              }}
              onCancel={() => {
                setEditingProfileLocation(false);
                setProfileLocationError('');
              }}
              onSave={saveProfileLocation}
              saving={profileLocationSaving}
              error={profileLocationError}
              status={profileLocationMessage}
            >
              {editingProfileLocation && (
                <LocationForm
                  type="profile"
                  form={profileLocationForm}
                  onChange={changeProfileLocation}
                  onUseGps={() => captureLocation('profile')}
                  gpsLoading={profileGpsLoading}
                  allowGpsOnly={profileLocationSource === 'gps' && Boolean(profileCoordinates)}
                  status={profileLocationMessage}
                />
              )}
            </LocationCard>

            <LocationCard
              title="Shop / Factory address"
              summary={<AddressViewBlock addr={businessAddress} />}
              editing={editingAddress}
              onEdit={() => {
                setAddressForm(businessLocationFromUser(user));
                setAddressError('');
                setLocationMessage(EMPTY_STATUS);
                setEditingAddress(true);
              }}
              onCancel={() => {
                setEditingAddress(false);
                setAddressError('');
              }}
              onSave={saveBusinessLocation}
              saving={businessSaving}
              error={addressError}
              status={locationMessage}
            >
              {editingAddress && (
                <LocationForm
                  type="business"
                  form={addressForm}
                  onChange={changeBusinessLocation}
                  onUseGps={() => captureLocation('business')}
                  gpsLoading={businessGpsLoading}
                  status={locationMessage}
                />
              )}
            </LocationCard>

            <Alert kind="info">
              Your exact profile coordinates are private. Discover uses the shop / factory location for seller distances and shows only its city and state.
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

function LocationCard({
  title,
  summary,
  editing,
  onEdit,
  onCancel,
  onSave,
  saving,
  error,
  status,
  children,
}) {
  return (
    <section className="profile-location-card">
      <header className="profile-location-heading">
        <h4>{title}</h4>
        {!editing && (
          <button className="btn small ghost" type="button" onClick={onEdit}>
            <Edit2 size={15} /> Edit
          </button>
        )}
      </header>
      {editing ? (
        <>
          {children}
          {error && <Alert kind="err">{error}</Alert>}
          <div className="profile-location-actions">
            <button className="btn small ghost" type="button" onClick={onCancel} disabled={saving}>
              <X size={15} /> Cancel
            </button>
            <button className="btn small" type="button" onClick={onSave} disabled={saving}>
              <Check size={15} /> {saving ? 'Saving…' : 'Save location'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="profile-location-summary">{summary}</div>
          {status.text && <Alert kind={status.kind}>{status.text}</Alert>}
        </>
      )}
    </section>
  );
}

function LocationForm({ type, form, onChange, onUseGps, gpsLoading, status, allowGpsOnly = false }) {
  const isProfile = type === 'profile';
  const fields = isProfile
    ? [
        { name: 'city', label: 'City', required: true },
        { name: 'state', label: 'State', required: true },
        { name: 'pincode', label: 'PIN code', required: true, inputMode: 'numeric', maxLength: 6 },
        { name: 'address', label: 'Street address / landmark' },
        { name: 'locality', label: 'Area / locality' },
        { name: 'district', label: 'District' },
      ]
    : [
        { name: 'unit_number', label: 'Building / unit number' },
        { name: 'address', label: 'Street address' },
        { name: 'locality', label: 'Locality' },
        { name: 'area', label: 'Area / industrial zone' },
        { name: 'city', label: 'City', required: true },
        { name: 'district', label: 'District' },
        { name: 'state', label: 'State', required: true },
        { name: 'pincode', label: 'PIN code', required: true, inputMode: 'numeric', maxLength: 6 },
        { name: 'country', label: 'Country' },
        { name: 'maps_url', label: 'Maps URL', type: 'url' },
      ];

  return (
    <div className="profile-location-form">
      <div className="profile-location-gps-row">
        <button
          className="btn small secondary"
          type="button"
          onClick={onUseGps}
          disabled={gpsLoading}
        >
          <LocateFixed size={15} />
          {gpsLoading ? 'Getting location…' : 'Use current location'}
        </button>
        {gpsLoading && <span className="small muted" role="status">Getting GPS location and address…</span>}
      </div>
      {status.text && (
        <div className="profile-location-form-status">
          <Alert kind={status.kind}>{status.text}</Alert>
        </div>
      )}
      <div className="profile-location-fields">
        {fields.map(({ name, label, required, inputMode, maxLength, type: inputType }) => {
          const fieldRequired = required && !(isProfile && allowGpsOnly);
          return (
            <label className="profile-location-field" key={name}>
              <span>{label}{fieldRequired && <span className="req"> *</span>}</span>
              <input
                className="input profile-location-input"
                type={inputType || 'text'}
                inputMode={inputMode}
                maxLength={maxLength}
                autoComplete={name === 'pincode' ? 'postal-code' : undefined}
                value={form[name] || ''}
                onChange={(event) => onChange({ ...form, [name]: event.target.value })}
                required={fieldRequired}
              />
            </label>
          );
        })}
      </div>
      <p className="profile-location-hint">
        GPS is requested only when you press the button. Manual addresses are checked with OpenStreetMap Nominatim.
      </p>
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
