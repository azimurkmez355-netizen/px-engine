import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, ChevronsUpDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X, Check } from 'lucide-react';
import { clsx } from '../components/ui';
import { NAV } from './nav';
import { useSession } from '../lib/session';
import { get, post } from '../lib/api';
import { ROLE } from '../lib/labels';
import { useQueryClient } from '@tanstack/react-query';

function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#0B1324" />
        <path d="M10 23V9h6.5a4.5 4.5 0 0 1 0 9H13" stroke="#5B7BFF" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="22.5" cy="22.5" r="2" fill="#5B7BFF" />
      </svg>
      {!compact && (
        <div className="leading-none">
          <div className="text-[14px] font-semibold tracking-[-0.01em] text-ink">PX Engine</div>
          <div className="mt-0.5 text-[11px] text-muted">Product Experience Platform</div>
        </div>
      )}
    </div>
  );
}

function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 overflow-y-auto px-2.5 pb-6 pt-2" aria-label="Ana menü">
      {NAV.map((g) => (
        <div key={g.label} className="mt-4 first:mt-1">
          {!collapsed ? (
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">{g.label}</div>
          ) : (
            <div className="mx-2.5 mb-2 border-t border-line" />
          )}
          <ul className="space-y-px">
            {g.items.map((i) => (
              <li key={i.to}>
                <NavLink
                  to={i.to}
                  end={i.to === '/analytics'}
                  onClick={onNavigate}
                  title={collapsed ? i.label : undefined}
                  className={({ isActive }) =>
                    clsx(
                      'group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive ? 'bg-surface font-medium text-ink shadow-card ring-1 ring-line' : 'text-ink-2 hover:bg-[#eceff3] hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <i.icon className={clsx('size-[15px] shrink-0', isActive ? 'text-accent' : 'text-muted group-hover:text-ink-2')} strokeWidth={1.9} />
                      {!collapsed && <span className="truncate">{i.label}</span>}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open, close]);
  return ref;
}

function StoreSwitcher() {
  const { stores, storeId, setStoreId } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  const active = stores.find((s) => s.id === storeId);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-8.5 max-w-[260px] items-center gap-2 rounded-lg border border-line-strong bg-surface pl-2.5 pr-2 text-[13px] hover:bg-subtle"
      >
        <span className={clsx('size-1.5 shrink-0 rounded-full', active ? (active.status === 'CONNECTED' ? 'bg-ok' : 'bg-warn') : 'bg-faint')} />
        <span className="truncate font-medium">{active ? active.name : 'Tüm mağazalar'}</span>
        {active && <span className={clsx('rounded px-1 text-[10.5px] font-semibold', active.environment === 'LIVE' ? 'bg-bad-soft text-bad' : 'bg-subtle text-muted')}>{active.environment === 'LIVE' ? 'CANLI' : 'TEST'}</span>}
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted" />
      </button>
      {open && (
        <div className="absolute left-0 top-10 z-40 w-72 rounded-xl border border-line bg-surface p-1 shadow-pop">
          <button onClick={() => { setStoreId(null); setOpen(false); }} className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-subtle">
            Tüm mağazalar {!storeId && <Check className="size-3.5 text-accent" />}
          </button>
          {stores.map((s) => (
            <button key={s.id} onClick={() => { setStoreId(s.id); setOpen(false); }} className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-subtle">
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="block truncate text-[11.5px] text-muted">{s.domain} · {s.environment === 'LIVE' ? 'Canlı' : 'Test'}</span>
              </span>
              {storeId === s.id && <Check className="size-3.5 shrink-0 text-accent" />}
            </button>
          ))}
          {!stores.length && <div className="px-2.5 py-2 text-[12.5px] text-muted">Henüz mağaza bağlanmadı.</div>}
        </div>
      )}
    </div>
  );
}

interface Notif { id: string; level: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }

function NotificationsBell() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => get<{ items: Notif[]; unread: number }>('/org/notifications'), refetchInterval: 30_000 });
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative grid size-8.5 place-items-center rounded-lg text-ink-2 hover:bg-subtle" aria-label="Bildirimler">
        <Bell className="size-4" />
        {!!q.data?.unread && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent ring-2 ring-canvas" />}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-40 w-[340px] rounded-xl border border-line bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <span className="text-[13px] font-semibold">Bildirimler</span>
            {!!q.data?.unread && (
              <button className="text-[12px] text-accent hover:underline" onClick={async () => { await post('/org/notifications/read-all'); qc.invalidateQueries({ queryKey: ['notifications'] }); }}>
                Tümünü okundu işaretle
              </button>
            )}
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {q.data?.items.slice(0, 8).map((n) => (
              <button key={n.id} onClick={() => { setOpen(false); if (n.link) nav(n.link); }} className="block w-full border-b border-line px-3.5 py-2.5 text-left last:border-0 hover:bg-subtle">
                <div className="flex items-center gap-2">
                  <span className={clsx('size-1.5 rounded-full', n.level === 'ERROR' ? 'bg-bad' : n.level === 'WARNING' ? 'bg-warn' : n.level === 'SUCCESS' ? 'bg-ok' : 'bg-accent')} />
                  <span className={clsx('text-[13px]', !n.readAt ? 'font-semibold' : 'font-medium')}>{n.title}</span>
                </div>
                <div className="mt-0.5 line-clamp-2 pl-3.5 text-[12px] text-muted">{n.body}</div>
              </button>
            ))}
            {!q.data?.items.length && <div className="px-3.5 py-6 text-center text-[12.5px] text-muted">Bildirim yok.</div>}
          </div>
          <button onClick={() => { setOpen(false); nav('/notifications'); }} className="w-full border-t border-line py-2 text-[12.5px] font-medium text-accent hover:bg-subtle">
            Tümünü görüntüle
          </button>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { me, logout, refresh } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  const initials = (me?.user.name ?? '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-subtle">
        <span className="grid size-7 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white">{initials}</span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block max-w-[140px] truncate text-[12.5px] font-medium">{me?.user.name}</span>
          <span className="block max-w-[140px] truncate text-[11px] text-muted">{me?.activeOrganization?.name}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-line bg-surface p-1 shadow-pop">
          <div className="border-b border-line px-2.5 pb-2 pt-1.5">
            <div className="truncate text-[13px] font-medium">{me?.user.name}</div>
            <div className="truncate text-[12px] text-muted">{me?.user.email}</div>
          </div>
          {me && me.organizations.length > 1 && (
            <div className="border-b border-line py-1">
              {me.organizations.map((o) => (
                <button
                  key={o.id}
                  onClick={async () => { await post('/auth/switch-organization', { organizationId: o.id }); await refresh(); window.location.href = '/overview'; }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-subtle"
                >
                  <span className="truncate">{o.name} <span className="text-muted">· {ROLE[o.role]}</span></span>
                  {o.id === me.activeOrganization?.id && <Check className="size-3.5 text-accent" />}
                </button>
              ))}
            </div>
          )}
          <button onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-2 hover:bg-subtle">
            <LogOut className="size-3.5" /> Çıkış yap
          </button>
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('px.sidebar') === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setMobileOpen(false), [loc.pathname]);
  useEffect(() => localStorage.setItem('px.sidebar', collapsed ? '1' : '0'), [collapsed]);

  return (
    <div className="flex h-full">
      {/* Masaüstü sidebar */}
      <aside className={clsx('hidden shrink-0 flex-col border-r border-line bg-[#f3f5f8] transition-[width] duration-200 lg:flex', collapsed ? 'w-[60px]' : 'w-[248px]')}>
        <div className={clsx('flex h-14 items-center border-b border-line', collapsed ? 'justify-center' : 'justify-between px-4')}>
          <Logo compact={collapsed} />
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} className="rounded-md p-1 text-muted hover:bg-[#e6e9ee]" aria-label="Menüyü daralt">
              <PanelLeftClose className="size-4" />
            </button>
          )}
        </div>
        <Sidebar collapsed={collapsed} />
        {collapsed && (
          <button onClick={() => setCollapsed(false)} className="mx-auto mb-3 rounded-md p-1.5 text-muted hover:bg-[#e6e9ee]" aria-label="Menüyü genişlet">
            <PanelLeftOpen className="size-4" />
          </button>
        )}
      </aside>

      {/* Mobil sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[272px] flex-col bg-[#f3f5f8] shadow-pop">
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <Logo />
              <button onClick={() => setMobileOpen(false)} className="rounded-md p-1 text-muted" aria-label="Kapat">
                <X className="size-4" />
              </button>
            </div>
            <Sidebar collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur md:px-6">
          <button onClick={() => setMobileOpen(true)} className="rounded-md p-1.5 text-ink-2 hover:bg-subtle lg:hidden" aria-label="Menüyü aç">
            <Menu className="size-4.5" />
          </button>
          <StoreSwitcher />
          <div className="flex-1" />
          <NotificationsBell />
          <ProfileMenu />
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1320px] px-4 py-6 md:px-8 md:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
