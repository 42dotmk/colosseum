import AuthShell from '@/components/AuthShell';
import LoginForm from './components/LoginForm';
import { useSessionExpiredToast } from './hooks/useSessionExpiredToast';

export default function LoginPage() {
  useSessionExpiredToast();

  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}
