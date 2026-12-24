import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar as CalendarIcon,
  CheckCircle,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileCheck,
  FileText,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  generarReportePDF,
  generarBitacoraPDF,
  generarFormatoAsignacionPDF,
  generarFormatoDesasignacionPDF
} from '../utils/pdfGenerator';
import { openPdfInBrowser } from '../utils/pdfPreview';
import MaintenanceReportModal from './MaintenanceReportModal';
import MaintenanceSummaryModal from './MaintenanceSummaryModal';
import ScheduleMaintenanceModal from './ScheduleMaintenanceModal';
import CalendarView from './CalendarView';
import ProgramaAnualView from './ProgramaAnualView';
import Pagination from './Pagination';
import { MODAL_BTN_PRIMARY, MODAL_BTN_SECONDARY } from './ui/Modal';
import { useDialog } from './ui/DialogProvider';

const safeFormatDate = (rawDate) => {
  if (!rawDate) return 'N/A';
  try {
    const clean = String(rawDate).replace(' ', 'T').split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return clean;
  } catch (e) {
    return 'N/A';
  }
};

export default function BitacoraView({ token, currentUser, bitacoraOnly = false }) {
  const dialog = useDialog();
  const [mantenimientos, setMantenimientos] = useState([]);
  const [equipos, setEquipos] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [historialAsignaciones, setHistorialAsignaciones] = useState([]);
  const [reportesTickets, setReportesTickets] = useState([]);
  const [reportesError, setReportesError] = useState('');
  const [reportesLoading, setReportesLoading] = useState(false);
  const [regeneratingTicketId, setRegeneratingTicketId] = useState(null);
  const [currentReportesPage, setCurrentReportesPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(bitacoraOnly ? 'bitacora' : 'agenda');
  const [month, setMonth] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; });
  const [searchTerm, setSearchTerm] = useState('');
  const [tipoFilter, setTipoFilter] = useState('todos'); // 'todos' | 'preventivo' | 'correctivo'
  const [selectedDateForSchedule, setSelectedDateForSchedule] = useState(null);
  const [selectedTypeForSchedule, setSelectedTypeForSchedule] = useState('');
  const [currentProgramadosPage, setCurrentProgramadosPage] = useState(1);
  const [currentHistorialPage, setCurrentHistorialPage] = useState(1);
  const pageSize = 20;

  // Modales
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [selectedEquipment, setSelectedEquipment] = useState(null);
  const [selectedMaintenance, setSelectedMaintenance] = useState(null);
  const [summaryMaintenance, setSummaryMaintenance] = useState(null);
  const [existingScheduleToEdit, setExistingScheduleToEdit] = useState(null);
  const [programaRefreshKey, setProgramaRefreshKey] = useState(0);

  const fetchMantenimientos = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/mantenimientos', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMantenimientos(data);
      }
    } catch (e) {
      console.error('Error al obtener mantenimientos:', e);
    } finally {
      setLoading(false);
    }
  };

  const fetchEquipos = async () => {
    try {
      const res = await fetch('/api/equipos', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setEquipos(data);
      }
    } catch (e) {
      console.error('Error al obtener equipos:', e);
    }
  };

  const fetchEmployees = async () => {
    try {
      const res = await fetch('/api/empleados', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setEmployees(await res.json());
    } catch (e) {
      console.error('Error al obtener empleados:', e);
    }
  };

  const fetchTechnicians = async () => {
    try {
      const res = await fetch('/api/usuarios/tecnicos', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setTechnicians(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error('Error al obtener técnicos:', e);
    }
  };

  const fetchHistorialAsignaciones = async () => {
    try {
      const res = await fetch('/api/asignaciones/historial', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setHistorialAsignaciones(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error('Error al obtener historial de asignaciones:', e);
    }
  };

  const fetchReportesTickets = async () => {
    setReportesLoading(true);
    setReportesError('');
    try {
      const res = await fetch('/api/tickets/reportes', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible consultar los reportes de tickets.');
      const data = await res.json();
      setReportesTickets(Array.isArray(data) ? data : []);
    } catch (err) { setReportesError(err.message); }
    finally { setReportesLoading(false); }
  };

  const downloadTicketReport = async (ticket) => {
    try {
      const res = await fetch(`/api/tickets/reportes/${ticket.id}/pdf`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible abrir el reporte.');
      const blob = await res.blob();
      openPdfInBrowser(blob, `reporte-ticket-${ticket.id}.pdf`);
    } catch (err) { setReportesError(err.message); }
  };

  const regenerateTicketReport = async (ticket) => {
    const confirmed = await dialog.confirm(`Se actualizará el PDF de ${ticket.folio} con el formato actual y los datos registrados del ticket.`, {
      title: 'Actualizar reporte', confirmText: 'Actualizar PDF'
    });
    if (!confirmed) return;
    setReportesError('');
    setRegeneratingTicketId(ticket.id);
    try {
      const res = await fetch(`/api/tickets/reportes/${ticket.id}/regenerar`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible actualizar el reporte.');
      await downloadTicketReport(ticket);
    } catch (err) { setReportesError(err.message); }
    finally { setRegeneratingTicketId(null); }
  };

  useEffect(() => {
    if (!bitacoraOnly && activeTab === 'reportes_tickets') fetchReportesTickets();
  }, [token, bitacoraOnly, activeTab]);

  useEffect(() => {
    fetchMantenimientos();
    fetchEquipos();
    fetchEmployees();
    fetchTechnicians();
    fetchHistorialAsignaciones();
  }, [token]);

  // Guardar / Reprogramar Mantenimiento
  const handleSaveSchedule = async (scheduleData) => {
    try {
      const isEdit = !!scheduleData.id;
      const url = isEdit ? `/api/mantenimientos/${scheduleData.id}` : '/api/mantenimientos/programar';
      const method = isEdit ? 'PUT' : 'POST';
      const payload = isEdit
        ? { ...existingScheduleToEdit, ...scheduleData, estado: 'programado', tipo_mantenimiento: 'preventivo' }
        : scheduleData;

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Error al procesar la programación del mantenimiento');
      setIsScheduleModalOpen(false);
      setSelectedDateForSchedule(null);
      setExistingScheduleToEdit(null);
      fetchMantenimientos();
      setProgramaRefreshKey((k) => k + 1);

      const emailInfo = data?.emailNotification;
      if (emailInfo?.sent) {
        await dialog.alert(
          `Mantenimiento guardado. Se envió el correo de confirmación a ${emailInfo.recipient}.`,
          { title: 'Correo enviado', variant: 'success' }
        );
      } else if (
        scheduleData.enviar_correo !== false &&
        emailInfo &&
        emailInfo.reason &&
        emailInfo.reason !== 'Sin cambios en fecha u horario' &&
        emailInfo.reason !== 'No aplica para este estado o tipo de mantenimiento'
      ) {
        await dialog.alert(
          `Mantenimiento guardado, pero no se envió el correo de confirmación: ${emailInfo.reason}.`,
          { title: 'Aviso de correo', variant: 'warning' }
        );
      }
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger' });
    }
  };

  // Cancelar Programado
  const handleCancelarProgramado = async (maint) => {
    const ok = await dialog.confirm('¿Estás seguro de cancelar este mantenimiento programado?', {
      title: 'Cancelar mantenimiento',
      confirmText: 'Sí, cancelar',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/mantenimientos/${maint.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          ...maint,
          estado: 'cancelado'
        })
      });
      if (!res.ok) throw new Error('Error al cancelar el mantenimiento');
      fetchMantenimientos();
      setProgramaRefreshKey((k) => k + 1);
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger' });
    }
  };

  // Guardar Reporte Completado
  const handleSaveReport = async (reportData) => {
    try {
      const res = await fetch('/api/mantenimientos/reporte', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(reportData)
      });
      if (!res.ok) throw new Error('Error al registrar reporte de mantenimiento');
      setIsReportModalOpen(false);
      setSelectedMaintenance(null);
      fetchMantenimientos();
      setProgramaRefreshKey((k) => k + 1);
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger' });
    }
  };

  // Editar reporte existente desde Bitácora Mensual (sin re-descontar stock ni duplicar agenda)
  const handleSaveSummaryEdit = async (updatedPayload) => {
    const res = await fetch(`/api/mantenimientos/${updatedPayload.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(updatedPayload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el reporte');
    setSummaryMaintenance(prev => prev ? { ...prev, ...data } : data);
    fetchMantenimientos();
    setProgramaRefreshKey((k) => k + 1);
  };

  // Abrir modal de reporte para un mantenimiento programado existente
  const handleCompletarProgramado = (maint) => {
    const eq = equipos.find(e => e.id === maint.equipo_id) || {
      id: maint.equipo_id,
      hostname: maint.hostname,
      serial: maint.serial,
      marca: maint.marca,
      modelo: maint.modelo,
      personal_asignado: maint.equipo_personal_asignado,
      area: maint.equipo_area,
      so: maint.equipo_so,
      cpu: maint.equipo_cpu,
      ram_capacidad: maint.equipo_ram,
      disco_capacidad: maint.equipo_disco
    };
    setSelectedEquipment(eq);
    setSelectedMaintenance(maint);
    setIsReportModalOpen(true);
  };

  const handleEditSchedule = (maint) => {
    const eq = equipos.find(e => e.id === maint.equipo_id) || {
      id: maint.equipo_id,
      hostname: maint.hostname,
      serial: maint.serial,
      marca: maint.marca,
      modelo: maint.modelo,
      personal_asignado: maint.equipo_personal_asignado,
      area: maint.equipo_area
    };
    setSelectedEquipment(eq);
    setExistingScheduleToEdit(maint);
    setSelectedDateForSchedule(String(maint.fecha_programada || '').split('T')[0] || null);
    setIsScheduleModalOpen(true);
  };

  // Abrir nuevo reporte directo
  const handleNuevoReporteDirecto = () => {
    if (equipos.length === 0) {
      dialog.alert('No hay equipos registrados en el sistema.', { variant: 'warning' });
      return;
    }
    setSelectedEquipment(equipos[0]);
    setSelectedMaintenance(null);
    setIsReportModalOpen(true);
  };

  // Descargar PDF Reporte Individual
  const handleDownloadReportPDF = (maint) => {
    const eq = equipos.find(e => e.id === maint.equipo_id) || {
      hostname: maint.hostname,
      serial: maint.serial,
      marca: maint.marca,
      modelo: maint.modelo,
      personal_asignado: maint.equipo_personal_asignado,
      area: maint.equipo_area,
      so: maint.equipo_so,
      cpu: maint.equipo_cpu,
      ram_capacidad: maint.equipo_ram,
      disco_capacidad: maint.equipo_disco
    };
    generarReportePDF(maint, eq);
  };

  // Descargar PDF de Asignación o Desasignación desde la tabla de historial
  const handleDownloadAsignacionPDF = (hist) => {
    const equipoObj = {
      id: hist.equipo_id,
      hostname: hist.hostname,
      serial: hist.serial,
      marca: hist.marca,
      modelo: hist.modelo,
      so: hist.so,
      cpu: hist.cpu,
      ram_capacidad: hist.ram_capacidad,
      disco_capacidad: hist.disco_capacidad,
      estado_fisico: hist.estado_fisico,
      tipo_equipo_id: hist.tipo_equipo_id,
      tipo_equipo_nombre: hist.tipo_equipo_nombre,
      personal_asignado: hist.empleado_nombre || hist.equipo_personal_actual,
      area: hist.empleado_area,
      empresa: hist.empleado_empresa
    };

    const empleadoObj = {
      nombre: hist.empleado_nombre || hist.equipo_personal_actual || 'Empleado Responsable',
      area: hist.empleado_area || 'General',
      empresa: hist.empleado_empresa || 'ITZ OIL & GAS',
      no_empleado: hist.no_empleado
    };

    if (hist.tipo_movimiento === 'desasignacion') {
      generarFormatoDesasignacionPDF(hist, equipoObj, empleadoObj, hist.motivo);
    } else {
      generarFormatoAsignacionPDF(hist, equipoObj, empleadoObj);
    }
  };

  // Filtrado de mantenimientos
  const filteredMantenimientos = mantenimientos.filter(m => {
    if (!m) return false;
    const matchSearch =
      !searchTerm.trim() ||
      (m.hostname && m.hostname.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (m.serial && m.serial.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (m.tecnico_nombre && m.tecnico_nombre.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (m.trabajo_realizado && m.trabajo_realizado.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchTipo = tipoFilter === 'todos' || m.tipo_mantenimiento === tipoFilter;

    return matchSearch && matchTipo;
  });

  // Filtrado de historial de asignaciones
  const filteredHistorialAsignaciones = historialAsignaciones.filter(h => {
    if (!h) return false;
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      (h.hostname && h.hostname.toLowerCase().includes(term)) ||
      (h.serial && h.serial.toLowerCase().includes(term)) ||
      (h.empleado_nombre && h.empleado_nombre.toLowerCase().includes(term)) ||
      (h.motivo && h.motivo.toLowerCase().includes(term)) ||
      (h.tipo_movimiento && h.tipo_movimiento.toLowerCase().includes(term))
    );
  });

  const programados = filteredMantenimientos.filter(m => m.estado === 'programado');
  const completados = filteredMantenimientos.filter(m => ['completado', 'realizado'].includes(m.estado) && String(m.fecha_realizado || '').slice(0, 7) === month);

  const totalProgramadosPages = Math.ceil(programados.length / pageSize) || 1;
  const currentProgramados = programados.slice((currentProgramadosPage - 1) * pageSize, currentProgramadosPage * pageSize);

  const totalHistorialPages = Math.ceil(filteredHistorialAsignaciones.length / pageSize) || 1;
  const currentHistorial = filteredHistorialAsignaciones.slice((currentHistorialPage - 1) * pageSize, currentHistorialPage * pageSize);

  const preventivosMes = completados.filter(m => m.tipo_mantenimiento === 'preventivo');
  const correctivosMes = completados.filter(m => m.tipo_mantenimiento === 'correctivo');
  const otrosMes = completados.filter(m => !['preventivo', 'correctivo'].includes(m.tipo_mantenimiento));

  const agendaTabs = [
    { id: 'agenda', label: 'Programados', Icon: Clock, count: programados.length },
    { id: 'calendar', label: 'Calendario', Icon: CalendarIcon },
    { id: 'asignaciones', label: 'Asignaciones y PDFs', Icon: ArrowRightLeft, count: historialAsignaciones.length },
    { id: 'reportes_tickets', label: 'Reportes de tickets', Icon: FileText },
    { id: 'programa_anual', label: 'Programa anual (R1PTI1)', Icon: ClipboardList },
  ];

  const showTopSearch = bitacoraOnly || ['agenda', 'asignaciones', 'reportes_tickets', 'calendar'].includes(activeTab);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Encabezado editorial */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-stone-950 sm:text-2xl dark:text-white">
              {bitacoraOnly ? 'Bitácora mensual' : 'Agenda y asignaciones'}
            </h1>
            {!loading && (
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {bitacoraOnly
                  ? `${completados.length} ${completados.length === 1 ? 'registro' : 'registros'}`
                  : `${mantenimientos.length} ${mantenimientos.length === 1 ? 'registro' : 'registros'}`}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
            {bitacoraOnly
              ? 'Historial mensual de mantenimientos ejecutados y formato A1PTI1'
              : 'Programación preventiva, calendario, programa anual R1PTI1 y PDFs SGI'}
          </p>
        </div>

        {!bitacoraOnly ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => {
                setSelectedDateForSchedule(null);
                setSelectedEquipment(equipos[0] || null);
                setIsScheduleModalOpen(true);
              }}
              className={MODAL_BTN_SECONDARY}
            >
              <CalendarIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Agendar cita</span>
            </button>

            <button
              type="button"
              onClick={handleNuevoReporteDirecto}
              className={MODAL_BTN_PRIMARY}
            >
              <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Levantar reporte</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => generarBitacoraPDF(completados, 'BITÁCORA DE MANTENIMIENTO')}
            className={`${MODAL_BTN_PRIMARY} w-full sm:w-auto`}
          >
            <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Descargar PDF (A1PTI1)</span>
          </button>
        )}
      </header>

      {/* Resumen KPI plano (solo en Agenda) */}
      {!bitacoraOnly && (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-800">
          <button
            type="button"
            onClick={() => setActiveTab('agenda')}
            className="group cursor-pointer bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191c]"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Clock className="h-3.5 w-3.5 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
              <span>Programados</span>
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-white">
              {programados.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className="group cursor-pointer bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191c]"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <CheckCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
              <span>Completados (mes)</span>
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-white">
              {completados.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('asignaciones')}
            className="group cursor-pointer bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191c]"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <ArrowRightLeft className="h-3.5 w-3.5 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <span>Asignaciones</span>
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-white">
              {historialAsignaciones.length}
            </p>
          </button>

          <div className="bg-white p-4 dark:bg-[#141416]">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Wrench className="h-3.5 w-3.5 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <span>Total registros</span>
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-white">
              {mantenimientos.length}
            </p>
          </div>
        </div>
      )}

      {/* Pestañas planas con línea inferior (solo en Agenda) */}
      {!bitacoraOnly && (
        <div className="border-b border-stone-200 dark:border-neutral-800">
          <div role="tablist" aria-label="Vistas de agenda" className="-mb-px flex items-center gap-6 overflow-x-auto no-scrollbar">
            {agendaTabs.map((tab) => {
              const TabIcon = tab.Icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
                    isActive
                      ? 'border-[#FEC926] text-stone-950 dark:text-white'
                      : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                  }`}
                >
                  <TabIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className="font-mono text-[11px] font-normal tabular-nums text-stone-400 dark:text-neutral-500">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Búsqueda contextual / selector de mes */}
      {showTopSearch && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            {bitacoraOnly && (
              <div>
                <label htmlFor="bitacora-month-input" className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                  Mes de la bitácora
                </label>
                <input
                  id="bitacora-month-input"
                  type="month"
                  value={month}
                  onChange={e => setMonth(e.target.value)}
                  className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-950 outline-none transition-colors focus:border-stone-950 sm:w-44 sm:text-sm dark:border-neutral-800 dark:bg-[#141416] dark:text-white dark:focus:border-[#FEC926]"
                />
              </div>
            )}

            <div className="relative min-w-0 flex-1 sm:w-96">
              {bitacoraOnly && (
                <label htmlFor="bitacora-search-input" className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                  Buscar
                </label>
              )}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                <input
                  id="bitacora-search-input"
                  type="text"
                  placeholder="Buscar por equipo, serie, técnico o persona…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full rounded-md border border-stone-300 bg-white py-2 pl-9 pr-8 text-xs text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-950 sm:text-sm dark:border-neutral-800 dark:bg-[#141416] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926]"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-stone-400 hover:text-stone-900 dark:text-neutral-500 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {bitacoraOnly && (
            <p className="text-xs text-stone-500 dark:text-neutral-400">
              El archivo PDF corresponde al mes seleccionado.
            </p>
          )}
        </div>
      )}

      {/* PESTAÑA: REPORTES DE TICKETS CALIFICADOS */}
      {activeTab === 'reportes_tickets' && (() => {
        const query = searchTerm.trim().toLocaleLowerCase();
        const filtered = reportesTickets.filter((ticket) =>
          [ticket.folio, ticket.solicitante_nombre, ticket.tecnico_nombre, ticket.categoria_falla]
            .some((value) => String(value || '').toLocaleLowerCase().includes(query))
        );
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        const page = Math.min(currentReportesPage, totalPages);

        return (
          <section className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
            <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                Reportes de tickets calificados
              </h2>
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {filtered.length}
              </span>
            </div>

            {reportesError && (
              <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {reportesError}
              </p>
            )}

            {reportesLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-xs text-stone-500 dark:text-neutral-400">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
                <span>Cargando reportes…</span>
              </div>
            ) : !filtered.length ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <FileText className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
                <p className="text-sm font-medium text-stone-900 dark:text-white">No hay reportes para mostrar</p>
                <p className="text-xs text-stone-500 dark:text-neutral-400">
                  Los tickets cerrados y calificados aparecerán aquí listos para descargar.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-stone-200 dark:divide-neutral-800">
                {filtered.slice((page - 1) * pageSize, page * pageSize).map((ticket) => (
                  <div key={ticket.id} className="flex flex-col gap-3 px-4 py-3.5 text-xs transition-colors hover:bg-stone-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.02]">
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate font-semibold text-stone-950 dark:text-white">
                        <span className="font-mono">{ticket.folio}</span>
                        <span className="mx-1.5 text-stone-300 dark:text-neutral-700">·</span>
                        <span>{ticket.solicitante_nombre}</span>
                      </p>
                      <p className="text-stone-500 dark:text-neutral-400">
                        {ticket.categoria_falla} · Técnico: {ticket.tecnico_nombre || 'No disponible'} · Calificado: {safeFormatDate(ticket.fecha_calificacion)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {currentUser?.role === 'admin' && (
                        <button
                          type="button"
                          disabled={regeneratingTicketId !== null}
                          onClick={() => regenerateTicketReport(ticket)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${regeneratingTicketId === ticket.id ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />
                          <span>{regeneratingTicketId === ticket.id ? 'Actualizando…' : 'Actualizar PDF'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadTicketReport(ticket)}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#111112] px-3 text-xs font-semibold text-white transition-colors hover:bg-stone-800 dark:bg-[#FEC926] dark:text-neutral-950 dark:hover:bg-[#eab515]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Descargar PDF</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {filtered.length > pageSize && (
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalItems={filtered.length}
                pageSize={pageSize}
                onPageChange={setCurrentReportesPage}
              />
            )}
          </section>
        );
      })()}

      {/* PESTAÑA: PROGRAMA ANUAL (R1PTI1) */}
      {activeTab === 'programa_anual' && (
        <ProgramaAnualView
          token={token}
          refreshKey={programaRefreshKey}
          onEditMaintenance={handleEditSchedule}
          onScheduleFromProgram={(categoria, startDate) => {
            setSelectedEquipment(null);
            setExistingScheduleToEdit(null);
            setSelectedTypeForSchedule(categoria?.nombre || '');
            setSelectedDateForSchedule(startDate);
            setIsScheduleModalOpen(true);
          }}
        />
      )}

      {/* PESTAÑA: CALENDARIO MENSUAL */}
      {activeTab === 'calendar' && (
        <CalendarView
          mantenimientos={filteredMantenimientos}
          equipos={equipos}
          onSelectDate={(date) => {
            setSelectedEquipment(null);
            setExistingScheduleToEdit(null);
            setSelectedDateForSchedule(date);
            setIsScheduleModalOpen(true);
          }}
          onSelectMaintenance={handleEditSchedule}
        />
      )}

      {/* PESTAÑA: AGENDA PROGRAMADA */}
      {activeTab === 'agenda' && (
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
              Próximos mantenimientos programados
            </h2>
            <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
              {programados.length} {programados.length === 1 ? 'pendiente' : 'pendientes'}
            </span>
          </div>

          {programados.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
              <CheckCircle className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-medium text-stone-900 dark:text-white">
                No hay mantenimientos pendientes
              </p>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                Usa «Agendar cita» para programar el siguiente mantenimiento preventivo.
              </p>
            </div>
          ) : (
            <>
              {/* Móvil y tablet (< lg) */}
              <div className="divide-y divide-stone-200 lg:hidden dark:divide-neutral-800">
                {currentProgramados.map(maint => (
                  <article key={maint.id} className="space-y-3 p-4 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono">
                          <span className="font-semibold text-stone-950 dark:text-white">{safeFormatDate(maint.fecha_programada)}</span>
                          <span className="text-amber-700 dark:text-[#FEC926]">{maint.hora_programada || 'Sin hora'}</span>
                        </div>
                        <p className="mt-1 truncate font-mono text-sm font-semibold text-stone-950 dark:text-white">
                          {maint.hostname || 'SIN-HOSTNAME'}
                        </p>
                        <p className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                          S/N: {maint.serial || 'N/A'}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        {maint.confirmacion_usuario === 'confirmado' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Confirmado</span>
                          </span>
                        ) : maint.confirmacion_usuario === 'reprogramar_solicitado' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-[#FEC926]">
                            <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Cambio solic.</span>
                          </span>
                        ) : maint.confirmacion_usuario === 'pendiente' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-stone-500 dark:text-neutral-400">
                            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Pendiente</span>
                          </span>
                        ) : null}
                        <p className="mt-0.5 capitalize text-[11px] text-stone-500 dark:text-neutral-400">
                          {maint.tipo_mantenimiento || 'Preventivo'}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                      <p className="font-medium text-stone-900 dark:text-neutral-100">
                        {maint.equipo_personal_asignado || 'Sin asignar'}
                        {maint.equipo_area ? ` · ${maint.equipo_area}` : ''}
                      </p>
                      <p className="mt-0.5 text-stone-500 dark:text-neutral-400">
                        {maint.observaciones_equipo || maint.trabajo_realizado || 'Mantenimiento preventivo programado.'}
                      </p>
                    </div>

                    <div className="flex justify-end border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                      <button
                        type="button"
                        onClick={() => handleEditSchedule(maint)}
                        className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                      >
                        <CalendarIcon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Ver / reprogramar</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {/* Escritorio (lg+) */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 bg-[#FAFAF8] text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-3">Fecha y hora</th>
                      <th className="px-4 py-3">Equipo</th>
                      <th className="px-4 py-3">Personal / Área</th>
                      <th className="px-4 py-3">Confirmación</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Observaciones</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                    {currentProgramados.map(maint => (
                      <tr key={maint.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-stone-950 dark:text-white">
                            {safeFormatDate(maint.fecha_programada)}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] font-medium text-amber-700 dark:text-[#FEC926]">
                            {maint.hora_programada || 'Pendiente'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-stone-950 dark:text-white">
                            {maint.hostname || 'SIN-HOSTNAME'}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            S/N: {maint.serial || 'N/A'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">
                            {maint.equipo_personal_asignado || '—'}
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                            {maint.equipo_area || 'General'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs">
                          {maint.confirmacion_usuario === 'confirmado' ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                              <CheckCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Confirmado</span>
                            </span>
                          ) : maint.confirmacion_usuario === 'reprogramar_solicitado' ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-[#FEC926]">
                              <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Cambio solicitado</span>
                            </span>
                          ) : maint.confirmacion_usuario === 'pendiente' ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-stone-500 dark:text-neutral-400">
                              <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Pendiente</span>
                            </span>
                          ) : (
                            <span className="text-stone-400 dark:text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs">
                          <span className={`inline-flex items-center gap-1.5 font-medium capitalize ${
                            maint.tipo_mantenimiento === 'correctivo'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-stone-700 dark:text-neutral-300'
                          }`}>
                            <Wrench className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>{maint.tipo_mantenimiento || 'Preventivo'}</span>
                          </span>
                        </td>
                        <td className="max-w-xs px-4 py-3.5 align-top text-xs text-stone-600 dark:text-neutral-400">
                          {maint.observaciones_equipo || maint.trabajo_realizado || 'Mantenimiento preventivo programado.'}
                        </td>
                        <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEditSchedule(maint)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                          >
                            <CalendarIcon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Ver / reprogramar</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={currentProgramadosPage}
                totalPages={totalProgramadosPages}
                totalItems={programados.length}
                pageSize={pageSize}
                onPageChange={setCurrentProgramadosPage}
              />
            </>
          )}
        </section>
      )}

      {/* PESTAÑA: BITÁCORA MENSUAL CONSOLIDADA SGI (A1PTI1) */}
      {activeTab === 'bitacora' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Preventivos */}
            <section className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
              <div className="h-[2.5px] w-full bg-[#FEC926]" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
                <h2 className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-700 dark:text-neutral-200">
                  <Wrench className="h-3.5 w-3.5 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Mantenimiento preventivo</span>
                </h2>
                <span className="font-mono text-xs font-semibold tabular-nums text-stone-600 dark:text-neutral-300">
                  {preventivosMes.length}
                </span>
              </div>
              <div className="max-h-[600px] divide-y divide-stone-200 overflow-y-auto no-scrollbar dark:divide-neutral-800">
                {preventivosMes.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    Sin registros de mantenimiento preventivo en este mes.
                  </p>
                ) : (
                  preventivosMes.map(m => (
                    <article
                      key={m.id}
                      onClick={() => setSummaryMaintenance(m)}
                      className="cursor-pointer space-y-2 px-4 py-3.5 text-xs transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-stone-950 dark:text-white">
                          {m.hostname || 'Equipo'}
                        </span>
                        <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                          {safeFormatDate(m.fecha_realizado)}
                        </span>
                      </div>
                      <p className="text-stone-700 dark:text-neutral-300">
                        {m.trabajo_realizado || 'Mantenimiento preventivo ejecutado'}
                      </p>
                      {m.material_utilizado && (
                        <p className="border-l-2 border-[#FEC926] pl-2.5 text-[11px] text-stone-600 dark:text-neutral-400">
                          <span className="font-medium text-stone-800 dark:text-neutral-200">Material: </span>
                          {m.material_utilizado}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                        <span>Técnico: {m.tecnico_nombre || 'Sin registrar'}</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSummaryMaintenance(m); }}
                            className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-neutral-300 dark:hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Ver resumen</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDownloadReportPDF(m); }}
                            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-stone-800 transition-colors hover:text-amber-700 dark:text-[#FEC926] dark:hover:text-[#ffd95c]"
                          >
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>PDF R2PTI1</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>

            {/* Correctivos */}
            <section className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
              <div className="h-[2.5px] w-full bg-red-500" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
                <h2 className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-700 dark:text-neutral-200">
                  <AlertCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" strokeWidth={1.75} aria-hidden="true" />
                  <span>Mantenimiento correctivo</span>
                </h2>
                <span className="font-mono text-xs font-semibold tabular-nums text-stone-600 dark:text-neutral-300">
                  {correctivosMes.length}
                </span>
              </div>
              <div className="max-h-[600px] divide-y divide-stone-200 overflow-y-auto no-scrollbar dark:divide-neutral-800">
                {correctivosMes.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    Sin registros de mantenimiento correctivo en este mes.
                  </p>
                ) : (
                  correctivosMes.map(m => (
                    <article
                      key={m.id}
                      onClick={() => setSummaryMaintenance(m)}
                      className="cursor-pointer space-y-2 px-4 py-3.5 text-xs transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-stone-950 dark:text-white">
                          {m.hostname || 'Equipo'}
                        </span>
                        <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                          {safeFormatDate(m.fecha_realizado)}
                        </span>
                      </div>
                      <p className="text-stone-700 dark:text-neutral-300">
                        {m.trabajo_realizado || 'Mantenimiento correctivo ejecutado'}
                      </p>
                      {m.material_utilizado && (
                        <p className="border-l-2 border-red-500 pl-2.5 text-[11px] text-stone-600 dark:text-neutral-400">
                          <span className="font-medium text-stone-800 dark:text-neutral-200">Material: </span>
                          {m.material_utilizado}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                        <span>Técnico: {m.tecnico_nombre || 'Sin registrar'}</span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSummaryMaintenance(m); }}
                            className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-neutral-300 dark:hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Ver resumen</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDownloadReportPDF(m); }}
                            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-red-600 transition-colors hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                          >
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>PDF R2PTI1</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>

          {otrosMes.length > 0 && (
            <section className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
              <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                  Otros mantenimientos
                </h3>
                <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                  {otrosMes.length}
                </span>
              </div>
              <div className="divide-y divide-stone-200 dark:divide-neutral-800">
                {otrosMes.map(m => (
                  <article
                    key={m.id}
                    onClick={() => setSummaryMaintenance(m)}
                    className="cursor-pointer space-y-1.5 px-4 py-3.5 text-xs transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-950 dark:text-white">
                        <span className="font-mono">{m.hostname || 'Equipo'}</span> · {m.tipo_mantenimiento || 'Sin tipo'}
                      </span>
                      <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                        {safeFormatDate(m.fecha_realizado)}
                      </span>
                    </div>
                    <p className="text-stone-700 dark:text-neutral-300">{m.trabajo_realizado || 'Mantenimiento realizado'}</p>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-neutral-400">
                      <span>Técnico: {m.tecnico_nombre || 'Sin registrar'}</span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setSummaryMaintenance(m); }}
                          className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-neutral-300 dark:hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Ver resumen</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleDownloadReportPDF(m); }}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold text-stone-800 hover:underline dark:text-[#FEC926]"
                        >
                          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>PDF R2PTI1</span>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* PESTAÑA: HISTORIAL DE ASIGNACIONES & PDFS */}
      {activeTab === 'asignaciones' && (
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
              Historial de asignaciones y formatos PDF SGI
            </h2>
            <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
              {filteredHistorialAsignaciones.length} {filteredHistorialAsignaciones.length === 1 ? 'registro' : 'registros'}
            </span>
          </div>

          {filteredHistorialAsignaciones.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
              <FileCheck className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-medium text-stone-900 dark:text-white">
                Sin movimientos de asignación registrados
              </p>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                Los movimientos realizados desde el portal móvil o inventario aparecerán aquí.
              </p>
            </div>
          ) : (
            <>
              {/* Móvil y tablet (< lg) */}
              <div className="divide-y divide-stone-200 lg:hidden dark:divide-neutral-800">
                {currentHistorial.map(hist => {
                  const isDesasignacion = hist.tipo_movimiento === 'desasignacion';
                  return (
                    <article key={hist.id} className="space-y-3 p-4 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            {safeFormatDate(hist.fecha_movimiento)}
                          </span>
                          <p className="mt-0.5 truncate font-mono text-sm font-semibold text-stone-950 dark:text-white">
                            {hist.hostname || 'EQUIPO'}
                          </p>
                          <p className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            S/N: {hist.serial || 'N/A'}
                          </p>
                        </div>

                        <span className={`inline-flex shrink-0 items-center gap-1 font-medium capitalize ${
                          isDesasignacion
                            ? 'text-amber-700 dark:text-[#FEC926]'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}>
                          {isDesasignacion
                            ? <ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            : <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                          <span>{hist.tipo_movimiento}</span>
                        </span>
                      </div>

                      <div className="border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                        <p className="font-medium text-stone-900 dark:text-neutral-100">
                          {hist.empleado_nombre || hist.equipo_personal_actual || '—'}
                          {hist.empleado_area ? ` · ${hist.empleado_area}` : ''}
                        </p>
                        {hist.motivo && (
                          <p className="mt-0.5 text-stone-600 dark:text-neutral-400">{hist.motivo}</p>
                        )}
                        <p className="mt-0.5 text-[11px] text-stone-400 dark:text-neutral-500">
                          Registrado por: {hist.usuario_ti_nombre || 'TI Admin'}
                        </p>
                      </div>

                      <div className="flex justify-end border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                        <button
                          type="button"
                          onClick={() => handleDownloadAsignacionPDF(hist)}
                          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                        >
                          <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{isDesasignacion ? 'PDF Acta (R3PTI2)' : 'PDF Responsiva (R1PTI2)'}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Escritorio (lg+) */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 bg-[#FAFAF8] text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3">Movimiento</th>
                      <th className="px-4 py-3">Equipo / Serial</th>
                      <th className="px-4 py-3">Empleado / Área</th>
                      <th className="px-4 py-3">Motivo / Notas</th>
                      <th className="px-4 py-3">Registrado por</th>
                      <th className="px-4 py-3 text-right">Formato PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                    {currentHistorial.map(hist => {
                      const isDesasignacion = hist.tipo_movimiento === 'desasignacion';
                      return (
                        <tr key={hist.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                          <td className="px-4 py-3.5 align-top whitespace-nowrap font-mono text-xs font-medium text-stone-950 dark:text-white">
                            {safeFormatDate(hist.fecha_movimiento)}
                          </td>
                          <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs">
                            <span className={`inline-flex items-center gap-1.5 font-medium capitalize ${
                              isDesasignacion
                                ? 'text-amber-700 dark:text-[#FEC926]'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}>
                              {isDesasignacion
                                ? <ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                : <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                              <span>{hist.tipo_movimiento}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3.5 align-top whitespace-nowrap font-mono">
                            <div className="text-xs font-semibold text-stone-950 dark:text-white">{hist.hostname || 'EQUIPO'}</div>
                            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-neutral-400">S/N: {hist.serial || 'N/A'}</div>
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">
                              {hist.empleado_nombre || hist.equipo_personal_actual || '—'}
                            </div>
                            <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                              {hist.empleado_area || 'General'}
                            </div>
                          </td>
                          <td className="max-w-xs px-4 py-3.5 align-top text-xs">
                            <div className="font-medium text-stone-900 dark:text-neutral-100">{hist.motivo || '—'}</div>
                            {hist.observaciones && (
                              <div className="mt-0.5 text-[11px] text-stone-500 dark:text-neutral-400">{hist.observaciones}</div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-top whitespace-nowrap text-xs text-stone-500 dark:text-neutral-400">
                            {hist.usuario_ti_nombre || 'TI Admin'}
                          </td>
                          <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleDownloadAsignacionPDF(hist)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>{isDesasignacion ? 'Acta R3PTI2' : 'Responsiva R1PTI2'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={currentHistorialPage}
                totalPages={totalHistorialPages}
                totalItems={filteredHistorialAsignaciones.length}
                pageSize={pageSize}
                onPageChange={setCurrentHistorialPage}
              />
            </>
          )}
        </section>
      )}

      {/* Modal para Agendar / Reprogramar Mantenimiento */}
      <ScheduleMaintenanceModal
        isOpen={isScheduleModalOpen}
        onClose={() => {
          setIsScheduleModalOpen(false);
          setSelectedDateForSchedule(null);
          setSelectedTypeForSchedule('');
          setExistingScheduleToEdit(null);
        }}
        onSave={handleSaveSchedule}
        equipment={selectedEquipment}
        equiposList={equipos}
        employees={employees}
        technicians={technicians}
        currentUser={currentUser}
        initialDate={selectedDateForSchedule}
        initialType={selectedTypeForSchedule}
        existingSchedule={existingScheduleToEdit}
      />

      {/* Modal para Levantar / Completar Reporte */}
      <MaintenanceReportModal
        isOpen={isReportModalOpen}
        onClose={() => {
          setIsReportModalOpen(false);
          setSelectedMaintenance(null);
        }}
        onSave={handleSaveReport}
        equipment={selectedEquipment}
        equiposList={equipos}
        currentUser={currentUser}
        existingMaintenance={selectedMaintenance}
      />

      {/* Modal de Resumen y Edición de Reporte R2PTI1 */}
      <MaintenanceSummaryModal
        isOpen={Boolean(summaryMaintenance)}
        onClose={() => setSummaryMaintenance(null)}
        maintenance={summaryMaintenance}
        equipment={summaryMaintenance ? equipos.find(e => e.id === summaryMaintenance.equipo_id) : null}
        canEdit={['admin', 'supervisor', 'tecnico'].includes(currentUser?.role)}
        onDownloadPdf={handleDownloadReportPDF}
        onSaveEdit={handleSaveSummaryEdit}
      />
    </div>
  );
}
