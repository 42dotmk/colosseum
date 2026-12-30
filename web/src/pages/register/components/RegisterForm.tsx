import { AlertCircle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/FormField';
import { useRegisterForm } from '../hooks/useRegisterForm';
import RegisterFormHeader from './RegisterFormHeader';
import RegisterFormFooter from './RegisterFormFooter';

export default function RegisterForm() {
  const {
    username,
    setUsername,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    fieldErrors,
    validateField,
    formError,
    isLoading,
    handleSubmit,
  } = useRegisterForm();

  return (
    <Card>
      <RegisterFormHeader />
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
            label="Username"
            id="username"
            type="text"
            placeholder="Choose a username"
            value={username}
            onChange={setUsername}
            onBlur={() => validateField('username')}
            required
            autoComplete="username"
            disabled={isLoading}
            error={fieldErrors.username}
          />
          <FormField
            label="Email"
            id="email"
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={setEmail}
            onBlur={() => validateField('email')}
            required
            autoComplete="email"
            disabled={isLoading}
            error={fieldErrors.email}
          />
          <FormField
            label="Password"
            id="password"
            type="password"
            placeholder="Create a password"
            value={password}
            onChange={setPassword}
            onBlur={() => validateField('password')}
            required
            autoComplete="new-password"
            disabled={isLoading}
            helperText="At least 6 characters."
            error={fieldErrors.password}
          />
          <FormField
            label="Confirm Password"
            id="confirmPassword"
            type="password"
            placeholder="Confirm your password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            onBlur={() => validateField('confirmPassword')}
            required
            autoComplete="new-password"
            disabled={isLoading}
            error={fieldErrors.confirmPassword}
          />
        </CardContent>
        <RegisterFormFooter isLoading={isLoading} />
      </form>
    </Card>
  );
}
