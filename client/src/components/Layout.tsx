import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, LogOut, Receipt, Tags, Wallet } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cn } from './ui';
import { ThemeToggle } from './ThemeToggle';

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
  { to: '/categories', label: 'Categories', icon: Tags, end: false },
];

export function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 py-6">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl border border-line bg-surface text-violet-500">
            <Wallet className="size-5" />
          </span>
          <span className="text-lg font-extrabold tracking-tight">Expense Tracker</span>
        </div>

        <nav aria-label="Main" className="order-3 flex w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 sm:order-0 sm:w-auto">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition sm:flex-none sm:px-4',
                  isActive ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
                )
              }
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <span className="hidden max-w-48 truncate text-sm text-muted md:block">{user?.email}</span>
          <ThemeToggle />
          <button
            onClick={() => void logout()}
            aria-label="Log out"
            title="Log out"
            className="grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-fg transition hover:border-fg/30"
          >
            <LogOut className="size-4.5" />
          </button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
