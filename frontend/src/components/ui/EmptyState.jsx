import { Link } from 'react-router-dom';

/**
 * Empty state with icon, message and one clear action.
 * `to` (router link) or `onAction` (button) chooses the action style.
 */
export default function EmptyState({ icon: Icon, title, children, actionLabel, to, onAction, actionPending }) {
  return (
    <div className="empty">
      {Icon && (
        <div className="empty-ico">
          <Icon size={26} strokeWidth={1.8} />
        </div>
      )}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actionLabel &&
        (to ? (
          <Link className="btn" to={to}>
            {actionLabel}
          </Link>
        ) : (
          <button className="btn" onClick={onAction} disabled={actionPending}>
            {actionLabel}
          </button>
        ))}
    </div>
  );
}
