import { useState, useEffect } from 'react';
import { Shield, Key, Database, Globe, Bell, Loader2 } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import Input from '../components/ui/Input.jsx';
import Field from '../components/ui/Field.jsx';
import { adminApi } from '../services/api.js';

export default function Settings() {
  const [settings, setSettings] = useState({
    security: {
      sessionTimeoutMinutes: 30,
      maxLoginAttempts: 5,
      passwordMinLength: 8,
      requireMFA: false,
    },
    system: {
      platformName: 'NEXORA Admin Portal',
      supportEmail: 'admin@nexora.com',
      maintenanceMode: false,
      defaultTimezone: 'UTC',
      logLevel: 'info',
    },
    notifications: {
      emailEnabled: false,
      emailFrom: 'noreply@nexora.com',
      adminAlertsEmail: 'admin@nexora.com',
    },
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const data = await adminApi.get('/admin/settings');
      setSettings(data);
    } catch (err) {
      setError(err.message);
      console.error('Failed to fetch settings:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (section, sectionData) => {
    try {
      setSaving(true);
      setMessage('');
      setError('');

      const updatedSettings = { ...settings, [section]: sectionData };
      await adminApi.put('/admin/settings', updatedSettings);

      setSettings(updatedSettings);
      setMessage(`${section.charAt(0).toUpperCase() + section.slice(1)} settings saved successfully!`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleSecuritySave = (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    handleSave('security', {
      sessionTimeoutMinutes: parseInt(formData.get('sessionTimeoutMinutes')) || 30,
      maxLoginAttempts: parseInt(formData.get('maxLoginAttempts')) || 5,
      passwordMinLength: parseInt(formData.get('passwordMinLength')) || 8,
      requireMFA: formData.get('requireMFA') === 'on',
    });
  };

  const handleSystemSave = (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    handleSave('system', {
      platformName: formData.get('platformName') || 'NEXORA Admin Portal',
      supportEmail: formData.get('supportEmail') || 'admin@nexora.com',
      maintenanceMode: formData.get('maintenanceMode') === 'on',
      defaultTimezone: formData.get('defaultTimezone') || 'UTC',
      logLevel: formData.get('logLevel') || 'info',
    });
  };

  const handleNotificationsSave = (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    handleSave('notifications', {
      emailEnabled: formData.get('emailEnabled') === 'on',
      emailFrom: formData.get('emailFrom') || 'noreply@nexora.com',
      adminAlertsEmail: formData.get('adminAlertsEmail') || 'admin@nexora.com',
    });
  };

  if (loading) {
    return (
      <div className="settings flex justify-center items-center h-64">
        <Loader2 className="animate-spin h-8 w-8 text-accent" />
      </div>
    );
  }

  return (
    <div className="settings">
      <div className="page-header mb-6">
        <h1 className="page-title">Administration Settings</h1>
      </div>

      {(message || error) && (
        <div className={`alert ${error ? 'alert-danger' : 'alert-success'} mb-6`} role="alert">
          {message || error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <Card.Header>
            <div className="flex items-center gap-2">
              <Shield size={20} />
              <h2>Security & Authentication</h2>
            </div>
          </Card.Header>
          <Card.Body>
            <form onSubmit={handleSecuritySave} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Session Timeout (minutes)">
                  <Input
                    type="number"
                    name="sessionTimeoutMinutes"
                    defaultValue={settings.security.sessionTimeoutMinutes}
                    min="5"
                    max="1440"
                  />
                </Field>
                <Field label="Max Login Attempts">
                  <Input
                    type="number"
                    name="maxLoginAttempts"
                    defaultValue={settings.security.maxLoginAttempts}
                    min="1"
                    max="20"
                  />
                </Field>
                <Field label="Password Min Length">
                  <Input
                    type="number"
                    name="passwordMinLength"
                    defaultValue={settings.security.passwordMinLength}
                    min="6"
                    max="128"
                  />
                </Field>
                <Field label="Require MFA">
                  <div className="flex items-center">
                    <Input
                      type="checkbox"
                      name="requireMFA"
                      defaultChecked={settings.security.requireMFA}
                    />
                  </div>
                </Field>
              </div>
              <div className="mt-4">
                <Button type="submit" variant="default" disabled={saving}>
                  {saving ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : null} Save Changes
                </Button>
              </div>
            </form>
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <div className="flex items-center gap-2">
              <Globe size={20} />
              <h2>System Configuration</h2>
            </div>
          </Card.Header>
          <Card.Body>
            <form onSubmit={handleSystemSave} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Platform Name">
                  <Input
                    name="platformName"
                    defaultValue={settings.system.platformName}
                  />
                </Field>
                <Field label="Support Email">
                  <Input
                    type="email"
                    name="supportEmail"
                    defaultValue={settings.system.supportEmail}
                  />
                </Field>
                <Field label="Default Timezone">
                  <Input
                    name="defaultTimezone"
                    defaultValue={settings.system.defaultTimezone}
                  />
                </Field>
                <Field label="Log Level">
                  <select
                    name="logLevel"
                    defaultValue={settings.system.logLevel}
                    className="input"
                  >
                    <option value="debug">Debug</option>
                    <option value="info">Info</option>
                    <option value="warn">Warn</option>
                    <option value="error">Error</option>
                  </select>
                </Field>
              </div>
              <div className="flex items-center gap-4">
                <Field label="Maintenance Mode" className="flex items-center gap-2">
                  <Input
                    type="checkbox"
                    name="maintenanceMode"
                    defaultChecked={settings.system.maintenanceMode}
                  />
                </Field>
              </div>
              <div className="mt-4">
                <Button type="submit" variant="default" disabled={saving}>
                  {saving ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : null} Save Changes
                </Button>
              </div>
            </form>
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <div className="flex items-center gap-2">
              <Bell size={20} />
              <h2>Notifications</h2>
            </div>
          </Card.Header>
          <Card.Body>
            <form onSubmit={handleNotificationsSave} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Email From">
                  <Input
                    type="email"
                    name="emailFrom"
                    defaultValue={settings.notifications.emailFrom}
                  />
                </Field>
                <Field label="Admin Alerts Email">
                  <Input
                    type="email"
                    name="adminAlertsEmail"
                    defaultValue={settings.notifications.adminAlertsEmail}
                  />
                </Field>
              </div>
              <div className="flex items-center gap-4">
                <Field label="Enable Email Notifications" className="flex items-center gap-2">
                  <Input
                    type="checkbox"
                    name="emailEnabled"
                    defaultChecked={settings.notifications.emailEnabled}
                  />
                </Field>
              </div>
              <div className="mt-4">
                <Button type="submit" variant="default" disabled={saving}>
                  {saving ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : null} Save Changes
                </Button>
              </div>
            </form>
          </Card.Body>
        </Card>
      </div>
    </div>
  );
}