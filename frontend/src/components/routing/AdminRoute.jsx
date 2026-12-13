import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePreview } from '../../context/PreviewContext';

/**
 * Admin-only route guard. Separate protected access for platform
 * administrators — org accounts can never reach admin pages. Design
 * preview (layout review, no fabricated data) is also admitted; once the
 * auth backend issues roles, only real admins pass.
 */
export default function AdminRoute() {
  const { isAuthenticated, isAdmin } = useAuth();
  const { preview } = usePreview();
  const location = useLocation();

  if (!isAuthenticated && !preview) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!isAdmin && !preview) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}

