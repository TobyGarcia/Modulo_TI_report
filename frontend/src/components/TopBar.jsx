import React from 'react';
import { Monitor, Users, LogOut, UserCheck, ClipboardList, UserPlus, Mail, FolderTree } from 'lucide-react';
import ItzLogo from './ui/ItzLogo';

export default function TopBar({ activeTab, setActiveTab, user, onLogout }) {
  const navItems = [
    { id: 'inventory', label: 'Inventario', icon: Monitor },
    { id: 'catalogos', label: 'Catálogos', icon: FolderTree },
    { id: 'empleados', label: 'Personal', icon: UserPlus },
    { id: 'bitacora', label: 'Bitácora & Agenda', icon: ClipboardList },
    { id: 'm365', label: 'Cuentas M365', icon: Mail },
    { id: 'users', label: 'Usuarios TI', icon: Users },
  ];

  return (
    <header className="bg-black text-white shadow-sm border-b-2 border-[#FEC926] no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex justify-between items-center h-16 gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <ItzLogo variant="blanco" className="h-9 w-auto" />
        </div>

        <nav className="flex items-center gap-1.5 overflow-x-auto">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#FEC926] text-black font-bold'
                    : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-black' : 'text-[#FEC926]'}`} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2 bg-white/[0.06] px-3 py-1.5 rounded-xl border border-white/10">
            <UserCheck className="w-4 h-4 text-[#FEC926]" aria-hidden="true" />
            <div className="text-xs">
              <p className="font-bold text-white leading-tight">{user?.nombre || user?.username || 'Usuario'}</p>
              <p className="text-[10px] text-[#FEC926] font-semibold uppercase">{user?.role || 'Admin'}</p>
            </div>
          </div>

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-red-600 text-neutral-200 hover:text-white text-xs font-semibold rounded-xl transition-colors"
            title="Cerrar sesión"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </div>
    </header>
  );
}
