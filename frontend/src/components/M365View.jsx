import React, { useState, useEffect, useRef } from 'react';
import { Mail, Plus, Search, RefreshCw, FileText, Download, Edit3, Trash2, User, CheckCircle, X, ShieldAlert, Printer, Building2, Key } from 'lucide-react';
import { generarFormatoM365PDF } from '../utils/pdfGenerator';
import SignatureCanvas from './SignatureCanvas';
import Pagination from './Pagination';
import useModalFocusReturn from '../hooks/useModalFocusReturn';
import Modal, {
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  MODAL_SECTION_TITLE,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

const LICENCIAS_M365 = [
  'Microsoft Business Standard',
  'Microsoft Business Basic',
  'Visio',
  'Planner',
  'Power BI'
];

export default function M365View({ token, currentUser }) {
  const [solicitudes, setSolicitudes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  // Auxiliares para autopoblar
  const [empleadosList, setEmpleadosList] = useState([]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const refreshButtonRef = useRef(null);
  useModalFocusReturn(isModalOpen, refreshButtonRef);
  const [editingSolicitud, setEditingSolicitud] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    codigo_formato: 'R1TI4',
    no_orden: '',
    fecha_solicitud: new Date().toISOString().split('T')[0],
    solicitante_id: null,
    solicitante_nombre: '',
    area_solicitante: '',
    solicitante_email: '',
    nombre_proyecto: 'ITZ OIL & GAS',
    tipo_licencia: 'Microsoft Business Standard',
    empleado_id: null,
    nombre_completo: '',
    puesto: '',
    departamento: 'General',
    correo_sugerido: '',
    jefe_directo: '',
    ciudad: 'San Francisco de Campeche, campeche',
    telefono_empresa: '',
    firma_solicitante: null,
    firma_empleado: null,
    firma_ti: null,
    coordinador_ti: 'Alejandro del Carmen Huchin Aban',
    estado: 'activo'
  });

  const [useDigitalSignatures, setUseDigitalSignatures] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const hasLoaded = useRef(false);

  const fetchSolicitudes = async (query = '') => {
    if (!hasLoaded.current) setLoading(true);
    try {
      let url = `/api/m365?q=${encodeURIComponent(query)}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data) ? data : [];
        setSolicitudes(items);
        setCurrentPage(page => Math.min(page, Math.max(1, Math.ceil(items.length / pageSize))));
        hasLoaded.current = true;
      }
    } catch (err) {
      console.error('Error al obtener solicitudes M365:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmpleados = async () => {
    try {
      const res = await fetch('/api/empleados', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setEmpleadosList(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error al cargar lista de empleados:', err);
    }
  };

  useEffect(() => {
    fetchSolicitudes();
    fetchEmpleados();
  }, [token]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    setCurrentPage(1);
    fetchSolicitudes(val);
  };

  const totalPages = Math.ceil(solicitudes.length / pageSize) || 1;
  const currentSolicitudes = solicitudes.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Autopoblar datos del Solicitante (Jefe de área)
  const handleSelectSolicitante = (empId) => {
    if (!empId) return;
    const emp = empleadosList.find(e => e.id === parseInt(empId, 10));
    if (emp) {
      setFormData(prev => ({
        ...prev,
        solicitante_id: emp.id,
        solicitante_nombre: emp.nombre || '',
        area_solicitante: emp.area || prev.area_solicitante,
        solicitante_email: emp.email || prev.solicitante_email,
        jefe_directo: prev.jefe_directo || emp.nombre || ''
      }));
    }
  };

  // Autopoblar datos del Empleado a quien se le asigna la cuenta M365
  const handleSelectEmpleadoAsignado = (empId) => {
    if (!empId) return;
    const emp = empleadosList.find(e => e.id === parseInt(empId, 10));
    if (emp) {
      setFormData(prev => ({
        ...prev,
        empleado_id: emp.id,
        nombre_completo: emp.nombre || '',
        puesto: emp.puesto || prev.puesto,
        departamento: emp.area || prev.departamento,
        correo_sugerido: emp.email || prev.correo_sugerido
      }));
    }
  };

  const handleOpenAddModal = () => {
    setEditingSolicitud(null);
    setFormData({
      codigo_formato: 'R1TI4',
      no_orden: '',
      fecha_solicitud: new Date().toISOString().split('T')[0],
      solicitante_id: null,
      solicitante_nombre: '',
      area_solicitante: '',
      solicitante_email: '',
      nombre_proyecto: 'ITZ OIL & GAS',
      tipo_licencia: 'Microsoft Business Standard',
      empleado_id: null,
      nombre_completo: '',
      puesto: '',
      departamento: 'General',
      correo_sugerido: '',
      jefe_directo: '',
      ciudad: 'San Francisco de Campeche, campeche',
      telefono_empresa: '',
      firma_solicitante: null,
      firma_empleado: null,
      firma_ti: null,
      coordinador_ti: 'Alejandro del Carmen Huchin Aban',
      estado: 'activo'
    });
    setUseDigitalSignatures(false);
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (solicitud) => {
    setEditingSolicitud(solicitud);
    setFormData({
      codigo_formato: solicitud.codigo_formato || 'R1TI4',
      no_orden: solicitud.no_orden || '',
      fecha_solicitud: solicitud.fecha_solicitud ? new Date(solicitud.fecha_solicitud).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      solicitante_id: solicitud.solicitante_id || null,
      solicitante_nombre: solicitud.solicitante_nombre || '',
      area_solicitante: solicitud.area_solicitante || '',
      solicitante_email: solicitud.solicitante_email || '',
      nombre_proyecto: solicitud.nombre_proyecto || 'ITZ OIL & GAS',
      tipo_licencia: solicitud.tipo_licencia || 'Microsoft Business Standard',
      empleado_id: solicitud.empleado_id || null,
      nombre_completo: solicitud.nombre_completo || '',
      puesto: solicitud.puesto || '',
      departamento: solicitud.departamento || 'General',
      correo_sugerido: solicitud.correo_sugerido || '',
      jefe_directo: solicitud.jefe_directo || '',
      ciudad: solicitud.ciudad || 'San Francisco de Campeche, campeche',
      telefono_empresa: solicitud.telefono_empresa || '',
      firma_solicitante: solicitud.firma_solicitante || null,
      firma_empleado: solicitud.firma_empleado || null,
      firma_ti: solicitud.firma_ti || null,
      coordinador_ti: solicitud.coordinador_ti || 'Alejandro del Carmen Huchin Aban',
      estado: solicitud.estado || 'activo'
    });
    setUseDigitalSignatures(!!(solicitud.firma_solicitante || solicitud.firma_empleado || solicitud.firma_ti));
    setError(null);
    setIsModalOpen(true);
  };

  const handleSaveSolicitud = async (e) => {
    if (e) e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const isEdit = !!editingSolicitud;
      const url = isEdit ? `/api/m365/${editingSolicitud.id}` : '/api/m365';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });

      if (!res.ok) {
        let errorMsg = 'Error al guardar la solicitud de cuenta M365';
        try {
          const errData = await res.json();
          errorMsg = errData.error || errorMsg;
        } catch (e) {
          errorMsg = `Error de servidor (${res.status}: ${res.statusText})`;
        }
        throw new Error(errorMsg);
      }

      const data = await res.json();
      setIsModalOpen(false);
      await fetchSolicitudes(search);
      await fetchEmpleados(); // Recargar personal por si cambió el email de un empleado
      return data;
    } catch (err) {
      console.error('Error al guardar solicitud M365:', err);
      setError(err.message);
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSolicitud = async (id) => {
    if (!window.confirm('¿Está seguro de eliminar esta solicitud de cuenta M365?')) return;
    try {
      const res = await fetch(`/api/m365/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchSolicitudes(search);
      } else {
        const errData = await res.json();
        alert(errData.error || 'Error al eliminar');
      }
    } catch (err) {
      alert('Error de conexión');
    }
  };

  const handleDownloadPDF = (solicitud, firmaEnBlanco = false) => {
    generarFormatoM365PDF(solicitud, { firmaEnBlanco });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Encabezado Principal */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-200">
              <Mail className="w-6 h-6 text-[#c68a1d]" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">Solicitud de Cuentas Microsoft 365</h2>
              <p className="text-xs text-gray-500 font-medium">Formato SGI R1TI4 - Asignación de licencias Business Standard, Basic, Visio, Planner, Power BI</p>
            </div>
          </div>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center justify-center space-x-2 px-5 py-2.5 bg-[#e6b520] hover:bg-[#d0a11b] text-black font-bold text-sm rounded-xl transition shadow-md hover:shadow-lg border border-[#c68a1d]"
        >
          <Plus className="w-4 h-4 text-black stroke-[3]" />
          <span>Nueva Solicitud M365</span>
        </button>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder="Buscar por solicitante, empleado, licencia, correo, folio..."
            className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-amber-600 focus:bg-white transition"
          />
        </div>

        <button
          ref={refreshButtonRef}
          onClick={() => fetchSolicitudes(search)}
          className="p-2 text-gray-500 hover:bg-gray-100 rounded-xl transition"
          title="Actualizar lista"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Tabla de Registros */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-400">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-amber-800" />
            <p className="text-xs font-medium">Cargando solicitudes M365...</p>
          </div>
        ) : solicitudes.length === 0 ? (
          <div className="p-12 text-center text-gray-400">
            <Mail className="w-12 h-12 mx-auto mb-3 text-gray-300" />
            <p className="text-sm font-semibold text-gray-600">No se encontraron solicitudes de cuenta Microsoft</p>
            <p className="text-xs text-gray-400 mt-1">Haga clic en "Nueva Solicitud M365" para registrar el primer formato R1TI4.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Folio / Fecha</th>
                  <th className="py-3 px-4">Jefe Solicitante</th>
                  <th className="py-3 px-4">Empleado Asignado</th>
                  <th className="py-3 px-4">Licencia M365</th>
                  <th className="py-3 px-4">Correo Sugerido / Asignado</th>
                  <th className="py-3 px-4 text-right">Acciones (PDF Horizontal R1TI4)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {currentSolicitudes.map((item) => {
                  const fechaStr = item.fecha_solicitud ? new Date(item.fecha_solicitud).toLocaleDateString('es-MX') : 'N/A';
                  return (
                    <tr key={item.id} className="hover:bg-amber-50/30 transition">
                      <td className="py-3.5 px-4 font-mono font-bold text-amber-950">
                        <div>{item.no_orden || `M365-${item.id}`}</div>
                        <div className="text-[10px] font-normal text-gray-500">{fechaStr}</div>
                      </td>

                      <td className="py-3.5 px-4 font-medium text-gray-800">
                        <div className="font-bold text-gray-900">{item.solicitante_nombre || 'N/A'}</div>
                        <div className="text-[10px] text-gray-500">{item.area_solicitante || 'General'}</div>
                      </td>

                      <td className="py-3.5 px-4 font-medium text-gray-800">
                        <div className="flex items-center space-x-1.5">
                          <User className="w-3.5 h-3.5 text-amber-800" />
                          <span className="font-bold text-gray-900">{item.nombre_completo || 'N/A'}</span>
                        </div>
                        <div className="text-[10px] text-gray-500">{item.puesto || 'N/A'} • {item.departamento || 'General'}</div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-200">
                          <Key className="w-3 h-3 mr-1 text-amber-800" />
                          {item.tipo_licencia || 'Microsoft Business Standard'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-gray-700">
                        {item.correo_sugerido ? (
                          <span className="text-amber-800 font-semibold">{item.correo_sugerido}</span>
                        ) : (
                          <span className="text-gray-400 italic">Pendiente por TI</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          {/* Botón Imprimir Firma en Blanco */}
                          <button
                            onClick={() => handleDownloadPDF(item, true)}
                            className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg transition"
                            title="Imprimir PDF Horizontal con Firma en Blanco"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {/* Botón Descargar PDF Digital */}
                          <button
                            onClick={() => handleDownloadPDF(item, false)}
                            className="flex items-center space-x-1 px-2.5 py-1 bg-[#1c1917] hover:bg-[#1c1917] text-white rounded-lg transition font-semibold text-[11px] shadow-sm"
                            title="Descargar PDF Formato Horizontal R1TI4"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF R1TI4</span>
                          </button>

                          {/* Editar */}
                          <button
                            onClick={() => handleOpenEditModal(item)}
                            className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg transition"
                            title="Editar solicitud"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {/* Eliminar */}
                          <button
                            onClick={() => handleDeleteSolicitud(item.id)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition"
                            title="Eliminar solicitud"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={solicitudes.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

      {/* MODAL DE CREACIÓN / EDICIÓN */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          titleId="m365-modal-title"
          className={`${MODAL_PANEL} max-w-4xl`}
        >
          <ModalHeader
            title={editingSolicitud ? 'Editar solicitud de cuenta M365' : 'Nueva solicitud de cuenta M365'}
            titleId="m365-modal-title"
            subtitle="Formato SGI R1TI4"
            icon={Mail}
            onClose={() => setIsModalOpen(false)}
          />

          <form onSubmit={handleSaveSolicitud} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
              {error && (
                <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* SECCIÓN 1: DATOS DEL SOLICITANTE (JEFE DE ÁREA) */}
              <div className="space-y-4">
                <h4 className={`${MODAL_SECTION_TITLE} flex items-center gap-2 border-b border-stone-200 pb-2 dark:border-neutral-800`}>
                  <Building2 className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                  <span>Jefe o coordinador de área solicitante</span>
                </h4>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <label className={MODAL_LABEL}>Seleccionar jefe de área</label>
                    <select
                      onChange={(e) => handleSelectSolicitante(e.target.value)}
                      className={MODAL_FIELD}
                    >
                      <option value="">-- Seleccionar empleado registrado --</option>
                      {empleadosList.map(e => (
                        <option key={e.id} value={e.id}>{e.nombre} ({e.area || 'General'})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Nombre del solicitante *</label>
                    <input
                      type="text"
                      value={formData.solicitante_nombre}
                      onChange={(e) => setFormData({ ...formData, solicitante_nombre: e.target.value })}
                      placeholder="Nombre del jefe de área"
                      className={MODAL_FIELD}
                      required
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Área solicitante</label>
                    <input
                      type="text"
                      value={formData.area_solicitante}
                      onChange={(e) => setFormData({ ...formData, area_solicitante: e.target.value })}
                      placeholder="Área del jefe"
                      className={MODAL_FIELD}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <label className={MODAL_LABEL}>Correo del solicitante</label>
                    <input
                      type="email"
                      value={formData.solicitante_email}
                      onChange={(e) => setFormData({ ...formData, solicitante_email: e.target.value })}
                      placeholder="email.jefe@itzoilandgas.com"
                      className={MODAL_FIELD}
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>N.° de orden (folio)</label>
                    <input
                      type="text"
                      value={formData.no_orden}
                      onChange={(e) => setFormData({ ...formData, no_orden: e.target.value })}
                      placeholder="Ej. M365-0001 (autogenerado si vacío)"
                      className={`${MODAL_FIELD} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Fecha de solicitud</label>
                    <input
                      type="date"
                      value={formData.fecha_solicitud}
                      onChange={(e) => setFormData({ ...formData, fecha_solicitud: e.target.value })}
                      className={MODAL_FIELD}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className={MODAL_LABEL}>Nombre del proyecto / empresa</label>
                  <input
                    type="text"
                    value={formData.nombre_proyecto}
                    onChange={(e) => setFormData({ ...formData, nombre_proyecto: e.target.value })}
                    placeholder="Ej. ITZ OIL & GAS"
                    className={MODAL_FIELD}
                  />
                </div>
              </div>

              {/* SECCIÓN 2: REQUERIMIENTO DE CUENTA MICROSOFT (DATOS DEL EMPLEADO DESTINO) */}
              <div className="space-y-4 border-t border-stone-200 pt-5 dark:border-neutral-800">
                <h4 className={MODAL_SECTION_TITLE}>Requerimiento de cuenta Microsoft</h4>

                <div className="space-y-4">
                  <div>
                    <label className={MODAL_LABEL}>Cargar datos desde empleado registrado</label>
                    <select
                      onChange={(e) => handleSelectEmpleadoAsignado(e.target.value)}
                      className={MODAL_FIELD}
                    >
                      <option value="">-- Seleccionar empleado registrado --</option>
                      {empleadosList.map(e => (
                        <option key={e.id} value={e.id}>{e.nombre} ({e.puesto || 'Sin puesto'} - {e.area || 'General'})</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className={MODAL_LABEL}>Tipo de licencia Microsoft 365 *</label>
                      <select
                        value={formData.tipo_licencia}
                        onChange={(e) => setFormData({ ...formData, tipo_licencia: e.target.value })}
                        className={`${MODAL_FIELD} font-medium`}
                      >
                        {LICENCIAS_M365.map(lic => (
                          <option key={lic} value={lic}>{lic}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={MODAL_LABEL}>Nombre completo del empleado *</label>
                      <input
                        type="text"
                        value={formData.nombre_completo}
                        onChange={(e) => setFormData({ ...formData, nombre_completo: e.target.value })}
                        placeholder="Nombre completo del empleado"
                        className={MODAL_FIELD}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className={MODAL_LABEL}>Puesto del empleado</label>
                      <input
                        type="text"
                        value={formData.puesto}
                        onChange={(e) => setFormData({ ...formData, puesto: e.target.value })}
                        placeholder="Puesto del empleado"
                        className={MODAL_FIELD}
                      />
                    </div>

                    <div>
                      <label className={MODAL_LABEL}>Departamento</label>
                      <input
                        type="text"
                        value={formData.departamento}
                        onChange={(e) => setFormData({ ...formData, departamento: e.target.value })}
                        placeholder="Departamento al que pertenece"
                        className={MODAL_FIELD}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className={MODAL_LABEL}>Correo sugerido / asignado *</label>
                      <input
                        type="email"
                        value={formData.correo_sugerido}
                        onChange={(e) => setFormData({ ...formData, correo_sugerido: e.target.value })}
                        placeholder="ejemplo@itzoilandgas.com"
                        className={`${MODAL_FIELD} font-mono`}
                      />
                      <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                        Al guardar, este correo se actualizará automáticamente en el expediente de Personal.
                      </p>
                    </div>

                    <div>
                      <label className={MODAL_LABEL}>Jefe directo</label>
                      <input
                        type="text"
                        value={formData.jefe_directo}
                        onChange={(e) => setFormData({ ...formData, jefe_directo: e.target.value })}
                        placeholder="Nombre del jefe directo o coordinador"
                        className={MODAL_FIELD}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <label className={MODAL_LABEL}>Ciudad</label>
                      <input
                        type="text"
                        value={formData.ciudad}
                        onChange={(e) => setFormData({ ...formData, ciudad: e.target.value })}
                        className={MODAL_FIELD}
                      />
                    </div>

                    <div>
                      <label className={MODAL_LABEL}>Teléfono de la empresa</label>
                      <input
                        type="text"
                        value={formData.telefono_empresa}
                        onChange={(e) => setFormData({ ...formData, telefono_empresa: e.target.value })}
                        placeholder="Ej. 981 123 4567"
                        className={MODAL_FIELD}
                      />
                    </div>

                    <div>
                      <label className={MODAL_LABEL}>Coordinador TI</label>
                      <input
                        type="text"
                        value={formData.coordinador_ti}
                        onChange={(e) => setFormData({ ...formData, coordinador_ti: e.target.value })}
                        className={MODAL_FIELD}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECCIÓN 3: FIRMAS DIGITALES */}
              <div className="space-y-4 border-t border-stone-200 pt-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className={MODAL_SECTION_TITLE}>Firmas de conformidad</h4>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={useDigitalSignatures}
                    onClick={() => setUseDigitalSignatures((prev) => !prev)}
                    className="inline-flex cursor-pointer items-center gap-2.5 text-left"
                  >
                    <span className="text-xs font-medium text-stone-700 dark:text-neutral-300">
                      Capturar firmas digitales ahora
                    </span>
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        useDigitalSignatures ? 'bg-[#FEC926]' : 'bg-stone-300 dark:bg-neutral-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          useDigitalSignatures ? 'translate-x-[18px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {useDigitalSignatures && (
                  <div className="grid grid-cols-1 gap-4 border-t border-stone-200 pt-4 md:grid-cols-3 dark:border-neutral-800">
                    <div>
                      <label className={`${MODAL_LABEL} text-center`}>Firma coordinador solicitante</label>
                      <SignatureCanvas
                        value={formData.firma_solicitante}
                        onChange={(sig) => setFormData(prev => ({ ...prev, firma_solicitante: sig }))}
                      />
                      <p className="mt-1 text-center text-[11px] text-stone-500 dark:text-neutral-400">
                        {formData.solicitante_nombre || 'Jefe de Área'}
                      </p>
                    </div>

                    <div>
                      <label className={`${MODAL_LABEL} text-center`}>Firma empleado solicitante</label>
                      <SignatureCanvas
                        value={formData.firma_empleado}
                        onChange={(sig) => setFormData(prev => ({ ...prev, firma_empleado: sig }))}
                      />
                      <p className="mt-1 text-center text-[11px] text-stone-500 dark:text-neutral-400">
                        {formData.nombre_completo || 'Empleado Solicitante'}
                      </p>
                    </div>

                    <div>
                      <label className={`${MODAL_LABEL} text-center`}>Firma coordinador TI</label>
                      <SignatureCanvas
                        value={formData.firma_ti}
                        onChange={(sig) => setFormData(prev => ({ ...prev, firma_ti: sig }))}
                      />
                      <p className="mt-1 text-center text-[11px] text-stone-500 dark:text-neutral-400">
                        {formData.coordinador_ti}
                      </p>
                    </div>
                  </div>
                )}
              </div>

            </div>

            <ModalFooter>
              <button type="button" onClick={() => setIsModalOpen(false)} className={MODAL_BTN_SECONDARY}>
                Cancelar
              </button>
              <button type="submit" disabled={submitting} className={MODAL_BTN_PRIMARY}>
                {submitting ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Guardando…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Guardar solicitud M365</span>
                  </>
                )}
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}
    </div>
  );
}
