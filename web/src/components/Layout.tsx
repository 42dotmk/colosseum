import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, Moon, Sun, User, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface LayoutProps {
  children: ReactNode;
}

const NAVIGATION = [
  { name: 'Events', href: '/' },
  { name: 'Training', href: '/training' },
  { name: 'Tutorials', href: '/tutorials' },
  { name: 'Leaderboard', href: '/training/leaderboard' },
] as const;

export default function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isCompeteRoute = location.pathname.startsWith('/compete');

  const isActive = (href: string): boolean => {
    if (href === '/') {
      return location.pathname === '/' || location.pathname.startsWith('/event/');
    }
    if (href === '/tutorials') {
      return location.pathname === '/tutorials' || location.pathname.startsWith('/tutorials/');
    }
    return location.pathname === href;
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground">
      <AmbientBackdrop quiet={isCompeteRoute} />

      <header className="sticky top-0 z-50 w-full border-b border-border bg-band/85 backdrop-blur-md">
        <div
          className={cn(
            'mx-auto flex h-14 w-full items-center justify-between px-6',
            isCompeteRoute ? 'max-w-[1440px]' : 'max-w-6xl',
          )}
        >
          <div className="flex items-center gap-8">
            <Link to="/" className="group flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded border border-primary/40 bg-primary/10 font-mono text-xs font-semibold tracking-tighter text-primary transition-colors duration-140 group-hover:border-primary/70 group-hover:bg-primary/15">
                &gt;_
              </span>
              <span className="text-base font-semibold tracking-tight text-foreground">
                Colosseum
              </span>
            </Link>

            <nav aria-label="Main navigation" className="hidden h-14 items-center gap-6 md:flex">
              {NAVIGATION.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.name}
                    to={item.href}
                    className={cn(
                      'relative inline-flex h-14 items-center border-b-2 text-sm font-medium transition-colors duration-140',
                      active
                        ? 'border-primary text-foreground'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {item.name}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-foreground transition-colors duration-140 hover:bg-accent hover:text-foreground md:hidden"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="h-9 w-9 text-foreground transition-colors duration-140 hover:bg-accent hover:text-foreground"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="group inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card/85 pl-1 pr-2.5 text-sm font-medium text-foreground transition-colors duration-140 hover:border-primary/40 hover:bg-elevated focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=open]:border-primary/50 data-[state=open]:bg-elevated"
                  >
                    <Avatar className="h-7 w-7 border border-border/80">
                      <AvatarImage src={user.avatarUrl} alt={user.username} />
                      <AvatarFallback className="bg-primary/15 font-mono text-[11px] font-semibold text-primary">
                        {user.username.substring(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-[130px] truncate text-sm font-medium sm:inline">
                      {user.username}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-140 group-data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-semibold leading-none text-foreground">
                        {user.username}
                      </p>
                      <p className="truncate font-mono text-xs leading-none text-muted-foreground">
                        {user.email}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild className="cursor-pointer">
                    <Link to="/profile">
                      <User className="mr-2 h-4 w-4 text-muted-foreground" />
                      Account
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={logout}
                    className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-border bg-band/95 px-6 py-3 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAVIGATION.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.name}
                    to={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'rounded-md border-l-2 px-3 py-2 text-sm font-medium transition-colors duration-140',
                      active
                        ? 'border-primary bg-elevated text-foreground'
                        : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {item.name}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      <main className="relative z-10 flex-1">
        <div
          key={isCompeteRoute ? 'compete' : location.pathname}
          className={isCompeteRoute ? undefined : 'colosseum-page-enter'}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
