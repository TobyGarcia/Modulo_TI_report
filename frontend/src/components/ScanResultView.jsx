import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  BatteryCharging,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  FileText,
  HardDrive,
  Hash,
  History,
  Laptop,
  LogOut,
  MapPin,
  Monitor,
  Moon,
  Plus,
  Printer,
  Router,
  Server,
  ShieldAlert,
  Smartphone,
  Sun,
  Tag,
  User,
  UserPlus,
  Wifi,
  Wrench,
} from 'lucide-react';
import ItzLogo from './ui/ItzLogo';
import { formatInventoryNumber } from '../utils/inventoryNumber';
import ScheduleMaintenanceModal from './ScheduleMaintenanceModal';
import MaintenanceReportModal from './MaintenanceReportModal';
import AssignmentModal from './AssignmentModal';
import UnassignmentModal from './UnassignmentModal';
import BajaModal from './BajaModal';
import {
  generarFormatoAsignacionPDF,
  generarFormatoBajaPDF,
  generarFormatoDesasignacionPDF,
  generarReportePDF,
} from '../utils/pdfGenerator';
import { useDialog } from './ui/DialogProvider';
import { useTheme } from '../hooks/useTheme.jsx';

const primaryBtn = 'client-action inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-[#FEC926] px-3.5 py-2 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515]';
const secondaryBtn = 'client-action inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-stone-300 bg-transparent px-3 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/[0.06]';
const dangerBtn = 'client-action inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-red-200 bg-transparent px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-950/30';

function PropertyItem({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5 py-3 first:pt-0 last:pb-0">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-stone-500 dark:text-neutral-400">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-medium text-stone-950 dark:text-neutral-100">{children}</dd>
      </div>
    </div>
  );
}

export default function ScanResultView({
  equipmentId,
  token,
  onLogout,
  currentUser,
  onBack,
  onResolveTicket,
  ticketFolio,
  ticketId,
  embedded = false,
}) {
  const dialog = useDialog();
  const { isDark, toggleTheme } = useTheme();
  const [equipo, setEquipo] = useState(null);
  const [historialMantenimientos, setHistorialMantenimientos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('info'); // 'info' | 'history'

  // Modales Mantenimiento
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedMaintenance, setSelectedMaintenance] = useState(null);

  // Modales Asignación / Desasignación / Baja
  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false);
  const [isUnassignmentModalOpen, setIsUnassignmentModalOpen] = useState(false);
  const [isBajaModalOpen, setIsBajaModalOpen] = useState(false);

  const fetchEquipoYHistorial = async () => {
    try {
      const resEq = await fetch(`/api/equipos/${equipmentId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resEq.status === 401 || resEq.status === 403) {
        throw new Error('Sesión expirada o no autorizada');
      }
      if (!resEq.ok) throw new Error('Equipo no encontrado');
      const dataEq = await resEq.json();
      setEquipo(dataEq);

      const resHist = await fetch(`/api/mantenimientos/equipo/${equipmentId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resHist.ok) {
        const dataHist = await resHist.json();
        setHistorialMantenimientos(Array.isArray(dataHist) ? dataHist : []);
      }
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchEquipoYHistorial();

    try {
      const hasDraft = localStorage.getItem(`draft_report_${equipmentId}`);
      if (hasDraft) {
        setIsReportModalOpen(true);
      }
    } catch {
      // Ignorar almacenamiento bloqueado.
    }
  }, [equipmentId, token]);

  const handleSaveSchedule = async (scheduleData) => {
    try {
      const res = await fetch('/api/mantenimientos/programar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(scheduleData),
      });
      if (!res.ok) throw new Error('Error al agendar mantenimiento');
      setIsScheduleModalOpen(false);
      fetchEquipoYHistorial();
      dialog.alert('¡Mantenimiento programado con éxito!', { variant: 'success' });
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger' });
    }
  };

  const handleSaveReport = async (reportData) => {
    try {
      const res = await fetch('/api/mantenimientos/reporte', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...reportData, ...(ticketId ? { ticket_id: ticketId } : {}) }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Error al registrar reporte de mantenimiento');
      }
      setIsReportModalOpen(false);
      setSelectedMaintenance(null);
      fetchEquipoYHistorial();
      dialog.alert('¡Reporte de mantenimiento guardado y registrado en la bitácora!', { variant: 'success' });
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger' });
    }
  };

  const handleAssignmentSuccess = (data) => {
    setIsAssignmentModalOpen(false);
    fetchEquipoYHistorial();
    try {
      generarFormatoAsignacionPDF(data.historial, data.equipo, data.empleado);
    } catch (e) {
      console.error('Error al generar PDF de Asignación:', e);
    }
    dialog.alert('¡Equipo asignado con éxito y Formato de Asignación PDF generado!', { variant: 'success' });
  };

  const handleUnassignmentSuccess = (data) => {
    setIsUnassignmentModalOpen(false);
    fetchEquipoYHistorial();
    try {
      generarFormatoDesasignacionPDF(data.historial, data.equipo, data.empleadoAnterior, data.motivo);
      if (data.isReassign && data.nuevoEmpleado) {
        setTimeout(() => {
          generarFormatoAsignacionPDF(data.historial, data.equipo, data.nuevoEmpleado);
        }, 1000);
      }
    } catch (e) {
      console.error('Error al generar PDF de Desasignación:', e);
    }
    dialog.alert('¡Proceso completado con éxito y Formato(s) PDF generado(s)!', { variant: 'success' });
  };

  const handleDownloadBajaPDF = async () => {
    try {
      const res = await fetch(`/api/bajas/equipo/${equipmentId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('No se encontró el registro de baja de este equipo');
      const bajaData = await res.json();
      generarFormatoBajaPDF(bajaData, equipo);
    } catch (err) {
      dialog.alert(err.message || 'Error al descargar el PDF de baja', { variant: 'danger' });
    }
  };

  const standaloneWrapper = (content) => {
    if (embedded) return content;
    return (
      <div className="client-portal-shell min-h-dvh text-stone-900 dark:text-neutral-100">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#111112] text-white">
          <div className="mx-auto flex h-14 w-full max-w-[1680px] items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <ItzLogo variant="blanco" className="h-7 w-auto sm:h-8" alt="ITZ Oil & Gas" />
              <span className="h-4 w-px shrink-0 bg-white/15" aria-hidden="true" />
              <span className="truncate text-sm font-semibold text-white">Ficha de equipo</span>
              <span className="hidden text-xs text-neutral-400 sm:inline">Acceso Técnico TI</span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              </button>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-red-500/15 hover:text-red-300"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1680px] px-3 py-4 sm:px-5 lg:px-8 lg:py-6">
          {content}
        </main>
      </div>
    );
  };

  if (loading) {
    return standaloneWrapper(
      <div className="rounded-lg border border-stone-200 bg-white p-10 text-center dark:border-neutral-800 dark:bg-[#141416]">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-stone-900 dark:border-neutral-700 dark:border-t-[#FEC926]" />
        <p className="mt-3 text-sm text-stone-500 dark:text-neutral-400">
          Cargando ficha técnica del equipo…
        </p>
      </div>
    );
  }

  if (error || !equipo) {
    return standaloneWrapper(
      <div className="mx-auto max-w-md rounded-lg border border-stone-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-[#141416]">
        <AlertTriangle className="mx-auto h-9 w-9 text-[#D99B00]" strokeWidth={1.75} aria-hidden="true" />
        <h2 className="mt-3 text-base font-semibold text-stone-950 dark:text-white">
          Acceso restringido o equipo no encontrado
        </h2>
        <p className="mt-1.5 text-sm text-stone-600 dark:text-neutral-400">
          {error || 'No se pudo cargar la información del equipo.'}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          {onBack && (
            <button type="button" onClick={onBack} className={secondaryBtn}>
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Volver</span>
            </button>
          )}
          {onLogout && !embedded && (
            <button type="button" onClick={onLogout} className={primaryBtn}>
              Volver a iniciar sesión
            </button>
          )}
        </div>
      </div>
    );
  }

  const isBaja = equipo.estado_id === 4 || equipo.estado_nombre === 'Baja';
  const isAssigned = !!(
    equipo.empleado_id ||
    (equipo.personal_asignado && equipo.personal_asignado.trim() && equipo.personal_asignado !== 'No asignado')
  );
  let extraSpecs = equipo.especificaciones_extra || {};
  if (typeof extraSpecs === 'string') {
    try {
      extraSpecs = JSON.parse(extraSpecs);
    } catch {
      extraSpecs = {};
    }
  }
  const tipoId = Number(equipo.tipo_equipo_id || 1);
  const profiles = {
    1: {
      label: 'Equipo de Cómputo',
      icon: Laptop,
      specs: [
        ['Procesador', equipo.cpu, Cpu],
        ['Memoria RAM', equipo.ram_capacidad, Cpu],
        ['Almacenamiento', equipo.disco_capacidad, HardDrive],
        ['Gráficos', equipo.gpu_modelo || equipo.gpu_tipo, Monitor],
      ],
    },
    2: {
      label: 'Impresora / Multifuncional',
      icon: Printer,
      specs: [
        ['Tipo de impresión', extraSpecs.tipo_impresora, Printer],
        ['Conexión / MAC', equipo.mac_wifi, Wifi],
        ['Estado físico', equipo.estado_fisico, CheckCircle2],
        ['Uso recomendado', equipo.uso_recomendado, FileText],
      ],
    },
    3: {
      label: 'Monitor / Pantalla',
      icon: Monitor,
      specs: [
        ['Tamaño de pantalla', extraSpecs.tamano_pantalla, Monitor],
        ['Soporte / anclaje', extraSpecs.anclaje, Monitor],
        ['Estado físico', equipo.estado_fisico, CheckCircle2],
        ['Uso recomendado', equipo.uso_recomendado, FileText],
      ],
    },
    4: {
      label: 'Redes y Comunicaciones',
      icon: Router,
      specs: [
        ['Tipo de dispositivo', extraSpecs.tipo_redes, Router],
        ['MAC / Red', equipo.mac_wifi, Wifi],
        ['Sistema / firmware', equipo.so, Cpu],
        ['Estado físico', equipo.estado_fisico, CheckCircle2],
      ],
    },
    5: {
      label: 'Periférico / Accesorio',
      icon: Camera,
      specs: [
        ['Tipo de accesorio', extraSpecs.tipo_periferico, Camera],
        ['Almacenamiento', equipo.disco_capacidad, HardDrive],
        ['Estado físico', equipo.estado_fisico, CheckCircle2],
        ['Uso recomendado', equipo.uso_recomendado, FileText],
      ],
    },
    6: {
      label: 'Servidor / Almacenamiento',
      icon: Server,
      specs: [
        ['Procesador', equipo.cpu, Cpu],
        ['Memoria RAM', equipo.ram_capacidad, Cpu],
        ['Almacenamiento', equipo.disco_capacidad, HardDrive],
        ['Sistema operativo', equipo.so, Server],
      ],
    },
    7: {
      label: 'Movilidad / Smartphone / Tablet',
      icon: Smartphone,
      specs: [
        ['Sistema operativo', equipo.so, Smartphone],
        ['Memoria RAM', equipo.ram_capacidad, Cpu],
        ['Almacenamiento', equipo.disco_capacidad, HardDrive],
        ['IMEI', extraSpecs.imei1 || extraSpecs.imei2, Smartphone],
      ],
    },
    8: {
      label: 'No Break / UPS',
      icon: BatteryCharging,
      specs: [
        ['Capacidad', extraSpecs.capacidad_watts, BatteryCharging],
        ['Tipo de UPS', extraSpecs.tipo_ups, BatteryCharging],
        ['Estado físico', equipo.estado_fisico, CheckCircle2],
        ['Uso recomendado', equipo.uso_recomendado, FileText],
      ],
    },
  };
  const equipmentProfile = profiles[tipoId] || profiles[1];
  const EquipmentIcon = equipmentProfile.icon;
  const safeHistorial = Array.isArray(historialMantenimientos) ? historialMantenimientos : [];
  const pendiente = !isBaja ? safeHistorial.find((m) => m && m.estado === 'programado') : null;
  const pendienteFecha = pendiente?.fecha_programada
    ? String(pendiente.fecha_programada).split('T')[0]
    : 'Próximamente';

  return standaloneWrapper(
    <div className="client-portal-reveal space-y-4">
      {/* Aviso de equipo dado de baja */}
      {isBaja && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm dark:border-red-500/30 dark:bg-red-950/30 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-red-900 dark:text-red-200">Equipo dado de baja del inventario</p>
              <p className="text-xs text-red-700 dark:text-red-300/90">
                Desincorporado del servicio operativo mediante Acta Oficial Formato SGI R3PTI1.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadBajaPDF}
            className="client-action inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-200"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Descargar Acta R3PTI1</span>
          </button>
        </div>
      )}

      {/* Aviso de mantenimiento programado */}
      {pendiente && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-[#FFFDF4] px-4 py-3 text-sm dark:border-amber-500/30 dark:bg-[#19160E] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-stone-950 dark:text-amber-100">Mantenimiento programado pendiente</p>
              <p className="text-xs text-stone-700 dark:text-neutral-300">
                Cita agendada para el <b>{pendienteFecha}</b> a las <b>{pendiente.hora_programada || 'Pendiente'}</b> ({pendiente.turno || 'Matutino'}).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedMaintenance(pendiente);
              setIsReportModalOpen(true);
            }}
            className={`${primaryBtn} shrink-0`}
          >
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Completar mantenimiento</span>
          </button>
        </div>
      )}

      {/* Marco principal unificado */}
      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
        {/* Cabecera del equipo y barra de acciones */}
        <header className="space-y-4 border-b border-stone-200 px-5 py-5 dark:border-neutral-800 md:px-7">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-stone-500 transition-colors hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{ticketId ? 'Volver al ticket' : 'Volver a equipos'}</span>
            </button>
          )}

          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-stone-500 dark:text-neutral-400">
                  <EquipmentIcon className="h-3.5 w-3.5 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                  <span>{equipmentProfile.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-stone-600 dark:text-neutral-400">
                  <Hash className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                  <span>{equipo.serial || 'Sin serie'}</span>
                </span>
                {equipo.numero_inventario && (
                  <span className="font-mono font-semibold text-stone-800 dark:text-neutral-200">{formatInventoryNumber(equipo.numero_inventario)}</span>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    isBaja
                      ? 'text-red-700 dark:text-red-400'
                      : isAssigned
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-[#855C00] dark:text-[#FEC926]'
                  }`}
                >
                  {isBaja ? (
                    <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  ) : isAssigned ? (
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{isBaja ? 'Dado de baja' : isAssigned ? 'Asignado' : 'En resguardo'}</span>
                </span>
              </div>

              <h1 className="break-words font-mono text-2xl font-semibold tracking-tight text-stone-950 dark:text-white">
                {equipo.hostname || equipmentProfile.label}
              </h1>

              {(equipo.marca || equipo.modelo) && (
                <p className="text-sm text-stone-600 dark:text-neutral-400">
                  {[equipo.marca, equipo.modelo].filter(Boolean).join(' ')}
                </p>
              )}
            </div>

            {/* Acciones rápidas: grilla simétrica en móvil, fila inline en escritorio */}
            {!isBaja && (
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center lg:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMaintenance(null);
                    setIsReportModalOpen(true);
                  }}
                  className={`${primaryBtn} w-full sm:w-auto`}
                >
                  <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span>Reporte</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsScheduleModalOpen(true)}
                  className={`${secondaryBtn} w-full sm:w-auto`}
                >
                  <Calendar className="h-4 w-4 shrink-0 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                  <span>Programar</span>
                </button>

                {!isAssigned ? (
                  <button
                    type="button"
                    onClick={() => setIsAssignmentModalOpen(true)}
                    className={`${secondaryBtn} col-span-2 w-full sm:w-auto`}
                  >
                    <UserPlus className="h-4 w-4 shrink-0 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Asignar equipo</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsUnassignmentModalOpen(true)}
                    className={`${secondaryBtn} col-span-2 w-full sm:w-auto`}
                  >
                    <ArrowRightLeft className="h-4 w-4 shrink-0 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Desasignar / Reasignar</span>
                  </button>
                )}

                {onResolveTicket && (
                  <button
                    type="button"
                    onClick={onResolveTicket}
                    className={`${secondaryBtn} col-span-2 w-full sm:w-auto`}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Completar ticket {ticketFolio || ''}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsBajaModalOpen(true)}
                  className={`${dangerBtn} col-span-2 w-full sm:w-auto`}
                >
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Dar de baja (R3PTI1)</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Pestañas editoriales con subrayado */}
        <div
          role="tablist"
          aria-label="Secciones de la ficha"
          className="flex items-stretch gap-2 border-b border-stone-200 px-5 dark:border-neutral-800 md:px-7"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'info'}
            onClick={() => setActiveTab('info')}
            className={`relative inline-flex cursor-pointer items-center gap-2 px-1 py-3 text-sm transition-colors ${
              activeTab === 'info'
                ? 'font-semibold text-stone-950 dark:text-white'
                : 'font-normal text-stone-500 hover:text-stone-800 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Ficha del equipo</span>
            {activeTab === 'info' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`relative inline-flex cursor-pointer items-center gap-2 px-3 py-3 text-sm transition-colors ${
              activeTab === 'history'
                ? 'font-semibold text-stone-950 dark:text-white'
                : 'font-normal text-stone-500 hover:text-stone-800 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <History className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Historial</span>
            <span className="font-mono text-xs tabular-nums text-stone-400 dark:text-neutral-500">
              {safeHistorial.length}
            </span>
            {activeTab === 'history' && (
              <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Contenido de Ficha del Equipo */}
        {activeTab === 'info' && (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* Especificaciones técnicas */}
            <div className="space-y-6 px-5 py-6 md:px-7">
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-stone-500 dark:text-neutral-400">
                  Características de {equipmentProfile.label}
                </h2>
                <dl className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-stone-200 pt-4 dark:border-neutral-800 sm:grid-cols-2">
                  {equipmentProfile.specs.map(([label, value, Icon]) => (
                    <div key={label} className="flex items-start gap-2.5">
                      <Icon
                        className="mt-0.5 h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <dt className="text-xs text-stone-500 dark:text-neutral-400">{label}</dt>
                        <dd className="mt-0.5 break-words text-sm font-medium text-stone-950 dark:text-neutral-100">
                          {value || 'No registrado'}
                        </dd>
                      </div>
                    </div>
                  ))}
                </dl>
              </section>

              <section className="space-y-3 border-t border-stone-200 pt-6 dark:border-neutral-800">
                <h2 className="text-xs font-semibold text-stone-500 dark:text-neutral-400">
                  Identificación complementaria
                </h2>
                <dl className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <dt className="inline-flex items-center gap-2 text-stone-500 dark:text-neutral-400">
                      <Tag className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Marca / modelo</span>
                    </dt>
                    <dd className="font-medium text-stone-950 dark:text-neutral-100">
                      {[equipo.marca, equipo.modelo].filter(Boolean).join(' ') || 'N/A'}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <dt className="inline-flex items-center gap-2 text-stone-500 dark:text-neutral-400">
                      <Hash className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Número de serie</span>
                    </dt>
                    <dd className="font-mono font-medium text-stone-950 dark:text-neutral-100">
                      {equipo.serial || 'N/A'}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <dt className="inline-flex items-center gap-2 text-stone-500 dark:text-neutral-400">
                      <CheckCircle2 className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Estado físico</span>
                    </dt>
                    <dd className="font-medium text-stone-950 dark:text-neutral-100">
                      {equipo.estado_fisico || 'Excelente'}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            {/* Panel lateral de asignación y ubicación */}
            <aside
              aria-label="Asignación y ubicación"
              className="border-t border-stone-200 bg-[#FAFAF8] px-5 py-6 dark:border-neutral-800 dark:bg-[#111113] md:px-6 xl:border-l xl:border-t-0"
            >
              <h2 className="text-xs font-semibold text-stone-500 dark:text-neutral-400">
                Asignación y ubicación
              </h2>
              <dl className="mt-3 divide-y divide-stone-200/70 dark:divide-neutral-800/70">
                <PropertyItem icon={User} label="Persona asignada">
                  {isBaja
                    ? 'Baja definitiva del inventario'
                    : equipo.empleado_nombre || equipo.personal_asignado || 'En resguardo'}
                </PropertyItem>
                <PropertyItem icon={Building2} label="Empresa">
                  {equipo.empresa || 'Sin dato'}
                </PropertyItem>
                <PropertyItem icon={MapPin} label="Ubicación y área">
                  {[equipo.ciudad, equipo.area ? `(${equipo.area})` : ''].filter(Boolean).join(' ') || 'Sin dato'}
                </PropertyItem>
              </dl>
            </aside>
          </div>
        )}

        {/* Contenido de Historial de Mantenimientos */}
        {activeTab === 'history' && (
          <div className="px-5 py-6 md:px-7">
            {safeHistorial.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Wrench className="h-6 w-6 text-stone-400 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-stone-700 dark:text-neutral-300">
                  Sin registros de mantenimiento
                </p>
                <p className="mt-1 text-xs text-stone-500 dark:text-neutral-500">
                  Cuando se registre o complete un mantenimiento en este equipo aparecerá aquí.
                </p>
              </div>
            ) : (
              <ol className="divide-y divide-stone-200/80 dark:divide-neutral-800">
                {safeHistorial.map((m) => {
                  const dateValue = m.fecha_realizado
                    ? String(m.fecha_realizado).split('T')[0]
                    : m.fecha_programada
                      ? String(m.fecha_programada).split('T')[0]
                      : 'N/A';
                  return (
                    <li key={m.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold capitalize ${
                              m.tipo_mantenimiento === 'preventivo'
                                ? 'text-[#855C00] dark:text-[#FEC926]'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            <Wrench className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>{m.tipo_mantenimiento}</span>
                          </span>
                          <span className="capitalize text-stone-500 dark:text-neutral-400">· {m.estado}</span>
                          <span className="font-mono tabular-nums text-stone-400 dark:text-neutral-500">{dateValue}</span>
                        </div>

                        <p className="break-words text-sm text-stone-800 dark:text-neutral-200">
                          {m.trabajo_realizado || m.observaciones_equipo || 'Sin descripción'}
                        </p>

                        <p className="text-xs text-stone-500 dark:text-neutral-400">
                          Técnico: {m.tecnico_nombre || 'TI'}
                        </p>
                      </div>

                      {m.estado === 'completado' && (
                        <button
                          type="button"
                          onClick={() => generarReportePDF(m, equipo)}
                          className={`${secondaryBtn} shrink-0 self-start`}
                        >
                          <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>PDF R2PTI1</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )}
      </div>

      {/* Modales */}
      <ScheduleMaintenanceModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        onSave={handleSaveSchedule}
        equipment={equipo}
      />

      <MaintenanceReportModal
        isOpen={isReportModalOpen}
        onClose={() => {
          setIsReportModalOpen(false);
          setSelectedMaintenance(null);
        }}
        onSave={handleSaveReport}
        equipment={equipo}
        currentUser={currentUser}
        existingMaintenance={selectedMaintenance}
      />

      <AssignmentModal
        isOpen={isAssignmentModalOpen}
        onClose={() => setIsAssignmentModalOpen(false)}
        equipment={equipo}
        token={token}
        onAssignmentSuccess={handleAssignmentSuccess}
      />

      <UnassignmentModal
        isOpen={isUnassignmentModalOpen}
        onClose={() => setIsUnassignmentModalOpen(false)}
        equipment={equipo}
        token={token}
        onUnassignmentSuccess={handleUnassignmentSuccess}
      />

      <BajaModal
        isOpen={isBajaModalOpen}
        onClose={() => setIsBajaModalOpen(false)}
        equipment={equipo}
        token={token}
        currentUser={currentUser}
        onBajaSuccess={() => {
          setIsBajaModalOpen(false);
          fetchEquipoYHistorial();
        }}
      />
    </div>
  );
}
