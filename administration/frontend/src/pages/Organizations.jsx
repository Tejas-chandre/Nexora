import { useEffect, useState } from 'react';
import { Building, Users, Mail, Plus, Search, MoreVertical, Edit, Trash2, Eye } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import { adminApi } from '../services/api.js';

export default function Organizations() {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    async function fetchOrganizations() {
      try {
        const data = await adminApi.get('/organizations');
        setOrgs(data.organizations || []);
      } catch (err) {
        console.error('Failed to load organizations:', err);
        setError('Failed to load organizations');
      } finally {
        setLoading(false);
      }
    }
    fetchOrganizations();
  }, []);

  const filteredOrgs = orgs.filter(org => {
    const matchesSearch = org.org_name?.toLowerCase().includes(search.toLowerCase()) ||
      org.email?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || org.status?.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesStatus;
  });

  const totalOrgs = orgs.length;
  const activeOrgs = orgs.filter(o => o.status === 'Active').length;
  const totalAdmins = orgs.reduce((sum, o) => sum + (o.adminCount || 0), 0);
  const pendingInvites = orgs.filter(o => o.status === 'Pending').length;

  return (
    <div className="organizations">
      <div className="page-header flex flex-row justify-between items-center mb-6">
        <h1 className="page-title">Organizations</h1>
        <Button icon={Plus} variant="default">
          Add Organization
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mb-6">
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon stat-icon-accent">
                <Building size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Total Organizations</p>
                <p className="stat-value">{totalOrgs}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon stat-icon-blue">
                <Users size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Total Admins</p>
                <p className="stat-value">{totalAdmins}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon stat-icon-orange">
                <Mail size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Pending Invitations</p>
                <p className="stat-value">{pendingInvites}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon stat-icon-green">
                <Building size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Active Organizations</p>
                <p className="stat-value">{activeOrgs}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
      </div>

      <Card>
        <Card.Header>
          <div className="flex flex-row items-center justify-between w-full">
            <h2>Organization List</h2>
            <div className="flex flex-row gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={18} />
                <Input
                  placeholder="Search organizations..."
                  className="w-64 pl-10"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="pending">Pending</option>
              </select>
            </div>
          </div>
        </Card.Header>
        <Card.Body>
          {loading ? (
            <div className="text-center py-8 text-muted">Loading organizations...</div>
          ) : error ? (
            <div className="text-center py-8 text-danger">{error}</div>
          ) : filteredOrgs.length === 0 ? (
            <div className="text-center py-8 text-muted">No organizations found</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Admins</th>
                    <th>Parts</th>
                    <th>Verified</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrgs.map(org => (
                    <tr key={org.id || org._id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="avatar">
                            {org.org_name?.charAt(0) || '?'}
                          </div>
                          {org.org_name}
                        </div>
                      </td>
                      <td>{org.email}</td>
                      <td>
                        <span className="badge badge-info">{org.org_type || 'Unknown'}</span>
                      </td>
                      <td>
                        <span className={`badge ${org.status === 'Active' ? 'badge-success' : org.status === 'Suspended' ? 'badge-danger' : 'badge-warning'}`}>
                          {org.status}
                        </span>
                      </td>
                      <td>{org.adminCount || 0}</td>
                      <td>{org.availableParts || 0}</td>
                      <td>
                        <span className={org.email_verified ? 'text-success' : 'text-warning'}>
                          {org.email_verified ? '✓ Verified' : '✗ Unverified'}
                        </span>
                      </td>
                      <td>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" icon={Eye}>
                            View
                          </Button>
                          <Button size="sm" variant="outline" icon={Edit}>
                            Edit
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card.Body>
      </Card>
    </div>
  );
}