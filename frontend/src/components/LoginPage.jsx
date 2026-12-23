import { useState } from 'react';
import TechAuthStage from './auth/TechAuthStage';
import MicrosoftSignInButton from './MicrosoftSignInButton';

export default function LoginPage({ externalError = null }) {
  const [authError, setAuthError] = useState(null);
  const visibleError = authError || externalError;
  const returnTo = typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/comanda')
    ? '/comanda'
    : '/';
  return (
    <TechAuthStage title="Mesa de Ayuda" headingId="login-heading">
      {visibleError && (
        <p role="alert" className="mb-4 rounded-md border border-red-500/30 bg-red-950/40 px-3 py-2.5 text-xs text-red-300">
          {visibleError}
        </p>
      )}
      <MicrosoftSignInButton returnTo={returnTo} forceDark hideDivider onAuthError={setAuthError} />
    </TechAuthStage>
  );
}
