import React, { useState, useEffect, useRef } from 'react';
import { ExternalLink, Plus, Search, RefreshCw, FileText, Download, Edit3, Trash2, Calendar, User, MapPin, CheckCircle, X, ShieldAlert, PlusCircle, Printer } from 'lucide-react';
import { generarFormatoSalidaPDF } from '../utils/pdfGenerator';
import SignatureCanvas from './SignatureCanvas';
import Pagination from './Pagination';
import useModalFocusReturn from '../hooks/useModalFocusReturn';
import Modal, {
  MODAL_BTN_DARK,
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  MODAL_SECTION_TITLE,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

export default function SalidasView({ token, currentUser }) {
  const [salidas, setSalidas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterEstado, setFilterEstado] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  // Auxiliares para autopoblar
  const [empleadosList, setEmpleadosList] = useState([]);
  const [equiposList, setEquiposList] = useState([]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const refreshButtonRef = useRef(null);
  useModalFocusReturn(isModalOpen, refreshButtonRef);
  const [editingSalida, setEditingSalida] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    requisicion: '',
    lugar_emision: 'san Francisco de Campeche, Campeche',
    fecha_solicitud: new Date().toISOString().split('T')[0],
    tipo_solicitud: 'temporal',
    solicitante_nombre: '',
    solicitante_email: '',
    solicitante_puesto: '',
    departamento: 'General',
    jefe_inmediato: '',
    fecha_inicio: new Date().toISOString().split('T')[0],
    fecha_termino: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    direccion_resguardo: '',
    observaciones: '',
    equipos_json: [
      { cantidad: 1, tipo_equipo: 'Laptop', modelo_serial: '', marca: '' }
    ],
    equipo_id: null,
    empleado_id: null,
    firma_empleado: null,
    firma_jefe: null,
    firma_ti: null,
    estado: 'activo'
  });

  const [useDigitalSignatures, setUseDigitalSignatures] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const hasLoaded = useRef(false);

  const fetchSalidas = async (query = '', estado = '') => {
    if (!hasLoaded.current) setLoading(true);
    try {
      let url = `/api/salidas?q=${encodeURIComponent(query)}`;
      if (estado) url += `&estado=${encodeURIComponent(estado)}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data) ? data : [];
        setSalidas(items);
        setCurrentPage(page => Math.min(page, Math.max(1, Math.ceil(items.length / pageSize))));
        hasLoaded.current = true;
      }
    } catch (err) {
      console.error('Error al obtener pases de salida:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAuxiliaries = async () => {
    try {
      const [empRes, eqRes] = await Promise.all([
        fetch('/api/empleados', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/equipos', { headers: { Authorization: `Bearer ${token}` } })
      ]);

      if (empRes.ok) {
        const dataEmp = await empRes.json();
        setEmpleadosList(Array.isArray(dataEmp) ? dataEmp : []);
      }
      if (eqRes.ok) {
        const dataEq = await eqRes.json();
        setEquiposList(Array.isArray(dataEq) ? dataEq : []);
      }
    } catch (err) {
      console.error('Error al cargar datos auxiliares:', err);
    }
  };

  useEffect(() => {
    fetchSalidas();
    fetchAuxiliaries();
  }, [token]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    setCurrentPage(1);
    fetchSalidas(val, filterEstado);
  };

  const handleFilterEstadoChange = (e) => {
    const val = e.target.value;
    setFilterEstado(val);
    setCurrentPage(1);
    fetchSalidas(search, val);
  };

  const totalPages = Math.ceil(salidas.length / pageSize) || 1;
  const currentSalidas = salidas.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Autopoblar desde Empleado Seleccionado
  const handleSelectEmpleado = (empId) => {
    if (!empId) return;
    const emp = empleadosList.find(e => e.id === parseInt(empId, 10));
    if (emp) {
      setFormData(prev => ({
        ...prev,
        empleado_id: emp.id,
        solicitante_nombre: emp.nombre || '',
        solicitante_email: emp.email || '',
        departamento: emp.area || prev.departamento,
        solicitante_puesto: emp.puesto || prev.solicitante_puesto
      }));
    }
  };

  // Autopoblar desde Equipo Seleccionado
  const handleSelectEquipo = (eqId) => {
    if (!eqId) return;
    const eq = equiposList.find(e => e.id === parseInt(eqId, 10));
    if (eq) {
      const mainItem = {
        cantidad: 1,
        tipo_equipo: 'Laptop',
        modelo_serial: `${eq.modelo || ''} / ${eq.serial || ''}`.trim(),
        marca: eq.marca || ''
      };

      setFormData(prev => {
        // Mantener otros ítems accesorios si ya fueron agregados
        const otherItems = (prev.equipos_json || []).slice(1);
        return {
          ...prev,
          equipo_id: eq.id,
          solicitante_nombre: prev.solicitante_nombre || eq.personal_asignado || '',
          departamento: eq.area || prev.departamento,
          equipos_json: [mainItem, ...otherItems]
        };
      });
    }
  };

  // Manejar cambio de tipo de solicitud (Temporal / Permanente)
  const handleTipoSolicitudChange = (tipo) => {
    const fechaIniObj = formData.fecha_inicio ? new Date(formData.fecha_inicio) : new Date();
    let fechaTerminoStr = formData.fecha_termino;

    if (tipo === 'permanente') {
      // Para pase permanente es un periodo de renovación de 6 meses por defecto
      const seisMesesDespues = new Date(fechaIniObj);
      seisMesesDespues.setMonth(seisMesesDespues.getMonth() + 6);
      fechaTerminoStr = seisMesesDespues.toISOString().split('T')[0];
    } else {
      const unMesDespues = new Date(fechaIniObj);
      unMesDespues.setMonth(unMesDespues.getMonth() + 1);
      fechaTerminoStr = unMesDespues.toISOString().split('T')[0];
    }

    setFormData(prev => ({
      ...prev,
      tipo_solicitud: tipo,
      fecha_termino: fechaTerminoStr
    }));
  };

  // Manejar cambio en la lista de equipos / accesorios
  const handleItemChange = (index, field, value) => {
    const updated = [...formData.equipos_json];
    updated[index] = { ...updated[index], [field]: value };
    setFormData(prev => ({ ...prev, equipos_json: updated }));
  };

  const handleAddItem = () => {
    setFormData(prev => ({
      ...prev,
      equipos_json: [
        ...prev.equipos_json,
        { cantidad: 1, tipo_equipo: 'Mouse Bluetooth / Accesorio', modelo_serial: '', marca: '' }
      ]
    }));
  };

  const handleRemoveItem = (index) => {
    if (formData.equipos_json.length <= 1) return;
    const updated = formData.equipos_json.filter((_, i) => i !== index);
    setFormData(prev => ({ ...prev, equipos_json: updated }));
  };

  const handleOpenAddModal = () => {
    setEditingSalida(null);
    setFormData({
      requisicion: '',
      lugar_emision: 'san Francisco de Campeche, Campeche',
      fecha_solicitud: new Date().toISOString().split('T')[0],
      tipo_solicitud: 'temporal',
      solicitante_nombre: '',
      solicitante_email: '',
      solicitante_puesto: '',
      departamento: 'General',
      jefe_inmediato: '',
      fecha_inicio: new Date().toISOString().split('T')[0],
      fecha_termino: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      direccion_resguardo: '',
      observaciones: '',
      equipos_json: [
        { cantidad: 1, tipo_equipo: 'Laptop', modelo_serial: '', marca: '' }
      ],
      equipo_id: null,
      empleado_id: null,
      firma_empleado: null,
      firma_jefe: null,
      firma_ti: null,
      estado: 'activo'
    });
    setUseDigitalSignatures(false);
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (salida) => {
    setEditingSalida(salida);
    const parsedEquipos = Array.isArray(salida.equipos_json) 
      ? salida.equipos_json 
      : typeof salida.equipos_json === 'string' 
        ? JSON.parse(salida.equipos_json || '[]') 
        : [{ cantidad: 1, tipo_equipo: 'Laptop', modelo_serial: '', marca: '' }];

    setFormData({
      requisicion: salida.requisicion || '',
      lugar_emision: salida.lugar_emision || 'san Francisco de Campeche, Campeche',
      fecha_solicitud: salida.fecha_solicitud ? new Date(salida.fecha_solicitud).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      tipo_solicitud: salida.tipo_solicitud || 'temporal',
      solicitante_nombre: salida.solicitante_nombre || '',
      solicitante_email: salida.solicitante_email || '',
      solicitante_puesto: salida.solicitante_puesto || '',
      departamento: salida.departamento || 'General',
      jefe_inmediato: salida.jefe_inmediato || '',
      fecha_inicio: salida.fecha_inicio ? new Date(salida.fecha_inicio).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      fecha_termino: salida.fecha_termino ? new Date(salida.fecha_termino).toISOString().split('T')[0] : '',
      direccion_resguardo: salida.direccion_resguardo || '',
      observaciones: salida.observaciones || '',
      equipos_json: parsedEquipos.length > 0 ? parsedEquipos : [{ cantidad: 1, tipo_equipo: 'Laptop', modelo_serial: '', marca: '' }],
      equipo_id: salida.equipo_id || null,
      empleado_id: salida.empleado_id || null,
      firma_empleado: salida.firma_empleado || null,
      firma_jefe: salida.firma_jefe || null,
      firma_ti: salida.firma_ti || null,
      estado: salida.estado || 'activo'
    });
    setUseDigitalSignatures(!!(salida.firma_empleado || salida.firma_jefe || salida.firma_ti));
    setError(null);
    setIsModalOpen(true);
  };

  const handleSaveSalida = async (e) => {
    if (e) e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const isEdit = !!editingSalida;
      const url = isEdit ? `/api/salidas/${editingSalida.id}` : '/api/salidas';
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
        const errData = await res.json();
        throw new Error(errData.error || 'Error al guardar la solicitud de salida');
      }

      const data = await res.json();
      setIsModalOpen(false);
      await fetchSalidas(search, filterEstado);
      return data;
    } catch (err) {
      console.error('Error al guardar solicitud de salida:', err);
      setError(err.message);
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSalida = async (id) => {
    if (!window.confirm('¿Está seguro de eliminar esta solicitud de salida?')) return;
    try {
      const res = await fetch(`/api/salidas/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchSalidas(search, filterEstado);
      } else {
        const errData = await res.json();
        alert(errData.error || 'Error al eliminar');
      }
    } catch (err) {
      alert('Error de conexión');
    }
  };

  const handleDownloadPDF = (salida, firmaEnBlanco = false) => {
    const parsedEquipos = Array.isArray(salida.equipos_json)
      ? salida.equipos_json
      : typeof salida.equipos_json === 'string'
        ? JSON.parse(salida.equipos_json || '[]')
        : [];

    generarFormatoSalidaPDF({
      ...salida,
      equipos_json: parsedEquipos
    }, { firmaEnBlanco });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Título y Acciones de Encabezado */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-200">
              <ExternalLink className="w-6 h-6 text-[#c68a1d]" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">Salidas de Equipos Informáticos</h2>
              <p className="text-xs text-gray-500 font-medium">Formato SGI R1PTI3 - Pases de salida para trabajo remoto, home office o traslados foráneos</p>
            </div>
          </div>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center justify-center space-x-2 px-5 py-2.5 bg-[#e6b520] hover:bg-[#d0a11b] text-black font-bold text-sm rounded-xl transition shadow-md hover:shadow-lg border border-[#c68a1d]"
        >
          <Plus className="w-4 h-4 text-black stroke-[3]" />
          <span>Nueva Solicitud de Salida</span>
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
            placeholder="Buscar por solicitante, serie, modelo, dept..."
            className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-[#e6b520] focus:border-black focus:bg-white transition"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-between sm:justify-end">
          <select
            value={filterEstado}
            onChange={handleFilterEstadoChange}
            className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-700 focus:ring-2 focus:ring-amber-500"
          >
            <option value="">Todos los Estados</option>
            <option value="activo">Activos</option>
            <option value="vencido">Vencidos</option>
            <option value="finalizado">Finalizados</option>
          </select>

          <button
            ref={refreshButtonRef}
            onClick={() => fetchSalidas(search, filterEstado)}
            className="p-2 text-gray-500 hover:bg-gray-100 rounded-xl transition"
            title="Actualizar tabla"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tabla de Pases de Salida */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-400">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-2 text-amber-500" />
            <p className="text-xs font-medium">Cargando pases de salida...</p>
          </div>
        ) : salidas.length === 0 ? (
          <div className="p-12 text-center text-gray-400">
            <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
            <p className="text-sm font-semibold text-gray-600">No se encontraron solicitudes de salida</p>
            <p className="text-xs text-gray-400 mt-1">Haga clic en "Nueva Solicitud de Salida" para registrar el primer pase.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Solicitante / Depto.</th>
                  <th className="py-3 px-4">Tipo & Vigencia</th>
                  <th className="py-3 px-4">Equipos / Serie</th>
                  <th className="py-3 px-4">Lugar Resguardo</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones (PDF SGI R1PTI3)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {currentSalidas.map((item) => {
                  const equiposArr = Array.isArray(item.equipos_json) 
                    ? item.equipos_json 
                    : typeof item.equipos_json === 'string'
                      ? JSON.parse(item.equipos_json || '[]')
                      : [];

                  const esPermanente = item.tipo_solicitud === 'permanente';
                  const fechaIni = item.fecha_inicio ? new Date(item.fecha_inicio).toLocaleDateString('es-MX') : 'N/A';
                  const fechaFin = item.fecha_termino ? new Date(item.fecha_termino).toLocaleDateString('es-MX') : 'Indefinido';

                  return (
                    <tr key={item.id} className="hover:bg-amber-50/30 transition">
                      <td className="py-3.5 px-4 font-semibold text-gray-900">
                        <div className="flex items-center space-x-2">
                          <User className="w-4 h-4 text-amber-600" />
                          <div>
                            <p className="font-bold text-gray-900">{item.solicitante_nombre || 'N/A'}</p>
                            <p className="text-[10px] text-gray-500 font-normal">{item.departamento || 'General'} • {item.solicitante_puesto || 'Solicitante'}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          esPermanente ? 'bg-stone-200 text-stone-800' : 'bg-amber-100 text-amber-950'
                        }`}>
                          {item.tipo_solicitud || 'Temporal'}
                        </span>
                        <div className="text-[10px] text-gray-500 font-mono mt-1">
                          <span className="font-medium text-gray-700">{fechaIni}</span> al <span className="font-medium text-gray-700">{fechaFin}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {equiposArr.length > 0 ? (
                          <div className="space-y-1">
                            {equiposArr.map((eq, idx) => (
                              <div key={idx} className="text-[11px] font-mono text-gray-800">
                                • <span className="font-bold">{eq.tipo_equipo}:</span> {eq.modelo_serial} ({eq.marca})
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-400 italic">Laptop / Equipo estándar</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-gray-600 font-normal max-w-xs truncate" title={item.direccion_resguardo}>
                        <div className="flex items-center space-x-1">
                          <MapPin className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                          <span className="truncate">{item.direccion_resguardo || 'No especificada'}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          item.estado === 'activo' ? 'bg-amber-100 text-amber-950' :
                          item.estado === 'vencido' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-700'
                        }`}>
                          {item.estado ? item.estado.toUpperCase() : 'ACTIVO'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          {/* Botón Imprimir Firma en Blanco */}
                          <button
                            onClick={() => handleDownloadPDF(item, true)}
                            className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg transition"
                            title="Imprimir PDF con Firma en Blanco (Física)"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {/* Botón Descargar PDF Digital */}
                          <button
                            onClick={() => handleDownloadPDF(item, false)}
                            className="flex items-center space-x-1 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition font-semibold text-[11px] shadow-sm"
                            title="Descargar PDF Formato SGI R1PTI3"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF R1PTI3</span>
                          </button>

                          {/* Editar */}
                          <button
                            onClick={() => handleOpenEditModal(item)}
                            className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg transition"
                            title="Editar pase"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {/* Eliminar */}
                          <button
                            onClick={() => handleDeleteSalida(item.id)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition"
                            title="Eliminar pase"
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
              totalItems={salidas.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

      {/* MODAL CREAR / EDITAR PASE DE SALIDA */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          titleId="salida-modal-title"
          className={`${MODAL_PANEL} max-w-4xl`}
        >
          <ModalHeader
            title={editingSalida ? 'Editar solicitud de salida' : 'Nueva solicitud de salida de equipo'}
            titleId="salida-modal-title"
            subtitle="Formato SGI R1PTI3"
            icon={FileText}
            onClose={() => setIsModalOpen(false)}
          />

          <form onSubmit={handleSaveSalida} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
              {error && (
                <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* SECCIÓN 0: AUTOPOBLAR DESDE CATÁLOGO DE EMPLEADOS O EQUIPOS */}
              <div className="space-y-3 border-b border-stone-200 pb-5 dark:border-neutral-800">
                <p className={`${MODAL_SECTION_TITLE} flex items-center gap-2`}>
                  <RefreshCw className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                  <span>Autopoblar desde inventario o personal registrado</span>
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className={MODAL_LABEL}>Personal registrado</label>
                    <select
                      onChange={(e) => handleSelectEmpleado(e.target.value)}
                      className={MODAL_FIELD}
                    >
                      <option value="">-- Seleccionar empleado --</option>
                      {empleadosList.map(e => (
                        <option key={e.id} value={e.id}>{e.nombre} ({e.area || 'General'})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Equipo de inventario</label>
                    <select
                      onChange={(e) => handleSelectEquipo(e.target.value)}
                      className={MODAL_FIELD}
                    >
                      <option value="">-- Seleccionar equipo (hostname / serial) --</option>
                      {equiposList.map(eq => (
                        <option key={eq.id} value={eq.id}>[{eq.serial}] {eq.hostname || eq.modelo} ({eq.personal_asignado || 'Resguardo'})</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* SECCIÓN 1: METADATOS Y TIPO DE SOLICITUD */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className={MODAL_LABEL}>No. requisición (opcional)</label>
                  <input
                    type="text"
                    value={formData.requisicion}
                    onChange={(e) => setFormData({ ...formData, requisicion: e.target.value })}
                    placeholder="Ej. REQ-2026-042"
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

                <div>
                  <label className={MODAL_LABEL}>Tipo de solicitud de salida</label>
                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-800 dark:text-neutral-200">
                      <input
                        type="radio"
                        name="tipo_solicitud"
                        checked={formData.tipo_solicitud === 'temporal'}
                        onChange={() => handleTipoSolicitudChange('temporal')}
                        className="accent-[#FEC926]"
                      />
                      <span>Temporal</span>
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-800 dark:text-neutral-200">
                      <input
                        type="radio"
                        name="tipo_solicitud"
                        checked={formData.tipo_solicitud === 'permanente'}
                        onChange={() => handleTipoSolicitudChange('permanente')}
                        className="accent-[#FEC926]"
                      />
                      <span>Permanente (6 meses)</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* SECCIÓN 2: DATOS DEL SOLICITANTE */}
              <div className="space-y-4 border-t border-stone-200 pt-5 dark:border-neutral-800">
                <h4 className={MODAL_SECTION_TITLE}>Información del solicitante</h4>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className={MODAL_LABEL}>Nombre del solicitante *</label>
                    <input
                      type="text"
                      value={formData.solicitante_nombre}
                      onChange={(e) => setFormData({ ...formData, solicitante_nombre: e.target.value })}
                      placeholder="Nombre completo del empleado"
                      className={MODAL_FIELD}
                      required
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Correo electrónico</label>
                    <input
                      type="email"
                      value={formData.solicitante_email}
                      onChange={(e) => setFormData({ ...formData, solicitante_email: e.target.value })}
                      placeholder="ejemplo@itzoilandgas.com"
                      className={MODAL_FIELD}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className={MODAL_LABEL}>Jefe inmediato</label>
                    <input
                      type="text"
                      value={formData.jefe_inmediato}
                      onChange={(e) => setFormData({ ...formData, jefe_inmediato: e.target.value })}
                      placeholder="Nombre del jefe directo"
                      className={MODAL_FIELD}
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Departamento</label>
                    <input
                      type="text"
                      value={formData.departamento}
                      onChange={(e) => setFormData({ ...formData, departamento: e.target.value })}
                      placeholder="Área o departamento"
                      className={MODAL_FIELD}
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Puesto del solicitante</label>
                    <input
                      type="text"
                      value={formData.solicitante_puesto}
                      onChange={(e) => setFormData({ ...formData, solicitante_puesto: e.target.value })}
                      placeholder="Puesto u operación"
                      className={MODAL_FIELD}
                    />
                  </div>
                </div>
              </div>

              {/* SECCIÓN 3: PERIODO DE SALIDA */}
              <div className="space-y-4 border-t border-stone-200 pt-5 dark:border-neutral-800">
                <h4 className={MODAL_SECTION_TITLE}>Periodo de salida del equipo</h4>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className={MODAL_LABEL}>Fecha de inicio del periodo</label>
                    <input
                      type="date"
                      value={formData.fecha_inicio}
                      onChange={(e) => setFormData({ ...formData, fecha_inicio: e.target.value })}
                      className={MODAL_FIELD}
                      required
                    />
                  </div>

                  <div>
                    <label className={MODAL_LABEL}>Fecha de término del periodo</label>
                    <input
                      type="date"
                      value={formData.fecha_termino}
                      onChange={(e) => setFormData({ ...formData, fecha_termino: e.target.value })}
                      className={MODAL_FIELD}
                    />
                    <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                      Para pase permanente se asigna por defecto renovación a 6 meses.
                    </p>
                  </div>
                </div>
              </div>

              {/* SECCIÓN 4: TABLA DINÁMICA DE EQUIPOS Y GADGETS */}
              <div className="space-y-3 border-t border-stone-200 pt-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className={MODAL_SECTION_TITLE}>Equipos y accesorios que solicitan salida</h4>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                  >
                    <PlusCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Agregar accesorio</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {formData.equipos_json.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-end gap-2.5 rounded-md border border-stone-200 bg-[#FAFAF8] p-3 dark:border-neutral-800 dark:bg-[#111113]"
                    >
                      <div className="col-span-3 sm:col-span-1">
                        <label className={MODAL_LABEL}>Cant.</label>
                        <input
                          type="number"
                          min="1"
                          value={item.cantidad}
                          onChange={(e) => handleItemChange(idx, 'cantidad', parseInt(e.target.value, 10) || 1)}
                          className={`${MODAL_FIELD} px-2 text-center font-mono font-semibold`}
                        />
                      </div>

                      <div className="col-span-9 sm:col-span-3">
                        <label className={MODAL_LABEL}>Tipo de equipo / accesorio</label>
                        <input
                          type="text"
                          value={item.tipo_equipo}
                          onChange={(e) => handleItemChange(idx, 'tipo_equipo', e.target.value)}
                          placeholder="Ej. Laptop, mouse, teclado..."
                          className={MODAL_FIELD}
                          required
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-4">
                        <label className={MODAL_LABEL}>Modelo / número de serie</label>
                        <input
                          type="text"
                          value={item.modelo_serial}
                          onChange={(e) => handleItemChange(idx, 'modelo_serial', e.target.value)}
                          placeholder="Modelo / serial"
                          className={`${MODAL_FIELD} font-mono`}
                        />
                      </div>

                      <div className="col-span-5 sm:col-span-3">
                        <label className={MODAL_LABEL}>Marca</label>
                        <input
                          type="text"
                          value={item.marca}
                          onChange={(e) => handleItemChange(idx, 'marca', e.target.value)}
                          placeholder="Marca"
                          className={MODAL_FIELD}
                        />
                      </div>

                      <div className="col-span-1 flex justify-end pb-0.5">
                        {formData.equipos_json.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                            title="Eliminar ítem"
                            aria-label="Eliminar ítem"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECCIÓN 5: DIRECCIÓN DE RESGUARDO & OBSERVACIONES */}
              <div className="space-y-4 border-t border-stone-200 pt-5 dark:border-neutral-800">
                <div>
                  <label className={MODAL_LABEL}>Lugar donde estará en resguardo (dirección completa) *</label>
                  <textarea
                    rows={2}
                    value={formData.direccion_resguardo}
                    onChange={(e) => setFormData({ ...formData, direccion_resguardo: e.target.value })}
                    placeholder="Dirección del domicilio de resguardo o base foránea"
                    className={`${MODAL_FIELD} resize-y`}
                    required
                  />
                </div>

                <div>
                  <label className={MODAL_LABEL}>Observaciones (estado del equipo y accesorios)</label>
                  <textarea
                    rows={2}
                    value={formData.observaciones}
                    onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
                    placeholder="Detalles sobre el estado físico y accesorios adicionales (cargador, mochila, funda...)"
                    className={`${MODAL_FIELD} resize-y`}
                  />
                </div>
              </div>

              {/* SECCIÓN 6: FIRMAS DIGITALES O IMPRESIÓN EN BLANCO */}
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
                      Capturar firmas digitales en pantalla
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

                {useDigitalSignatures ? (
                  <div className="grid grid-cols-1 gap-4 border-t border-stone-200 pt-4 md:grid-cols-3 dark:border-neutral-800">
                    <div>
                      <SignatureCanvas
                        label="Firma solicitante (empleado)"
                        onSave={(dataUrl) => setFormData(prev => ({ ...prev, firma_empleado: dataUrl }))}
                        initialSignature={formData.firma_empleado}
                      />
                    </div>
                    <div>
                      <SignatureCanvas
                        label="Vo. Bo. gerente / coordinador"
                        onSave={(dataUrl) => setFormData(prev => ({ ...prev, firma_jefe: dataUrl }))}
                        initialSignature={formData.firma_jefe}
                      />
                    </div>
                    <div>
                      <SignatureCanvas
                        label="Vo. Bo. Tecnología de la Información"
                        onSave={(dataUrl) => setFormData(prev => ({ ...prev, firma_ti: dataUrl }))}
                        initialSignature={formData.firma_ti}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 border-l-2 border-[#FEC926] pl-3 text-xs text-stone-600 dark:text-neutral-400">
                    <Printer className="mt-0.5 h-4 w-4 shrink-0 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Modo firma física activado: el PDF se generará con las áreas de firma en blanco para firma autógrafa en papel.</span>
                  </div>
                )}
              </div>

            </div>

            <ModalFooter>
              <button type="button" onClick={() => setIsModalOpen(false)} className={MODAL_BTN_SECONDARY}>
                Cancelar
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={async (e) => {
                  const saved = await handleSaveSalida(e);
                  if (saved) {
                    handleDownloadPDF(saved, !useDigitalSignatures);
                  }
                }}
                className={MODAL_BTN_DARK}
              >
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{submitting ? 'Guardando…' : 'Guardar y descargar PDF'}</span>
              </button>

              <button type="submit" disabled={submitting} className={MODAL_BTN_PRIMARY}>
                {submitting ? 'Guardando…' : 'Guardar solicitud'}
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}
    </div>
  );
}
