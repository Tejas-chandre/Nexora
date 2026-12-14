import { useEffect, useState } from 'react';
import { Users, Building, FileText, Calendar, TrendingUp, Box, AlertTriangle, CheckCircle } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import { adminApi } from '../services/api.js';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [partsByCondition, setPartsByCondition] = useState([]);
  const [requestsByUrgency, setRequestsByUrgency] = useState([]);
  const [orgsByType, setOrgsByType] = useState([]);
  const [recentActivity, setRecentActivity] = useState({ requests: [], parts: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchDashboard() {
      try {
        const data = await adminApi.get('/admin/dashboard');
        setStats(data.stats);
        setPartsByCondition(data.partsByCondition);
        setRequestsByUrgency(data.requestsByUrgency);
        setOrgsByType(data.orgsByType);
        setRecentActivity(data.recentActivity);
      } catch (err) {
        console.error('Failed to load dashboard:', err);
        setError('Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    }
    fetchDashboard();
  }, []);

  if (loading) {
    return (
      <div className="dashboard">
        <h1 className="page-title">Dashboard</h1>
        <div className="text-center py-12 text-muted">Loading dashboard...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard">
        <h1 className="page-title">Dashboard</h1>
        <div className="text-center py-12 text-danger">{error}</div>
      </div>
    );
  }

  const statCards = [
    { title: 'Total Organizations', value: stats?.totalOrganizations || 0, change: stats?.verifiedOrganizations ? `+${stats.verifiedOrganizations} verified` : '', icon: Building, color: 'accent' },
    { title: 'Total Parts', value: stats?.totalParts || 0, change: stats?.availableParts ? `${stats.availableParts} available` : '', icon: Box, color: 'blue' },
    { title: 'Open Requests', value: stats?.openRequests || 0, change: stats?.pendingRequests ? `${stats.pendingRequests} pending` : '', icon: AlertTriangle, color: 'orange' },
    { title: 'Completed Requests', value: stats?.pickedUpRequests + stats?.closedRequests || 0, change: stats?.closedRequests ? `${stats.closedRequests} closed` : '', icon: CheckCircle, color: 'green' },
  ];

  return (
    <div className="dashboard">
      <h1 className="page-title">Dashboard</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {statCards.map(stat => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title}>
              <Card.Body>
                <div className="stat-card">
                  <div className={`stat-icon stat-icon-${stat.color}`}>
                    <Icon size={24} />
                  </div>
                  <div className="stat-content">
                    <p className="stat-label">{stat.title}</p>
                    <p className="stat-value">{stat.value}</p>
                    <p className="stat-change">{stat.change}</p>
                  </div>
                </div>
              </Card.Body>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <Card>
          <Card.Header>
            <h2>Parts by Condition</h2>
          </Card.Header>
          <Card.Body>
            {partsByCondition.length === 0 ? (
              <p className="text-muted">No parts data</p>
            ) : (
              <div className="space-y-3">
                {partsByCondition.map(p => (
                  <div key={p.condition} className="flex justify-between items-center py-2 border-b border-border last:border-0">
                    <span className="text-muted capitalize">{p.condition}</span>
                    <span className="font-semibold">{p.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <h2>Requests by Urgency</h2>
          </Card.Header>
          <Card.Body>
            {requestsByUrgency.length === 0 ? (
              <p className="text-muted">No requests data</p>
            ) : (
              <div className="space-y-3">
                {requestsByUrgency.map(r => (
                  <div key={r.urgency} className="flex justify-between items-center py-2 border-b border-border last:border-0">
                    <span className="text-muted capitalize">{r.urgency}</span>
                    <span className="font-semibold">{r.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Card.Body>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <Card>
          <Card.Header>
            <h2>Organizations by Type</h2>
          </Card.Header>
          <Card.Body>
            {orgsByType.length === 0 ? (
              <p className="text-muted">No organization data</p>
            ) : (
              <div className="space-y-3">
                {orgsByType.map(o => (
                  <div key={o.type} className="flex justify-between items-center py-2 border-b border-border last:border-0">
                    <span className="text-muted capitalize">{o.type}</span>
                    <span className="font-semibold">{o.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <h2>System Overview</h2>
          </Card.Header>
          <Card.Body>
            <div className="space-y-3">
              <div className="flex justify-between items-center py-2 border-b border-border">
                <span className="text-muted">Verified Organizations</span>
                <span className="font-semibold text-success">{stats?.verifiedOrganizations || 0}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-border">
                <span className="text-muted">Unverified Organizations</span>
                <span className="font-semibold text-warning">{stats?.unverifiedOrganizations || 0}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-border">
                <span className="text-muted">Pending Requests</span>
                <span className="font-semibold">{stats?.pendingRequests || 0}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-border">
                <span className="text-muted">Reserved Requests</span>
                <span className="font-semibold">{stats?.reservedRequests || 0}</span>
              </div>
              <div className="flex justify-between items-center py-2">
                <span className="text-muted">Picked Up</span>
                <span className="font-semibold">{stats?.pickedUpRequests || 0}</span>
              </div>
            </div>
          </Card.Body>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <Card.Header>
            <h2>Recent Requests</h2>
          </Card.Header>
          <Card.Body>
            {recentActivity.requests.length === 0 ? (
              <p className="text-muted">No recent requests</p>
            ) : (
              <div className="space-y-3">
                {recentActivity.requests.map(r => (
                  <div key={r.id} className="flex justify-between items-center py-2 border-b border-border last:border-0">
                    <div>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-sm text-muted">{r.orgName} ({r.orgType})</p>
                    </div>
                    <div className="text-right">
                      <span className={`badge ${r.urgency === 'critical' ? 'badge-danger' : r.urgency === 'high' ? 'badge-warning' : 'badge-info'}`}>
                        {r.urgency}
                      </span>
                      <span className={`badge ml-2 ${r.status === 'pending' ? 'badge-warning' : r.status === 'reserved' ? 'badge-info' : r.status === 'picked_up' ? 'badge-success' : 'badge-muted'}`}>
                        {r.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <h2>Recent Parts Added</h2>
          </Card.Header>
          <Card.Body>
            {recentActivity.parts.length === 0 ? (
              <p className="text-muted">No recent parts</p>
            ) : (
              <div className="space-y-3">
                {recentActivity.parts.map(p => (
                  <div key={p.id} className="flex justify-between items-center py-2 border-b border-border last:border-0">
                    <div>
                      <p className="font-medium">{p.name} ({p.partNo})</p>
                      <p className="text-sm text-muted">{p.orgName} ({p.orgType})</p>
                    </div>
                    <div className="text-right">
                      <span className={`badge ${p.status === 'available' ? 'badge-success' : 'badge-muted'}`}>
                        {p.status}
                      </span>
                      <span className={`badge ml-2 ${p.condition === 'new' ? 'badge-success' : p.condition === 'refurbished' ? 'badge-info' : 'badge-warning'}`}>
                        {p.condition}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card.Body>
        </Card>
      </div>
    </div>
  );
}