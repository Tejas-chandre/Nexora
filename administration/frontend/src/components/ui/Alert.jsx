export default function Alert({ children, variant = 'default', className }) {
  const variants = {
    default: 'bg-bg-1 border-border',
    success: 'bg-success/10 border-success text-success',
    danger: 'bg-danger/10 border-danger text-danger',
    warning: 'bg-warning/10 border-warning text-warning',
    info: 'bg-accent/10 border-accent text-accent',
  };

  return (
    <div className={`alert ${variants[variant]} ${className || ''}`}>
      {children}
    </div>
  );
}