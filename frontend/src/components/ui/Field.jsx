/** Labelled form field wrapper. Shows help text and required marker. */
export default function Field({ label, required, help, children, id }) {
  return (
    <div className="field">
      {label && (
        <label htmlFor={id}>
          {label} {required && <span className="req">*</span>}
        </label>
      )}
      {children}
      {help && <div className="help">{help}</div>}
    </div>
  );
}
