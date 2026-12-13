import { Link } from 'react-router-dom';
import { CircleSlash } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="nf-wrap">
      <div className="empty">
        <div className="empty-ico">
          <CircleSlash size={26} strokeWidth={1.8} />
        </div>
        <h3>Page not found</h3>
        <p>The page you're looking for doesn't exist or has moved.</p>
        <Link className="btn" to="/">
          Back to home
        </Link>
      </div>
    </div>
  );
}
