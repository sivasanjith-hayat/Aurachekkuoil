import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Box,
  Boxes,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Command,
  Database,
  ExternalLink,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { formatINR } from '../../shared/businessRules';
import { useStore } from '../../context/StoreContext';
import { Button, Drawer, Modal } from '../../components/UI';
import { SupabaseHeartbeat } from '../../components/SupabaseHeartbeat';
import { useAdmin, type AdminQuickAction } from './AdminContext';

interface NavEntry {
  id: string;
  label: string;
  group: 'Operations' | 'Catalog & CRM' | 'Growth & Governance';
  icon: React.ComponentType<{ className?: string }>;
  perm: string;
  badge?: number;
}

export const AdminShell: React.FC<{
  activeSection: string;
  onSelectSection: (s: string) => void;
  children: React.ReactNode;
}> = ({ activeSection, onSelectSection, children }) => {
  const { navigate, pushToast } = useStore();
  const {
    adminUsername,
    sessionId,
    logoutAdmin,
    data,
    can,
    adminFetch,
    refreshAdmin,
    density,
    setDensity,
    soundEnabled,
    setSoundEnabled,
    liveSync,
    setPendingQuickAction,
    setFocusedEntityId,
    backendStatus,
    backendChecking,
    writeSanityRunning,
    cartSessionRunning,
    heartbeatCount,
    checkBackendStatus,
    runOrdersWriteSanityTest,
    runCartSessionDiagnostic,
  } = useAdmin();

  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const backendHealth = backendStatus?.health || (backendChecking ? 'checking' : 'unreachable');
  const instanceInfo = backendStatus?.instance || null;

  const navItems: NavEntry[] = useMemo(
    () => [
      { id: 'dashboard', label: 'Control Room', group: 'Operations', icon: LayoutDashboard, perm: 'dashboard' },
      { id: 'orders', label: 'Orders', group: 'Operations', icon: ShoppingBag, perm: 'orders', badge: data?.kpis.toPack },
      { id: 'products', label: 'Products & Prices', group: 'Catalog & CRM', icon: Box, perm: 'products' },
      { id: 'stock', label: 'Stock & Batches', group: 'Catalog & CRM', icon: Boxes, perm: 'stock', badge: data?.kpis.lowStockCount },
      {
        id: 'customers',
        label: 'Customers CRM',
        group: 'Catalog & CRM',
        icon: Users,
        perm: 'customers',
        badge: (data?.wholesaleEnquiriesCount || 0) + (data?.contactEnquiriesCount || 0),
      },
      { id: 'reports', label: 'Reports & GST', group: 'Growth & Governance', icon: BarChart3, perm: 'reports' },
      { id: 'staff', label: 'Admin Security & Log', group: 'Growth & Governance', icon: Shield, perm: 'staff' },
      { id: 'settings', label: 'Settings & Backup', group: 'Growth & Governance', icon: Settings, perm: 'settings' },
    ],
    [data]
  );

  const allowedNav = useMemo(
    () => navItems.filter((n) => can(n.perm)),
    [navItems, can]
  );

  const activeNav = navItems.find((n) => n.id === activeSection) || navItems[0];

  // Keyboard shortcuts: Ctrl+K, ?, /, G then O
  useEffect(() => {
    let lastG = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setQuickCreateOpen(false);
        return;
      }
      if (typing) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key.toLowerCase() === 'g') {
        lastG = Date.now();
      } else if (e.key.toLowerCase() === 'o' && Date.now() - lastG < 1000) {
        onSelectSection('orders');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelectSection]);

  const unreadCount = (data?.notifications || []).filter((n) => !n.read).length;

  // Cross-entity command palette matches
  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    const screens = allowedNav.filter((n) => !q || n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q));
    if (!q || !data) {
      return { screens, orders: [], products: [], batches: [] };
    }
    const orders = data.orders
      .filter((o) => `${o.orderNumber} ${o.customerName} ${o.customerPhone}`.toLowerCase().includes(q))
      .slice(0, 5);
    const products = data.products
      .filter((p) => `${p.nameEn} ${p.nameTa} ${p.variants.map((v) => v.sku).join(' ')}`.toLowerCase().includes(q))
      .slice(0, 5);
    const batches = data.batches
      .filter((b) => `${b.batchNumber} ${b.productNameEn} ${b.seedSource}`.toLowerCase().includes(q))
      .slice(0, 5);
    return { screens, orders, products, batches };
  }, [globalSearch, allowedNav, data]);

  const triggerQuickCreate = (sec: string, action: AdminQuickAction) => {
    setQuickCreateOpen(false);
    setPendingQuickAction(action);
    onSelectSection(sec);
  };

  const markAllNotificationsRead = async () => {
    const res = await adminFetch('/api/v1/admin/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      await refreshAdmin();
      pushToast('success', 'All notifications marked as read');
    }
  };

  const openNotification = async (id: string, link: string) => {
    await adminFetch(`/api/v1/admin/notifications/${id}/read`, { method: 'PATCH' });
    setNotifOpen(false);
    const sec = link.replace(/^\/admin\/?/, '').split('/')[0] || 'dashboard';
    onSelectSection(sec);
    await refreshAdmin();
  };

  const groups: Array<NavEntry['group']> = ['Operations', 'Catalog & CRM', 'Growth & Governance'];

  return (
    <div className={`min-h-screen flex bg-[#FFF6DE] text-[#1D1B16] pb-16 md:pb-0 ${density === 'compact' ? 'text-[13px]' : ''}`}>
      {/* Desktop Forest Green Sidebar */}
      <aside
        className={`hidden md:flex flex-col bg-[#1F4D36] text-[#FFF6DE] shrink-0 transition-all duration-200 border-r border-[#4B2E1A]/20 ${
          collapsed ? 'w-[72px]' : 'w-[264px]'
        }`}
      >
        <div className="h-[60px] px-3 flex items-center justify-between gap-2 border-b border-white/10">
          {!collapsed && (
            <button type="button" onClick={() => navigate('/')} className="flex items-center gap-2.5 text-left cursor-pointer min-w-0">
              <span className="w-11 h-8 rounded-lg bg-[#F6F3EC] border border-[#E3A21A]/60 overflow-hidden shrink-0">
                <img
                  src="/assets/aistudio/auratm_16afcc77.jpg"
                  alt="Aura Chekku Oil Mill Logo"
                  className="w-full h-full object-cover scale-[1.42]"
                />
              </span>
              <div className="min-w-0">
                <div className="font-display font-bold text-base text-[#E3A21A] truncate leading-tight">Aura Chekku</div>
                <div className="text-[11px] text-[#DDEBCB] truncate leading-tight">Mill Operations Console</div>
              </div>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
          {groups.map((grp) => {
            const grpItems = allowedNav.filter((i) => i.group === grp);
            if (grpItems.length === 0) return null;
            return (
              <div key={grp} className="space-y-1">
                {!collapsed && (
                  <div className="px-3 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#DDEBCB]/65">{grp}</div>
                )}
                {grpItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectSection(item.id)}
                      className={`w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2.5 text-[13px] font-medium transition cursor-pointer ${
                        active ? 'bg-[#E3A21A] text-[#1D1B16] font-bold' : 'text-[#FFF6DE]/90 hover:bg-white/10'
                      }`}
                      title={item.label}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
                      {!collapsed && item.badge && item.badge > 0 ? (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                            active ? 'bg-[#1D1B16] text-[#FFF6DE]' : 'bg-[#C7402D] text-[#FFF6DE]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-3 border-t border-white/10 space-y-2">
            <button
              type="button"
              onClick={() => setDiagnosticsOpen(true)}
              className="w-full text-[11px] text-[#DDEBCB] hover:text-white flex items-center justify-between cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    backendHealth === 'reachable' && instanceInfo?.isExpectedInstance
                      ? 'bg-emerald-400'
                      : backendHealth === 'degraded' || backendHealth === 'checking'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-rose-400'
                  }`}
                />
                <span>Supabase Health</span>
              </span>
              <span className="font-mono font-bold text-[#E3A21A]">
                {instanceInfo?.isLocalFallback
                  ? 'LOCAL FALLBACK'
                  : backendHealth === 'reachable'
                    ? `${(backendStatus?.projectRef || 'LIVE').slice(0, 6)} · ${backendStatus?.latencyMs ?? 0}ms`
                    : backendHealth === 'degraded'
                      ? 'DEGRADED'
                      : backendHealth === 'checking'
                        ? 'CHECKING'
                        : 'OFFLINE'}
              </span>
            </button>
            <button
              type="button"
              data-testid="admin-live-sync-status"
              onClick={() => {
                void refreshAdmin(true);
                void checkBackendStatus();
                pushToast('info', 'Refreshing live Supabase orders & sync status...');
              }}
              title={liveSync.detail}
              className="w-full text-[11px] text-[#DDEBCB]/90 hover:text-white flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    liveSync.isHealthy ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-pulse'
                  }`}
                />
                <span>Live Sync</span>
              </span>
              <span
                className={`font-mono font-bold ${
                  liveSync.isHealthy ? 'text-emerald-300' : 'text-[#E3A21A]'
                }`}
              >
                {liveSync.label}
              </span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="min-h-[34px] px-2 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" /> Store
              </button>
              <button
                type="button"
                onClick={() => void logoutAdmin()}
                className="min-h-[34px] px-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3 h-3" /> Sign Out
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Breadcrumbs */}
        <header className="h-[60px] sticky top-0 z-20 bg-white border-b border-[#4B2E1A]/15 px-2.5 sm:px-4 md:px-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              aria-label="Open admin navigation drawer"
              className="md:hidden w-9 h-9 rounded-lg bg-[#1F4D36] text-[#FFF6DE] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden 2xl:flex items-center gap-1.5 text-xs text-[#4B2E1A]/75 shrink-0">
              <span className="font-semibold text-[#1F4D36]">Aura Admin</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              <span className="text-[#4B2E1A]/65">{activeNav.group}</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              <span className="font-bold text-[#1D1B16]">{activeNav.label}</span>
            </div>

            <div className="hidden lg:flex 2xl:hidden items-center gap-1.5 text-xs text-[#4B2E1A]/75 shrink-0">
              <span className="font-bold text-[#1D1B16] truncate max-w-[130px]">{activeNav.label}</span>
            </div>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search commands, orders, batches, or products"
              className="flex-1 sm:flex-initial sm:w-40 lg:w-44 xl:w-48 max-w-[220px] min-w-[120px] min-h-[36px] px-2.5 rounded-lg bg-[#FFF6DE]/70 hover:bg-[#FFF6DE] border border-[#4B2E1A]/15 text-xs text-[#4B2E1A]/80 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 truncate min-w-0">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate hidden sm:inline">Search...</span>
                <span className="truncate sm:hidden">{activeNav.label}</span>
              </span>
              <kbd className="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded bg-white border border-[#4B2E1A]/15 font-mono text-[10px]">Ctrl+K</kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Live Supabase Heartbeat (SELECT 1 every 30 seconds) */}
            <SupabaseHeartbeat
              variant="header"
              onOpenDiagnostics={() => setDiagnosticsOpen(true)}
            />

            <div
              data-testid="admin-single-owner-badge"
              title={`Single Admin Active Instance (${sessionId || 'Verified'})`}
              className="hidden sm:inline-flex min-h-[36px] px-2 rounded-lg bg-[#DDEBCB]/80 text-[#1F4D36] text-xs font-bold border border-[#1F4D36]/20 items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#1F4D36] shrink-0" />
              <span>{adminUsername}</span>
              <span className="hidden 2xl:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1F4D36] text-[#FFF6DE]">
                1 Instance
              </span>
            </div>

            <button
              type="button"
              data-testid="admin-signout-btn"
              onClick={() => void logoutAdmin()}
              title="Sign out and release the single-instance Admin lock"
              className="min-h-[36px] px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">Sign Out</span>
            </button>

            <button
              type="button"
              onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
              className="hidden 2xl:inline-flex items-center justify-center min-h-[36px] px-2.5 rounded-lg bg-[#FFF6DE]/70 border border-[#4B2E1A]/15 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {density === 'comfortable' ? 'Dense' : 'Roomy'}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setQuickCreateOpen((v) => !v)}
                aria-label="Quick create menu"
                className="min-h-[36px] px-2.5 rounded-lg bg-[#E3A21A] hover:bg-[#d59614] text-[#1D1B16] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden lg:inline">Quick Create</span>
              </button>
              {quickCreateOpen && (
                <div className="absolute right-0 top-11 w-56 rounded-xl bg-white border border-[#4B2E1A]/20 p-1.5 space-y-0.5 z-30 shadow-lg">
                  {[
                    { label: 'Manual WhatsApp / Phone Order', sec: 'orders', action: 'manual_order' as const },
                    { label: 'Add Mill Batch (FEFO)', sec: 'stock', action: 'new_batch' as const },
                    { label: 'New Oil / Pantry SKU', sec: 'products', action: 'new_product' as const },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => triggerQuickCreate(q.sec, q.action)}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#FFF6DE] text-xs font-semibold cursor-pointer"
                    >
                      + {q.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open notifications"
              className="relative w-9 h-9 rounded-lg hover:bg-[#FFF6DE] border border-[#4B2E1A]/12 flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#C7402D] text-[#FFF6DE] font-mono text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              className="hidden sm:flex w-9 h-9 rounded-lg hover:bg-[#FFF6DE] border border-[#4B2E1A]/12 items-center justify-center cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {instanceInfo?.isLocalFallback && (
          <div className="bg-rose-50 border-b border-rose-300 px-4 md:px-6 py-2.5 text-xs text-rose-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>Supabase PostgreSQL not configured on this host:</strong> Orders cannot be placed until{' '}
              <code className="px-1 py-0.5 rounded bg-rose-100 font-mono">SUPABASE_DB_URL</code> is added in this deployment&apos;s Environment Variables / Secrets.
            </div>
            <button
              type="button"
              onClick={() => setDiagnosticsOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
            >
              View Diagnostics
            </button>
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Admin Bottom Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 h-[62px] bg-[#1F4D36] text-[#FFF6DE] z-30 grid grid-cols-5 items-center text-[11px] border-t border-white/10 pb-safe">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard, badge: 0 },
          { id: 'orders', label: 'Orders', icon: ShoppingBag, badge: data?.kpis.toPack || 0 },
          { id: 'products', label: 'Products', icon: Box, badge: 0 },
          { id: 'stock', label: 'Stock', icon: Boxes, badge: data?.kpis.lowStockCount || 0 },
        ].map((b) => {
          const Icon = b.icon;
          const active = activeSection === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectSection(b.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
                active ? 'text-[#E3A21A] font-bold' : 'text-[#FFF6DE]/90'
              }`}
            >
              <span className="relative">
                <Icon className="w-4 h-4" />
                {b.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#C7402D] text-[#FFF6DE] font-mono text-[9px] font-bold flex items-center justify-center">
                    {b.badge}
                  </span>
                )}
              </span>
              <span className="text-[10px] truncate max-w-[64px]">{b.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreSheetOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer text-[#FFF6DE]/90"
        >
          <MoreHorizontal className="w-4 h-4" />
          <span className="text-[10px]">All (8)</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      <Drawer open={moreSheetOpen} onClose={() => setMoreSheetOpen(false)} title="All Admin Screens" side="right">
        <div className="space-y-2">
          {allowedNav.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                setMoreSheetOpen(false);
                onSelectSection(n.id);
              }}
              className="w-full p-3 rounded-xl bg-white border border-[#4B2E1A]/15 text-left font-semibold text-sm flex items-center justify-between cursor-pointer"
            >
              <span>{n.label}</span>
              {n.badge ? <span className="px-2 py-0.5 rounded-full bg-[#C7402D] text-[#FFF6DE] font-mono text-xs">{n.badge}</span> : null}
            </button>
          ))}
          <Button variant="forest" className="w-full mt-4" onClick={() => navigate('/')}>Back to Customer Store</Button>
          <Button
            variant="danger"
            className="w-full"
            onClick={() => {
              setMoreSheetOpen(false);
              void logoutAdmin();
            }}
          >
            Sign Out Admin ({adminUsername})
          </Button>
        </div>
      </Drawer>

      {/* Notification Centre Drawer */}
      <Drawer open={notifOpen} onClose={() => setNotifOpen(false)} title="Notification Centre">
        <div className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-[#4B2E1A]/15">
            <span className="text-xs font-bold flex items-center gap-2">
              {soundEnabled ? <Volume2 className="w-4 h-4 text-[#1F4D36]" /> : <VolumeX className="w-4 h-4" />} New-order Chime
            </span>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${soundEnabled ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-[#F2E2B8]'}`}
            >
              {soundEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          {(data?.notifications || []).length > 0 && unreadCount > 0 && (
            <Button size="sm" variant="secondary" className="w-full" onClick={markAllNotificationsRead}>
              <CheckCheck className="w-3.5 h-3.5" /> Mark All Read ({unreadCount})
            </Button>
          )}

          <div className="space-y-2">
            {(data?.notifications || []).length === 0 ? (
              <p className="text-xs text-[#4B2E1A]/75 text-center py-8 bg-white rounded-xl border border-[#4B2E1A]/12">
                No notifications yet. New customer orders, trade enquiries, and claims appear here in real time.
              </p>
            ) : (
              (data?.notifications || []).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openNotification(n.id, n.link)}
                  className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer space-y-1 ${
                    n.read ? 'bg-white border-[#4B2E1A]/10 opacity-75' : 'bg-[#FFF6DE]/70 border-[#E3A21A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#1F4D36]">
                    <span>{n.group}</span>
                    <span className="font-mono">{new Date(n.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <div className="font-bold text-sm">{n.title}</div>
                  <p className="text-xs text-[#4B2E1A]/80">{n.body}</p>
                </button>
              ))
            )}
          </div>
        </div>
      </Drawer>

      {/* Cross-Entity Command Palette (Ctrl+K) */}
      <Modal open={paletteOpen} onClose={() => setPaletteOpen(false)} title="Command Palette (Ctrl+K)">
        <div className="space-y-3">
          <input
            autoFocus
            type="text"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search screens, Order #, Customer phone, Batch #, SKU..."
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#4B2E1A]/20 text-sm"
          />
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {searchResults.orders.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase text-[#4B2E1A]/60 px-2 pb-1">Orders</div>
                {searchResults.orders.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setFocusedEntityId(o.id);
                      onSelectSection('orders');
                      setPaletteOpen(false);
                      setGlobalSearch('');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[#FFF6DE] text-left text-xs font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      <strong className="font-mono">{o.orderNumber}</strong> · {o.customerName}
                    </span>
                    <span className="font-mono text-[#1F4D36] tabular-nums">{formatINR(o.totalPaise)}</span>
                  </button>
                ))}
              </div>
            )}

            {searchResults.products.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase text-[#4B2E1A]/60 px-2 pb-1">Products & SKUs</div>
                {searchResults.products.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setFocusedEntityId(p.id);
                      onSelectSection('products');
                      setPaletteOpen(false);
                      setGlobalSearch('');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[#FFF6DE] text-left text-xs font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>{p.nameEn}</span>
                    <span className="font-mono text-[#4B2E1A]/75">{p.variants.map((v) => v.sku).join(', ')}</span>
                  </button>
                ))}
              </div>
            )}

            {searchResults.batches.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase text-[#4B2E1A]/60 px-2 pb-1">Mill Batches</div>
                {searchResults.batches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setFocusedEntityId(b.batchNumber);
                      onSelectSection('stock');
                      setPaletteOpen(false);
                      setGlobalSearch('');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[#FFF6DE] text-left text-xs font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span className="font-mono">{b.batchNumber}</span>
                    <span className="text-[#4B2E1A]/75">{b.productNameEn} ({b.qtyAvailable} avail)</span>
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className="text-[10px] font-bold uppercase text-[#4B2E1A]/60 px-2 pb-1">Admin Modules</div>
              {searchResults.screens.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onSelectSection(n.id);
                    setPaletteOpen(false);
                    setGlobalSearch('');
                  }}
                  className="w-full px-3 py-2 rounded-lg hover:bg-[#FFF6DE] text-left text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Command className="w-3.5 h-3.5 text-[#1F4D36]" />
                  <span>{n.label}</span>
                  <span className="ml-auto text-[10px] text-[#4B2E1A]/60">{n.group}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Keyboard Shortcuts Help */}
      <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard Shortcuts">
        <div className="space-y-2 text-xs">
          {[
            ['Ctrl + K', 'Open Cross-Entity Command Palette'],
            ['/', 'Focus Global Search'],
            ['G then O', 'Jump straight to Orders'],
            ['?', 'Open this Shortcuts Guide'],
            ['Esc', 'Close active drawer or modal'],
          ].map(([k, desc]) => (
            <div key={k} className="flex items-center justify-between p-2.5 rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/12">
              <span>{desc}</span>
              <kbd className="px-2 py-1 rounded bg-white border border-[#4B2E1A]/20 font-mono text-[11px] font-bold">{k}</kbd>
            </div>
          ))}
        </div>
      </Modal>

      {/* Supabase Connection Health & Persistence Diagnostics Modal */}
      <Modal
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        title="Supabase Connection Health"
        maxWidth="max-w-xl"
      >
        <div className="space-y-3.5 text-xs text-[#1D1B16]">
          {/* Dedicated 30-second SELECT 1 Heartbeat Card */}
          <SupabaseHeartbeat variant="card" />

          {/* Instance Verification & Anti-Local / Anti-Stale Banner */}
          <div
            className={`p-3.5 rounded-2xl border space-y-2 ${
              backendHealth === 'reachable' && instanceInfo?.isExpectedInstance
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : backendHealth === 'degraded' || backendHealth === 'checking'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                {backendHealth === 'reachable' && instanceInfo?.isExpectedInstance ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold text-sm">
                    {backendHealth === 'reachable' && instanceInfo?.isExpectedInstance
                      ? 'Verified Remote Supabase Instance (Live)'
                      : instanceInfo?.isLocalFallback
                        ? 'Warning: Local Fallback Mode Active'
                        : backendHealth === 'degraded'
                          ? 'Supabase Health Degraded'
                          : backendHealth === 'checking'
                            ? 'Checking Supabase API Heartbeat...'
                            : 'Backend / Supabase Unreachable'}
                  </div>
                  <div className="text-[11px] opacity-85 mt-0.5">
                    {instanceInfo?.reason || 'Periodic 15s anti-cache heartbeat active.'}
                  </div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/70 border border-black/10 shrink-0">
                HB #{backendStatus?.heartbeatSeq ?? heartbeatCount}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px] font-mono">
              <div className="px-2.5 py-1.5 rounded-lg bg-white/70 border border-black/10">
                <span className="opacity-65">Project:</span>{' '}
                <strong>{backendStatus?.projectRef || 'none'}</strong>
                {instanceInfo?.expectedProjectRef && (
                  <span className="opacity-70">
                    {instanceInfo.isExpectedInstance ? ' (matched)' : ` != ${instanceInfo.expectedProjectRef}`}
                  </span>
                )}
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-white/70 border border-black/10">
                <span className="opacity-65">DB / Mode:</span>{' '}
                <strong>{instanceInfo?.databaseName || '—'}</strong> ({backendStatus?.mode || 'unknown'})
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-white/70 border border-black/10">
                <span className="opacity-65">API Heartbeat:</span>{' '}
                <strong>
                  {backendStatus?.apiHeartbeat
                    ? `${backendStatus.apiHeartbeat.ok ? 'ALIVE' : 'ERR'} · HTTP ${backendStatus.apiHeartbeat.httpStatus ?? '—'} · ${backendStatus.apiHeartbeat.latencyMs}ms`
                    : 'pending'}
                </strong>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-white/70 border border-black/10">
                <span className="opacity-65">DB Ping / Guard:</span>{' '}
                <strong>{backendStatus?.latencyMs ?? 0}ms</strong> ·{' '}
                {instanceInfo?.isLocalFallback || instanceInfo?.isStaleCache ? 'FALLBACK/STALE' : 'No Local Cache'}
              </div>
            </div>
          </div>

          {backendStatus?.tableCounts && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { label: 'Orders', val: backendStatus.tableCounts.orders },
                { label: 'Customers', val: backendStatus.tableCounts.customers },
                { label: 'Saved Carts', val: backendStatus.tableCounts.customer_carts },
                { label: 'Sessions', val: backendStatus.tableCounts.customer_sessions ?? 0 },
                { label: 'Products', val: backendStatus.tableCounts.products },
              ].map((t) => (
                <div key={t.label} className="p-2 rounded-xl bg-[#FFF6DE]/70 border border-[#4B2E1A]/15 text-center">
                  <div className="text-[10px] font-bold uppercase text-[#4B2E1A]/70">{t.label}</div>
                  <div className="font-mono text-base font-bold text-[#1F4D36] mt-0.5">{t.val}</div>
                </div>
              ))}
            </div>
          )}

          {/* Authenticated Session & Cart Table Persistence Diagnostic Card */}
          <div className="p-3.5 rounded-2xl bg-white border border-[#4B2E1A]/15 space-y-2">
            <div>
              <div className="font-bold text-sm text-[#1D1B16]">Authenticated Session &amp; Cart Persistence Test</div>
              <div className="text-[11px] text-[#4B2E1A]/75">
                Creates an authenticated Supabase session, writes to <code>public.customer_carts</code>, reads it back across a fresh session lookup, and cleans up automatically.
              </div>
            </div>

            {backendStatus?.cartSessionCheck ? (
              <div className="space-y-1.5 pt-1">
                {[
                  { label: 'Authenticated session created & verified', ok: backendStatus.cartSessionCheck.sessionCreated && backendStatus.cartSessionCheck.sessionVerified },
                  { label: 'Authenticated write to public.customer_carts', ok: backendStatus.cartSessionCheck.cartWritten },
                  { label: 'Immediate read-back verified from Supabase', ok: backendStatus.cartSessionCheck.cartReadBackVerified },
                  { label: 'Cross-refresh session rehydration verified', ok: backendStatus.cartSessionCheck.rehydratedAcrossSession },
                  { label: 'Cleanup DELETE verified (zero rows left)', ok: backendStatus.cartSessionCheck.cleanedUp },
                ].map((step) => (
                  <div
                    key={step.label}
                    className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/10"
                  >
                    <span className="font-medium">{step.label}</span>
                    <span className={`font-mono font-bold ${step.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {step.ok ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                ))}
                <div className="text-[11px] font-mono text-[#4B2E1A]/70 flex items-center justify-between pt-0.5">
                  <span>Session: {backendStatus.cartSessionCheck.sessionIdMasked}</span>
                  <span>{backendStatus.cartSessionCheck.durationMs}ms</span>
                </div>
              </div>
            ) : (
              <div className="p-2 rounded-xl bg-[#FFF6DE]/50 text-[#4B2E1A]/80 text-[11px]">
                Click <strong>Test Cart Session</strong> below (or run <code>npm run diagnose:supabase</code>) to verify authenticated session + cart persistence end-to-end.
              </div>
            )}
          </div>

          {/* Orders Table Write Sanity Test Card */}
          <div className="p-3.5 rounded-2xl bg-white border border-[#4B2E1A]/15 space-y-2">
            <div>
              <div className="font-bold text-sm text-[#1D1B16]">Orders Table Write Sanity Test</div>
              <div className="text-[11px] text-[#4B2E1A]/75">
                Inserts a temporary diagnostic row into <code>public.orders</code>, reads it back, and deletes it automatically.
              </div>
            </div>

            {backendStatus?.ordersWriteCheck ? (
              <div className="space-y-1.5 pt-1">
                {[
                  { label: 'INSERT into public.orders', ok: backendStatus.ordersWriteCheck.inserted },
                  { label: 'SELECT read-back verification', ok: backendStatus.ordersWriteCheck.readBackVerified },
                  { label: 'Cleanup DELETE verified (zero rows left)', ok: backendStatus.ordersWriteCheck.cleanedUp },
                ].map((step) => (
                  <div
                    key={step.label}
                    className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/10"
                  >
                    <span className="font-medium">{step.label}</span>
                    <span className={`font-mono font-bold ${step.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {step.ok ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                ))}
                <div className="text-[11px] font-mono text-[#4B2E1A]/70 flex items-center justify-between pt-0.5">
                  <span>Probe: {backendStatus.ordersWriteCheck.orderNumber}</span>
                  <span>{backendStatus.ordersWriteCheck.durationMs}ms</span>
                </div>
                {backendStatus.ordersWriteCheck.error && (
                  <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                    {backendStatus.ordersWriteCheck.error}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2 rounded-xl bg-[#FFF6DE]/50 text-[#4B2E1A]/80 text-[11px]">
                No orders write test run since server startup. Click <strong>Test Orders Write</strong> below to verify.
              </div>
            )}
          </div>

          {backendStatus?.error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-[11px]">
              <strong>Last error:</strong> {backendStatus.error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={backendChecking}
              onClick={() => void checkBackendStatus()}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Heartbeat
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={cartSessionRunning}
                onClick={() => void runCartSessionDiagnostic()}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Test Cart Session
              </Button>
              <Button
                type="button"
                size="sm"
                loading={writeSanityRunning}
                onClick={() => void runOrdersWriteSanityTest()}
              >
                <Database className="w-3.5 h-3.5" />
                Test Orders Write
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
