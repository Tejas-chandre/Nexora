export default function Button({
  children,
  variant = 'default',
  size = 'default',
  className = '',
  icon: Icon,
  ...props
}) {
  const variantClass = {
    default: 'btn-primary',
    primary: 'btn-primary',
    destructive: 'btn-danger',
    danger: 'btn-danger',
    outline: 'btn-outline',
    secondary: 'btn-secondary',
    ghost: 'btn-ghost',
    link: 'btn-link',
  }[variant] || 'btn-primary';

  const sizeClass = {
    default: '',
    sm: 'btn-sm',
    lg: 'btn-lg',
    icon: 'btn-icon',
  }[size] || '';

  return (
    <button
      className={`btn ${variantClass} ${sizeClass} ${className}`}
      {...props}
    >
      {Icon && <Icon size={size === 'lg' ? 18 : size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}