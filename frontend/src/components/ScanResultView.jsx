import React, { useEffect, useState } from 'react';
import {
  Laptop, Cpu, HardDrive, Cpu as GpuIcon, User, Building2, MapPin,
  CheckCircle, Wifi, FileText, AlertTriangle, LogOut, Calendar, Plus, History, Download, Wrench,
  UserCheck, UserPlus, ArrowRightLeft, ShieldCheck, ShieldAlert, Monitor, Printer, Camera, Router, Smartphone, BatteryCharging, Server
} from 'lucide-react';
import ScheduleMaintenanceModal from './ScheduleMaintenanceModal';
import MaintenanceReportModal from './MaintenanceReportModal';
import AssignmentModal from './AssignmentModal';
import UnassignmentModal from './UnassignmentModal';
import BajaModal from './BajaModal';
import { generarReportePDF, generarFormatoAsignacionPDF, generarFormatoDesasignacionPDF, generarFormatoBajaPDF } from '../utils/pdfGenerator';
import { useDialog } from './ui/DialogProvider';
import ItzLogo from './ui/ItzLogo';

export default function ScanResultView({ equipmentId, token, onLogout, currentUser, onBack, onResolveTicket, ticketFolio, ticketId }) {
  const dialog = useDialog();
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
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resEq.status === 401 || resEq.status === 403) {
        throw new Error('Sesión expirada o no autorizada');
      }
      if (!resEq.ok) throw new Error('Equipo no encontrado');
      const dataEq = await resEq.json();
      setEquipo(dataEq);

      // Cargar historial de mantenimientos
      const resHist = await fetch(`/api/mantenimientos/equipo/${equipmentId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resHist.ok) {
        const dataHist = await resHist.json();
        setHistorialMantenimientos(dataHist);
      }
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEquipoYHistorial();

    try {
      const hasDraft = localStorage.getItem(`draft_report_${equipmentId}`);
      if (hasDraft) {
        setIsReportModalOpen(true);
      }
    } catch (e) {}
  }, [equipmentId, token]);

  const handleSaveSchedule = async (scheduleData) => {
    try {
      const res = await fetch('/api/mantenimientos/programar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(scheduleData)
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
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ ...reportData, ...(ticketId ? { ticket_id: ticketId } : {}) })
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

  // Callback tras asignar equipo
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

  // Callback tras desasignar / reasignar equipo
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
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('No se encontró el registro de baja de este equipo');
      const bajaData = await res.json();
      generarFormatoBajaPDF(bajaData, equipo);
    } catch (err) {
      dialog.alert(err.message || 'Error al descargar el PDF de baja', { variant: 'danger' });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F6F4] p-4">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 border-4 border-[#FEC926] border-t-black rounded-full animate-spin mx-auto"></div>
          <p className="text-neutral-600 font-semibold text-sm">Validando autorización de TI y cargando equipo...</p>
        </div>
      </div>
    );
  }

  if (error || !equipo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F6F4] p-4">
        <div className="itz-card border-t-[4px] border-t-[#FEC926] p-6 shadow-xl text-center max-w-sm w-full space-y-4">
          <AlertTriangle className="w-14 h-14 text-[#8A6500] mx-auto" />
          <h2 className="text-xl font-extrabold text-black">Acceso Restringido o No Encontrado</h2>
          <p className="text-sm text-neutral-600">{error || 'No se pudo cargar la información del equipo.'}</p>
          {onLogout && (
            <button
              onClick={onLogout}
              className="itz-btn-dark w-full !text-xs"
            >
              Volver a Iniciar Sesión
            </button>
          )}
        </div>
      </div>
    );
  }

  const isBaja = equipo.estado_id === 4 || equipo.estado_nombre === 'Baja';
  const isAssigned = !!(equipo.empleado_id || (equipo.personal_asignado && equipo.personal_asignado.trim() && equipo.personal_asignado !== 'No asignado'));
  let extraSpecs = equipo.especificaciones_extra || {};
  if (typeof extraSpecs === 'string') {
    try { extraSpecs = JSON.parse(extraSpecs); } catch (e) { extraSpecs = {}; }
  }
  const tipoId = Number(equipo.tipo_equipo_id || 1);
  const profiles = {
    1: { label: 'Equipo de Cómputo', icon: Laptop, specs: [['Procesador', equipo.cpu, Cpu], ['Memoria RAM', equipo.ram_capacidad, Cpu], ['Almacenamiento', equipo.disco_capacidad, HardDrive], ['Gráficos', equipo.gpu_modelo || equipo.gpu_tipo, GpuIcon]] },
    2: { label: 'Impresora / Multifuncional', icon: Printer, specs: [['Tipo de impresión', extraSpecs.tipo_impresora, Printer], ['Conexión / MAC', equipo.mac_wifi, Wifi], ['Estado físico', equipo.estado_fisico, CheckCircle], ['Uso recomendado', equipo.uso_recomendado, FileText]] },
    3: { label: 'Monitor / Pantalla', icon: Monitor, specs: [['Tamaño de pantalla', extraSpecs.tamano_pantalla, Monitor], ['Soporte / anclaje', extraSpecs.anclaje, Monitor], ['Estado físico', equipo.estado_fisico, CheckCircle], ['Uso recomendado', equipo.uso_recomendado, FileText]] },
    4: { label: 'Redes y Comunicaciones', icon: Router, specs: [['Tipo de dispositivo', extraSpecs.tipo_redes, Router], ['MAC / Red', equipo.mac_wifi, Wifi], ['Sistema / firmware', equipo.so, Cpu], ['Estado físico', equipo.estado_fisico, CheckCircle]] },
    5: { label: 'Periférico / Accesorio', icon: Camera, specs: [['Tipo de accesorio', extraSpecs.tipo_periferico, Camera], ['Almacenamiento', equipo.disco_capacidad, HardDrive], ['Estado físico', equipo.estado_fisico, CheckCircle], ['Uso recomendado', equipo.uso_recomendado, FileText]] },
    6: { label: 'Servidor / Almacenamiento', icon: Server, specs: [['Procesador', equipo.cpu, Cpu], ['Memoria RAM', equipo.ram_capacidad, Cpu], ['Almacenamiento', equipo.disco_capacidad, HardDrive], ['Sistema operativo', equipo.so, Server]] },
    7: { label: 'Movilidad / Smartphone / Tablet', icon: Smartphone, specs: [['Sistema operativo', equipo.so, Smartphone], ['Memoria RAM', equipo.ram_capacidad, Cpu], ['Almacenamiento', equipo.disco_capacidad, HardDrive], ['IMEI', extraSpecs.imei1 || extraSpecs.imei2, Smartphone]] },
    8: { label: 'No Break / UPS', icon: BatteryCharging, specs: [['Capacidad', extraSpecs.capacidad_watts, BatteryCharging], ['Tipo de UPS', extraSpecs.tipo_ups, BatteryCharging], ['Estado físico', equipo.estado_fisico, CheckCircle], ['Uso recomendado', equipo.uso_recomendado, FileText]] }
  };
  const equipmentProfile = profiles[tipoId] || profiles[1];
  const EquipmentIcon = equipmentProfile.icon;

  return (
    <div className="min-h-screen bg-[#F6F6F4] p-4 sm:p-6 max-w-lg mx-auto space-y-4">
      {/* Botón superior de Cerrar Sesión */}
      {onLogout && (
        <div className="flex justify-between items-center text-xs">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                onClick={onBack}
                className="px-3 py-1.5 bg-white text-black hover:border-black rounded-xl border border-neutral-300 font-bold shadow-xs transition"
              >
                ← {ticketId ? 'Volver al ticket' : 'Volver'}
              </button>
            )}
            <span className="text-neutral-500 font-bold uppercase tracking-wider">Acceso Técnico TI</span>
          </div>
          <button
            onClick={onLogout}
            className="flex items-center space-x-1 text-red-700 hover:bg-red-50 bg-white px-3 py-1.5 rounded-xl border border-red-200 font-bold shadow-xs transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>
        </div>
      )}

      {/* Banner si el Equipo ya fue Dado de Baja */}
      {isBaja && (
        <div className="bg-red-700 text-white rounded-2xl p-4 shadow-lg border-2 border-red-500 space-y-2">
          <div className="flex items-center space-x-2 font-bold text-sm">
            <ShieldAlert className="w-5 h-5 shrink-0 text-amber-300" />
            <span>¡EQUIPO DADO DE BAJA DE INVENTARIO!</span>
          </div>
          <p className="text-xs text-red-100 leading-relaxed">
            Este activo fue desincorporado del servicio operativo mediante Acta Oficial Formato SGI R3PTI1.
          </p>
          <button
            onClick={handleDownloadBajaPDF}
            className="w-full mt-2 py-2 px-3 bg-white text-red-900 font-bold rounded-xl text-xs shadow hover:bg-red-50 flex items-center justify-center space-x-1.5 transition-colors"
          >
            <Download className="w-4 h-4 text-red-700" />
            <span>Descargar Acta Oficial de Baja (R3PTI1 PDF)</span>
          </button>
        </div>
      )}

      {/* Banner de Mantenimiento Programado */}
      {!isBaja && (() => {
        const safeHistorial = Array.isArray(historialMantenimientos) ? historialMantenimientos : [];
        const pendiente = safeHistorial.find(m => m && m.estado === 'programado');
        if (!pendiente) return null;

        const fechaDisplay = pendiente.fecha_programada
          ? String(pendiente.fecha_programada).split('T')[0]
          : 'Próximamente';

        return (
          <div className="bg-[#FEC926] text-black rounded-2xl p-4 shadow-lg border-2 border-black space-y-2">
            <div className="flex items-center space-x-2 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>¡ALERTA DE MANTENIMIENTO PROGRAMADO!</span>
            </div>
            <p className="text-xs text-black/80 leading-relaxed">
              Este equipo tiene una cita agendada para el <strong className="text-black">{fechaDisplay}</strong> a las <strong className="text-black">{pendiente.hora_programada || 'Pendiente'}</strong> ({pendiente.turno || 'Matutino'}).
            </p>
            <button
              onClick={() => {
                setSelectedMaintenance(pendiente);
                setIsReportModalOpen(true);
              }}
              className="itz-btn-dark w-full mt-2 !py-2 !text-xs !text-[#FEC926]"
            >
              <CheckCircle className="w-4 h-4" />
              <span>Completar Mantenimiento Programado Ahora</span>
            </button>
          </div>
        );
      })()}

      {/* Tarjeta Ficha Móvil */}
      <div className="itz-card overflow-hidden">
        {/* Encabezado Principal */}
        <div className={`p-6 text-white text-center relative ${
          isBaja ? 'bg-red-900 border-b-4 border-red-500' : 'bg-black border-b-4 border-[#FEC926]'
        }`}>
          <div className="flex justify-center mb-3">
            <ItzLogo variant="blanco" className="h-6 opacity-90" alt="ITZ Oil & Gas" />
          </div>
          <EquipmentIcon className="w-11 h-11 mx-auto mb-2 text-[#FEC926]" />
          <p className="text-[#FEC926] text-[10px] font-bold uppercase tracking-[0.2em]">{equipmentProfile.label}</p>
          <h1 className="text-2xl font-extrabold font-mono tracking-tight break-all mt-0.5">{equipo.hostname || equipmentProfile.label}</h1>
          <p className="text-neutral-300 text-xs font-semibold uppercase tracking-wider mt-1 break-all">
            Serial: {equipo.serial}
          </p>
          <div className="inline-block mt-3 px-3.5 py-1 bg-white/15 border border-white/15 rounded-full text-xs font-semibold backdrop-blur-sm">
            {equipo.marca} {equipo.modelo} {isBaja && '• [DADO DE BAJA]'}
          </div>
        </div>

        {/* Pestañas Rápidas: Info vs Historial */}
        <div className="flex gap-1.5 p-1.5 m-3 rounded-2xl border border-[#E5E5E2] bg-[#F6F6F4] text-xs font-bold">
          <button
            onClick={() => setActiveTab('info')}
            className={`flex-1 rounded-xl py-2.5 text-center transition-colors ${
              activeTab === 'info' ? 'bg-black text-[#FEC926] shadow-sm' : 'text-neutral-600 hover:text-black'
            }`}
          >
            Ficha del Equipo
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex-1 rounded-xl py-2.5 text-center transition-colors flex items-center justify-center space-x-1 ${
              activeTab === 'history' ? 'bg-black text-[#FEC926] shadow-sm' : 'text-neutral-600 hover:text-black'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Historial ({historialMantenimientos.length})</span>
          </button>
        </div>

        {/* PANEL 1: ACCIONES RÁPIDAS DE MANTENIMIENTO, ASIGNACIÓN Y BAJA */}
        {!isBaja ? (
          <div className="p-4 pt-1 bg-white border-b border-[#E5E5E2] space-y-2">
            {/* Botón de Asignación / Desasignación según el Estado */}
            {!isAssigned ? (
              <button
                onClick={() => setIsAssignmentModalOpen(true)}
                className="itz-btn-outline w-full !py-3 !text-xs"
              >
                <UserPlus className="w-4 h-4" />
                <span>Asignar Equipo (Actualmente en Resguardo)</span>
              </button>
            ) : (
              <button
                onClick={() => setIsUnassignmentModalOpen(true)}
                className="itz-btn-outline w-full !py-3 !text-xs"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>Desasignar / Reasignar Equipo</span>
              </button>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => setIsScheduleModalOpen(true)}
                className="itz-btn-outline flex-1 !py-2.5 !text-xs"
              >
                <Calendar className="w-4 h-4 text-[#8A6500]" />
                <span>Programar</span>
              </button>

              <button
                onClick={() => {
                  setSelectedMaintenance(null);
                  setIsReportModalOpen(true);
                }}
                className="itz-btn-gold flex-1 !py-2.5 !text-xs shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Reporte</span>
              </button>
            </div>

            {onResolveTicket && (
              <button
                onClick={onResolveTicket}
                className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center justify-center space-x-2 transition-all"
              >
                <CheckCircle className="w-4 h-4" />
                <span>Completar ticket {ticketFolio || ''}</span>
              </button>
            )}

            {/* Botón Prominente de Baja de Equipos */}
            <button
              onClick={() => setIsBajaModalOpen(true)}
              className="w-full py-2.5 px-3 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all"
            >
              <ShieldAlert className="w-4 h-4 text-red-700" />
              <span>Dar de Baja Equipo (Acta R3PTI1)</span>
            </button>
          </div>
        ) : (
          <div className="p-4 bg-red-50 border-b text-center space-y-2 text-xs">
            <p className="font-bold text-red-900">Acciones restringidas: Equipo Dado de Baja</p>
            <p className="text-red-700 text-[11px]">Este equipo ya no se encuentra disponible para asignación o mantenimiento.</p>
          </div>
        )}

        {/* PANEL 2: FICHA DEL EQUIPO */}
        {activeTab === 'info' && (
          <div className="p-5 space-y-5">
            {/* Estado de Asignación */}
            <div className={`rounded-xl p-4 border space-y-2 ${
              isBaja
                ? 'bg-red-50 border-red-200'
                : isAssigned
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-[#FFF9E6] border-[#FCE48D]'
            }`}>
              <div className="flex justify-between items-center text-sm font-semibold">
                <div className="flex items-center space-x-2 text-black">
                  <User className="w-4 h-4 text-[#8A6500]" />
                  <span>Estado del Equipo</span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                  isBaja
                    ? 'bg-red-100 text-red-800 border border-red-300'
                    : isAssigned
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-[#FEC926] text-black'
                }`}>
                  {isBaja ? 'DADO DE BAJA' : isAssigned ? 'ASIGNADO' : 'EN RESGUARDO'}
                </span>
              </div>

              <p className="text-base font-bold text-gray-900 pl-6">
                {isBaja
                  ? 'Baja Definitiva del Inventario'
                  : equipo.empleado_nombre || equipo.personal_asignado || 'No asignado (Equipo en Resguardo)'}
              </p>

              <div className="grid grid-cols-2 gap-2 pl-6 pt-2 text-xs text-gray-600 border-t border-amber-100">
                <div className="flex items-center space-x-1">
                  <Building2 className="w-3.5 h-3.5 text-gray-400" />
                  <span>{equipo.empresa || 'N/A'}</span>
                </div>
                <div className="flex items-center space-x-1">
                  <MapPin className="w-3.5 h-3.5 text-gray-400" />
                  <span>{equipo.ciudad} ({equipo.area})</span>
                </div>
              </div>
            </div>

            {/* Especificaciones dinámicas de acuerdo con la categoría */}
            <div>
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Características de {equipmentProfile.label}</h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {equipmentProfile.specs.map(([label, value, Icon]) => (
                  <div key={label} className="bg-gray-50 p-3 rounded-xl border">
                    <div className="flex items-center space-x-1.5 text-gray-500 text-xs mb-1">
                      <Icon className="w-4 h-4 text-amber-800" />
                      <span>{label}</span>
                    </div>
                    <p className="font-semibold text-gray-800 text-xs break-words">{value || 'No registrado'}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Identificación complementaria */}
            <div className="space-y-2 border-t pt-4 text-xs text-gray-700">
              <div className="flex justify-between items-center py-1">
                <span className="text-gray-500">Marca / modelo:</span>
                <span className="font-semibold text-right">{equipo.marca || 'N/A'} {equipo.modelo || ''}</span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-gray-500 flex items-center space-x-1">
                  <Wifi className="w-3.5 h-3.5 text-gray-400" />
                  <span>Serial:</span>
                </span>
                <span className="font-mono font-semibold">{equipo.serial || 'N/A'}</span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-gray-500 flex items-center space-x-1">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Estado Físico:</span>
                </span>
                <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">{equipo.estado_fisico || 'Excelente'}</span>
              </div>
            </div>
          </div>
        )}

        {/* PANEL 3: HISTORIAL DE MANTENIMIENTOS DEL EQUIPO */}
        {activeTab === 'history' && (
          <div className="p-5 space-y-3">
            {historialMantenimientos.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-8">Este equipo aún no tiene registros de mantenimiento.</p>
            ) : (
              historialMantenimientos.map(m => (
                <div key={m.id} className="p-3.5 rounded-xl border bg-gray-50 space-y-2 text-xs">
                  <div className="flex justify-between items-center">
                    <span className={`font-bold uppercase px-2 py-0.5 rounded text-[10px] ${
                      m.tipo_mantenimiento === 'preventivo' ? 'bg-amber-100 text-amber-950' : 'bg-red-100 text-red-800'
                    }`}>
                      {m.tipo_mantenimiento} • {m.estado}
                    </span>
                    <span className="text-gray-500 font-mono text-[11px]">
                      {m.fecha_realizado ? String(m.fecha_realizado).split('T')[0] : (m.fecha_programada ? String(m.fecha_programada).split('T')[0] : 'N/A')}
                    </span>
                  </div>

                  <p className="text-gray-800 font-medium">{m.trabajo_realizado || m.observaciones_equipo || 'Sin descripción'}</p>

                  <div className="flex justify-between items-center pt-2 border-t text-[11px] text-gray-500">
                    <span>Técnico: {m.tecnico_nombre || 'TI'}</span>
                    {m.estado === 'completado' && (
                      <button
                        onClick={() => generarReportePDF(m, equipo)}
                        className="text-amber-800 hover:underline font-semibold flex items-center space-x-1 bg-white px-2 py-1 rounded border shadow-sm"
                      >
                        <Download className="w-3 h-3" />
                        <span>PDF R2PTI1</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <div className="bg-black p-3.5 text-center border-t-2 border-[#FEC926] text-[11px] text-neutral-400 font-mono">
          ITZ Oil &amp; Gas · Acceso Restringido TI
        </div>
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
