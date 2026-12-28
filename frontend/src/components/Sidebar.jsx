import React, { useState } from 'react';
import {
  LayoutDashboard,
  Monitor,
  LogOut,
  ClipboardList,
  UserPlus,
  FolderTree,
  Package,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Ticket,
  Sun,
  Moon,
  Calendar,
  ExternalLink,
  Tv,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme.jsx';
import ItzLogo from './ui/ItzLogo';

function getUserInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TI';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

function formatRoleLabel(role = '') {
  const norm = String(role || '').trim().toLowerCase();
  if (norm === 'admin' || norm === 'administrador') return 'Administrador';
  if (norm === 'tecnico' || norm === 'técnico') return 'Técnico TI';
  if (norm === 'supervisor') return 'Supervisor';
  return role || 'Administrador';
}

export default function Sidebar({
  activeTab,
  setActiveTab,
  user,
  onLogout,
  isCollapsed: controlledCollapsed,
  onToggleCollapse,
}) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const { isDark, toggleTheme } = useTheme();
  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const toggleCollapsed = onToggleCollapse || (() => setInternalCollapsed((prev) => !prev));

  const menuItems = [
    { id: 'inicio', label: 'Inicio', icon: LayoutDashboard },
    { id: 'tickets', label: 'Tickets Mesa de Ayuda', icon: Ticket },
    { id: 'comanda', label: 'Comanda', icon: Tv, href: '/comanda' },
    { id: 'inventory', label: 'Inventario Equipos', icon: Monitor },
    { id: 'insumos', label: 'Insumos & Consumos', icon: Package, badge: 'BETA' },
    { id: 'catalogos', label: 'Catálogos', icon: FolderTree },
    { id: 'empleados', label: 'Personal', icon: UserPlus },
    { id: 'agenda', label: 'Agenda', icon: Calendar },
    { id: 'bitacora', label: 'Bitácora mensual', icon: ClipboardList },
  ];

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setIsMobileOpen(false);
  };

  const displayName = user?.nombre || user?.username || 'Usuario';
  const roleLabel = formatRoleLabel(user?.role);
  const initials = getUserInitials(displayName);
  const showExpanded = !isCollapsed || isMobileOpen;

  return (
    <>
      {/* Topbar para móviles */}
      <header className="lg:hidden sticky top-0 z-40 flex items-center justify-between border-b border-white/[0.08] bg-[#111112] px-4 py-3 text-white no-print">
        <div className="flex items-center gap-3">
          <ItzLogo variant="blanco" className="h-8 w-auto" alt="ITZ Oil & Gas" />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-neutral-300 transition-colors hover:bg-white/[0.08] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
            title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          >
            {isDark ? <Sun className="h-4 w-4" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}
          </button>
          <button
            type="button"
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
            aria-label={isMobileOpen ? 'Cerrar menú' : 'Abrir menú'}
          >
            {isMobileOpen ? <X className="h-5 w-5" strokeWidth={1.75} /> : <Menu className="h-5 w-5" strokeWidth={1.75} />}
          </button>
        </div>
      </header>

      {/* Overlay para móvil */}
      {isMobileOpen && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] no-print"
        />
      )}

      {/* Sidebar contenedor */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex flex-col justify-between border-r border-white/[0.08] bg-[#111112] text-white transition-all duration-300 no-print ${
          isMobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        {/* Encabezado y navegación */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className={`flex items-center border-b border-white/[0.08] px-4 py-4 ${showExpanded ? 'justify-between gap-2' : 'flex-col gap-3 px-2'}`}>
            <div className={`flex min-w-0 items-center ${showExpanded ? 'gap-2.5' : 'justify-center'}`}>
              {showExpanded ? (
                <div className="min-w-0">
                  <ItzLogo variant="blanco" className="h-10 w-auto" alt="ITZ Oil & Gas" />
                  <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-500">
                    Control TI · Inventario
                  </p>
                </div>
              ) : (
                <ItzLogo variant="isologo-amarillo" className="h-9 w-9" alt="ITZ" />
              )}
            </div>

            {/* Botón de cerrar drawer en móvil */}
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              className="lg:hidden inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.07] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
              aria-label="Cerrar menú"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>

            {/* Botón de colapsar sólo en Desktop */}
            <button
              type="button"
              onClick={toggleCollapsed}
              className="hidden lg:inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-white/[0.07] hover:text-neutral-200 outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
              title={isCollapsed ? 'Expandir menú' : 'Plegar menú'}
              aria-label={isCollapsed ? 'Expandir menú' : 'Plegar menú'}
            >
              {isCollapsed ? <ChevronRight className="h-4 w-4" strokeWidth={1.75} /> : <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />}
            </button>
          </div>

          {/* Menú de Navegación Vertical */}
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3 no-scrollbar" aria-label="Navegación principal">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              // La comanda es una pantalla aparte (/comanda): se abre en otra pestaña.
              if (item.href) {
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    target="_blank"
                    rel="noopener"
                    onClick={() => setIsMobileOpen(false)}
                    title={showExpanded ? 'Abrir la comanda en otra pestaña' : item.label}
                    aria-label={`${item.label} (se abre en otra pestaña)`}
                    className={`group flex w-full items-center rounded-md text-[13px] font-medium text-neutral-400 outline-none transition-colors hover:bg-white/[0.06] hover:text-neutral-100 focus-visible:ring-2 focus-visible:ring-[#FEC926] ${
                      showExpanded ? 'gap-3 px-3 py-2.5' : 'justify-center px-0 py-2.5'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0 text-neutral-500 transition-colors group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                    {showExpanded && (
                      <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                        <span className="truncate">{item.label}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                    )}
                  </a>
                );
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  title={isCollapsed && !isMobileOpen ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex w-full cursor-pointer items-center rounded-md text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926] ${
                    showExpanded ? 'gap-3 px-3 py-2.5' : 'justify-center px-0 py-2.5'
                  } ${
                    isActive
                      ? 'bg-[#FEC926] font-semibold text-[#111112]'
                      : 'font-medium text-neutral-400 hover:bg-white/[0.06] hover:text-neutral-100'
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      isActive ? 'text-[#111112]' : 'text-neutral-500 group-hover:text-[#FEC926]'
                    }`}
                    strokeWidth={isActive ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  {showExpanded && (
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <span className="truncate">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                            isActive
                              ? 'bg-[#111112]/15 text-[#111112]'
                              : 'bg-white/[0.07] text-neutral-400'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Pie sobrio de usuario, tema y salida */}
        <div className="border-t border-white/[0.08] px-3 py-3">
          {showExpanded ? (
            <div className="space-y-2.5">
              {/* Identidad del usuario limpia, sin caja ni bordes pesados */}
              <div className="flex items-center gap-2.5 px-1">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#FEC926] font-mono text-[11px] font-bold tracking-tight text-[#111112]"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium leading-tight text-neutral-100" title={displayName}>
                    {displayName}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] leading-tight text-neutral-500">
                    {roleLabel}
                  </p>
                </div>
              </div>

              {/* Acciones limpias separadas por línea de 1px */}
              <div className="flex items-center justify-between gap-1 border-t border-white/[0.06] pt-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                  aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium text-neutral-400 transition-colors hover:bg-white/[0.06] hover:text-neutral-100 outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
                >
                  {isDark ? (
                    <>
                      <Sun className="h-3.5 w-3.5 text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Modo claro</span>
                    </>
                  ) : (
                    <>
                      <Moon className="h-3.5 w-3.5 text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Modo oscuro</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onLogout}
                  title="Cerrar sesión"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium text-neutral-400 transition-colors hover:bg-red-500/10 hover:text-red-400 outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Salir</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-md bg-[#FEC926] font-mono text-[11px] font-bold tracking-tight text-[#111112]"
                title={`${displayName} · ${roleLabel}`}
              >
                {initials}
              </span>

              <div className="h-px w-6 bg-white/[0.08]" aria-hidden="true" />

              <button
                type="button"
                onClick={toggleTheme}
                title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.07] hover:text-neutral-100 outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
              >
                {isDark ? <Sun className="h-4 w-4 text-[#FEC926]" strokeWidth={1.75} /> : <Moon className="h-4 w-4" strokeWidth={1.75} />}
              </button>

              <button
                type="button"
                onClick={onLogout}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-red-500/10 hover:text-red-400 outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
