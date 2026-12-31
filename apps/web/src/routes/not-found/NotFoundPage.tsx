import { useLocation, useNavigate, useOutletContext } from 'react-router';
import { NotFoundState } from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';

export default function NotFoundPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const context = useOutletContext<ShellOutletContext | undefined>();
  // Only echo short, single-segment public slugs. Never echo tokens or tenant paths.
  const safePath = /^\/[a-z][a-z0-9-]{0,29}$/.test(location.pathname)
    ? location.pathname
    : undefined;

  const handleBack = () => {
    if (typeof window !== 'undefined' && Number(window.history.state?.idx) > 0) {
      void navigate(-1);
    } else {
      void navigate('/overview');
    }
  };

  return (
    <NotFoundState
      scope="content"
      {...(safePath ? { resourcePath: safePath } : {})}
      onPrimary={() => void navigate('/overview')}
      onBack={handleBack}
      {...(context?.openCommandPalette ? { onSearch: context.openCommandPalette } : {})}
    />
  );
}
