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
  Moon
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme.jsx';
import ItzLogo from './ui/ItzLogo';

export default function Sidebar({
  activeTab,
  setActiveTab,
  user,
  onLogout,
  isCollapsed: controlledCollapsed,
  onToggleCollapse
}) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const { isDark, toggleTheme } = useTheme();
  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const toggleCollapsed = onToggleCollapse || (() => setInternalCollapsed((prev) => !prev));

  const menuItems = [
    { id: 'inicio', label: 'Inicio', icon: LayoutDashboard },
    { id: 'tickets', label: 'Tickets Mesa de Ayuda', icon: Ticket },
    { id: 'inventory', label: 'Inventario Equipos', icon: Monitor },
    { id: 'insumos', label: 'Insumos & Consumos', icon: Package, badge: 'BETA' },
    { id: 'catalogos', label: 'Catálogos', icon: FolderTree },
    { id: 'empleados', label: 'Personal', icon: UserPlus },
    { id: 'agenda', label: 'Agenda', icon: ClipboardList },
    { id: 'bitacora', label: 'Bitácora mensual', icon: ClipboardList },
  ];

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setIsMobileOpen(false);
  };

  const displayName = user?.nombre || user?.username || 'Usuario';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || 'TI';

  return (
    <>
      {/* Topbar para móviles — identidad oficial ITZ Oil & Gas */}
      <header className="lg:hidden bg-black text-white px-4 py-3 flex items-center justify-between border-b-2 border-[#FEC926] sticky top-0 z-40 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <ItzLogo variant="blanco" className="h-8 w-auto" />
          <span className="h-5 w-px bg-white/15 shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#FEC926] truncate">
            Plataforma TI
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-[#FEC926] transition-colors outline-none"
            title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-[#FEC926] transition-colors outline-none"
            aria-label={isMobileOpen ? 'Cerrar menú' : 'Abrir menú'}
          >
            {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Overlay para móvil */}
      {isMobileOpen && (
        <div
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden fixed inset-0 bg-black/70 backdrop-blur-xs z-40 no-print"
        />
      )}

      {/* Sidebar contenedor — Obsidian Black #000000 + acento oficial #FEC926 */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 bg-black text-white border-r border-white/10 flex flex-col justify-between transition-all duration-300 no-print ${
          isMobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        {/* Franja superior insignia ITZ #FEC926 */}
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-[3px] w-full bg-[#FEC926] shrink-0" aria-hidden="true" />

          {/* Encabezado con Logotipo Vectorizado ITZ (respetando Zona Segura) */}
          <div className={`px-4 py-4 flex items-center border-b border-white/10 ${isCollapsed && !isMobileOpen ? 'justify-center flex-col gap-2.5' : 'justify-between gap-2'}`}>
            {(!isCollapsed || isMobileOpen) ? (
              <div className="min-w-0 py-0.5">
                <ItzLogo variant="blanco" className="h-9 w-auto max-w-[168px]" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400 mt-1.5">
                  Control TI &amp; Inventario QR
                </p>
              </div>
            ) : (
              <div className="py-0.5" title="ITZ Oil & Gas · Plataforma TI">
                <ItzLogo variant="isologo-amarillo" className="h-8 w-auto" />
              </div>
            )}

            {/* Botón de colapsar sólo en Desktop */}
            <button
              onClick={toggleCollapsed}
              className="hidden lg:flex p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-neutral-400 hover:text-[#FEC926] transition-colors shrink-0 outline-none"
              title={isCollapsed ? 'Expandir menú' : 'Plegar menú'}
              aria-label={isCollapsed ? 'Expandir menú' : 'Plegar menú'}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* Menú de Navegación Vertical */}
          <nav aria-label="Navegación principal" className="p-3 space-y-1 overflow-y-auto flex-1">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  title={isCollapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all outline-none ${
                    isActive
                      ? 'bg-[#FEC926] text-black font-bold shadow-sm'
                      : 'text-neutral-300 hover:bg-white/[0.08] hover:text-white'
                  } ${isCollapsed && !isMobileOpen ? 'justify-center px-0' : ''}`}
                >
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                      isActive ? 'text-black stroke-[2.25]' : 'text-[#FEC926]/85'
                    }`}
                    aria-hidden="true"
                  />
                  {(!isCollapsed || isMobileOpen) && (
                    <span className="flex items-center justify-between gap-2 flex-1 min-w-0">
                      <span className="truncate">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold tracking-wider uppercase shrink-0 ${
                            isActive
                              ? 'bg-black text-[#FEC926]'
                              : 'bg-[#FEC926]/15 text-[#FEC926] border border-[#FEC926]/30'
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

        {/* Sección de Usuario y Cerrar Sesión */}
        <div className="p-3 border-t border-white/10 bg-[#0A0A0A] space-y-2 shrink-0">
          {(!isCollapsed || isMobileOpen) ? (
            <div className="flex items-center gap-3 px-3 py-2.5 bg-white/[0.05] rounded-xl border border-white/10">
              <div className="w-8 h-8 rounded-lg bg-[#FEC926] text-black font-extrabold text-xs flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="text-xs min-w-0 flex-1">
                <p className="font-bold text-white leading-tight truncate">{displayName}</p>
                <p className="text-[10px] text-[#FEC926] font-semibold uppercase tracking-wider mt-0.5">
                  {user?.role || 'Admin'}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex justify-center py-1" title={`${displayName} (${user?.role || 'Admin'})`}>
              <div className="w-9 h-9 rounded-lg bg-[#FEC926] text-black font-extrabold text-xs flex items-center justify-center">
                {initials}
              </div>
            </div>
          )}

          <div className={`flex gap-2 ${isCollapsed && !isMobileOpen ? 'flex-col items-center' : 'items-center'}`}>
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="p-2.5 bg-white/[0.06] hover:bg-white/[0.12] text-[#FEC926] border border-white/10 rounded-xl transition-colors outline-none shrink-0 flex items-center justify-center"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={onLogout}
              title="Cerrar sesión"
              className={`flex-1 flex items-center gap-2 px-3 py-2.5 bg-white/[0.06] hover:bg-red-600 text-neutral-200 hover:text-white text-xs font-semibold rounded-xl transition-colors outline-none ${
                isCollapsed && !isMobileOpen ? 'w-full justify-center' : ''
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              {(!isCollapsed || isMobileOpen) && <span>Cerrar sesión</span>}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
