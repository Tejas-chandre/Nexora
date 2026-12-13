import { Outlet } from 'react-router-dom';
import Navbar from './Navbar.jsx';
import Footer from './Footer.jsx';

/** Public marketing shell: navbar + page + footer. */
export default function PublicLayout() {
  return (
    <div className="page">
      <Navbar isPublic />
      <div className="page-body">
        <Outlet />
      </div>
      <Footer />
    </div>
  );
}
