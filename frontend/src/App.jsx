import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { PreviewProvider } from './context/PreviewContext.jsx';
import PublicLayout from './layouts/PublicLayout.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import ProtectedRoute from './components/routing/ProtectedRoute.jsx';
import AdminRoute from './components/routing/AdminRoute.jsx';

import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Onboarding from './pages/Onboarding.jsx';
import VerificationPending from './pages/VerificationPending.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Inventory from './pages/Inventory.jsx';
import AddPart from './pages/AddPart.jsx';
import EditPart from './pages/EditPart.jsx';
import Discover from './pages/Discover.jsx';
import PartDetail from './pages/PartDetail.jsx';
import EmergencyRequest from './pages/EmergencyRequest.jsx';
import IncomingRequests from './pages/IncomingRequests.jsx';
import Offers from './pages/Offers.jsx';
import Reservations from './pages/Reservations.jsx';
import Transactions from './pages/Transactions.jsx';
import Notifications from './pages/Notifications.jsx';
import Profile from './pages/Profile.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import NotFound from './pages/NotFound.jsx';
import ChatBot from './components/ChatBot.jsx';

export default function App() {
  return (
    <AuthProvider>
      <PreviewProvider>
        <ChatBot />
        <Routes>
          {/* Public */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Landing />} />
          </Route>

          {/* Authentication (visual interface ready; backend pending) */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/verification-pending" element={<VerificationPending />} />

          {/* Authenticated application */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/inventory/new" element={<AddPart />} />
              <Route path="/inventory/:id/edit" element={<EditPart />} />
              <Route path="/discover" element={<Discover />} />
              <Route path="/parts/:id" element={<PartDetail />} />
              <Route path="/requests/new" element={<EmergencyRequest />} />
              <Route path="/requests" element={<IncomingRequests />} />
              <Route path="/offers" element={<Offers />} />
              <Route path="/reservations" element={<Reservations />} />
              <Route path="/transactions" element={<Transactions />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/profile" element={<Profile />} />
            </Route>
          </Route>

          {/* Admin (separate protected access) */}
          <Route element={<AdminRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/approvals" element={<AdminDashboard initialTab="approvals" />} />
            </Route>
          </Route>

          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </PreviewProvider>
    </AuthProvider>
  );
}
