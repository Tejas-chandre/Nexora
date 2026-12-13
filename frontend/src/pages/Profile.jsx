/**
 * Organisation profile.
 *
 * PENDING BACKEND: the profile fields below are what the auth/org backend
 * will provide (email, category, verification status). Inventory and
 * request history come from the live API where available.
 */

import { Link } from 'react-router-dom';
import { Building2, MapPin, Phone, Mail, BadgeCheck, Clock3, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApiRequest } from '../hooks/useApiRequest';
import { getMyParts, getMyRequests } from '../services/catalogApi';
import Alert from '../components/ui/Alert.jsx';

export default function Profile() {
  const { user, logout } = useAuth();
  const parts = useApiRequest(getMyParts);
  const reqs = useApiRequest(getMyRequests);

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
          </div>

          <Alert kind="info">
            Profile editing, and the buyer/supplier capability toggles, land with the
            auth/org backend phase.
          </Alert>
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
