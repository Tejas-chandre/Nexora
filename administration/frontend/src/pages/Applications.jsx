import { useState, useEffect } from 'react';
import { FileText, Calendar, User, CheckSquare, Search, Filter, ChevronDown } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import Select from '../components/ui/Select.jsx';
import Badge from '../components/ui/Badge.jsx';
import { adminApi } from '../services/api.js';

const STATUS_BADGE = {
  Pending: 'badge-warning',
  Approved: 'badge-success',
  Active: 'badge-success',
  Submitted: 'badge-primary',
  'Under Review': 'badge-info',
  Rejected: 'badge-danger',
};

const TYPE_BADGE = {
  'Supplier Registration': 'badge-primary',
  'Product Listing': 'badge-info',
  'Verification Documents': 'badge-warning',
};

export default function Applications() {
  const [applications, setApplications] = useState([]);
  const [stats, setStats] = useState({
    totalApplications: 0,
    thisMonth: 0,
    activeOrganizations: 0,
    completed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All Types');

  const fetchApplications = async () => {
    try {
      setLoading(true);
      const data = await adminApi.get('/admin/applications');
      setApplications(data.applications || []);
      setStats(data.stats || {});
    } catch (err) {
      setError(err.message);
      console.error('Failed to fetch applications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApplications();
  }, []);

  const filteredApplications = applications.filter(app => {
    const matchesSearch = app.org.toLowerCase().includes(search.toLowerCase()) ||
      (app.partName && app.partName.toLowerCase().includes(search.toLowerCase())) ||
      (app.partNo && app.partNo.toLowerCase().includes(search.toLowerCase()));
    const matchesType = typeFilter === 'All Types' || app.type === typeFilter;
    return matchesSearch && matchesType;
  });

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const getStatusBadge = (status) => STATUS_BADGE[status] || 'badge-secondary';
  const getTypeBadge = (type) => TYPE_BADGE[type] || 'badge-secondary';

  return (
    <div className="applications">
      <div className="page-header flex flex-row justify-between items-center mb-6">
        <h1 className="page-title">Applications</h1>
        <div className="flex flex-row gap-2">
          <Button size="sm" variant="outline" onClick={fetchApplications} disabled={loading}>
            <FileText size={16} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger mb-6" role="alert">
          {error}
          <Button variant="ghost" size="sm" className="ml-2" onClick={fetchApplications}>
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mb-6">
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon">
                <FileText size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Total Applications</p>
                <p className="stat-value">{stats.totalApplications || 0}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon">
                <Calendar size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">This Month</p>
                <p className="stat-value">{stats.thisMonth || 0}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon">
                <User size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Active Organizations</p>
                <p className="stat-value">{stats.activeOrganizations || 0}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
        <Card>
          <Card.Body>
            <div className="stat-card">
              <div className="stat-icon">
                <CheckSquare size={24} />
              </div>
              <div className="stat-content">
                <p className="stat-label">Completed</p>
                <p className="stat-value">{stats.completed || 0}</p>
              </div>
            </div>
          </Card.Body>
        </Card>
      </div>

      <Card>
        <Card.Header>
          <div className="flex flex-row items-center justify-between w-full">
            <h2>Application List</h2>
            <div className="flex flex-row gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={18} />
                <Input
                  placeholder="Search applications..."
                  className="w-64 pl-10"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
              <Select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
                <option>All Types</option>
                <option>Supplier Registration</option>
                <option>Product Listing</option>
                <option>Verification Documents</option>
              </Select>
            </div>
          </div>
        </Card.Header>
        <Card.Body>
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="spinner" />
            </div>
          ) : filteredApplications.length === 0 ? (
            <div className="text-center py-8 text-muted">
              No applications found
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Type</th>
                    <th>Submitted</th>
                    <th>Applicants</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApplications.map(app => (
                    <tr key={app.id}>
                      <td>
                        <div>
                          <p className="font-medium">{app.org}</p>
                          {app.partName && <p className="text-sm text-muted">Part: {app.partName}</p>}
                          {app.partNo && <p className="text-sm text-muted">Part No: {app.partNo}</p>}
                        </div>
                      </td>
                      <td>
                        <Badge className={getTypeBadge(app.type)}>{app.type}</Badge>
                      </td>
                      <td>{formatDate(app.submitted)}</td>
                      <td>{app.applicants}</td>
                      <td>
                        <Badge className={getStatusBadge(app.status)}>{app.status}</Badge>
                      </td>
                      <td>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline">
                            View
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