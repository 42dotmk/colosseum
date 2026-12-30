import AuthShell from '@/components/AuthShell';
import RegisterForm from './components/RegisterForm';

export default function RegisterPage() {
  return (
    <AuthShell
      headline="Create your Colosseum account."
      description="Register for upcoming contests, save per-language code drafts, and track verified verdicts."
    >
      <RegisterForm />
    </AuthShell>
  );
}
