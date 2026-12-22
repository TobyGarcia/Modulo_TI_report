import TechAuthStage from './auth/TechAuthStage';
import MicrosoftSignInButton from './MicrosoftSignInButton';

export default function LoginPage({ externalError = null }) {
  return (
    <TechAuthStage title="Mesa de Ayuda" headingId="login-heading">
      {externalError && (
        <p role="alert" className="mb-4 rounded-md border border-red-500/30 bg-red-950/40 px-3 py-2.5 text-xs text-red-300">
          {externalError}
        </p>
      )}
      <MicrosoftSignInButton returnTo="/" forceDark hideDivider />
    </TechAuthStage>
  );
}
