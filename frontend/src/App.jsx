import React, { useState, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import LoginPage from './components/LoginPage';
import EquipmentList from './components/EquipmentList';
import EquipmentFormModal from './components/EquipmentFormModal';
import ExcelImportModal from './components/ExcelImportModal';
import AuditImportModal from './components/AuditImportModal';
import LabelPrintView from './components/LabelPrintView';
import ScanResultView from './components/ScanResultView';
import BitacoraView from './components/BitacoraView';
import EmployeeManagement from './components/EmployeeManagement';
import SalidasView from './components/SalidasView';
import CatalogosView from './components/CatalogosView';
import DashboardView from './components/DashboardView';
import InsumosView from './components/InsumosView';
import TicketsManagementView from './components/TicketsManagementView';

// PWAs
import ClientPortal from './components/pwa/ClientPortal';
import TechnicianPortal from './components/pwa/TechnicianPortal';
import SupervisorPortal from './components/pwa/SupervisorPortal';
import QrScannerModal from './components/pwa/QrScannerModal';

// Assets
import ItzLogo from './components/ui/ItzLogo';
import { Wrench, ShieldCheck, Laptop, Lock, ArrowRight } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useDialog } from './components/ui/DialogProvider';
import useMessageAlerts from './hooks/useMessageAlerts';
import { useTicketChats } from './components/pwa/TicketChatProvider';
import * as microsoftTeams from '@microsoft/teams-js';
import { OAUTH_CHANNEL_NAME, OAUTH_POPUP_NAME, OAUTH_RESULT_TYPE, tryInitializeTeamsSdk } from './utils/microsoftOAuth';
import {
  getAuthToken,
  getAuthUser,
  setAuthSession,
  clearAuthSession,
  getAuthStorageKeys,
} from './utils/authStorage';

// El APK empaquetado no debe exponer el panel administrativo de escritorio.
// Capacitor carga el mismo bundle local, por lo que se identifica aquí y se
// mantiene dentro de la experiencia PWA.
const isNativeApp = Capacitor.isNativePlatform();

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 bg-red-50 text-red-900 rounded-2xl max-w-lg mx-auto my-8 border border-red-200 text-center space-y-3 shadow-lg">
          <h3 className="font-bold text-base">Atención: Error de Carga de Componente</h3>
          <p className="text-xs text-red-700 font-mono bg-red-100/80 p-2.5 rounded-xl break-all">
            {String(this.state.error?.message || this.state.error)}
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-xl text-xs transition-colors"
          >
            Reintentar y Recargar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const dialog = useDialog();
  const { openChat, clearChats } = useTicketChats();
  const [token, setToken] = useState(() => getAuthToken());

  const [user, setUser] = useState(() => getAuthUser());
  const [microsoftCallbackPending, setMicrosoftCallbackPending] = useState(() => {
    try {
      return window.location.pathname.toLowerCase().startsWith('/auth/callback');
    } catch {
      return false;
    }
  });
  const [microsoftAuthError, setMicrosoftAuthError] = useState(null);
  const handledMicrosoftCallbackRef = useRef(false);

  // Sólo el escaneo QR conserva una ruta con contexto propio. La PWA de
  // supervisión vive en /supervisor; el panel administrativo web conserva su
  // propia entrada en /admin (y en la raíz del sitio).
  const [portalMode, setPortalMode] = useState(() => {
    try {
      const p = window.location.pathname.toLowerCase();
      if (p.startsWith('/scan/')) return 'scan';
      return 'admin';
    } catch {
      return 'admin';
    }
  });

  const [activeTab, setActiveTab] = useState('inicio');
  const [ticketsInitialTab, setTicketsInitialTab] = useState('activos');
  const navigateToTab = (nextTab, initialTicketTab = 'activos') => {
    setTicketsInitialTab(initialTicketTab);
    setActiveTab(nextTab);
  };
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [currentView, setCurrentView] = useState('main'); // 'main' | 'print'
  const [scanId, setScanId] = useState(null);
  const [selectedNativeRole, setSelectedNativeRole] = useState(null);
  const [showScanLogin, setShowScanLogin] = useState(false);
  const [showClientPortal, setShowClientPortal] = useState(() => {
    try {
      if (window.location.pathname.toLowerCase().startsWith('/aplicacion')) return true;
      const clientSession = JSON.parse(localStorage.getItem('cliente_pin_session') || 'null');
      return isNativeApp && !getAuthToken() && Boolean(clientSession?.token);
    } catch { return false; }
  });
  const staffMessageAlerts = !showClientPortal && ['admin', 'supervisor'].includes(user?.role);
  useMessageAlerts(staffMessageAlerts ? token : null, staffMessageAlerts ? user?.id : null, messages => {
    messages.filter(message => message.autor_rol === 'cliente').forEach(message => {
      openChat({ ticketId: message.ticket_id, folio: message.folio, token });
    });
  });
  useEffect(() => { clearChats(); }, [token, showClientPortal, clearChats]);
  const [staffLoginRole, setStaffLoginRole] = useState(() => {
    try {
      if (isNativeApp) return null;
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/tecnico')) return 'tecnico';
      if (path.startsWith('/supervisor')) return 'admin';
    } catch {}
    return null;
  });
  const [selectedEquipmentsToPrint, setSelectedEquipmentsToPrint] = useState([]);
  const [networkIp, setNetworkIp] = useState('');
  
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [equipmentToEdit, setEquipmentToEdit] = useState(null);
  const [equipmentRefreshVersion, setEquipmentRefreshVersion] = useState(0);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isAuditImportModalOpen, setIsAuditImportModalOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('action') === 'scan';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncFromLocation = () => {
      try {
        const path = window.location.pathname.toLowerCase();
        if (path.startsWith('/scan/')) {
          const id = window.location.pathname.replace(/^\/scan\//i, '').replace(/\/+$/, '');
          if (id) {
            setScanId(id);
            setPortalMode('scan');
            return;
          }
        }
        setScanId(null);
        setPortalMode('admin');
        if (!isNativeApp && /^\/(aplicacion|tecnico|supervisor)(\/|$)/.test(path)) {
          // Accesos con contexto comparten service worker y el rol de inicio.
          if (path.startsWith('/aplicacion')) setShowClientPortal(true);
          if (path.startsWith('/tecnico')) setStaffLoginRole('tecnico');
          if (path.startsWith('/supervisor')) setStaffLoginRole('admin');
        }
      } catch (e) {
        console.error('Error al detectar ruta:', e);
      }
    };

    syncFromLocation();
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, []);

  const openScannedEquipment = (equipmentId) => {
    if (!equipmentId) return;
    const normalizedId = String(equipmentId).trim();
    if (!normalizedId) return;
    setIsQrScannerOpen(false);
    setShowClientPortal(false);
    setScanId(normalizedId);
    setPortalMode('scan');
    try {
      window.history.pushState({ scanId: normalizedId }, '', `/scan/${normalizedId}`);
    } catch (e) {
      console.error('Error al actualizar historial:', e);
    }
  };

  const handleExitScanView = () => {
    setScanId(null);
    setPortalMode('admin');
    try {
      const path = window.location.pathname.toLowerCase();
      if (path.startsWith('/scan/')) {
        const fallbackPath = user?.role === 'tecnico'
          ? '/tecnico'
          : (['admin', 'supervisor'].includes(user?.role) && isNativeApp)
            ? '/supervisor'
            : '/';
        window.history.pushState({}, '', fallbackPath);
      }
    } catch (e) {
      console.error('Error al salir de vista de escaneo:', e);
    }
  };

  const handleLoginSuccess = (newToken, newUser) => {
    setMicrosoftAuthError(null);
    if (newUser?.role === 'cliente') {
      try {
        localStorage.setItem('cliente_pin_session', JSON.stringify({ token: newToken, user: newUser }));
      } catch (e) {
        console.error('Error al guardar sesión de cliente:', e);
      }
      setShowClientPortal(true);
      return;
    }
    setToken(newToken);
    setUser(newUser);
    setAuthSession(newToken, newUser);
  };

  useEffect(() => {
    if (!microsoftCallbackPending || handledMicrosoftCallbackRef.current) return;
    handledMicrosoftCallbackRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error');
    const oauthErrorDesc = params.get('error_description');
    const code = params.get('code');
    const state = params.get('state');

    const isOAuthPopup = (() => {
      try {
        return Boolean(window.opener && window.opener !== window) || window.name === OAUTH_POPUP_NAME;
      } catch {
        return false;
      }
    })();

    const notifyPopupParent = async (payload) => {
      const inTeamsPopup = await tryInitializeTeamsSdk(500);
      if (inTeamsPopup) {
        try {
          if (payload?.error) {
            microsoftTeams.authentication.notifyFailure(String(payload.error));
          } else {
            microsoftTeams.authentication.notifySuccess(JSON.stringify(payload));
          }
          return true;
        } catch {}
      }
      if (!isOAuthPopup) return false;
      try {
        if (window.opener && window.opener !== window) {
          window.opener.postMessage({ type: OAUTH_RESULT_TYPE, payload }, window.location.origin);
        }
      } catch {}
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel(OAUTH_CHANNEL_NAME);
          channel.postMessage({ type: OAUTH_RESULT_TYPE, payload });
          channel.close();
        }
      } catch {}
      try {
        window.close();
      } catch {}
      return true;
    };

    if (oauthError) {
      const msg = oauthErrorDesc || `Microsoft rechazó el inicio de sesión (${oauthError}).`;
      void notifyPopupParent({ error: msg }).then((handled) => {
        if (!handled) window.history.replaceState({}, '', '/');
        setMicrosoftAuthError(msg);
        setMicrosoftCallbackPending(false);
      });
      return;
    }

    if (!code || !state) {
      const msg = 'Respuesta de autenticación de Microsoft incompleta.';
      void notifyPopupParent({ error: msg }).then((handled) => {
        if (!handled) window.history.replaceState({}, '', '/');
        setMicrosoftAuthError(msg);
        setMicrosoftCallbackPending(false);
      });
      return;
    }

    fetch('/api/auth/microsoft/exchange', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, state })
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'No se pudo validar el acceso con Microsoft');
        return data;
      })
      .then(async (data) => {
        if (await notifyPopupParent({ token: data.token, user: data.user, returnTo: data.returnTo })) {
          return;
        }
        const rawReturn = typeof data.returnTo === 'string' ? data.returnTo : '/';
        const safeReturn = (
          rawReturn.startsWith('/') &&
          !rawReturn.startsWith('//') &&
          !rawReturn.includes('\\') &&
          !rawReturn.toLowerCase().startsWith('/auth/callback')
        ) ? rawReturn : '/';

        if (data.user?.role === 'cliente') {
          window.history.replaceState({}, '', '/aplicacion');
        } else {
          const lower = safeReturn.toLowerCase();
          let targetPath = lower.startsWith('/aplicacion') ? '/' : safeReturn;
          if (data.user?.role === 'tecnico' && !lower.startsWith('/scan/')) {
            targetPath = '/tecnico';
          } else if (['admin', 'supervisor'].includes(data.user?.role) && lower.startsWith('/tecnico')) {
            targetPath = '/';
          }
          window.history.replaceState({}, '', targetPath);
          const targetLower = targetPath.toLowerCase();
          if (targetLower.startsWith('/tecnico')) setStaffLoginRole('tecnico');
          else if (targetLower.startsWith('/supervisor')) setStaffLoginRole('admin');
          else if (targetLower.startsWith('/scan/')) {
            const id = targetPath.replace(/^\/scan\//i, '').split('?')[0].replace(/\/+$/, '');
            if (id) {
              setScanId(id);
              setPortalMode('scan');
            }
          }
        }
        handleLoginSuccess(data.token, data.user);
      })
      .catch(async (err) => {
        const msg = err.message || 'No se pudo completar el inicio de sesión con Microsoft.';
        if (await notifyPopupParent({ error: msg })) {
          setMicrosoftAuthError(msg);
          return;
        }
        window.history.replaceState({}, '', '/');
        setMicrosoftAuthError(msg);
      })
      .finally(() => {
        setMicrosoftCallbackPending(false);
      });
  }, [microsoftCallbackPending]);

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    clearAuthSession();
    if (isNativeApp) { setSelectedNativeRole(null); setStaffLoginRole(null); }
  };

  useEffect(() => {
    if (!token || microsoftCallbackPending) return;
    const controller = new AbortController();

    const verifySession = () => {
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal,
      })
        .then(async (res) => {
          if (res.status === 401 || res.status === 403) {
            setToken(null);
            setUser(null);
            clearAuthSession();
            return;
          }
          if (!res.ok) return;
          const data = await res.json();
          if (data?.user) {
            setUser(data.user);
            setAuthSession(token, data.user);
          }
        })
        .catch((err) => {
          if (err.name !== 'AbortError') {
            console.error('Error al verificar sesión:', err);
          }
        });
    };

    verifySession();
    const onVisible = () => {
      if (document.visibilityState === 'visible') verifySession();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', verifySession);

    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', verifySession);
    };
  }, [token, microsoftCallbackPending]);

  useEffect(() => {
    const handleStorageChange = (event) => {
      const { tokenKey, userKey } = getAuthStorageKeys();
      if (event.key !== tokenKey && event.key !== userKey && event.key !== null) {
        return;
      }
      setToken(getAuthToken());
      setUser(getAuthUser());
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const handleSaveEquipment = async (formData) => {
    try {
      const isEdit = !!formData.id;
      const url = isEdit ? `/api/equipos/${formData.id}` : '/api/equipos';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Error al guardar');
      }

      setIsFormModalOpen(false);
      setEquipmentToEdit(null);
      setCurrentView('main');
      setEquipmentRefreshVersion(version => version + 1);
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger', title: 'Error al guardar' });
    }
  };

  const handleOpenAddModal = () => {
    setEquipmentToEdit(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = async (equipo) => {
    try {
      const res = await fetch(`/api/equipos/${equipo.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible cargar el detalle del equipo');
      setEquipmentToEdit(await res.json());
      setIsFormModalOpen(true);
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger', title: 'Error al cargar equipo' });
    }
  };

  const handleOpenPrintView = (equipments, ip) => {
    setSelectedEquipmentsToPrint(equipments);
    if (ip) setNetworkIp(ip);
    setCurrentView('print');
  };

  if (microsoftCallbackPending) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-[#fec827]/40 p-8 max-w-sm w-full text-center space-y-4">
          <div className="w-10 h-10 border-4 border-[#fec827] border-t-transparent rounded-full animate-spin mx-auto" />
          <div>
            <h1 className="text-base font-extrabold text-neutral-950 dark:text-neutral-100">
              Validando acceso con Microsoft
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Verificando tu cuenta corporativa en el sistema…
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Cliente puede entrar con PIN desde la pantalla común o desde un QR.
  if (showClientPortal) {
    const canReturnToStaffLogin = isNativeApp || !window.location.pathname.toLowerCase().startsWith('/aplicacion');
    return <ClientPortal
      initialEquipmentId={scanId}
      onBackRole={canReturnToStaffLogin ? () => {
        setShowClientPortal(false);
        setSelectedNativeRole(null);
      } : undefined}
    />;
  }

  // ================= ESCANEO QR INTELIGENTE (/scan/:id) =================
  if (portalMode === 'scan' && scanId) {
    // Seguridad: los códigos QR sólo pueden abrirse desde el escáner interno de la APK móvil.
    if (!isNativeApp) {
      return (
        <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl overflow-hidden max-w-sm w-full shadow-2xl border border-white/15">
            <div className="bg-black px-6 py-5 border-b-[3px] border-[#FEC926] flex justify-center">
              <ItzLogo variant="blanco" className="h-10 w-auto" />
            </div>
            <div className="p-7 space-y-5 text-center">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h1 className="text-lg font-black text-slate-900 dark:text-neutral-100">
                  Lo sentimos, solo personal técnico puede ver esto
                </h1>
                <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                  Este código QR está protegido. Para consultar la información del equipo debes escanearlo únicamente desde la aplicación móvil oficial (APK).
                </p>
              </div>
              <div className="rounded-xl bg-[#FFF9E6] dark:bg-amber-950/40 border border-[#FCE48D] dark:border-amber-800 px-3 py-2.5 text-[11px] font-semibold text-[#8A6500] dark:text-amber-200 flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Acceso restringido fuera del aplicativo</span>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Si ya está autenticado con credenciales de TI en la APK, mostrar consola técnica directa
    if (token) {
      return (
        <>
          <ScanResultView
            equipmentId={scanId}
            token={token}
            onLogout={handleLogout}
            currentUser={user}
            onBack={handleExitScanView}
          />
          <QrScannerModal
            isOpen={isQrScannerOpen}
            onClose={() => setIsQrScannerOpen(false)}
            onScanSuccess={openScannedEquipment}
          />
        </>
      );
    }

    // Si el usuario presiona "Acceso Técnico", mostrar login
    if (!token) {
      return (
        <div className="relative">
          <LoginPage onLoginSuccess={handleLoginSuccess} isScanAccess={true} />
        </div>
      );
    }

    // Landing inteligente al escanear QR sin credenciales previas
    return (
      <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl overflow-hidden max-w-sm w-full shadow-itz-elevated border border-white/15 animate-fade-in">
          <div className="bg-black px-6 py-5 border-b-[3px] border-[#FEC926] flex justify-center">
            <ItzLogo variant="blanco" className="h-10 w-auto" />
          </div>

          <div className="p-6 space-y-5 text-center">
            <div>
              <h2 className="text-lg font-extrabold text-black">Equipo Identificado</h2>
              <p className="text-xs text-neutral-500 mt-1">
                Etiqueta QR escaneada exitosamente (ID #{scanId})
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              {/* Opción 1: Empleado reporta falla */}
              <button
                onClick={() => setShowClientPortal(true)}
                className="w-full py-3.5 px-4 bg-[#FEC926] hover:bg-[#E5B217] text-black rounded-2xl font-extrabold text-xs shadow-sm flex items-center justify-between transition-colors group"
              >
                <div className="flex items-center gap-2.5">
                  <Laptop className="w-4 h-4 text-black" />
                  <div className="text-left">
                    <div className="leading-tight">Reportar falla técnica</div>
                    <div className="text-[10px] text-neutral-800 font-medium">Levantar ticket en Mesa de Ayuda</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>

              {/* Opción 2: Personal técnico */}
              <button
                onClick={() => setShowScanLogin(true)}
                className="w-full py-3.5 px-4 bg-black hover:bg-neutral-800 text-white rounded-2xl font-bold text-xs flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-[#FEC926]" />
                  <div className="text-left">
                    <div className="leading-tight">Acceso Técnico / TI</div>
                    <div className="text-[10px] text-neutral-400 font-normal">Consultar bitácora y mantenimiento</div>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#FEC926]">Ingresar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ================= ACCESO ÚNICO Y PANEL ADMINISTRATIVO =================
  if (!token) {
    if (isNativeApp && !selectedNativeRole) return (
      <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl bg-white overflow-hidden shadow-itz-elevated border border-white/15">
          <div className="bg-black px-6 py-6 border-b-[3px] border-[#FEC926] flex justify-center">
            <ItzLogo variant="blanco" className="h-11 w-auto" />
          </div>
          <div className="p-6 space-y-4">
            <div className="text-center">
              <h1 className="text-xl font-extrabold text-black">Selecciona tu acceso</h1>
              <p className="text-xs text-neutral-500 mt-1">Elige el tipo de cuenta para iniciar sesión.</p>
            </div>
            <div className="space-y-2.5">
              {[['admin', 'Administrador'], ['tecnico', 'Técnico TI'], ['cliente', 'Empleado · Mesa de Ayuda']].map(([role, label]) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => { setSelectedNativeRole(role); if (role === 'cliente') setShowClientPortal(true); else setStaffLoginRole(role); }}
                  className={`w-full rounded-xl px-4 py-3.5 text-sm font-bold transition-colors ${
                    role === 'cliente'
                      ? 'bg-[#FEC926] text-black hover:bg-[#E5B217]'
                      : 'bg-black text-white hover:bg-neutral-800 border border-black'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
    return <LoginPage
      onLoginSuccess={handleLoginSuccess}
      onClientAccess={isNativeApp ? undefined : () => { setStaffLoginRole(null); setShowClientPortal(true); }}
      onBackRole={isNativeApp ? () => { setSelectedNativeRole(null); setStaffLoginRole(null); } : undefined}
      staffLoginRole={staffLoginRole}
      isScanAccess={false}
      externalError={microsoftAuthError}
    />;
  }

  // La instalación única de la PWA inicia aquí. El rol decide la experiencia
  // disponible sin requerir dominios ni aplicaciones separadas.
  if (user?.role === 'tecnico') {
    return (
      <>
        <TechnicianPortal
          token={token}
          currentUser={user}
          onLogout={handleLogout}
          onLoginSuccess={handleLoginSuccess}
          isNativeApp={isNativeApp}
          onOpenQrScanner={isNativeApp ? () => setIsQrScannerOpen(true) : undefined}
          onNavigateEquipment={openScannedEquipment}
        />
        <QrScannerModal
          isOpen={isQrScannerOpen}
          onClose={() => setIsQrScannerOpen(false)}
          onScanSuccess={openScannedEquipment}
        />
      </>
    );
  }

  // La PWA de supervisión permanece disponible para administradores en su
  // ruta dedicada. El panel web normal no se sustituye al iniciar sesión.
  const isSupervisorPortal = isNativeApp || window.location.pathname.toLowerCase().startsWith('/supervisor');
  if (['admin', 'supervisor'].includes(user?.role) && isSupervisorPortal) {
    // Teams carga /supervisor. Comparte el mismo tablero operativo que el
    // panel administrativo para que los tiempos no dependan de otra vista.
    return (
      <>
        <SupervisorPortal
          token={token}
          currentUser={user}
          onLogout={handleLogout}
          onOpenQrScanner={() => setIsQrScannerOpen(true)}
        />
        <QrScannerModal
          isOpen={isQrScannerOpen}
          onClose={() => setIsQrScannerOpen(false)}
          onScanSuccess={openScannedEquipment}
        />
      </>
    );
  }

  // Vista de Impresión de Etiquetas
  if (currentView === 'print') {
    return (
      <div className="min-h-screen bg-[#F6F6F4] dark:bg-neutral-950 text-[#0A0A0A] dark:text-neutral-100 flex flex-col lg:flex-row">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={(tab) => {
            navigateToTab(tab);
            setCurrentView('main');
          }}
          user={user}
          onLogout={handleLogout}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        />
        <div className={`flex-1 ${isSidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'} transition-all duration-300`}>
          <LabelPrintView
            selectedEquipments={selectedEquipmentsToPrint}
            networkIp={networkIp}
            onBack={() => setCurrentView('main')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F6F4] dark:bg-neutral-950 text-[#0A0A0A] dark:text-neutral-100 flex flex-col lg:flex-row transition-colors duration-200">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={navigateToTab}
        user={user}
        onLogout={handleLogout}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      <main className={`flex-1 ${isSidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'} transition-all duration-300 min-w-0`}>
        <ErrorBoundary>
          {activeTab === 'inicio' && (
            <DashboardView token={token} onNavigateTab={navigateToTab} />
          )}
          {activeTab === 'tickets' && (
            <TicketsManagementView token={token} currentUser={user} initialTab={ticketsInitialTab} />
          )}
          {activeTab === 'inventory' && (
            <EquipmentList
              token={token}
              currentUser={user}
              onAddClick={handleOpenAddModal}
              onEditClick={handleOpenEditModal}
              onImportClick={() => setIsImportModalOpen(true)}
              onAuditImportClick={() => setIsAuditImportModalOpen(true)}
              onPrintLabelsClick={handleOpenPrintView}
              refreshVersion={equipmentRefreshVersion}
            />
          )}
          {activeTab === 'insumos' && (
            <InsumosView token={token} user={user} />
          )}
          {activeTab === 'catalogos' && (
            <CatalogosView token={token} />
          )}
          {activeTab === 'empleados' && (
            <EmployeeManagement token={token} currentUser={user} />
          )}
          {activeTab === 'agenda' && (
            <BitacoraView key="agenda" token={token} currentUser={user} />
          )}
          {activeTab === 'bitacora' && (
            <BitacoraView key="bitacora" token={token} currentUser={user} bitacoraOnly />
          )}
          {activeTab === 'salidas' && (
            <SalidasView token={token} currentUser={user} />
          )}
        </ErrorBoundary>
      </main>

      <EquipmentFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        onSave={handleSaveEquipment}
        equipmentToEdit={equipmentToEdit}
      />

      <ExcelImportModal
        token={token}
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={() => {
          setIsImportModalOpen(false);
          setEquipmentRefreshVersion(version => version + 1);
        }}
      />

      <AuditImportModal
        token={token}
        isOpen={isAuditImportModalOpen}
        onClose={() => setIsAuditImportModalOpen(false)}
        onImportSuccess={() => setEquipmentRefreshVersion(version => version + 1)}
      />

    </div>
  );
}
