import { useEffect, useState } from 'react';
import { Users, Plus, Search, Mail, UserPlus, Eye, Loader2 } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { adminApi, authApi } from '../services/api.js';

export default function Administrators() {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    fetchAdmins();
  }, []);

  async function fetchAdmins() {
    try {
      setLoading(true);
      const data = await authApi.getAdmins();
      setAdmins(data.administrators || []);
    } catch (err) {
      console.error('Failed to load administrators:', err);
      setError('Failed to load administrators');
    } finally {
      setLoading(false);
    }
  }

  function validateForm() {
    const errors = {};
    if (!formData.name.trim()) errors.name = 'Full name is required';
    if (!formData.email.trim()) errors.email = 'Email address is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) errors.email = 'Enter a valid email address';
    if (!formData.password) errors.password = 'Password is required';
    else if (formData.password.length < 8) errors.password = 'Password must be at least 8 characters';
    if (formData.password !== formData.confirmPassword) errors.confirmPassword = 'Passwords do not match';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitError(null);

    if (!validateForm()) return;

    setSubmitting(true);
    try {
      await authApi.createAdmin({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        confirmPassword: formData.confirmPassword,
      });
      setModalOpen(false);
      setFormData({ name: '', email: '', password: '', confirmPassword: '' });
      setFormErrors({});
      await fetchAdmins();
    } catch (err) {
      setSubmitError(err.message || 'Failed to create administrator');
    } finally {
      setSubmitting(false);
    }
  }

  function openModal() {
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setFormData({ name: '', email: '', password: '', confirmPassword: '' });
    setFormErrors({});
    setSubmitError(null);
  }

  const filteredAdmins = admins.filter(admin =>
    admin.name?.toLowerCase().includes(search.toLowerCase()) ||
    admin.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="administrators">
      <div className="page-header flex flex-row justify-between items-center mb-6">
        <h1 className="page-title">Administrators</h1>
        <Button icon={UserPlus} variant="default" onClick={openModal}>
          Add Administrator
        </Button>
      </div>

      <Card>
        <Card.Header>
          <div className="flex flex-row items-center justify-between w-full">
            <h2>Administrator List</h2>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={18} />
              <Input
                placeholder="Search administrators..."
                className="w-64 pl-10"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </Card.Header>
        <Card.Body>
          {loading ? (
            <div className="text-center py-8 text-muted">
              <Loader2 className="animate-spin mx-auto mb-2" size={24} />
              Loading administrators...
            </div>
          ) : error ? (
            <div className="text-center py-8 text-danger">{error}</div>
          ) : filteredAdmins.length === 0 ? (
            <div className="text-center py-8 text-muted">No administrators found</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Created By</th>
                    <th>Created At</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAdmins.map(admin => (
                    <tr key={admin.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="avatar">
                            <Users size={16} />
                          </div>
                          {admin.name}
                        </div>
                      </td>
                      <td>{admin.email}</td>
                      <td>
                        {admin.created_by ? (
                          <div>
                            <p>{admin.created_by.name}</p>
                            <p className="text-sm text-muted">{admin.created_by.email}</p>
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td>{admin.created_at ? new Date(admin.created_at).toLocaleDateString() : '—'}</td>
                      <td>
                        <span className={admin.email_verified ? 'badge badge-success' : 'badge badge-warning'}>
                          {admin.email_verified ? 'Active' : 'Pending Verification'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card.Body>
      </Card>

      {/* Add Administrator Modal */}
      <Modal isOpen={modalOpen} onClose={closeModal} title="Add Administrator" size="md">
        <form onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label className="label" htmlFor="admin-name">Full Name</label>
              <Input
                id="admin-name"
                type="text"
                placeholder="Enter full name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                error={formErrors.name}
                disabled={submitting}
              />
            </div>
            <div>
              <label className="label" htmlFor="admin-email">Email Address</label>
              <Input
                id="admin-email"
                type="email"
                placeholder="admin@nexora.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                error={formErrors.email}
                disabled={submitting}
              />
            </div>
            <div>
              <label className="label" htmlFor="admin-password">Password</label>
              <Input
                id="admin-password"
                type="password"
                placeholder="Minimum 8 characters"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                error={formErrors.password}
                disabled={submitting}
              />
            </div>
            <div>
              <label className="label" htmlFor="admin-confirm">Confirm Password</label>
              <Input
                id="admin-confirm"
                type="password"
                placeholder="Confirm password"
                value={formData.confirmPassword}
                onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                error={formErrors.confirmPassword}
                disabled={submitting}
              />
            </div>

            {submitError && (
              <div className="alert alert-error" role="alert">
                {submitError}
              </div>
            )}

            <div className="flex flex-row justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={closeModal} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" icon={UserPlus} disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    Creating…
                  </>
                ) : (
                  'Create Administrator'
                )}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}