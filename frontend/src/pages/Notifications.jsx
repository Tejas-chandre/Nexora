/**
 * Notifications.
 *
 * PENDING BACKEND: the current API has no notifications endpoint. This page
 * renders an honest empty state — no fabricated events. When the backend
 * adds /api/notifications, wire it through services/catalogApi.js and the
 * feed renders in the same layout.
 */

import { BellOff } from 'lucide-react';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';

export default function Notifications() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p className="sub">
            Matches for your broadcasts, claims on your listings, handover updates.
          </p>
        </div>
      </div>

      <Alert kind="info">
        Notification delivery needs the backend notifications phase — the current API
        has no notifications endpoint. This page will light up as soon as that lands.
      </Alert>

      <EmptyState icon={BellOff} title="Nothing to show yet">
        Broadcasts you send, reservations made against your stock, and handover
        progress will appear here as they happen.
      </EmptyState>
    </div>
  );
}
