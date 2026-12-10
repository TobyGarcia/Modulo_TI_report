import React, { useState, useEffect } from 'react';
import {
  Calendar as CalendarIcon, ClipboardList, Plus, FileText, Download, CheckCircle,
  Clock, AlertCircle, Search, Filter, Wrench, RefreshCw, User, Laptop, X,
  ArrowRightLeft, UserCheck, ShieldCheck, FileCheck
} from 'lucide-react';
import {
  generarReportePDF,
  generarBitacoraPDF,
  generarFormatoAsignacionPDF,
  generarFormatoDesasignacionPDF
} from '../utils/pdfGenerator';
import MaintenanceReportModal from './MaintenanceReportModal';
import ScheduleMaintenanceModal from './ScheduleMaintenanceModal';
import CalendarView from './CalendarView';
import ProgramaAnualView from './ProgramaAnualView';
import Pagination from './Pagination';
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
      if (!res.ok) throw new Error('No fue posible descargar el reporte.');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `reporte-ticket-${ticket.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Encabezado Principal */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-[#1c1917] flex items-center space-x-2.5">
            <span className="p-2 rounded-xl bg-[#1c1917] text-[#e6b520]">
              <Wrench className="w-5 h-5" />
            </span>
            <span>{bitacoraOnly ? 'Bitácora de mantenimiento SGI' : 'Agenda y Asignaciones SGI'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1.5">
            {bitacoraOnly ? 'Consulta mensual de mantenimientos realizados' : 'Calendario y control de PDFs de asignación/desasignación'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!bitacoraOnly && <button
            onClick={() => {
              setSelectedDateForSchedule(null);
              setSelectedEquipment(equipos[0] || null);
              setIsScheduleModalOpen(true);
            }}
            className="px-4 py-2.5 bg-[#1c1917] hover:bg-slate-800 text-[#e6b520] text-xs font-bold rounded-xl shadow-sm flex items-center space-x-1.5 transition-colors border border-slate-800"
          >
            <CalendarIcon className="w-4 h-4 text-[#e6b520]" />
            <span>Agendar Mantenimiento</span>
          </button>}

          {!bitacoraOnly && <button
            onClick={handleNuevoReporteDirecto}
            className="px-4 py-2.5 bg-[#e6b520] hover:bg-[#d0a11b] text-[#1c1917] text-xs font-bold rounded-xl shadow-sm flex items-center space-x-1.5 transition-colors border border-[#c68a1d]"
          >
            <Plus className="w-4 h-4 text-[#1c1917] stroke-[3]" />
            <span>Levantar Reporte Directo</span>
          </button>}

          {bitacoraOnly && <button
            onClick={() => generarBitacoraPDF(completados, "BITÁCORA DE MANTENIMIENTO")}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#1c1917] text-xs font-bold rounded-xl shadow-sm flex items-center space-x-1.5 transition-colors border border-slate-200"
          >
            <Download className="w-4 h-4 text-[#c68a1d]" />
            <span>Descargar Bitácora PDF (A1PTI1)</span>
          </button>}
        </div>
      </div>

      {/* Tarjetas de Métricas Rápidas */}
      {!bitacoraOnly && <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center space-x-3">
          <div className="p-3 bg-[#fffbeb] rounded-xl text-[#b45309] border border-amber-200/70">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold block">Programados</span>
            <span className="text-xl font-bold text-[#1c1917]">{programados.length}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center space-x-3">
          <div className="p-3 bg-[#fef9c3] rounded-xl text-[#78350f] border border-amber-200/70">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold block">Completados</span>
            <span className="text-xl font-bold text-[#1c1917]">{completados.length}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center space-x-3">
          <div className="p-3 bg-[#fef3c7] rounded-xl text-[#96640e] border border-amber-200/70">
            <ArrowRightLeft className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold block">Asignaciones</span>
            <span className="text-xl font-bold text-[#1c1917]">{historialAsignaciones.length}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center space-x-3">
          <div className="p-3 bg-slate-100 rounded-xl text-[#c68a1d] border border-slate-200">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs text-slate-500 font-semibold block">Total Registros</span>
            <span className="text-xl font-bold text-[#1c1917]">{mantenimientos.length}</span>
          </div>
        </div>
      </div>}

      {/* Barra de Control y Navegación entre Pestañas */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-3 rounded-2xl shadow-sm border border-slate-200">
        {/* Pestañas de Vista */}
        {!bitacoraOnly && <div className="flex flex-wrap bg-slate-100 p-1 rounded-xl w-full sm:w-auto text-xs font-semibold gap-1">
          <button
            onClick={() => setActiveTab('calendar')}
            className={`px-3 py-2 rounded-xl flex items-center space-x-1.5 transition-all ${
              activeTab === 'calendar' ? 'bg-[#1c1917] text-[#e6b520] font-bold shadow-sm' : 'text-slate-600 hover:text-[#1c1917]'
            }`}
          >
            <CalendarIcon className="w-4 h-4 text-[#c68a1d]" />
            <span>Calendario</span>
          </button>

          <button
            onClick={() => setActiveTab('agenda')}
            className={`px-3 py-2 rounded-xl flex items-center space-x-1.5 transition-all ${
              activeTab === 'agenda' ? 'bg-[#1c1917] text-[#e6b520] font-bold shadow-sm' : 'text-slate-600 hover:text-[#1c1917]'
            }`}
          >
            <Clock className="w-4 h-4 text-[#c68a1d]" />
            <span>Agenda Programada ({programados.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('asignaciones')}
            className={`px-3 py-2 rounded-xl flex items-center space-x-1.5 transition-all ${
              activeTab === 'asignaciones' ? 'bg-[#e6b520] text-[#1c1917] font-bold shadow-sm' : 'text-slate-600 hover:text-[#1c1917]'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4 text-[#c68a1d]" />
            <span>Historial Asignaciones &amp; PDFs ({historialAsignaciones.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('reportes_tickets')}
            className={`px-3 py-2 rounded-xl flex items-center space-x-1.5 transition-all ${activeTab === 'reportes_tickets' ? 'bg-[#1c1917] text-[#e6b520] font-bold shadow-sm' : 'text-slate-600 hover:text-[#1c1917]'}`}
          >
            <FileText className="w-4 h-4 text-[#c68a1d]" />
            <span>Reportes de tickets</span>
          </button>

          <button
            onClick={() => setActiveTab('programa_anual')}
            className={`px-3 py-2 rounded-xl flex items-center space-x-1.5 transition-all ${activeTab === 'programa_anual' ? 'bg-[#1c1917] text-[#e6b520] font-bold shadow-sm' : 'text-slate-600 hover:text-[#1c1917]'}`}
          >
            <ClipboardList className="w-4 h-4 text-[#c68a1d]" />
            <span>Programa Anual (R1PTI1)</span>
          </button>
        </div>}

        {/* Buscador & Filtro */}
        <div className="flex items-center space-x-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Buscar por equipo, persona..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#e6b520] focus:border-[#1c1917] outline-none text-[#1c1917]"
            />
          </div>

          <button
            onClick={() => {
              fetchMantenimientos();
              fetchHistorialAsignaciones();
              if (activeTab === 'reportes_tickets') fetchReportesTickets();
            }}
            className="p-2 text-slate-700 hover:text-[#1c1917] bg-slate-50 hover:bg-[#e6b520] rounded-xl border border-slate-200 transition-colors"
            title="Recargar datos"
          >
            <RefreshCw className="w-4 h-4 text-[#c68a1d]" />
          </button>
        </div>
      </div>

      {activeTab === 'reportes_tickets' && (() => {
        const query = searchTerm.trim().toLocaleLowerCase();
        const filtered = reportesTickets.filter((ticket) => [ticket.folio, ticket.solicitante_nombre, ticket.tecnico_nombre, ticket.categoria_falla].some((value) => String(value || '').toLocaleLowerCase().includes(query)));
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        const page = Math.min(currentReportesPage, totalPages);
        return <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="bg-[#1c1917] text-white px-4 py-3 flex items-center justify-between gap-3"><h2 className="font-bold text-sm">Reportes de tickets calificados</h2><span className="text-xs">{filtered.length} reportes</span></div>
          {reportesError && <p role="alert" className="p-4 text-sm text-red-700">{reportesError}</p>}
          {reportesLoading ? <p className="p-6 text-sm text-slate-500">Cargando reportes…</p> : !filtered.length ? <p className="p-6 text-sm text-slate-500">No hay reportes para mostrar.</p> : <div className="divide-y divide-slate-100">{filtered.slice((page - 1) * pageSize, page * pageSize).map((ticket) => <div key={ticket.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"><div className="space-y-1"><p className="font-bold text-slate-900">{ticket.folio} · {ticket.solicitante_nombre}</p><p className="text-slate-500">{ticket.categoria_falla} · Técnico: {ticket.tecnico_nombre || 'No disponible'} · Calificado: {safeFormatDate(ticket.fecha_calificacion)}</p></div><div className="flex flex-wrap gap-2">{currentUser?.role === 'admin' && <button type="button" disabled={regeneratingTicketId !== null} onClick={() => regenerateTicketReport(ticket)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 font-bold text-slate-700 disabled:opacity-50"><RefreshCw className="w-4 h-4" /> {regeneratingTicketId === ticket.id ? 'Actualizando…' : 'Actualizar PDF'}</button>}<button type="button" onClick={() => downloadTicketReport(ticket)} className="inline-flex items-center gap-1 rounded-lg bg-[#1c1917] px-3 py-2 font-bold text-amber-400"><Download className="w-4 h-4" /> Descargar PDF</button></div></div>)}</div>}
          {filtered.length > pageSize && <Pagination currentPage={page} totalPages={totalPages} totalItems={filtered.length} pageSize={pageSize} onPageChange={setCurrentReportesPage} />}
        </section>;
      })()}

      {/* CONTENIDO PESTAÑA: PROGRAMA ANUAL (R1PTI1) */}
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

      {/* CONTENIDO PESTAÑA 1: CALENDARIO MENSUAL DE CICLO DE VIDA */}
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

      {/* CONTENIDO PESTAÑA 2: AGENDA PROGRAMADA */}
      {activeTab === 'agenda' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="bg-[#1c1917] p-4 text-white font-bold text-sm flex justify-between items-center border-b-2 border-[#e6b520]">
            <div className="flex items-center space-x-2">
              <Clock className="w-5 h-5 text-[#e6b520]" />
              <span>Próximos Mantenimientos Programados</span>
            </div>
            <span className="bg-[#e6b520] text-[#1c1917] text-xs px-2.5 py-0.5 rounded-full font-extrabold">
              {programados.length} pendientes
            </span>
          </div>

          {programados.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-2">
              <CheckCircle className="w-12 h-12 text-[#96640e] mx-auto opacity-75" />
              <p className="font-semibold text-[#1c1917]">No hay mantenimientos pendientes por ejecutar.</p>
              <p className="text-xs text-slate-400">Utiliza el botón "Agendar Mantenimiento" para registrar la siguiente fecha preventiva.</p>
            </div>
          ) : (
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 uppercase text-[11px] font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="p-3">Fecha Programada</th>
                    <th className="p-3">Hora</th>
                    <th className="p-3">Equipo</th>
                    <th className="p-3">Personal Asignado</th>
                    <th className="p-3">Confirmación</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Observaciones / Notas</th>
                    <th className="p-3 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {currentProgramados.map(maint => (
                    <tr key={maint.id} className="hover:bg-slate-50/80 transition">
                      <td className="p-3 font-semibold text-[#1c1917]">
                        {safeFormatDate(maint.fecha_programada)}
                      </td>
                      <td className="p-3 font-mono font-semibold text-[#c68a1d]">
                        {maint.hora_programada || 'Pendiente'}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-[#1c1917] font-mono">{maint.hostname || 'SIN-HOSTNAME'}</div>
                        <div className="text-[10px] text-slate-400 font-mono">S/N: {maint.serial}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-slate-800">{maint.equipo_personal_asignado || 'N/A'}</div>
                        <div className="text-[10px] text-slate-400">{maint.equipo_area || 'General'}</div>
                      </td>
                      <td className="p-3">
                        {maint.confirmacion_usuario === 'confirmado' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#1c1917] text-[#e6b520] border border-[#e6b520]">
                            Confirmado
                          </span>
                        ) : maint.confirmacion_usuario === 'reprogramar_solicitado' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#78350f] text-[#fef3c7] border border-[#96640e]">
                            Cambio solicitado
                          </span>
                        ) : maint.confirmacion_usuario === 'pendiente' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#fef9c3] text-[#78350f] border border-[#e6b520]">
                            Pendiente confirmar
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          maint.tipo_mantenimiento === 'correctivo' ? 'bg-[#fff1f2] text-[#be123c]' : 'bg-[#fef9c3] text-[#78350f]'
                        }`}>
                          {maint.tipo_mantenimiento || 'Preventivo'}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">
                        {maint.observaciones_equipo || maint.trabajo_realizado || 'Mantenimiento preventivo programado.'}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => handleEditSchedule(maint)}
                          className="px-3 py-1.5 bg-[#1c1917] hover:bg-slate-800 text-[#e6b520] font-bold rounded-xl text-xs shadow-sm flex items-center space-x-1.5 mx-auto transition-colors"
                        >
                          <CalendarIcon className="w-3.5 h-3.5" />
                          <span>Ver / reprogramar</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                currentPage={currentProgramadosPage}
                totalPages={totalProgramadosPages}
                totalItems={programados.length}
                pageSize={pageSize}
                onPageChange={setCurrentProgramadosPage}
              />
            </div>
          )}
        </div>
      )}

      {/* CONTENIDO PESTAÑA 3: BITÁCORA CONSOLIDADA SGI (A1PTI1) */}
      {activeTab === 'bitacora' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border bg-white p-4"><label className="text-xs font-bold text-slate-700">Mes de la bitácora<input type="month" value={month} onChange={e => setMonth(e.target.value)} className="mt-1 block rounded-xl border p-2 text-sm" /></label><p className="text-xs text-slate-500">Selecciona otro mes para consultar su historial. El PDF corresponde al mes seleccionado.</p></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Columna Preventivos */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="bg-[#1c1917] p-3 text-[#e6b520] font-bold text-xs uppercase tracking-wider text-center flex justify-between items-center border-b-2 border-[#e6b520]">
                <span>MANTENIMIENTO REALIZADO (PREVENTIVO)</span>
                <span className="bg-[#e6b520] text-[#1c1917] px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">
                  {completados.filter(m => m.tipo_mantenimiento === 'preventivo').length}
                </span>
              </div>
              <div className="p-3 divide-y divide-slate-200 max-h-[600px] overflow-y-auto no-scrollbar">
                {completados.filter(m => m.tipo_mantenimiento === 'preventivo').length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Sin registros de mantenimiento preventivo.</p>
                ) : (
                  completados.filter(m => m.tipo_mantenimiento === 'preventivo').map(m => (
                    <div key={m.id} className="py-3 space-y-1.5 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-[#1c1917] font-mono">{m.hostname || 'Equipo'}</span>
                        <span className="text-[10px] text-slate-400">{safeFormatDate(m.fecha_realizado)}</span>
                      </div>
                      <p className="text-slate-700">{m.trabajo_realizado || 'Mantenimiento preventivo ejecutado'}</p>
                      {m.material_utilizado && (
                        <p className="text-[11px] text-[#78350f] bg-[#fef9c3] px-2 py-0.5 rounded-lg inline-block font-medium">Material: {m.material_utilizado}</p>
                      )}
                      <div className="flex justify-between items-center pt-1.5 text-[11px] text-slate-500 border-t border-slate-100">
                        <span>Técnico: {m.tecnico_nombre}</span>
                        <button
                          onClick={() => handleDownloadReportPDF(m)}
                          className="text-[#1c1917] hover:text-[#c68a1d] font-bold flex items-center space-x-1 transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#c68a1d]" />
                          <span>PDF R2PTI1</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Columna Correctivos */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="bg-[#1c1917] p-3 text-white font-bold text-xs uppercase tracking-wider text-center flex justify-between items-center border-b-2 border-[#78350f]">
                <span>MANTENIMIENTO REALIZADO (CORRECTIVO)</span>
                <span className="bg-[#fff1f2] text-[#be123c] px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">
                  {completados.filter(m => m.tipo_mantenimiento === 'correctivo').length}
                </span>
              </div>
              <div className="p-3 divide-y divide-slate-200 max-h-[600px] overflow-y-auto no-scrollbar">
                {completados.filter(m => m.tipo_mantenimiento === 'correctivo').length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Sin registros de mantenimiento correctivo.</p>
                ) : (
                  completados.filter(m => m.tipo_mantenimiento === 'correctivo').map(m => (
                    <div key={m.id} className="py-3 space-y-1.5 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-[#1c1917] font-mono">{m.hostname || 'Equipo'}</span>
                        <span className="text-[10px] text-slate-400">{safeFormatDate(m.fecha_realizado)}</span>
                      </div>
                      <p className="text-slate-700">{m.trabajo_realizado || 'Mantenimiento correctivo ejecutado'}</p>
                      {m.material_utilizado && (
                        <p className="text-[11px] text-[#be123c] bg-[#fff1f2] px-2 py-0.5 rounded-lg inline-block font-medium">Material: {m.material_utilizado}</p>
                      )}
                      <div className="flex justify-between items-center pt-1.5 text-[11px] text-slate-500 border-t border-slate-100">
                        <span>Técnico: {m.tecnico_nombre}</span>
                        <button
                          onClick={() => handleDownloadReportPDF(m)}
                          className="text-[#be123c] hover:underline font-bold flex items-center space-x-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>PDF R2PTI1</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          {completados.some(m => !['preventivo', 'correctivo'].includes(m.tipo_mantenimiento)) && <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden"><h3 className="bg-[#1c1917] p-3 text-[#e6b520] font-bold text-xs uppercase">Otros mantenimientos</h3><div className="divide-y p-3">{completados.filter(m => !['preventivo', 'correctivo'].includes(m.tipo_mantenimiento)).map(m => <div key={m.id} className="py-3 space-y-1 text-xs"><div className="flex justify-between"><b>{m.hostname || 'Equipo'} · {m.tipo_mantenimiento || 'Sin tipo'}</b><span>{safeFormatDate(m.fecha_realizado)}</span></div><p>{m.trabajo_realizado || 'Mantenimiento realizado'}</p><div className="flex justify-between"><span>Técnico: {m.tecnico_nombre || 'Sin registrar'}</span><button type="button" onClick={() => handleDownloadReportPDF(m)} className="font-bold text-amber-800">PDF R2PTI1</button></div></div>)}</div></section>}
        </div>
      )}

      {/* CONTENIDO PESTAÑA 4: NUEVA PESTAÑA DE HISTORIAL DE ASIGNACIONES & PDFS */}
      {activeTab === 'asignaciones' && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="bg-[#1c1917] p-4 text-white font-bold text-sm flex justify-between items-center border-b-2 border-[#e6b520]">
            <div className="flex items-center space-x-2">
              <ArrowRightLeft className="w-5 h-5 text-[#e6b520]" />
              <span>Historial de Movimientos de Asignación y Formatos PDF SGI</span>
            </div>
            <span className="bg-[#e6b520] text-[#1c1917] text-xs px-2.5 py-0.5 rounded-full font-extrabold">
              {filteredHistorialAsignaciones.length} registros
            </span>
          </div>

          {filteredHistorialAsignaciones.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-2">
              <FileCheck className="w-12 h-12 text-[#1c1917] mx-auto opacity-70" />
              <p className="font-semibold text-[#1c1917]">No se encontraron movimientos de asignación registrados.</p>
              <p className="text-xs text-slate-400">Los movimientos realizados desde la app móvil o el inventario aparecerán aquí.</p>
            </div>
          ) : (
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 uppercase text-[11px] font-bold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="p-3">Fecha</th>
                    <th className="p-3">Movimiento</th>
                    <th className="p-3">Equipo / Serial</th>
                    <th className="p-3">Empleado / Personal</th>
                    <th className="p-3">Motivo / Notas</th>
                    <th className="p-3">Registrado por</th>
                    <th className="p-3 text-center">Acciones / Descargar PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {currentHistorial.map(hist => {
                    const isDesasignacion = hist.tipo_movimiento === 'desasignacion';
                    return (
                      <tr key={hist.id} className="hover:bg-slate-50/80 transition">
                        <td className="p-3 font-semibold text-[#1c1917]">
                          {safeFormatDate(hist.fecha_movimiento)}
                        </td>
                        <td className="p-3">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                            isDesasignacion ? 'bg-[#fffbeb] text-[#b45309] border border-amber-200' : 'bg-[#fef9c3] text-[#78350f] border border-amber-200'
                          }`}>
                            {hist.tipo_movimiento}
                          </span>
                        </td>
                        <td className="p-3 font-mono">
                          <div className="font-bold text-[#1c1917]">{hist.hostname || 'EQUIPO'}</div>
                          <div className="text-[10px] text-slate-400">S/N: {hist.serial}</div>
                        </td>
                        <td className="p-3 font-medium">
                          <div className="text-[#1c1917] font-bold">{hist.empleado_nombre || hist.equipo_personal_actual || 'N/A'}</div>
                          <div className="text-[10px] text-slate-400">{hist.empleado_area || 'General'}</div>
                        </td>
                        <td className="p-3 text-slate-700">
                          <div className="font-semibold text-[#1c1917]">{hist.motivo || 'N/A'}</div>
                          <div className="text-[10px] text-slate-500 italic">{hist.observaciones || ''}</div>
                        </td>
                        <td className="p-3 text-slate-600 font-medium">
                          {hist.usuario_ti_nombre || 'TI Admin'}
                        </td>
                        <td className="p-3 text-center">
                          <button
                            onClick={() => handleDownloadAsignacionPDF(hist)}
                            className={`px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm flex items-center space-x-1.5 mx-auto transition-colors ${
                              isDesasignacion
                                ? 'bg-[#e6b520] hover:bg-[#d0a11b] text-[#1c1917] border border-[#c68a1d]'
                                : 'bg-[#1c1917] hover:bg-slate-800 text-white'
                            }`}
                          >
                            <Download className={`w-3.5 h-3.5 ${isDesasignacion ? 'text-[#1c1917]' : 'text-[#e6b520]'}`} />
                            <span>{isDesasignacion ? 'PDF Acta (R3PTI2)' : 'PDF Responsiva (R1PTI2)'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <Pagination
                currentPage={currentHistorialPage}
                totalPages={totalHistorialPages}
                totalItems={filteredHistorialAsignaciones.length}
                pageSize={pageSize}
                onPageChange={setCurrentHistorialPage}
              />
            </div>
          )}
        </div>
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
    </div>
  );
}
