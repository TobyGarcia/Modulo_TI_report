import React, { useState, useEffect, useRef } from 'react';
import { Users, Plus, Search, RefreshCw, UserCheck, Laptop, Edit3, Trash2, Building2, MapPin, X, Check, Mail, Upload, KeyRound, Copy, Lock, Download } from 'lucide-react';
import Pagination from './Pagination';
import EmployeeImportModal from './EmployeeImportModal';
import useModalFocusReturn from '../hooks/useModalFocusReturn';

export default function EmployeeManagement({ token, currentUser }) {
  const [employees, setEmployees] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [areas, setAreas] = useState([]);
  const [bases, setBases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const refreshButtonRef = useRef(null);
  useModalFocusReturn(isModalOpen, refreshButtonRef);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  const [formData, setFormData] = useState({
    nombre: '',
    area: 'General',
    empresa: 'ITZ OIL & GAS',
    base_id: '',
    no_empleado: '',
    puesto: '',
    email: '',
    role: 'cliente',
    username: '',
    password: ''
  });

  const [selectedEmployeeDetail, setSelectedEmployeeDetail] = useState(null);
  const [pinResult, setPinResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState('');
  const hasLoaded = useRef(false);

  const fetchEmployees = async (query = '') => {
    if (!hasLoaded.current) setLoading(true);
    try {
      const res = await fetch(`/api/empleados?q=${encodeURIComponent(query)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data) ? data : [];
        setEmployees(items);
        setCurrentPage(page => Math.min(page, Math.max(1, Math.ceil(items.length / pageSize))));
        hasLoaded.current = true;
      }
    } catch (err) {
      console.error('Error al obtener empleados:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleExportEmployees = async () => {
    setExporting(true);
    setExportError('');
    try {
      const query = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const response = await fetch(`/api/empleados/export${query}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'No fue posible exportar los empleados');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `empleados-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err.message || 'No fue posible exportar los empleados');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
    fetch('/api/catalogos', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        setCompanies(Array.isArray(data?.empresas) ? data.empresas : []);
        setAreas(Array.isArray(data?.areas) ? data.areas : []);
        setBases(Array.isArray(data?.bases) ? data.bases : []);
      })
      .catch(err => console.error('Error al cargar catálogos:', err));
  }, [token]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    setCurrentPage(1);
    fetchEmployees(val);
  };

  const totalPages = Math.ceil(employees.length / pageSize) || 1;
  const currentEmployees = employees.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleOpenAddModal = () => {
    setEditingEmployee(null);
    setFormData({
      nombre: '',
      area: 'General',
      empresa: 'ITZ OIL & GAS',
      base_id: '',
      no_empleado: '',
      puesto: '',
      email: '',
      role: 'cliente',
      username: '',
      password: ''
    });
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (emp) => {
    setEditingEmployee(emp);
    setFormData({
      nombre: emp.nombre || '',
      area: emp.area || 'General',
      empresa: emp.empresa || 'ITZ OIL & GAS',
      base_id: emp.base_id || '',
      no_empleado: emp.no_empleado || '',
      puesto: emp.puesto || '',
      email: emp.email || '',
      role: emp.role || 'cliente',
      username: emp.username || '',
      password: ''
    });
    setError(null);
    setIsModalOpen(true);
  };

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const isEdit = !!editingEmployee;
      const url = isEdit ? `/api/empleados/${editingEmployee.id}` : '/api/empleados';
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
        throw new Error(errData.error || 'Error al guardar el empleado');
      }

      setIsModalOpen(false);
      fetchEmployees(search);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEmployee = async (id) => {
    if (!window.confirm('¿Desactivar a este integrante? Ya no podrá ingresar y sus equipos pasarán a Resguardo; se conservará su historial.')) return;

    try {
      const res = await fetch(`/api/empleados/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchEmployees(search);
      } else {
        const data = await res.json();
        alert(data.error || 'Error al eliminar');
      }
    } catch (err) {
      console.error('Error al eliminar empleado:', err);
    }
  };

  const handleViewEmployeeDetail = async (id) => {
    try {
      const res = await fetch(`/api/empleados/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedEmployeeDetail(data);
      }
    } catch (err) {
      console.error('Error al ver detalle de empleado:', err);
    }
  };

  const handleGeneratePin = async (employee) => {
    const action = employee.tiene_pin ? 'renovar' : 'asignar';
    if (!window.confirm(`¿Deseas ${action} el PIN de Mesa de Ayuda para ${employee.nombre}?`)) return;
    try {
      const res = await fetch(`/api/empleados/${employee.id}/generar-pin`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No fue posible generar el PIN');
      setPinResult({ employee: employee.nombre, pin: data.pin });
      fetchEmployees(search);
    } catch (err) {
      setError(err.message);
    }
  };

  const copyPin = async () => {
    try {
      await navigator.clipboard.writeText(pinResult.pin);
      alert('PIN copiado al portapapeles');
    } catch { alert('No fue posible copiar el PIN'); }
  };

  const handleCleanDuplicates = async () => {
    setCleaningDuplicates(true);
    setExportError('');
    setCleanupMessage('');
    try {
      const res = await fetch('/api/empleados/limpiar-duplicados', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No fue posible limpiar los duplicados');
      setCleanupMessage(
        `Limpieza completada: ${data.duplicados_eliminados || 0} empleado(s) duplicado(s) fusionados y ${data.empresas_duplicadas_eliminadas || 0} empresa(s) de 3 letras eliminadas.`
      );
      fetchEmployees(search);
      fetchCatalogs();
    } catch (err) {
      setExportError(err.message);
    } finally {
      setCleaningDuplicates(false);
    }
  };

  return (
    <div className="w-full p-4 sm:p-6 space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-neutral-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-neutral-100 flex items-center space-x-2">
            <Users className="w-7 h-7 text-[#8A6500] dark:text-[#FEC926]" />
            <span>Gestión de Personal & Empleados</span>
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Directorio único de personal, roles y accesos para la PWA.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {currentUser?.role === 'admin' && <button
            onClick={handleExportEmployees}
            disabled={exporting}
            className="flex items-center space-x-2 px-4 py-2 text-sm font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-60 rounded-xl border border-emerald-200 dark:border-emerald-800 transition"
            title="Descargar el directorio de empleados en Excel"
          >
            <Download className={`w-4 h-4 ${exporting ? 'animate-pulse' : ''}`} />
            <span>{exporting ? 'Exportando…' : 'Exportar Excel'}</span>
          </button>}
          {currentUser?.role === 'admin' && <button
            onClick={handleCleanDuplicates}
            disabled={cleaningDuplicates}
            className="flex items-center space-x-2 px-4 py-2 text-sm font-bold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 disabled:opacity-60 rounded-xl border border-rose-200 dark:border-rose-800 transition"
            title="Fusionar empleados duplicados y eliminar empresas duplicadas de 3 letras"
          >
            <Trash2 className={`w-4 h-4 ${cleaningDuplicates ? 'animate-pulse' : ''}`} />
            <span>{cleaningDuplicates ? 'Limpiando…' : 'Limpiar duplicados'}</span>
          </button>}
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="flex items-center space-x-2 px-4 py-2 text-sm font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-xl border border-amber-200 dark:border-amber-800 transition"
            title="Arrastrar o importar personal y actualizar correos desde CSV"
          >
            <Upload className="w-4 h-4" /><span>Importar CSV</span>
          </button>
          <button
            onClick={handleOpenAddModal}
            className="flex items-center space-x-2 px-4 py-2 text-sm font-bold text-[#FEC926] bg-black hover:bg-neutral-800 rounded-xl shadow transition border border-amber-900/40"
          >
            <Plus className="w-4 h-4 text-[#FEC926]" />
            <span>Nuevo Personal de Ingreso</span>
          </button>
        </div>
      </div>

      {/* Filtro y Búsqueda */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="relative w-full sm:w-96">
          <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder="Buscar por Nombre, Área, Empresa o No. Empleado..."
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 rounded-xl text-sm focus:ring-2 focus:ring-[#FEC926] outline-none shadow-sm"
          />
        </div>

        <button
          ref={refreshButtonRef}
          onClick={() => fetchEmployees(search)}
          className="p-2.5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded-xl hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-600 dark:text-neutral-300 transition"
          title="Recargar"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
      {exportError && <p role="alert" className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{exportError}</p>}
      {cleanupMessage && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">{cleanupMessage}</p>}

      {/* Tabla Principal */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-500">
            <div className="w-8 h-8 border-4 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
            Cargando empleados...
          </div>
        ) : employees.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Users className="w-12 h-12 text-gray-300 mx-auto" />
            <p className="text-gray-600 font-medium">No se encontraron empleados registrados.</p>
          </div>
        ) : (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-label="Directorio de personal"
              className="employee-table-wrapper"
            >
              <table className="employee-table w-full text-left text-sm text-gray-700 dark:text-neutral-300">
                <thead className="bg-gray-50 dark:bg-neutral-950/60 text-xs font-semibold text-gray-500 dark:text-neutral-400 uppercase tracking-wider border-b border-gray-200 dark:border-neutral-800">
                  <tr>
                    <th className="px-3 py-3">Nombre</th>
                    <th className="px-3 py-3">Email M365</th>
                    <th className="px-3 py-3">Área</th>
                    <th className="px-3 py-3">Empresa</th>
                    <th className="px-3 py-3">Base</th>
                    <th className="px-3 py-3">No. Emp. / Puesto</th>
                    <th className="px-3 py-3">Rol / Acceso</th>
                    <th className="px-3 py-3 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                  {currentEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-amber-50/40 dark:hover:bg-neutral-800/60 transition">
                      <td data-label="Nombre" className="px-3 py-3 font-semibold text-gray-900 dark:text-neutral-100">
                        <div className="flex items-center space-x-2">
                          <UserCheck className="w-4 h-4 text-amber-800 shrink-0" />
                          <span>{emp.nombre}</span>
                        </div>
                      </td>
                      <td data-label="Email M365" className="px-3 py-3">
                        {emp.email ? (
                          <div
                            title={emp.email}
                            className="flex items-center space-x-1.5 text-xs text-amber-950 font-mono font-medium bg-amber-50/80 px-2.5 py-1 rounded-lg border border-amber-100 w-fit max-w-[230px]"
                          >
                            <Mail className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                            <span className="truncate">{emp.email}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400 font-mono italic">Sin email M365</span>
                        )}
                      </td>
                      <td data-label="Área" className="px-3 py-3 text-gray-700 font-medium">
                        {emp.area || 'General'}
                      </td>
                      <td data-label="Empresa" className="px-3 py-3 text-gray-700 font-medium">
                        {emp.empresa || 'ITZ OIL & GAS'}
                      </td>
                      <td data-label="Base" className="px-3 py-3 text-gray-700 whitespace-nowrap">
                        {emp.base_nombre || bases.find(base => Number(base.id) === Number(emp.base_id))?.nombre || 'Sin asignar'}
                      </td>
                      <td data-label="No. Emp. / Puesto" className="px-3 py-3 text-xs text-gray-500 font-mono">
                        <div className="whitespace-nowrap">{emp.no_empleado ? `ID: ${emp.no_empleado}` : 'Sin código'}</div>
                        <div className="text-gray-400 font-sans">{emp.puesto || ''}</div>
                      </td>
                      <td data-label="Rol / Acceso" className="px-3 py-3 whitespace-nowrap">
                        <div className={`w-fit px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border ${
                          emp.role === 'admin' ? 'bg-stone-100 text-stone-800 border-amber-200' :
                          emp.role === 'supervisor' ? 'bg-teal-50 text-teal-800 border-teal-200' :
                          emp.role === 'tecnico' ? 'bg-amber-50 text-amber-800 border-amber-200' :
                          'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {emp.role === 'admin' ? 'Administrador' : emp.role === 'supervisor' ? 'Supervisor' : emp.role === 'tecnico' ? 'Técnico' : 'Cliente'}
                        </div>
                        <p className="mt-1 text-[10px] text-gray-400">{emp.role === 'cliente' ? (emp.tiene_pin ? 'PIN activo' : 'Sin PIN') : (emp.username ? `@${emp.username}` : 'Sin acceso')}</p>
                      </td>
                      <td data-label="Acciones" className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center space-x-1.5">
                          {emp.role === 'cliente' && <button
                            onClick={() => handleViewEmployeeDetail(emp.id)}
                            className="p-1.5 text-amber-800 hover:bg-amber-100 rounded-lg transition text-xs font-semibold flex items-center space-x-1 whitespace-nowrap"
                            title="Ver Equipos Asignados"
                          >
                            <Laptop className="w-4 h-4 shrink-0" />
                            <span>Ver Equipos</span>
                          </button>}
                          {emp.username === 'postgres' || (currentUser?.empleado_id && Number(emp.id) === Number(currentUser.empleado_id)) ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[10px] font-bold text-amber-800"
                              title="Cuenta protegida contra edición o eliminación"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Protegido</span>
                            </span>
                          ) : (
                            <>
                              <button
                                onClick={() => handleGeneratePin(emp)}
                                className={`p-1.5 rounded-lg transition text-xs font-semibold flex items-center space-x-1 whitespace-nowrap ${emp.tiene_pin ? 'text-amber-700 hover:bg-amber-100' : 'text-amber-800 hover:bg-amber-100'}`}
                                title={emp.tiene_pin ? 'Renovar PIN de Mesa de Ayuda' : 'Asignar PIN de Mesa de Ayuda'}
                              >
                                <KeyRound className="w-4 h-4 shrink-0" />
                                <span>{emp.tiene_pin ? 'Renovar PIN' : 'Asignar PIN'}</span>
                              </button>
                              <button
                                onClick={() => handleOpenEditModal(emp)}
                                className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-lg transition"
                                title="Editar"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteEmployee(emp.id)}
                                className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg transition"
                                title="Eliminar"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={employees.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </>
        )}
      </div>

      {/* Modal Alta / Edición de Empleado */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold text-gray-800">
                {editingEmployee ? 'Editar Empleado' : 'Nuevo Personal de Ingreso'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-50 text-red-700 rounded-xl text-xs font-semibold">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveEmployee} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nombre Completo *</label>
                <input
                  type="text"
                  value={formData.nombre}
                  onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                  placeholder="Ej. Carlos Martínez Pérez"
                  required
                  className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  Correo Electrónico (Microsoft Entra ID / Corporativo){formData.role !== 'cliente' ? ' *' : ''}
                </label>
                <input
                  type="email"
                  required={formData.role !== 'cliente' && (!formData.username?.trim() || (!editingEmployee && !formData.password))}
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="Ej. cmartinez@itzamna.mx"
                  className="w-full bg-white border rounded-xl p-2.5 font-mono text-xs font-medium outline-none focus:ring-2 focus:ring-[#FEC926]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Rol de acceso *</label>
                <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]">
                  <option value="cliente">Cliente — ingresa con Microsoft o PIN de 4 dígitos</option>
                  <option value="tecnico">Técnico — atiende tickets asignados</option>
                  <option value="supervisor">Supervisor — aprueba y asigna tickets</option>
                  <option value="admin">Administrador — menú y control completo</option>
                </select>
              </div>

              {formData.role === 'cliente' ? (
                <div className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">El cliente puede ingresar con su correo corporativo en Microsoft Entra ID o con un PIN de cuatro dígitos desde <strong>Asignar PIN</strong>.</div>
              ) : (
                <div className="space-y-2">
                  <div className="rounded-xl border border-amber-200 bg-[#FFF9E6] px-3 py-2 text-[11px] text-neutral-900">
                    El acceso web utiliza el <strong>correo corporativo</strong> vía Microsoft Entra ID. Usuario y contraseña locales son opcionales (solo respaldo / APK).
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="font-bold text-gray-700 block mb-1">Usuario local (opcional)</label><input value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]" placeholder="ej. j.tovar" /></div>
                    <div><label className="font-bold text-gray-700 block mb-1">{editingEmployee ? 'Nueva contraseña (opcional)' : 'Contraseña local (opcional)'}</label><input type="password" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]" placeholder={editingEmployee ? 'Sin cambio' : 'Opcional con Entra ID'} /></div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Área / Departamento</label>
                  <select
                    required
                    value={formData.area}
                    onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                    className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]"
                  >
                    <option value="">Selecciona un área...</option>
                    {areas.map(area => <option key={area.id} value={area.nombre}>{area.nombre}</option>)}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Empresa (nombre completo)</label>
                  <select
                    required
                    value={formData.empresa}
                    onChange={(e) => setFormData({ ...formData, empresa: e.target.value })}
                    className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]"
                  >
                    <option value="">Selecciona una empresa...</option>
                    {companies.map(company => <option key={company.id} value={company.nombre}>{company.nombre}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1" htmlFor="employee-base">Base *</label>
                <select id="employee-base" required value={formData.base_id} onChange={(e) => setFormData({ ...formData, base_id: e.target.value })} className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]">
                  <option value="">Selecciona una base...</option>
                  {bases.map(base => <option key={base.id} value={base.id}>{base.nombre}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">No. de Empleado (Opcional)</label>
                  <input
                    type="text"
                    value={formData.no_empleado}
                    onChange={(e) => setFormData({ ...formData, no_empleado: e.target.value })}
                    placeholder="Ej. EMP-0102"
                    className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Puesto (Opcional)</label>
                  <input
                    type="text"
                    value={formData.puesto}
                    onChange={(e) => setFormData({ ...formData, puesto: e.target.value })}
                    placeholder="Ej. Analista"
                    className="w-full bg-white border rounded-xl p-2.5 font-medium outline-none focus:ring-2 focus:ring-[#FEC926]"
                  />
                </div>
              </div>

              <div className="flex space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 bg-gray-100 text-gray-700 font-bold rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-black hover:bg-neutral-800 text-white font-bold rounded-xl shadow"
                >
                  {submitting ? 'Guardando...' : 'Guardar Empleado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detalle de Equipos Asignados */}
      {selectedEmployeeDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-800">{selectedEmployeeDetail.nombre}</h3>
                <p className="text-xs text-gray-500">{selectedEmployeeDetail.area} • {selectedEmployeeDetail.empresa}</p>
              </div>
              <button onClick={() => setSelectedEmployeeDetail(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <h4 className="font-bold text-xs text-gray-700 uppercase tracking-wider">
              Equipos Actualmente Asignados ({selectedEmployeeDetail.equipos_asignados?.length || 0})
            </h4>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {!selectedEmployeeDetail.equipos_asignados || selectedEmployeeDetail.equipos_asignados.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-4">Este empleado no tiene equipos asignados actualmente.</p>
              ) : (
                selectedEmployeeDetail.equipos_asignados.map(eq => (
                  <div key={eq.id} className="p-3 bg-amber-50/50 rounded-xl border border-amber-100 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-mono font-bold text-amber-950">{eq.hostname || 'SIN HOSTNAME'}</div>
                      <div className="text-gray-500 font-mono">S/N: {eq.serial} ({eq.marca} {eq.modelo})</div>
                    </div>
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-950 font-bold rounded text-[10px]">
                      {eq.estado_nombre || 'Asignado'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              onClick={() => setSelectedEmployeeDetail(null)}
              className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold rounded-xl text-xs"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {pinResult && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-sm w-full bg-white rounded-2xl p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center"><KeyRound className="w-6 h-6" /></div>
            <div><h3 className="text-lg font-bold text-gray-900">PIN de Mesa de Ayuda</h3><p className="text-xs text-gray-500 mt-1">Entrega este código a <strong>{pinResult.employee}</strong>. Sólo se muestra ahora.</p></div>
            <div className="font-mono text-3xl font-black tracking-[0.3em] bg-slate-100 border border-slate-200 rounded-xl py-3 pl-[0.3em]">{pinResult.pin}</div>
            <div className="flex gap-2"><button onClick={copyPin} className="flex-1 py-2.5 bg-amber-50 text-amber-800 font-bold rounded-xl text-sm flex justify-center items-center gap-1"><Copy className="w-4 h-4" />Copiar</button><button onClick={() => setPinResult(null)} className="flex-1 py-2.5 bg-black text-white font-bold rounded-xl text-sm">Listo</button></div>
          </div>
        </div>
      )}

      <EmployeeImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={() => fetchEmployees(search)}
        token={token}
      />
    </div>
  );
}
