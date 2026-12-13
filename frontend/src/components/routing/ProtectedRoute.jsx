import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePreview } from '../../context/PreviewContext';

/**
 * Route guard for authenticated areas.
 *
 * Current backend has no JWT auth yet, so this guard passes when a real
 * session exists OR when design preview is active (layout review without
 * fabricated data). Once the auth backend lands, real sessions hydrate
 * through AuthProvider and this guard works without changes. Non-authed
 * visitors are redirected to /login with the return path preserved.
 */
export default function ProtectedRoute() {
  const { isAuthenticated } = useAuth();
  const { preview } = usePreview();
  const location = useLocation();

  if (!isAuthenticated && !preview) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
