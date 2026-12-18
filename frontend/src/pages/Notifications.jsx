/**
 * Notifications — live feed from GET /api/notifications, persisted in MongoDB.
 * Unread items are highlighted; opening one marks it read. "Mark all read"
 * flushes the whole feed. Polls the unread count every 30s for the badge.
 */

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellOff, CheckCheck } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/catalogApi';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const PAGE_SIZE = 20;

const TYPE_LINK = {
  offer_submitted: '/offers',
  offer_accepted: '/offers',
  offer_rejected: '/offers',
  offer_withdrawn: '/offers',
  offer_expired: '/offers',
  reservation_created: '/reservations',
  reservation_cancelled: '/reservations',
  reservation_expired: '/reservations',
  transaction_completed: '/transactions',
  request_closed: '/requests',
  request_new: '/broadcasts',
};

export default function Notifications() {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState('all'); // all | unread
  const [msg, setMsg] = useState(null);

  const listReq = useApiRequest(
    () => getNotifications({ limit: PAGE_SIZE, skip: page * PAGE_SIZE, unread: filter === 'unread' }),
    { deps: [page, filter] }
  );
  const unreadReq = useApiRequest(getUnreadCount);

  // Poll the badge count periodically so it tracks activity elsewhere.
  useEffect(() => {
    const t = setInterval(() => {
      getUnreadCount().then(unreadReq.reload).catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [unreadReq.reload]);

  // Reload notifications when the page regains focus so activity made
  // elsewhere (read/mark all/offers/reservations) is reflected without a manual refresh.
  useEffect(() => {
    const onFocus = () => {
      listReq.reload();
      unreadReq.reload();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        listReq.reload();
        unreadReq.reload();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [listReq.reload, unreadReq.reload]);

  const items = listReq.data?.notifications || [];
  const total = listReq.data?.total ?? 0;
  const unreadCount = unreadReq.data?.count ?? 0;

  async function open(n) {
    if (n.read) return;
    try {
      await markNotificationRead(n.id);
      listReq.reload();
      unreadReq.reload();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
  }

  const markAll = useCallback(async () => {
    setMsg(null);
    try {
      await markAllNotificationsRead();
      listReq.reload();
      unreadReq.reload();
      setMsg({ ok: true, text: 'All notifications marked as read.' });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filter]);

  const loadMore = () => setPage((p) => p + 1);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p className="sub">
            Offers on your requests, reservation changes, completed deals — persisted and
            delivered across sign-ins.
          </p>
        </div>
        <div className="row">
          <div className="tabs" role="tablist">
            <button
              role="tab"
              aria-selected={filter === 'all'}
              className={`tab${filter === 'all' ? ' on' : ''}`}
              onClick={() => { setFilter('all'); setPage(0); }}
            >
              All
            </button>
            <button
              role="tab"
              aria-selected={filter === 'unread'}
              className={`tab${filter === 'unread' ? ' on' : ''}`}
              onClick={() => { setFilter('unread'); setPage(0); }}
            >
              Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          </div>
          <button
            className="btn small secondary"
            onClick={markAll}
            disabled={unreadCount === 0}
            title="Mark all read"
          >
            <CheckCheck size={15} />
            Mark all read
          </button>
        </div>
      </div>

      {msg && <Alert kind={msg.ok ? 'ok' : 'err'}>{msg.text}</Alert>}
      {listReq.error && <Alert kind="err">{listReq.error.message}</Alert>}

      {listReq.loading ? (
        <Spinner label="Loading notifications…" />
      ) : items.length === 0 ? (
        <EmptyState icon={BellOff} title="Nothing here yet">
          {filter === 'unread'
            ? 'No unread notifications — you are all caught up.'
            : 'Broadcasts, offers, reservations and completed deals will appear here as they happen.'}
        </EmptyState>
      ) : (
        <>
          {items.map((n) => (
            <div
              key={n.id}
              className={`panel notif-card${n.read ? '' : ' unread'}`}
              onClick={() => open(n)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') open(n);
              }}
            >
              <div className="row between wrap">
                <div className="entity-title">{n.title}</div>
                <div className="row">
                  {n.type && <span className="badge tiny">{n.type.replace(/_/g, ' ')}</span>}
                  {!n.read && <span className="badge ok tiny">new</span>}
                </div>
              </div>
              {n.message && <p className="small muted mt-2">{n.message}</p>}
              <div className="row between wrap mt-3">
                <span className="tiny faint">
                  {n.created_at ? new Date(n.created_at).toLocaleString() : ''}
                </span>
                {TYPE_LINK[n.type] && (
                  <Link
                    className="tiny"
                    to={TYPE_LINK[n.type]}
                    onClick={(e) => e.stopPropagation()}
                  >
                    View
                  </Link>
                )}
              </div>
            </div>
          ))}
          {page * PAGE_SIZE + PAGE_SIZE < total && (
            <button className="btn small secondary block mt-2" onClick={loadMore}>
              Load more ({total - items.length} remaining)
            </button>
          )}
        </>
      )}
    </div>
  );
}
