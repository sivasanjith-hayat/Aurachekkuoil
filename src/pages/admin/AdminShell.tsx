import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  Boxes,
  CheckCheck,
  ChevronRight,
  Command,
  ExternalLink,
  HelpCircle,
  LayoutDashboard,
  Megaphone,
  Menu,
  MoreHorizontal,
  PackageCheck,
  Plus,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatINR } from '../../shared/businessRules';
import { useStore } from '../../context/StoreContext';
import type { StaffRole } from '../../shared/types';
import { Button, Drawer, Modal } from '../../components/UI';
import { useAdmin, type AdminQuickAction } from './AdminContext';

const ALL_ROLES: StaffRole[] = ['Owner', 'Manager', 'Packing', 'Marketing', 'Support', 'Accountant', 'Content editor'];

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
    role,
    setRole,
    data,
    can,
    adminFetch,
    refreshAdmin,
    density,
    setDensity,
    soundEnabled,
    setSoundEnabled,
    wsLive,
    setPendingQuickAction,
    setFocusedEntityId,
  } = useAdmin();

  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const navItems: NavEntry[] = useMemo(
    () => [
      { id: 'dashboard', label: 'Control Room', group: 'Operations', icon: LayoutDashboard, perm: 'dashboard' },
      { id: 'orders', label: 'Orders', group: 'Operations', icon: ShoppingBag, perm: 'orders', badge: data?.kpis.toPack },
      { id: 'packing', label: 'Packing Station', group: 'Operations', icon: PackageCheck, perm: 'orders' },
      { id: 'shipping', label: 'Shipping Hub', group: 'Operations', icon: Truck, perm: 'shipping', badge: data?.kpis.toShip },
      { id: 'claims', label: 'Returns & Tickets', group: 'Operations', icon: AlertTriangle, perm: 'claims', badge: data?.claims.filter((c) => c.status === 'open').length },
      { id: 'phone_view', label: 'Owner Phone', group: 'Operations', icon: Smartphone, perm: 'dashboard' },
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
      { id: 'ads', label: 'Ads & Promotions', group: 'Growth & Governance', icon: Megaphone, perm: 'promotions' },
      { id: 'reports', label: 'Reports & GST', group: 'Growth & Governance', icon: BarChart3, perm: 'reports' },
      { id: 'staff', label: 'Staff & Audit Log', group: 'Growth & Governance', icon: Shield, perm: 'staff' },
      { id: 'settings', label: 'Settings & Backup', group: 'Growth & Governance', icon: Settings, perm: 'settings' },
    ],
    [data]
  );

  const allowedNav = useMemo(
    () => navItems.filter((n) => can(n.perm) || (role === 'Content editor' && (n.id === 'products' || n.id === 'ads'))),
    [navItems, can, role]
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
      .filter((o) => `${o.orderNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ''}`.toLowerCase().includes(q))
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
        <div className="h-[60px] px-4 flex items-center justify-between border-b border-white/10">
          {!collapsed && (
            <button type="button" onClick={() => navigate('/')} className="text-left cursor-pointer min-w-0">
              <div className="font-display font-bold text-base text-[#E3A21A] truncate">Aura Chekku</div>
              <div className="text-[11px] text-[#DDEBCB] truncate">Mill Operations Console</div>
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
            <div className="text-[11px] text-[#DDEBCB] flex items-center justify-between">
              <span>Live Sync</span>
              <span className="font-mono font-bold text-[#E3A21A]">{wsLive ? 'CONNECTED' : 'RECONNECT'}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Storefront
            </button>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Breadcrumbs */}
        <header className="h-[60px] sticky top-0 z-20 bg-white border-b border-[#4B2E1A]/15 px-2.5 sm:px-4 md:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              aria-label="Open admin navigation drawer"
              className="md:hidden w-9 h-9 rounded-lg bg-[#1F4D36] text-[#FFF6DE] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden lg:flex items-center gap-1.5 text-xs text-[#4B2E1A]/75 shrink-0">
              <span className="font-semibold text-[#1F4D36]">Aura Admin</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              <span className="text-[#4B2E1A]/65">{activeNav.group}</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              <span className="font-bold text-[#1D1B16]">{activeNav.label}</span>
            </div>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search commands, orders, batches, or products"
              className="w-full sm:w-64 md:w-80 min-w-0 min-h-[36px] px-2.5 sm:px-3 rounded-lg bg-[#FFF6DE]/70 hover:bg-[#FFF6DE] border border-[#4B2E1A]/15 text-xs text-[#4B2E1A]/80 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 sm:gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate hidden sm:inline">Jump or search...</span>
                <span className="truncate sm:hidden">{activeNav.label} · Search</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white border border-[#4B2E1A]/15 font-mono text-[10px]">Ctrl+K</kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              value={role}
              onChange={(e) => {
                const next = e.target.value as StaffRole;
                setRole(next);
                pushToast('info', `Switched staff role to ${next}`);
              }}
              aria-label="Staff Role Switcher"
              className="max-w-[116px] sm:max-w-none min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-[#DDEBCB]/70 text-[#1F4D36] text-xs font-bold border border-[#1F4D36]/20 cursor-pointer truncate"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>Role: {r}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
              className="hidden xl:inline-flex items-center justify-center min-h-[36px] px-2.5 rounded-lg bg-[#FFF6DE]/70 border border-[#4B2E1A]/15 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {density === 'comfortable' ? 'Dense' : 'Roomy'}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setQuickCreateOpen((v) => !v)}
                aria-label="Quick create menu"
                className="min-h-[36px] px-3 rounded-lg bg-[#E3A21A] hover:bg-[#d59614] text-[#1D1B16] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Quick Create</span>
              </button>
              {quickCreateOpen && (
                <div className="absolute right-0 top-11 w-56 rounded-xl bg-white border border-[#4B2E1A]/20 p-1.5 space-y-0.5 z-30 shadow-lg">
                  {[
                    { label: 'Manual Phone Order', sec: 'orders', action: 'manual_order' as const },
                    { label: 'Add Mill Batch (FEFO)', sec: 'stock', action: 'new_batch' as const },
                    { label: 'New Oil / Pantry SKU', sec: 'products', action: 'new_product' as const },
                    { label: 'New Coupon / Offer', sec: 'ads', action: 'new_coupon' as const },
                    { label: 'Book Courier Shipment', sec: 'shipping', action: 'new_shipment' as const },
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

        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Admin Bottom Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 h-[62px] bg-[#1F4D36] text-[#FFF6DE] z-30 grid grid-cols-5 items-center text-[11px] border-t border-white/10 pb-safe">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard, badge: 0 },
          { id: 'orders', label: 'Orders', icon: ShoppingBag, badge: data?.kpis.toPack || 0 },
          { id: 'shipping', label: 'Ship', icon: Truck, badge: data?.kpis.toShip || 0 },
          { id: 'phone_view', label: 'Phone View', icon: Smartphone, badge: 0 },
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
          <span className="text-[10px]">All (13)</span>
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
            placeholder="Search screens, Order #, AWB, Customer phone, Batch #, SKU..."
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
    </div>
  );
};
