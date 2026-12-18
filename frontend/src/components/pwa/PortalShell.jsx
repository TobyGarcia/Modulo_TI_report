import React from 'react';
import {
  Bell,
  LogOut,
  MapPin,
  Moon,
  QrCode,
  Sun,
} from 'lucide-react';
import ItzLogo from '../ui/ItzLogo';
import { useTheme } from '../../hooks/useTheme.jsx';

export default function PortalShell({
  portalLabel = 'Mesa de Ayuda',
  portalSubtitle = 'Soporte TI',
  navItems = [],
  activeId,
  onSelect,
  userName,
  userSubtitle,
  onLogout,
  bellCount = 0,
  bellTitle,
  showBell = false,
  onBellClick,
  onOpenQrScanner,
  topNotice,
  children,
}) {
  const { isDark, toggleTheme } = useTheme();

  const mobileColumnCount = navItems.length + (onOpenQrScanner ? 1 : 0);
  const mobileGridClass =
    mobileColumnCount <= 2
      ? 'grid-cols-2'
      : mobileColumnCount === 3
        ? 'grid-cols-3'
        : mobileColumnCount === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  return (
    <div className="client-portal-shell flex min-h-dvh flex-col text-stone-900 dark:text-neutral-100">
      <a
        href="#portal-main-content"
        className="sr-only z-50 rounded bg-[#FEC926] px-3 py-2 text-sm font-semibold text-neutral-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Saltar al contenido
      </a>

      {/* Barra superior única: navegación integrada en escritorio (lg+), compacta en móvil/tablet */}
      <header className="client-portal-nav sticky top-0 z-30 border-b border-white/10 text-white">
        <div className="mx-auto flex h-14 w-full max-w-[1800px] items-center justify-between gap-3 px-3 sm:px-5 lg:px-6 xl:px-8">
          <div className="flex min-w-0 items-center gap-4 xl:gap-6">
            {/* Identidad oficial ITZ */}
            <div className="flex min-w-0 shrink-0 items-center gap-2.5 sm:gap-3">
              <ItzLogo variant="blanco" className="h-7 w-auto sm:h-8" alt="ITZ Oil & Gas" />
              <span className="h-5 w-px shrink-0 bg-white/15" aria-hidden="true" />
              <div className="flex min-w-0 items-center gap-2">
                <span className="whitespace-nowrap text-[13px] font-semibold tracking-tight text-white sm:text-sm">
                  {portalLabel}
                </span>
                {portalSubtitle && (
                  <span className="hidden items-center gap-1 whitespace-nowrap text-xs font-normal text-neutral-400 sm:inline-flex lg:hidden 2xl:inline-flex">
                    <MapPin className="h-3 w-3 shrink-0 text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                    {portalSubtitle}
                  </span>
                )}
              </div>
            </div>

            {/* Navegación superior en escritorio (lg+ >= 1024px, siempre en una sola fila sin recorte) */}
            <nav
              aria-label="Secciones principales"
              className="hidden h-14 shrink-0 items-stretch gap-0.5 lg:flex xl:gap-1"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onSelect?.(item.id)}
                    className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 text-[13px] transition-colors xl:gap-2 xl:px-3 ${
                      isActive
                        ? 'font-semibold text-white'
                        : 'font-normal text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#FEC926]' : 'text-neutral-500'}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive ? 'text-[#FEC926]' : 'text-neutral-500'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                    {isActive && (
                      <span
                        className="absolute inset-x-2.5 bottom-0 h-[2px] bg-[#FEC926] xl:inset-x-3"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}

              {onOpenQrScanner && (
                <button
                  type="button"
                  onClick={onOpenQrScanner}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 text-[13px] font-medium text-[#FEC926] transition-colors hover:text-amber-200 xl:px-3"
                >
                  <QrCode className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>QR</span>
                </button>
              )}
            </nav>
          </div>

          {/* Acciones discretas y usuario */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {showBell && (
              <button
                type="button"
                onClick={onBellClick}
                aria-label={bellTitle}
                title={bellTitle}
                className="relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-300 transition-colors hover:bg-white/[0.08] hover:text-white sm:h-9 sm:w-9"
              >
                <Bell className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {bellCount > 0 && (
                  <span
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#FEC926] sm:right-2 sm:top-2"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-white sm:h-9 sm:w-9"
            >
              {isDark ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            {userName && (
              <>
                <span className="mx-1.5 hidden h-4 w-px bg-white/15 md:block lg:hidden xl:block" aria-hidden="true" />
                <div className="hidden max-w-[160px] pr-1 text-right leading-tight md:block lg:hidden xl:block 2xl:max-w-[230px]">
                  <span className="block truncate text-xs font-medium text-neutral-200">{userName}</span>
                  {userSubtitle && (
                    <span className="block truncate text-[10px] text-neutral-400">{userSubtitle}</span>
                  )}
                </div>
              </>
            )}

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-red-500/15 hover:text-red-300 sm:h-9 sm:w-9"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {topNotice}

      <main
        id="portal-main-content"
        className="mx-auto w-full max-w-[1800px] flex-1 px-3 py-3 pb-20 sm:px-5 sm:py-4 sm:pb-20 lg:px-6 lg:py-5 lg:pb-6 xl:px-8"
      >
        {children}
      </main>

      {/* Menú fijo en la parte inferior solo en móvil y tablet (< 1024px) */}
      <nav
        aria-label="Navegación inferior"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#111112]/95 text-white backdrop-blur-sm pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className={`mx-auto grid max-w-2xl ${mobileGridClass}`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`${item.label}${item.count > 0 ? ` (${item.count})` : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelect?.(item.id)}
                className={`relative flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] transition-colors ${
                  isActive
                    ? 'font-semibold text-white'
                    : 'font-normal text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {isActive && (
                  <span
                    className="absolute inset-x-4 top-0 h-[2px] bg-[#FEC926]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? 'text-[#FEC926]' : 'text-neutral-500'
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="flex max-w-full items-baseline gap-1 truncate">
                  <span className="truncate">{item.shortLabel || item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isActive ? 'text-[#FEC926]' : 'text-neutral-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}

          {onOpenQrScanner && (
            <button
              type="button"
              onClick={onOpenQrScanner}
              aria-label="Escanear código QR"
              className="flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold text-[#FEC926] transition-colors hover:text-amber-200"
            >
              <QrCode className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <span>QR</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
