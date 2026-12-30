import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { usePasswordForm } from '../hooks/usePasswordForm';

export default function PasswordCard() {
  const {
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    confirmError,
    validateConfirmOnBlur,
    error,
    isUpdating,
    handleSubmit,
  } = usePasswordForm();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>Update the password you use to sign in.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-4"
        >
          <FormField
            type="password"
            id="currentPassword"
            label="Current password"
            value={currentPassword}
            onChange={setCurrentPassword}
            autoComplete="current-password"
            placeholder="Enter your current password"
            disabled={isUpdating}
          />

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              type="password"
              id="newPassword"
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              placeholder="At least 6 characters"
              disabled={isUpdating}
            />
            <FormField
              type="password"
              id="confirmPassword"
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              onBlur={validateConfirmOnBlur}
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              disabled={isUpdating}
              error={confirmError}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={isUpdating}>
              {isUpdating ? 'Updating...' : 'Update password'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
