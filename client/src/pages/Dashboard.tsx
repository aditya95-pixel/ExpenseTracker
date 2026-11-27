import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Calculator, Crown, Hash, LayoutDashboard, Wallet } from 'lucide-react';
import { ACCENT } from '../lib/colors';
import { formatMoney } from '../lib/money';
import { useByCategory, useMonthly, useRecentExpenses, useSummary } from '../lib/queries';
import { Card, EmptyState, IconTile, PageHeader, Pill, Spinner, cn } from '../components/ui';
import { ExpenseRow } from '../components/ExpenseRow';

const PERIODS = { month: 'This month', '3m': 'Last 3 months', year: 'This year', all: 'All time' } as const;
type Period = keyof typeof PERIODS;

function periodStart(p: Period): string | undefined {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (p === 'month') return new Date(Date.UTC(y, m, 1)).toISOString();
  if (p === '3m') return new Date(Date.UTC(y, m - 2, 1)).toISOString();
  if (p === 'year') return new Date(Date.UTC(y, 0, 1)).toISOString();
  return undefined;
}

const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
};

function StatCard({ icon, label, value, accent, pill }: { icon: ReactNode; label: string; value: string; accent: string; pill: ReactNode }) {
  return (
    <Card accent={accent} hover className="p-7">
      <IconTile accent={accent}>{icon}</IconTile>
      <p className="mt-7 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="accent-text mt-2 truncate text-4xl font-extrabold tracking-tight">{value}</p>
      <div className="mt-5">{pill}</div>
    </Card>
  );
}

export function Dashboard() {
  const [period, setPeriod] = useState<Period>('month');
  const from = periodStart(period);
  const summary = useSummary(from);
  const byCategory = useByCategory(from);
  const monthly = useMonthly(6);
  const recent = useRecentExpenses();

  const s = summary.data;
  const cats = byCategory.data ?? [];
  const top = cats[0];
  const money = (c: number) => formatMoney(c, s?.currency);

  return (
    <>
      <PageHeader
        accent={ACCENT.rose}
        icon={<LayoutDashboard />}
        title="Dashboard"
        subtitle="Your spending at a glance"
        action={
          <div role="group" aria-label="Period" className="grid w-full grid-cols-2 gap-1 rounded-3xl border border-line bg-surface p-1 sm:flex sm:w-auto sm:rounded-full">
            {(Object.keys(PERIODS) as Period[]).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={cn('rounded-full px-4 py-2 text-sm font-semibold transition', period === p ? 'bg-fg text-bg' : 'text-muted hover:text-fg')}
              >
                {PERIODS[p]}
              </button>
            ))}
          </div>
        }
      />

      {summary.isLoading ? (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      ) : (
        <section aria-label="Summary" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard accent={ACCENT.rose} icon={<Wallet className="size-5" />} label="Total spent" value={money(s?.totalCents ?? 0)} pill={<Pill label="Period" value={PERIODS[period]} />} />
          <StatCard accent={ACCENT.blue} icon={<Hash className="size-5" />} label="Transactions" value={String(s?.count ?? 0)} pill={<Pill label="Categories" value={cats.length} />} />
          <StatCard accent={ACCENT.violet} icon={<Calculator className="size-5" />} label="Average expense" value={money(s?.averageCents ?? 0)} pill={<Pill label="Per transaction" />} />
          <StatCard
            accent={top?.color ?? ACCENT.cyan}
            icon={<Crown className="size-5" />}
            label="Top category"
            value={top?.name ?? '—'}
            pill={<Pill label="Share" value={top ? `${Math.round(top.share * 100)}%` : '—'} />}
          />
        </section>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-5">
        <Card className="p-7 lg:col-span-3">
          <h2 className="text-xl font-extrabold tracking-tight">Last 6 months</h2>
          <p className="mb-5 text-sm text-muted">Monthly spending</p>
          {monthly.isLoading ? (
            <div className="grid h-64 place-items-center">
              <Spinner />
            </div>
          ) : (
            <div className="h-64" role="img" aria-label="Bar chart of monthly spending for the last six months">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={(monthly.data ?? []).map((m) => ({ label: monthLabel(m.month), value: m.totalCents / 100 }))} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ACCENT.violet} />
                      <stop offset="100%" stopColor={ACCENT.violet} stopOpacity={0.2} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
                  <YAxis width={48} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-2)' }}
                    contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, color: 'var(--fg)' }}
                    labelStyle={{ color: 'var(--muted)' }}
                    itemStyle={{ color: 'var(--fg)' }}
                    formatter={(v) => [formatMoney(Math.round(Number(v) * 100)), 'Spent']}
                  />
                  <Bar dataKey="value" fill="url(#bar)" radius={[10, 10, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="p-7 lg:col-span-2">
          <h2 className="text-xl font-extrabold tracking-tight">By category</h2>
          <p className="mb-5 text-sm text-muted">{PERIODS[period]}</p>
          {byCategory.isLoading ? (
            <Spinner />
          ) : cats.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">No spending in this period.</p>
          ) : (
            <ul className="space-y-5">
              {cats.map((c) => (
                <li key={c.categoryId}>
                  <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-semibold">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      <span className="font-bold text-fg">{money(c.totalCents)}</span> · {Math.round(c.share * 100)}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(c.share * 100, 2)}%`, background: c.color }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-5">
        <div className="flex items-center justify-between px-7 pb-2 pt-7">
          <h2 className="text-xl font-extrabold tracking-tight">Recent expenses</h2>
          <Link to="/expenses" className="text-sm font-semibold text-muted transition hover:text-fg">
            View all →
          </Link>
        </div>
        {recent.isLoading ? (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        ) : (recent.data ?? []).length === 0 ? (
          <EmptyState title="No expenses yet" hint="Add your first expense to see it here." />
        ) : (
          <ul className="divide-y divide-line pb-2">
            {recent.data!.map((e) => (
              <ExpenseRow key={e.id} expense={e} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
