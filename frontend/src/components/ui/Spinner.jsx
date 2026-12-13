/** Centered loading indicator with label. */
export default function Spinner({ label = 'Loading…' }) {
  return (
    <div className="spinner-wrap" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <span className="small">{label}</span>
    </div>
  );
}

// Named export: some call sites import { Spinner }.
export { Spinner };
