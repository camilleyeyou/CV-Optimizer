import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Seo from './Seo';

// `title` names the tab for signed-in pages that declare no <Seo> of their
// own; without it the tab kept the previous page's title ("Sign In").
const PrivateRoute = ({ children, title }) => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner spinner-lg" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <>
      {title && <Seo title={`${title} — CV Optimizer`} noindex />}
      {children}
    </>
  );
};

export default PrivateRoute;
