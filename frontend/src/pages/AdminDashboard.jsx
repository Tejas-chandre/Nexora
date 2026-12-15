/**
 * Admin console — cluster analytics from GET /api/admin/summary and the
 * organisation registry from GET /api/admin/users, with live
 * suspend/reactivate controls. Organisations are active from onboarding;
 * administrators only intervene for security (suspension).
 */

import { useCallback, useState } from 'react';
import {
  ShieldCheck, Boxes, Siren, Timer, TrendingUp, Building2, ClipboardCheck, Users, Check, Ban,
} from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import { getAdminSummary, getAdminUsers, adminSuspend, adminReactivate } from '../services/catalogApi';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

function statusBadge(u) {
  if (u.role === 'admin') return <span className="badge">admin</span>;
  if (u.suspended) return <span className="badge err">suspended</span>;
  return <span className="badge ok">active</span>;
}

export default function AdminDashboard({ initialTab = 'overview' }) {
  const [tab, setTab] = useState(initialTab);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const summary = useApiRequest(getAdminSummary);
  const users = useApiRequest(getAdminUsers);

  const d = summary.data;

  const reloadUsers = users.reload;

  const act = useCallback(
    async (u, action) => {
      setBusyId(u.id);
      setActionError(null);
      try {
        if (action === 'suspend') await adminSuspend(u.id);
        else await adminReactivate(u.id);
        reloadUsers();
      } catch (err) {
        setActionError(err.message || 'Action failed');
      } finally {
        setBusyId(null);
      }
    },
    [reloadUsers]
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Admin console</h1>
          <p className="sub">
            Cluster-wide analytics and the organisation registry — active
            organisations can be suspended for security reasons.
          </p>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'overview'} className={`tab${tab === 'overview' ? ' on' : ''}`} onClick={() => setTab('overview')}>
            Overview
          </button>
          <button role="tab" aria-selected={tab === 'organisations'} className={`tab${tab === 'organisations' ? ' on' : ''}`} onClick={() => setTab('organisations')}>
            Organisations
          </button>
        </div>
      </div>

      {summary.error && <Alert kind="err">{summary.error.message}</Alert>}

      {tab === 'overview' && (
        <>
          {summary.loading && !d ? (
            <Spinner label="Loading cluster analytics…" />
          ) : d ? (
            <>
              <div className="stat-row">
                <Stat icon={Users} label="Organisations" value={d.users} />
                <Stat icon={Boxes} label="Available parts" value={d.available_parts} />
                <Stat icon={Siren} label="Open requests" value={d.open_requests} hint={`${d.pending} pending · ${d.reserved} reserved`} />
                <Stat
                  icon={Timer}
                  label="Avg time to match"
                  value={d.avg_time_to_found_min != null ? `${d.avg_time_to_found_min} min` : '—'}
                />
              </div>

              <div className="stat-row mt-4">
                <Stat icon={Siren} label="Picked up" value={d.picked_up} />
                <Stat icon={Siren} label="Closed" value={d.closed} />
                <Stat
                  icon={ClipboardCheck}
                  label="Stale listings"
                  value={d.unverified_parts_30d}
                  hint="not re-verified in 30+ days"
                />
                <Stat icon={ShieldCheck} label="Reserved now" value={d.reserved} />
              </div>

              <div className="admin-cols">
                <div className="panel">
                  <div className="panel-head">
                    <h3>
                      <TrendingUp size={16} /> Top searched terms
                    </h3>
                  </div>
                  {!d.top_searched_terms?.length ? (
                    <p className="small muted">No searches logged yet.</p>
                  ) : (
                    d.top_searched_terms.map((t) => (
                      <div key={t.term} className="rank-row">
                        <span className="small mono">{t.term}</span>
                        <span className="rank-count">{t.count}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="panel">
                  <div className="panel-head">
                    <h3>
                      <Building2 size={16} /> Organisations by inventory
                    </h3>
                  </div>
                  {!d.orgs_by_inventory?.length ? (
                    <p className="small muted">No listings yet.</p>
                  ) : (
                    d.orgs_by_inventory.map((o) => (
                      <div key={o.org_id} className="rank-row">
                        <span className="small">{o.org_name}</span>
                        <span className="rank-count">{o.available_parts}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : (
            <EmptyState icon={ShieldCheck} title="Analytics unavailable">
              The admin summary endpoint didn't return data. Check that the backend is
              running and the signed-in account has the admin role.
            </EmptyState>
          )}
        </>
      )}

      {tab === 'organisations' && (
        <>
          {actionError && <Alert kind="err">{actionError}</Alert>}
          {users.loading ? (
            <Spinner label="Loading organisations…" />
          ) : users.error ? (
            <Alert kind="err">{users.error.message}</Alert>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Organisation</th>
                    <th>Category</th>
                    <th>Location</th>
                    <th>Listings</th>
                    <th>Status</th>
                    <th aria-label="Actions"></th>
                  </tr>
                </thead>
                <tbody>
                  {(users.data?.users || []).map((u) => (
                    <tr key={u.id}>
                      <td data-label="Organisation">
                        {u.org_name || u.email || u.phone || u.id}
                        {u.onboarded === false && <div className="small muted">onboarding incomplete</div>}
                      </td>
                      <td data-label="Category">{u.org_type || '—'}</td>
                      <td data-label="Location">{[u.area, u.city].filter(Boolean).join(', ') || '—'}</td>
                      <td data-label="Listings">{u.parts ?? 0}</td>
                      <td data-label="Status">{statusBadge(u)}</td>
                      <td data-label="Actions">
                        {u.role !== 'admin' && (
                          <div className="row wrap">
                            {u.suspended ? (
                              <button
                                className="btn small"
                                disabled={busyId === u.id}
                                onClick={() => act(u, 'reactivate')}
                                title="Reactivate organisation"
                              >
                                <Check size={14} /> Reactivate
                              </button>
                            ) : (
                              <button
                                className="btn small ghost"
                                disabled={busyId === u.id}
                                onClick={() => act(u, 'suspend')}
                                title="Suspend organisation"
                              >
                                <Ban size={14} /> Suspend
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <div className="stat">
      <div className="label">
        <Icon size={15} /> {label}
      </div>
      <div className="value">{value ?? '—'}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
