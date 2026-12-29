import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/FormField';
import { useAuth } from '@/contexts/AuthContext';
import { useProfileForm } from '../hooks/useProfileForm';
import AvatarPreview from './AvatarPreview';

export default function AccountCard() {
  const { user } = useAuth();
  const {
    username,
    setUsername,
    avatarUrl,
    setAvatarUrl,
    usernameError,
    avatarUrlError,
    validateField,
    isSaving,
    avatarFallback,
    handleSave,
  } = useProfileForm();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Account</CardTitle>
        <CardDescription>Edit your username and avatar.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            void handleSave(e);
          }}
          className="space-y-5"
          noValidate
        >
          <AvatarPreview
            avatarUrl={avatarUrl}
            username={username || (user?.username ?? '')}
            email={user?.email}
            avatarFallback={avatarFallback}
          />

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              label="Username"
              id="username"
              type="text"
              value={username}
              onChange={setUsername}
              onBlur={() => validateField('username')}
              placeholder="Your username"
              required
              disabled={isSaving}
              error={usernameError}
            />
            <FormField
              label="Avatar URL"
              id="avatarUrl"
              type="url"
              value={avatarUrl}
              onChange={setAvatarUrl}
              onBlur={() => validateField('avatarUrl')}
              placeholder="https://example.com/avatar.png"
              disabled={isSaving}
              helperText="Optional HTTPS image URL for your profile avatar."
              error={avatarUrlError}
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
