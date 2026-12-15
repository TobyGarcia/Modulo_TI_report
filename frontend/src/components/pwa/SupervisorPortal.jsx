import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck, CheckCircle, Clock, AlertTriangle, UserCheck,
  Calendar, CheckSquare, XCircle, ChevronRight, Search,
  LogOut, Star, BarChart3, Filter, X, Inbox, QrCode, BellRing
} from 'lucide-react';
import logoITZ from '../../assets/logotiposQR/ITZ.png';
import CalendarView from '../CalendarView';
import ScheduleMaintenanceModal from '../ScheduleMaintenanceModal';
import TicketsManagementView from '../TicketsManagementView';
import Modal from '../ui/Modal';
import { useDialog } from '../ui/DialogProvider';
import { playAlertChime, speakMessage, unlockAudio } from '../../utils/voiceNotifier';
import { ticketBoardLabel } from '../../utils/ticketBoard';

export default function SupervisorPortal({ token, currentUser, onLogout, onLoginSuccess, onOpenQrScanner }) {
  const dialog = useDialog();
  const [activeTab, setActiveTab] = useState('tablero');
  const [actionError, setActionError] = useState('');
  const [gestionTab, setGestionTab] = useState('tickets'); // 'tickets' | 'preventivos'
  const [pendientes, setPendientes] = useState([]);
  const [todosLosTickets, setTodosLosTickets] = useState([]);
  const [tecnicosList, setTecnicosList] = useState([]);
  const [stats, setStats] = useState(null);
  const [mantenimientos, setMantenimientos] = useState([]);
  const [equipos, setEquipos] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusBanner, setStatusBanner] = useState(null);
  const prevTicketStatesRef = useRef(new Map());
  const hasInitializedTicketsRef = useRef(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [selectedEquipment, setSelectedEquipment] = useState(null);
  const [selectedDateForSchedule, setSelectedDateForSchedule] = useState(null);
  const [existingScheduleToEdit, setExistingScheduleToEdit] = useState(null);

  // Login de supervisor si no hay token
  const [username, setUsername] = useState('supervisor');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState(null);
  const [loginLoading, setLoginLoading] = useState(false);

  // Modal para Aprobar y Asignar
  const [ticketToAssign, setTicketToAssign] = useState(null);
  const [selectedTecnicoId, setSelectedTecnicoId] = useState('');
  const [asignPrioridad, setAsignPrioridad] = useState('media');
  const [asignFecha, setAsignFecha] = useState(() => {
    const d = new Date();
    return d.toISOString().split('T')[0];
  });
  const [asignTipo, setAsignTipo] = useState('correctivo');
  const [assigning, setAssigning] = useState(false);

  // Modal para Rechazar
  const [ticketToReject, setTicketToReject] = useState(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // Cargar datos
  const fetchDashboardData = useCallback(async ({ silent = false } = {}) => {
    if (!token) return;
    if (!silent) setLoading(true);
    try {
      // 1. Tickets pendientes
      const resPend = await fetch('/api/tickets/tecnico/pool', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!resPend.ok) throw new Error('No fue posible cargar los tickets nuevos');
      const pendData = await resPend.json();
      setPendientes(pendData);

      // 2. Todos los tickets para agenda y detección de transiciones
      const resAll = await fetch('/api/tickets', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resAll.ok) {
        const dataAll = await resAll.json();
        setTodosLosTickets(dataAll);

        const list = Array.isArray(dataAll) ? dataAll : [];
        if (!hasInitializedTicketsRef.current) {
          const initial = new Map();
          list.forEach((t) => initial.set(t.id, t.estado));
          prevTicketStatesRef.current = initial;
          hasInitializedTicketsRef.current = true;
        } else {
          let detected = null;
          list.forEach((t) => {
            const prev = prevTicketStatesRef.current.get(t.id);
            if (!prev && t.estado === 'nuevo') {
              detected = { type: 'new', folio: t.folio, message: 'Nuevo ticket recibido' };
            } else if (prev && prev !== t.estado) {
              if (['resuelto', 'cerrado'].includes(t.estado)) {
                detected = { type: 'resolved', folio: t.folio, message: 'El ticket ha sido finalizado' };
              } else if (['pendiente_aprobacion', 'nuevo'].includes(prev) && ['abierto', 'asignado', 'en_proceso'].includes(t.estado)) {
                detected = { type: 'accepted', folio: t.folio, message: 'Tu orden ha sido aceptada' };
              }
            }
            prevTicketStatesRef.current.set(t.id, t.estado);
          });
          if (detected) {
            setStatusBanner(detected);
            void playAlertChime(detected.type);
            speakMessage(detected.message);
          }
        }
      }

      // 3. Métricas
      const resStats = await fetch('/api/tickets/stats/resumen', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resStats.ok) {
        const dataStats = await resStats.json();
        setStats(dataStats);
      }

      // 4. Directorio mínimo de técnicos autorizado para supervisión
      const resUsers = await fetch('/api/usuarios/tecnicos', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resUsers.ok) {
        const users = await resUsers.json();
        setTecnicosList(users);
      }

      // Datos propios del calendario de mantenimientos preventivos.
      const [mantenimientosRes, equiposRes, employeesRes] = await Promise.all([
        fetch('/api/mantenimientos', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/equipos', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/empleados', { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (mantenimientosRes.ok) setMantenimientos(await mantenimientosRes.json());
      if (equiposRes.ok) setEquipos(await equiposRes.json());
      if (employeesRes.ok) setEmployees(await employeesRes.json());
    } catch (err) {
      console.error('Error al cargar datos del supervisor:', err);
      if (!silent) setActionError(err.message || 'No fue posible actualizar la supervisión');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    prevTicketStatesRef.current = new Map();
    hasInitializedTicketsRef.current = false;
    setStatusBanner(null);
    if (!token) return undefined;

    fetchDashboardData();
    const pollId = window.setInterval(() => fetchDashboardData({ silent: true }), 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        fetchDashboardData({ silent: true });
      }
    };
    const onFirstGesture = () => {
      void unlockAudio();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [token, fetchDashboardData]);

  // Manejo de Login
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Credenciales incorrectas');

      if (onLoginSuccess) {
        onLoginSuccess(data.token, data.user);
      }
    } catch (err) {
      setLoginError(err.message);
    } finally {
      setLoginLoading(false);
    }
  };

  const openNewPreventiveSchedule = (date = null) => {
    setSelectedEquipment(null);
    setSelectedDateForSchedule(date);
    setExistingScheduleToEdit(null);
    setIsScheduleModalOpen(true);
  };

  const openScheduleToEdit = (maint) => {
    const equipment = equipos.find((item) => item.id === maint.equipo_id) || {
      id: maint.equipo_id,
      hostname: maint.hostname,
      serial: maint.serial,
      marca: maint.marca,
      modelo: maint.modelo,
      personal_asignado: maint.equipo_personal_asignado,
      area: maint.equipo_area
    };
    setSelectedEquipment(equipment);
    setSelectedDateForSchedule(String(maint.fecha_programada || '').split('T')[0] || null);
    setExistingScheduleToEdit(maint);
    setIsScheduleModalOpen(true);
  };

  const savePreventiveSchedule = async (scheduleData) => {
    try {
      const isEdit = Boolean(scheduleData.id);
      const response = await fetch(isEdit ? `/api/mantenimientos/${scheduleData.id}` : '/api/mantenimientos/programar', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(isEdit
          ? { ...existingScheduleToEdit, ...scheduleData, estado: 'programado', tipo_mantenimiento: 'preventivo' }
          : scheduleData)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'No fue posible guardar el mantenimiento preventivo');
      }
      setIsScheduleModalOpen(false);
      setExistingScheduleToEdit(null);
      setSelectedDateForSchedule(null);
      fetchDashboardData();
    } catch (error) {
      dialog.alert(error.message, { variant: 'danger' });
    }
  };

  // Confirmar Aprobación y Asignación
  const handleConfirmAssign = async () => {
    setActionError('');
    if (!selectedTecnicoId) {
      dialog.alert('Por favor selecciona un técnico responsable', { variant: 'warning' });
      return;
    }
    setAssigning(true);
    try {
      const tecObj = tecnicosList.find((t) => t.id === parseInt(selectedTecnicoId, 10));
      const payload = {
        tecnico_id: parseInt(selectedTecnicoId, 10),
        tecnico_nombre: tecObj?.nombre || 'Técnico TI',
        prioridad: asignPrioridad,
        tipo_servicio: asignTipo,
        fecha_programada_atencion: asignFecha
      };

      const res = await fetch(`/api/tickets/${ticketToAssign.id}/aprobar-asignar`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) { setTicketToAssign(null); await fetchDashboardData(); }
        throw new Error(data.error || 'Error al asignar ticket');
      }

      dialog.alert('¡Ticket aprobado y asignado correctamente!', { variant: 'success' });
      setTicketToAssign(null);
      fetchDashboardData();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setAssigning(false);
    }
  };

  // Confirmar Rechazo
  const handleConfirmReject = async () => {
    setActionError('');
    if (!motivoRechazo.trim()) {
      dialog.alert('Por favor escribe el motivo del rechazo', { variant: 'warning' });
      return;
    }
    setRejecting(true);
    try {
      const res = await fetch(`/api/tickets/${ticketToReject.id}/rechazar`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ motivo_rechazo: motivoRechazo.trim() })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) { setTicketToReject(null); await fetchDashboardData(); }
        throw new Error(data.error || 'Error al rechazar ticket');
      }

      dialog.alert('El ticket ha sido marcado como Rechazado.', { variant: 'info' });
      setTicketToReject(null);
      setMotivoRechazo('');
      fetchDashboardData();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setRejecting(false);
    }
  };

  // 1. Login de Supervisor si no está autenticado
  if (!token) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 border border-amber-600/30">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 bg-amber-800 text-white rounded-2xl flex items-center justify-center mx-auto shadow-md">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-black text-slate-900">Portal Supervisión TI</h2>
            <p className="text-xs text-slate-500">Aprobación, asignación de tareas y agenda de mantenimiento</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-3">
            {loginError && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
                {loginError}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                Usuario Supervisor
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ej. supervisor"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-600 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                Contraseña
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-600 outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 bg-amber-800 hover:bg-amber-800 text-white font-extrabold rounded-xl text-xs shadow-md transition"
            >
              {loginLoading ? 'Ingresando...' : 'Iniciar Sesión Supervisor'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. Panel Principal del Supervisor
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-16">
      {/* Header Mobile */}
      <header className="bg-gradient-to-r from-black via-neutral-900 to-black text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 bg-white rounded-xl p-1 flex items-center justify-center shadow">
              <ShieldCheck className="w-6 h-6 text-amber-800" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-black">Supervisión TI</h1>
                <span className="text-[9px] bg-amber-700/40 text-amber-200 px-1.5 py-0.2 rounded font-mono font-bold uppercase">
                  PWA Supervisor
                </span>
              </div>
              <p className="text-[11px] text-amber-200 font-medium">
                {currentUser?.nombre || 'Coordinador TI'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenQrScanner && (
              <button
                type="button"
                onClick={onOpenQrScanner}
                className="px-2.5 py-1.5 bg-white text-amber-950 hover:bg-amber-50 rounded-lg text-xs font-black flex items-center gap-1.5 shadow-sm transition focus-visible:ring-2 focus-visible:ring-white outline-none"
                title="Escanear QR"
              >
                <QrCode className="w-4 h-4" />
                <span className="hidden sm:inline">Escanear QR</span>
              </button>
            )}
            <button
              onClick={fetchDashboardData}
              className="p-1.5 bg-white/15 hover:bg-white/25 rounded-lg transition"
              title="Refrescar"
            >
              <Clock className="w-4 h-4" />
            </button>
            <button
              onClick={onLogout}
              className="p-1.5 bg-red-500/80 hover:bg-red-600 text-white rounded-lg transition"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pestañas */}
        <div className="max-w-3xl mx-auto px-4 flex border-t border-amber-600/40 overflow-x-auto">
          <button onClick={() => setActiveTab('tablero')} className={`flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-bold border-b-2 ${activeTab === 'tablero' ? 'border-white text-white' : 'border-transparent text-amber-200'}`}>Tablero</button>
          <button
            onClick={() => setActiveTab('aprobaciones')}
            className={`flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-bold text-center border-b-2 transition ${
              activeTab === 'aprobaciones'
                ? 'border-white text-white'
                : 'border-transparent text-amber-200 hover:text-white'
            }`}
          >
            <span className="inline-flex items-center justify-center gap-1"><Inbox className="w-3.5 h-3.5" /> Aprobaciones ({pendientes.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('gestion')}
            className={`flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-bold text-center border-b-2 transition ${
              activeTab === 'gestion'
                ? 'border-white text-white'
                : 'border-transparent text-amber-200 hover:text-white'
            }`}
          >
            <span className="inline-flex items-center justify-center gap-1"><CheckSquare className="w-3.5 h-3.5" /> Tickets / Preventivos</span>
          </button>
          <button
            onClick={() => setActiveTab('metricas')}
            className={`flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-xs font-bold text-center border-b-2 transition ${
              activeTab === 'metricas'
                ? 'border-white text-white'
                : 'border-transparent text-amber-200 hover:text-white'
            }`}
          >
            <span className="inline-flex items-center justify-center gap-1"><BarChart3 className="w-3.5 h-3.5" /> Métricas SLA</span>
          </button>
        </div>
      </header>

      <main className={`${activeTab === 'tablero' ? 'max-w-[1500px]' : 'max-w-3xl'} mx-auto p-4 space-y-4`}>
        {statusBanner && (
          <div
            role={statusBanner.type === 'resolved' ? 'alert' : 'status'}
            className={`sticky top-20 z-20 rounded-2xl border-2 p-3.5 shadow-md flex items-center justify-between gap-3 ${
              statusBanner.type === 'resolved'
                ? 'border-amber-600 bg-amber-50 text-amber-950'
                : statusBanner.type === 'new'
                  ? 'border-amber-400 bg-amber-50 text-amber-950'
                  : 'border-amber-600 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`p-2 rounded-xl shrink-0 ${
                statusBanner.type === 'resolved' ? 'bg-amber-800 text-white' : statusBanner.type === 'new' ? 'bg-amber-500 text-slate-900' : 'bg-[#1c1917] text-white'
              }`}>
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black">{statusBanner.message}</p>
                <p className="text-[11px] opacity-80 truncate">Folio: {statusBanner.folio}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab(statusBanner.type === 'new' ? 'aprobaciones' : 'tablero');
                  setStatusBanner(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-black hover:bg-slate-800 transition"
              >
                {statusBanner.type === 'new' ? 'Revisar' : 'Ver tablero'}
              </button>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                aria-label="Cerrar notificación"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        {actionError && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 flex justify-between gap-3"><span>{actionError}</span><button onClick={() => setActionError('')} aria-label="Cerrar aviso">×</button></div>}
        {(activeTab === 'tablero' || activeTab === 'aprobaciones' || (activeTab === 'gestion' && gestionTab === 'tickets')) && <TicketsManagementView token={token} currentUser={currentUser} />}
        {activeTab === 'gestion' && (
          <div className="flex rounded-xl border border-amber-200 bg-white p-1 shadow-sm">
            <button onClick={() => setGestionTab('tickets')} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${gestionTab === 'tickets' ? 'bg-amber-800 text-white shadow-sm' : 'text-slate-600 hover:bg-amber-50'}`}>
              <CheckSquare className="mr-1 inline w-3.5 h-3.5" /> Tickets
            </button>
            <button onClick={() => setGestionTab('preventivos')} className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${gestionTab === 'preventivos' ? 'bg-amber-800 text-white shadow-sm' : 'text-slate-600 hover:bg-amber-50'}`}>
              <Calendar className="mr-1 inline w-3.5 h-3.5" /> Preventivos
            </button>
          </div>
        )}

        {/* ================= TAB 1: BANDEJA DE APROBACIONES ================= */}
        {false && activeTab === 'aprobaciones' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-800 text-sm">
                Tickets Entrantes Pendientes de Revisión
              </h2>
              <span className="text-xs bg-amber-100 text-amber-950 font-bold px-2 py-0.5 rounded-full">
                {pendientes.length} pendientes
              </span>
            </div>

            {loading ? (
              <div className="text-center py-12 text-slate-400 text-xs">Cargando bandeja...</div>
            ) : pendientes.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center text-slate-400 space-y-2 border border-slate-200">
                <CheckCircle className="w-10 h-10 mx-auto text-[#c68a1d]" />
                <h3 className="font-bold text-slate-700 text-sm">¡Bandeja al día!</h3>
                <p className="text-xs">No hay tickets pendientes de aprobación.</p>
              </div>
            ) : (
              pendientes.map((tck) => (
                <div
                  key={tck.id}
                  className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-xs text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                        {tck.folio}
                      </span>
                      <span className="text-[10px] bg-slate-100 text-slate-700 font-semibold px-2 py-0.5 rounded-full">
                        {new Date(tck.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      Prioridad Sugerida: {tck.prioridad}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{tck.categoria_falla}</h3>
                    <p className="text-xs text-slate-700 mt-0.5 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                      "{tck.descripcion_problema}"
                    </p>
                  </div>

                  {/* Datos del solicitante y equipo */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-amber-50/50 p-2.5 rounded-xl border border-amber-100">
                    <div>
                      <span className="text-slate-500 block text-[10px] uppercase font-bold">Solicitante:</span>
                      <strong className="text-slate-800">{tck.solicitante_nombre}</strong>
                      <div className="text-[11px] text-slate-500">{tck.area_solicitante || 'General'} • {tck.solicitante_email || 'Sin correo'}</div>
                      {tck.area_afectada && <div className="text-[11px] font-bold text-amber-800">Área con falla: {tck.area_afectada}</div>}
                    </div>

                    <div>
                      <span className="text-slate-500 block text-[10px] uppercase font-bold">Equipo:</span>
                      {tck.equipo_id ? (
                        <div>
                          <strong className="text-slate-800">{tck.marca} {tck.modelo}</strong>
                          <div className="text-[11px] text-slate-500 font-mono">S/N: {tck.serial}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">No especificado (Soporte General)</span>
                      )}
                    </div>
                  </div>

                  {/* Acciones de Supervisión */}
                  <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                    <button
                      onClick={() => {
                        setTicketToReject(tck);
                        setMotivoRechazo('');
                      }}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-red-700 font-semibold text-xs rounded-xl transition"
                    >
                      Rechazar
                    </button>
                    <button
                      onClick={() => {
                        setTicketToAssign(tck);
                        setAsignPrioridad(tck.prioridad || 'media');
                        if (tecnicosList.length > 0) setSelectedTecnicoId(String(tecnicosList[0].id));
                      }}
                      className="px-4 py-1.5 bg-amber-800 hover:bg-amber-800 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-1.5"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Aprobar y Asignar Técnico</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ================= TAB 2: MANTENIMIENTOS PREVENTIVOS ================= */}
        {activeTab === 'gestion' && gestionTab === 'preventivos' && (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-amber-800" />
                  <span>Calendario de mantenimientos preventivos</span>
                </h2>
                <p className="mt-1 text-[11px] text-slate-500">Selecciona el usuario, su equipo asignado, día y hora de 09:00 a 16:00.</p>
              </div>
              <button onClick={() => openNewPreventiveSchedule()} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-800 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-amber-800">
                <Calendar className="w-4 h-4" /> Programar preventivo
              </button>
            </div>

            <CalendarView
              mantenimientos={mantenimientos.filter((item) => item.tipo_mantenimiento === 'preventivo')}
              onSelectDate={openNewPreventiveSchedule}
              onSelectMaintenance={openScheduleToEdit}
            />

          </div>
        )}

        {/* ================= TAB 3: SEGUIMIENTO DE TICKETS ================= */}
        {false && activeTab === 'gestion' && gestionTab === 'tickets' && (
          <div className="space-y-3">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-amber-800" />
              Programación y seguimiento de tickets
            </h3>

            <div className="space-y-2">
              {todosLosTickets
                .filter((t) => ['abierto', 'asignado', 'en_proceso', 'resuelto', 'cerrado'].includes(t.estado))
                .slice(0, 20)
                .map((tck) => (
                  <div
                    key={tck.id}
                    className="bg-white rounded-2xl p-3 shadow-sm border border-slate-200 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-800">{tck.folio}</span>
                        <span className="font-semibold text-slate-700">• {tck.solicitante_nombre}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Técnico: <strong className="text-amber-800">{tck.tecnico_nombre || 'Pendiente'}</strong> • Fecha: {tck.fecha_programada_atencion ? new Date(tck.fecha_programada_atencion).toLocaleDateString() : 'Hoy'}
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        tck.estado === 'en_proceso'
                          ? 'bg-amber-100 text-amber-950'
                          : ['resuelto', 'cerrado'].includes(tck.estado)
                          ? 'bg-amber-100 text-amber-950'
                          : 'bg-amber-100 text-amber-950'
                      }`}
                    >
                      {ticketBoardLabel(tck.estado)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ================= TAB 4: MÉTRICAS ================= */}
        {activeTab === 'metricas' && stats && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 text-center">
                <span className="block text-[11px] font-bold text-slate-400 uppercase">Total Tickets</span>
                <span className="text-2xl font-black text-slate-800">{stats.total || 0}</span>
              </div>
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 text-center">
                <span className="block text-[11px] font-bold text-amber-500 uppercase">Asignados</span>
                <span className="text-2xl font-black text-amber-600">{Number(stats.abiertos || 0) + Number(stats.asignados || 0)}</span>
              </div>
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 text-center">
                <span className="block text-[11px] font-bold text-[#c68a1d] uppercase">En Proceso</span>
                <span className="text-2xl font-black text-amber-800">{stats.en_proceso || 0}</span>
              </div>
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 text-center">
                <span className="block text-[11px] font-bold text-[#c68a1d] uppercase">Cerrados</span>
                <span className="text-2xl font-black text-amber-800">{Number(stats.resueltos || 0) + Number(stats.cerrados || 0)}</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-800 text-sm">Satisfacción Promedio del Cliente</h3>
                <p className="text-xs text-slate-500">Basado en las evaluaciones de los empleados</p>
              </div>
              <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl font-black text-base text-amber-700">
                <Star className="w-5 h-5 fill-amber-500 text-amber-500" />
                <span>{stats.promedio_satisfaccion || '5.0'} / 5</span>
              </div>
            </div>
          </div>
        )}

        {/* Modal para Aprobar y Asignar */}
        {ticketToAssign && (
          <Modal
            isOpen={Boolean(ticketToAssign)}
            onClose={() => setTicketToAssign(null)}
            titleId="supervisor-assign-title"
            overlayClassName="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
            className="bg-white rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl border border-amber-600 animate-scale-up"
          >
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <h3 id="supervisor-assign-title" className="font-extrabold text-sm text-slate-800">
                  Aprobar y Asignar Ticket
                </h3>
                <button type="button" onClick={() => setTicketToAssign(null)} aria-label="Cerrar" className="p-1 rounded-lg hover:bg-slate-100">
                  <X className="w-4 h-4 text-slate-400" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Técnico Responsable *
                  </label>
                  <select
                    value={selectedTecnicoId}
                    onChange={(e) => setSelectedTecnicoId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium outline-none focus:ring-2 focus:ring-amber-600"
                  >
                    <option value="">Selecciona un técnico...</option>
                    {tecnicosList.map((tec) => (
                      <option key={tec.id} value={tec.id}>
                        {tec.nombre} ({tec.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Prioridad Oficial
                  </label>
                  <select
                    value={asignPrioridad}
                    onChange={(e) => setAsignPrioridad(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium outline-none focus:ring-2 focus:ring-amber-600"
                  >
                    <option value="baja">Baja</option>
                    <option value="media">Media</option>
                    <option value="alta">Alta</option>
                    <option value="critica">Crítica (Urgente)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Fecha Programada de Atención
                  </label>
                  <input
                    type="date"
                    value={asignFecha}
                    onChange={(e) => setAsignFecha(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium outline-none focus:ring-2 focus:ring-amber-600"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTicketToAssign(null)}
                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={assigning}
                  onClick={handleConfirmAssign}
                  className="flex-1 py-2 bg-amber-800 hover:bg-amber-800 text-white font-bold rounded-xl text-xs shadow-md transition"
                >
                  {assigning ? 'Asignando...' : 'Aprobar'}
                </button>
              </div>
          </Modal>
        )}

        {/* Modal para Rechazar */}
        {ticketToReject && (
          <Modal
            isOpen={Boolean(ticketToReject)}
            onClose={() => setTicketToReject(null)}
            titleId="supervisor-reject-title"
            overlayClassName="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
            className="bg-white rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl border border-red-400 animate-scale-up"
          >
              <div className="flex justify-between items-center">
                <h3 id="supervisor-reject-title" className="font-extrabold text-sm text-slate-800">
                  Rechazar Ticket: {ticketToReject.folio}
                </h3>
                <button type="button" onClick={() => setTicketToReject(null)} aria-label="Cerrar" className="p-1 rounded-lg hover:bg-slate-100">
                  <X className="w-4 h-4 text-slate-400" />
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Indica el motivo por el cual no procede esta solicitud. El solicitante podrá ver este mensaje.
              </p>

              <textarea
                rows={3}
                required
                value={motivoRechazo}
                onChange={(e) => setMotivoRechazo(e.target.value)}
                placeholder="ej. El equipo no pertenece a la flotilla corporativa o se requiere solicitud formal de compra..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-red-500"
              />

              <div className="flex gap-2">
                <button
                  onClick={() => setTicketToReject(null)}
                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition"
                >
                  Cancelar
                </button>
                <button
                  disabled={rejecting}
                  onClick={handleConfirmReject}
                  className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs shadow-md transition"
                >
                  {rejecting ? 'Rechazando...' : 'Confirmar Rechazo'}
                </button>
              </div>
          </Modal>
        )}
      </main>

      <ScheduleMaintenanceModal
        isOpen={isScheduleModalOpen}
        onClose={() => {
          setIsScheduleModalOpen(false);
          setExistingScheduleToEdit(null);
          setSelectedDateForSchedule(null);
        }}
        onSave={savePreventiveSchedule}
        equipment={selectedEquipment}
        equiposList={equipos}
        employees={employees}
        technicians={tecnicosList}
        currentUser={currentUser}
        initialDate={selectedDateForSchedule}
        existingSchedule={existingScheduleToEdit}
      />
    </div>
  );
}
