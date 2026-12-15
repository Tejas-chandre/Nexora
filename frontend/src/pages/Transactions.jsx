/**
 * Transactions — completed deals, from GET /api/transactions (buyer view) and
 * GET /api/transactions/supplier (supplier view). Completed records only: a
 * deal reaches "completed" when its picked-up reservation is finalised, so a
 * submitted or merely accepted offer never appears here.
 */

import { useState } from 'react';
import { Receipt } from 'lucide-react';
import { useApiRequest } from '../hooks/useApiRequest';
import {
  getMyTransactions,
  getSupplierTransactions,
} from '../services/catalogApi';
import EmptyState from '../components/ui/EmptyState.jsx';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const PAGE = 10;

export default function Transactions() {
  const [tab, setTab] = useState('purchases');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState({ q: '', from: '', to: '' });
  const [page, setPage] = useState(0);

  const params = { ...applied, limit: PAGE, skip: page * PAGE };
  const purchases = useApiRequest(() => getMyTransactions(params), {
    skip: tab !== 'purchases',
    deps: [tab, applied, page],
  });
  const sales = useApiRequest(() => getSupplierTransactions(params), {
    skip: tab !== 'sales',
    deps: [tab, applied, page],
  });

  const req = tab === 'purchases' ? purchases : sales;
  const list = req.data?.transactions || [];
  const total = req.data?.total || 0;

  function apply() {
    setPage(0);
    setApplied({ q, from, to });
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Transactions</h1>
          <p className="sub">Completed deals — purchases you closed, or sales your stock fulfilled.</p>
        </div>
        <div className="tabs" role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'purchases'}
            className={`tab${tab === 'purchases' ? ' on' : ''}`}
            onClick={() => {
              setTab('purchases');
              setPage(0);
            }}
          >
            Purchases
          </button>
          <button
            role="tab"
            aria-selected={tab === 'sales'}
            className={`tab${tab === 'sales' ? ' on' : ''}`}
            onClick={() => {
              setTab('sales');
              setPage(0);
            }}
          >
            Sales
          </button>
        </div>
      </div>

      <div className="panel mt-4">
        <div className="row wrap" style={{ gap: 8 }}>
          <input
            className="input"
            placeholder="Search part / part no / reference…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && apply()}
          />
          <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <button className="btn small" onClick={apply}>
            Filter
          </button>
        </div>
      </div>

      {req.error && <Alert kind="err">{req.error.message}</Alert>}

      {req.loading ? (
        <Spinner label="Loading transactions…" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={
            applied.q || applied.from || applied.to
              ? 'No transactions match your filters'
              : tab === 'purchases'
                ? 'No completed purchases yet'
                : 'No completed sales yet'
          }
        >
          {tab === 'purchases'
            ? 'Deals you complete from offers show up here with the counterparty and totals.'
            : 'When a buyer completes a deal on one of your parts, it is recorded here with their details.'}
        </EmptyState>
      ) : (
        <>
          {list.map((t) => (
            <div key={t.id} className="panel feed-card">
              <div className="row between wrap">
                <div className="entity-title mono">{t.reference}</div>
                <span className="badge ok">Completed</span>
              </div>
              <div className="entity-sub mt-2">
                <b>{t.part_name || 'Part'}</b>
                {t.part_no ? ` (${t.part_no})` : ''} · × {t.quantity} @ ₹{t.unit_price} ={' '}
                <b>₹{t.total}</b>
              </div>
              <div className="row between wrap mt-2">
                <span className="tiny faint">
                  {tab === 'purchases' ? 'Sold by' : 'Bought by'}:{' '}
                  {t.counterparty
                    ? `${t.counterparty.org_name}${t.counterparty.city ? `, ${t.counterparty.city}` : ''}`
                    : '—'}
                </span>
                <span className="tiny faint">
                  {t.completed_at ? new Date(t.completed_at).toLocaleString() : ''}
                </span>
              </div>
            </div>
          ))}

          <div className="row between wrap">
            <span className="tiny faint">
              {list.length} of {total}
            </span>
            <div className="row">
              <button className="btn small secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <button
                className="btn small secondary"
                disabled={(page + 1) * PAGE >= total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
