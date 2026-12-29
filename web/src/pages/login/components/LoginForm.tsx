import { AlertCircle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/FormField';
import { useLoginForm } from '../hooks/useLoginForm';

import LoginFormHeader from './LoginFormHeader';
import LoginFormFooter from './LoginFormFooter';

export default function LoginForm() {
  const { identifier, setIdentifier, password, setPassword, formError, isLoading, handleSubmit } =
    useLoginForm();

  return (
    <Card>
      <LoginFormHeader />
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        noValidate
      >
        <CardContent className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}
          <FormField
            label="Email or Username"
            id="identifier"
            type="text"
            placeholder="Enter your email or username"
            value={identifier}
            onChange={setIdentifier}
            required
            autoComplete="username"
            disabled={isLoading}
          />
          <FormField
            label="Password"
            id="password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={setPassword}
            required
            autoComplete="current-password"
            disabled={isLoading}
          />
        </CardContent>
        <LoginFormFooter isLoading={isLoading} />
      </form>
    </Card>
  );
}
