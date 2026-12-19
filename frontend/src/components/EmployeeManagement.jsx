import React, { useState, useEffect, useRef } from 'react';
import { Users, Plus, Search, RefreshCw, UserCheck, Laptop, Edit3, Trash2, Building2, MapPin, X, Check, Mail, Upload, KeyRound, Copy, Lock } from 'lucide-react';
import Pagination from './Pagination';
import EmployeeImportModal from './EmployeeImportModal';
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

  return (
    <div className="w-full p-4 sm:p-6 space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-neutral-900 p-6 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-neutral-100 flex items-center space-x-2">
            <Users className="w-7 h-7 text-[#c68a1d]" />
            <span>Gestión de Personal & Empleados</span>
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Directorio único de personal, roles y accesos para la PWA.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="flex items-center space-x-2 px-4 py-2 text-sm font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-xl border border-amber-200 dark:border-amber-800 transition"
            title="Arrastrar o importar personal y actualizar correos desde CSV"
          >
            <Upload className="w-4 h-4" /><span>Importar CSV</span>
          </button>
          <button
            onClick={handleOpenAddModal}
            className="flex items-center space-x-2 px-4 py-2 text-sm font-bold text-[#e6b520] bg-black hover:bg-neutral-800 rounded-xl shadow transition border border-amber-900/40"
          >
            <Plus className="w-4 h-4 text-[#e6b520]" />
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
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 rounded-xl text-sm focus:ring-2 focus:ring-amber-600 outline-none shadow-sm"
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
                          emp.role === 'tecnico' ? 'bg-amber-50 text-amber-800 border-amber-200' :
                          'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {emp.role === 'admin' ? 'Administrador' : emp.role === 'tecnico' ? 'Técnico' : 'Cliente'}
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
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          titleId="employee-form-modal-title"
          className={`${MODAL_PANEL} max-w-md`}
        >
          <ModalHeader
            title={editingEmployee ? 'Editar empleado' : 'Nuevo personal de ingreso'}
            titleId="employee-form-modal-title"
            icon={UserCheck}
            onClose={() => setIsModalOpen(false)}
          />

          <form onSubmit={handleSaveEmployee} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {error && (
                <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className={MODAL_LABEL}>Nombre completo *</label>
                <input
                  type="text"
                  value={formData.nombre}
                  onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                  placeholder="Ej. Carlos Martínez Pérez"
                  required
                  className={MODAL_FIELD}
                />
              </div>

              <div>
                <label className={MODAL_LABEL}>Correo electrónico (M365 / Corporativo)</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="Ej. cmartinez@itz.com.mx"
                  className={`${MODAL_FIELD} font-mono text-xs`}
                />
              </div>

              <div>
                <label className={MODAL_LABEL}>Rol de acceso *</label>
                <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className={MODAL_FIELD}>
                  <option value="cliente">Cliente — reporta y consulta sus tickets</option>
                  <option value="tecnico">Técnico — atiende tickets asignados</option>
                  <option value="admin">Administrador — menú y control completo</option>
                </select>
              </div>

              {formData.role === 'cliente' ? (
                <p className="border-l-2 border-[#FEC926] pl-3 text-xs text-stone-600 dark:text-neutral-400">
                  El cliente puede acceder por Microsoft o con un PIN desde la acción <strong className="font-semibold text-stone-900 dark:text-white">Asignar PIN</strong> después de guardar.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={MODAL_LABEL}>Usuario *</label>
                    <input required={!editingEmployee} value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} className={MODAL_FIELD} placeholder="ej. j.tovar" />
                  </div>
                  <div>
                    <label className={MODAL_LABEL}>{editingEmployee ? 'Nueva contraseña' : 'Contraseña *'}</label>
                    <input type="password" required={!editingEmployee} value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className={MODAL_FIELD} placeholder={editingEmployee ? 'Sin cambio' : 'Mínimo 8 caracteres'} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Área / Departamento</label>
                  <select required value={formData.area} onChange={(e) => setFormData({ ...formData, area: e.target.value })} className={MODAL_FIELD}>
                    <option value="">Selecciona un área...</option>
                    {areas.map(area => <option key={area.id} value={area.nombre}>{area.nombre}</option>)}
                  </select>
                </div>

                <div>
                  <label className={MODAL_LABEL}>Empresa</label>
                  <select required value={formData.empresa} onChange={(e) => setFormData({ ...formData, empresa: e.target.value })} className={MODAL_FIELD}>
                    <option value="">Selecciona una empresa...</option>
                    {companies.map(company => <option key={company.id} value={company.nombre}>{company.nombre}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL} htmlFor="employee-base">Base *</label>
                <select id="employee-base" required value={formData.base_id} onChange={(e) => setFormData({ ...formData, base_id: e.target.value })} className={MODAL_FIELD}>
                  <option value="">Selecciona una base...</option>
                  {bases.map(base => <option key={base.id} value={base.id}>{base.nombre}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>No. de empleado (opcional)</label>
                  <input type="text" value={formData.no_empleado} onChange={(e) => setFormData({ ...formData, no_empleado: e.target.value })} placeholder="Ej. EMP-0102" className={MODAL_FIELD} />
                </div>

                <div>
                  <label className={MODAL_LABEL}>Puesto (opcional)</label>
                  <input type="text" value={formData.puesto} onChange={(e) => setFormData({ ...formData, puesto: e.target.value })} placeholder="Ej. Analista" className={MODAL_FIELD} />
                </div>
              </div>
            </div>

            <ModalFooter>
              <button type="button" onClick={() => setIsModalOpen(false)} className={MODAL_BTN_SECONDARY}>
                Cancelar
              </button>
              <button type="submit" disabled={submitting} className={MODAL_BTN_PRIMARY}>
                {submitting ? 'Guardando…' : 'Guardar empleado'}
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* Modal Detalle de Equipos Asignados */}
      {selectedEmployeeDetail && (
        <Modal
          isOpen={Boolean(selectedEmployeeDetail)}
          onClose={() => setSelectedEmployeeDetail(null)}
          titleId="employee-detail-modal-title"
          className={`${MODAL_PANEL} max-w-lg`}
        >
          <ModalHeader
            title={selectedEmployeeDetail.nombre}
            titleId="employee-detail-modal-title"
            subtitle={`${selectedEmployeeDetail.area || 'Sin área'} · ${selectedEmployeeDetail.empresa || 'ITZ'}`}
            icon={Laptop}
            onClose={() => setSelectedEmployeeDetail(null)}
          />

          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            <div className="flex items-center justify-between border-b border-stone-200 pb-2 dark:border-neutral-800">
              <h4 className={MODAL_SECTION_TITLE}>Equipos asignados</h4>
              <span className="font-mono text-xs tabular-nums text-stone-400">
                {selectedEmployeeDetail.equipos_asignados?.length || 0}
              </span>
            </div>

            {!selectedEmployeeDetail.equipos_asignados || selectedEmployeeDetail.equipos_asignados.length === 0 ? (
              <p className="py-6 text-center text-xs text-stone-500 dark:text-neutral-400">
                Este empleado no tiene equipos asignados actualmente.
              </p>
            ) : (
              <div className="max-h-72 divide-y divide-stone-100 overflow-y-auto dark:divide-neutral-800/80">
                {selectedEmployeeDetail.equipos_asignados.map(eq => (
                  <div key={eq.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-mono font-semibold text-stone-950 dark:text-white">
                        {eq.hostname || 'SIN HOSTNAME'}
                      </div>
                      <div className="truncate font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                        S/N: {eq.serial} ({eq.marca} {eq.modelo})
                      </div>
                    </div>
                    <span className="shrink-0 font-medium text-emerald-700 dark:text-emerald-400">
                      {eq.estado_nombre || 'Asignado'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <ModalFooter>
            <button type="button" onClick={() => setSelectedEmployeeDetail(null)} className={MODAL_BTN_SECONDARY}>
              Cerrar
            </button>
          </ModalFooter>
        </Modal>
      )}

      {pinResult && (
        <Modal
          isOpen={Boolean(pinResult)}
          onClose={() => setPinResult(null)}
          titleId="employee-pin-modal-title"
          className={`${MODAL_PANEL} max-w-sm`}
        >
          <ModalHeader
            title="PIN de Mesa de Ayuda"
            titleId="employee-pin-modal-title"
            subtitle="Solo se muestra una vez"
            icon={KeyRound}
            onClose={() => setPinResult(null)}
          />

          <div className="space-y-4 p-5 text-center">
            <p className="text-xs text-stone-600 dark:text-neutral-400">
              Entrega este código a <strong className="font-semibold text-stone-950 dark:text-white">{pinResult.employee}</strong>.
            </p>
            <div className="rounded-md border border-stone-200 bg-[#FAFAF8] py-3.5 pl-[0.3em] font-mono text-3xl font-semibold tracking-[0.3em] text-stone-950 dark:border-neutral-800 dark:bg-[#111113] dark:text-[#FEC926]">
              {pinResult.pin}
            </div>
          </div>

          <ModalFooter>
            <button type="button" onClick={copyPin} className={MODAL_BTN_SECONDARY}>
              <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Copiar</span>
            </button>
            <button type="button" onClick={() => setPinResult(null)} className={MODAL_BTN_DARK}>
              Listo
            </button>
          </ModalFooter>
        </Modal>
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
