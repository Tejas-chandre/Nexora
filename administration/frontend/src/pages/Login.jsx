import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, User } from 'lucide-react';
import Input from '../components/ui/Input.jsx';
import Button from '../components/ui/Button.jsx';
import Field from '../components/ui/Field.jsx';
import { authApi } from '../services/api.js';

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    try {
      const data = await authApi.login(email, password);
      localStorage.setItem('adminToken', data.token);
      localStorage.setItem('adminUser', JSON.stringify(data.user));
      onLogin();
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-header">
          <img className="auth-logo" src="/sparex-logo.jpeg" alt="NEXORA" width="48" height="48" />
          <h1 className="auth-title">Admin Login</h1>
          <p className="auth-subtitle">Welcome back! Please sign in to continue.</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}

          <Field required>
            <Input
              type="email"
              placeholder="Email address"
              value={email}
              onChange={e => setEmail(e.target.value)}
              icon={<User size={18} />}
              required
            />
          </Field>

          <Field required>
            <Input
              type="password"
              placeholder="Password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              icon={<Lock size={18} />}
              required
            />
          </Field>

          <Button type="submit" variant="default" className="auth-submit">
            Sign In
          </Button>
        </form>

        <div className="auth-footer">
          <p className="text-muted text-sm">First admin must be provisioned via the provisioning endpoint.</p>
        </div>
      </div>
    </div>
  );
}