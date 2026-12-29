import React, { useState, useEffect, useRef } from 'react';
import {
  Building2,
  ChevronRight,
  Download,
  Edit3,
  Laptop,
  Lock,
  Mail,
  MapPin,
  Plus,
  Search,
  Shield,
  Star,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import Pagination from './Pagination';
import EmployeeImportModal from './EmployeeImportModal';
import EquipmentDetailModal from './EquipmentDetailModal';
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

function getRoleMeta(role) {
  if (role === 'admin') {
    return {
      label: 'Administrador',
      Icon: Shield,
      colorClass: 'text-amber-700 dark:text-[#FEC926]',
    };
  }
  if (role === 'tecnico') {
    return {
      label: 'Técnico',
      Icon: Wrench,
      colorClass: 'text-sky-700 dark:text-sky-400',
    };
  }
  return {
    label: 'Cliente',
    Icon: User,
    colorClass: 'text-stone-600 dark:text-neutral-300',
  };
}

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

  const [newEmailInput, setNewEmailInput] = useState('');
  const [formData, setFormData] = useState({
    nombre: '',
    area: 'General',
    empresa: 'ITZ OIL & GAS',
    base_id: '',
    no_empleado: '',
    puesto: '',
    email: '',
    correos: [],
    role: 'cliente',
    username: '',
    password: ''
  });

  const [selectedEmployeeDetail, setSelectedEmployeeDetail] = useState(null);
  const [selectedIdentityEmployee, setSelectedIdentityEmployee] = useState(null);
  const [entraObjectId, setEntraObjectId] = useState('');
  const [entraLinkError, setEntraLinkError] = useState('');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState(null);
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
    setNewEmailInput('');
    setFormData({
      nombre: '',
      area: 'General',
      empresa: 'ITZ OIL & GAS',
      base_id: '',
      no_empleado: '',
      puesto: '',
      email: '',
      correos: [],
      role: 'cliente',
      username: '',
      password: ''
    });
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (emp) => {
    setEditingEmployee(emp);
    setNewEmailInput('');
    const principalLower = String(emp.email || '').trim().toLowerCase();
    const extraCorreos = Array.isArray(emp.correos)
      ? emp.correos.filter((c) => !c.es_principal && String(c.email || '').trim().toLowerCase() !== principalLower)
      : [];
    setFormData({
      nombre: emp.nombre || '',
      area: emp.area || 'General',
      empresa: emp.empresa || 'ITZ OIL & GAS',
      base_id: emp.base_id || '',
      no_empleado: emp.no_empleado || '',
      puesto: emp.puesto || '',
      email: emp.email || '',
      correos: extraCorreos,
      role: emp.role || 'cliente',
      username: emp.username || '',
      password: ''
    });
    setError(null);
    setIsModalOpen(true);
  };

  const handleAddExtraEmail = () => {
    const cleaned = newEmailInput.trim().toLowerCase();
    if (!cleaned) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError('El formato del correo adicional no es válido.');
      return;
    }
    const principalLower = String(formData.email || '').trim().toLowerCase();
    if (cleaned === principalLower || formData.correos.some((c) => c.email.toLowerCase() === cleaned)) {
      setError('Ese correo ya está en la lista de este empleado.');
      return;
    }
    setError(null);
    if (!principalLower) {
      setFormData((prev) => ({ ...prev, email: cleaned }));
    } else {
      setFormData((prev) => ({
        ...prev,
        correos: [...prev.correos, { email: cleaned, tipo: 'alias', es_principal: false, origen: 'manual' }]
      }));
    }
    setNewEmailInput('');
  };

  const handleRemoveExtraEmail = (emailToRemove) => {
    setFormData((prev) => ({
      ...prev,
      correos: prev.correos.filter((c) => c.email !== emailToRemove)
    }));
  };

  const handleMakePrincipalEmail = (targetEmail) => {
    setFormData((prev) => {
      const oldPrincipal = String(prev.email || '').trim().toLowerCase();
      const nextExtras = prev.correos.filter((c) => c.email !== targetEmail);
      if (oldPrincipal && oldPrincipal !== targetEmail) {
        nextExtras.unshift({ email: oldPrincipal, tipo: 'alias', es_principal: false, origen: 'manual' });
      }
      return { ...prev, email: targetEmail, correos: nextExtras };
    });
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
    setEntraObjectId('');
    setEntraLinkError('');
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

  const handleViewIdentityEmployee = async (id) => {
    setEntraObjectId('');
    setEntraLinkError('');
    try {
      const res = await fetch(`/api/empleados/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible consultar las cuentas Microsoft.');
      setSelectedIdentityEmployee(await res.json());
    } catch (error) { setEntraLinkError(error.message); }
  };

  const handleLinkEntraIdentity = async () => {
    if (!selectedIdentityEmployee || !entraObjectId.trim()) return;
    setEntraLinkError('');
    try {
      const res = await fetch(`/api/empleados/${selectedIdentityEmployee.id}/identidades-entra`, {
        method: 'POST', headers: {'Content-Type':'application/json',Authorization:`Bearer ${token}`},
        body: JSON.stringify({object_id:entraObjectId.trim()})
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No fue posible vincular la cuenta.');
      await handleViewIdentityEmployee(selectedIdentityEmployee.id);
    } catch (error) { setEntraLinkError(error.message); }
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
  const toolBtnClass =
    'client-action inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-200 dark:hover:bg-white/[0.06]';
  const iconActionBtnClass =
    'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Encabezado editorial */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-stone-950 sm:text-2xl dark:text-white">
              Personal
            </h1>
            {!loading && (
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {employees.length} {employees.length === 1 ? 'integrante' : 'integrantes'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
            Directorio de empleados, roles y accesos de Mesa de Ayuda
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {currentUser?.role === 'admin' && (
            <button
              type="button"
              onClick={handleExportEmployees}
              disabled={exporting}
              className={toolBtnClass}
              title="Descargar el directorio de empleados en Excel"
            >
              <Download className={`h-4 w-4 shrink-0 ${exporting ? 'animate-pulse' : ''}`} strokeWidth={1.75} aria-hidden="true" />
              <span>{exporting ? 'Exportando…' : 'Exportar Excel'}</span>
            </button>
          )}
          {currentUser?.role === 'admin' && (
            <button
              type="button"
              onClick={handleCleanDuplicates}
              disabled={cleaningDuplicates}
              className={toolBtnClass}
              title="Fusionar empleados duplicados y eliminar empresas duplicadas de 3 letras"
            >
              <Trash2 className={`h-4 w-4 shrink-0 ${cleaningDuplicates ? 'animate-pulse' : ''}`} strokeWidth={1.75} aria-hidden="true" />
              <span>{cleaningDuplicates ? 'Limpiando…' : 'Limpiar duplicados'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className={toolBtnClass}
            title="Importar personal y actualizar correos desde CSV"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Importar CSV</span>
          </button>
          <button
            ref={refreshButtonRef}
            type="button"
            onClick={handleOpenAddModal}
            className={MODAL_BTN_PRIMARY}
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Nuevo personal</span>
          </button>
        </div>
      </header>

      {/* Búsqueda */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder="Buscar por nombre, correo, área, empresa o número…"
            className="w-full rounded-md border border-stone-300 bg-white py-2 pl-9 pr-8 text-xs text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-950 sm:text-sm dark:border-neutral-800 dark:bg-[#141416] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926]"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCurrentPage(1);
                fetchEmployees('');
              }}
              aria-label="Limpiar búsqueda"
              className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-stone-400 hover:text-stone-900 dark:text-neutral-500 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {exportError && <p role="alert" className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{exportError}</p>}
      {cleanupMessage && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">{cleanupMessage}</p>}

      {/* Directorio */}
      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center text-xs text-stone-500 dark:text-neutral-400">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
            <span>Cargando personal…</span>
          </div>
        ) : employees.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
            <Users className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
            <p className="text-sm font-medium text-stone-900 dark:text-white">No se encontraron integrantes</p>
            <p className="text-xs text-stone-500 dark:text-neutral-400">
              {search ? 'Prueba con otro término de búsqueda.' : 'Importa un CSV o registra un nuevo integrante.'}
            </p>
          </div>
        ) : (
          <>
            {/* Móvil y tablet (< lg) */}
            <div className="divide-y divide-stone-200 lg:hidden dark:divide-neutral-800">
              {currentEmployees.map((emp) => {
                const roleMeta = getRoleMeta(emp.role);
                const RoleIcon = roleMeta.Icon;
                const baseLabel = emp.base_nombre || bases.find(base => Number(base.id) === Number(emp.base_id))?.nombre || 'Sin asignar';
                const isProtected = emp.username === 'postgres' || (currentUser?.empleado_id && Number(emp.id) === Number(currentUser.empleado_id));

                return (
                  <article key={emp.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-stone-950 dark:text-white">
                          {emp.nombre}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-neutral-400">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                          <span className={`truncate font-mono ${emp.email ? 'text-stone-700 dark:text-neutral-300' : 'text-stone-400 dark:text-neutral-500'}`}>
                            {emp.email || 'Sin correo de contacto'}
                          </span>
                          {Array.isArray(emp.correos) && emp.correos.length > 1 && (
                            <span
                              title={emp.correos.map((c) => c.email).join('\n')}
                              className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-[#FEC926]/15 dark:text-[#FEC926]"
                            >
                              +{emp.correos.length - 1}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${roleMeta.colorClass}`}>
                          <RoleIcon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{roleMeta.label}</span>
                        </span>
                        <p className="mt-0.5 font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                          {emp.role === 'cliente' ? 'Microsoft Entra' : (emp.username ? `@${emp.username}` : 'Sin acceso')}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-stone-100 pt-2.5 text-xs dark:border-neutral-800/80">
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-neutral-400">
                          <Building2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          <span>Empresa / Área</span>
                        </span>
                        <p className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-100">
                          {emp.empresa || 'ITZ OIL & GAS'}
                        </p>
                        <p className="truncate text-[11px] text-stone-500 dark:text-neutral-400">
                          {emp.area || 'General'}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-neutral-400">
                          <MapPin className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          <span>Base / Puesto</span>
                        </span>
                        <p className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-100">
                          {baseLabel}
                        </p>
                        <p className="truncate text-[11px] text-stone-500 dark:text-neutral-400">
                          {[emp.no_empleado && `ID ${emp.no_empleado}`, emp.puesto].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                      <div className="flex items-center gap-1.5">
                        {emp.role === 'cliente' && (
                          <button
                            type="button"
                            onClick={() => handleViewEmployeeDetail(emp.id)}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                          >
                            <Laptop className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Equipos</span>
                          </button>
                        )}
                        {!isProtected && (
                          <button type="button" onClick={() => handleViewIdentityEmployee(emp.id)}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]">
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Cuentas Microsoft
                          </button>
                        )}
                      </div>

                      {isProtected ? (
                        <span
                          className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 dark:text-neutral-400"
                          title="Cuenta protegida contra edición o eliminación"
                        >
                          <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Protegido</span>
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(emp)}
                            className={iconActionBtnClass}
                            title="Editar"
                            aria-label={`Editar ${emp.nombre}`}
                          >
                            <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEmployee(emp.id)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            title="Desactivar"
                            aria-label={`Desactivar ${emp.nombre}`}
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Escritorio (lg+) */}
            <div className="hidden overflow-x-auto lg:block" role="region" aria-label="Directorio de personal">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-200 bg-[#FAFAF8] text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">Integrante / Correo M365</th>
                    <th className="px-4 py-3">Empresa / Área</th>
                    <th className="px-4 py-3">Base</th>
                    <th className="px-4 py-3">Puesto / Código</th>
                    <th className="px-4 py-3">Rol y acceso</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                  {currentEmployees.map((emp) => {
                    const roleMeta = getRoleMeta(emp.role);
                    const RoleIcon = roleMeta.Icon;
                    const baseLabel = emp.base_nombre || bases.find(base => Number(base.id) === Number(emp.base_id))?.nombre || 'Sin asignar';
                    const isProtected = emp.username === 'postgres' || (currentUser?.empleado_id && Number(emp.id) === Number(currentUser.empleado_id));

                    return (
                      <tr key={emp.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-semibold text-stone-950 dark:text-white">
                            {emp.nombre}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                            <Mail className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                            <span
                              title={Array.isArray(emp.correos) && emp.correos.length > 1 ? emp.correos.map((c) => c.email).join('\n') : (emp.email || undefined)}
                              className={`max-w-[230px] truncate font-mono text-[11px] ${emp.email ? 'text-stone-600 dark:text-neutral-300' : 'text-stone-400 dark:text-neutral-500'}`}
                            >
                              {emp.email || 'Sin correo de contacto'}
                            </span>
                            {Array.isArray(emp.correos) && emp.correos.length > 1 && (
                              <span
                                title={emp.correos.map((c) => c.email).join('\n')}
                                className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-[#FEC926]/15 dark:text-[#FEC926]"
                              >
                                +{emp.correos.length - 1}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">
                            {emp.empresa || 'ITZ OIL & GAS'}
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                            {emp.area || 'General'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs text-stone-700 dark:text-neutral-300">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                            <span>{baseLabel}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs text-stone-900 dark:text-neutral-200">
                            {emp.puesto || '—'}
                          </div>
                          {emp.no_empleado && (
                            <div className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                              ID: {emp.no_empleado}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${roleMeta.colorClass}`}>
                            <RoleIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{roleMeta.label}</span>
                          </span>
                          <div className="mt-0.5 font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            {emp.role === 'cliente' ? 'Acceso con cuenta vinculada' : (emp.username ? `@${emp.username}` : 'Sin acceso')}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {emp.role === 'cliente' && (
                              <button
                                type="button"
                                onClick={() => handleViewEmployeeDetail(emp.id)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-stone-200 bg-transparent px-2.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                                title="Ver equipos asignados"
                              >
                                <Laptop className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                <span>Equipos</span>
                              </button>
                            )}
                            {!isProtected && (
                              <button type="button" onClick={() => handleViewIdentityEmployee(emp.id)}
                                className={iconActionBtnClass} title="Cuentas Microsoft"
                                aria-label={`Cuentas Microsoft de ${emp.nombre}`}>
                                <UserCheck className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                            {isProtected ? (
                              <span
                                className="inline-flex h-8 items-center gap-1.5 px-2 text-xs font-medium text-stone-500 dark:text-neutral-400"
                                title="Cuenta protegida contra edición o eliminación"
                              >
                                <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Protegido</span>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(emp)}
                                  className={iconActionBtnClass}
                                  title="Editar"
                                  aria-label={`Editar ${emp.nombre}`}
                                >
                                  <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEmployee(emp.id)}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                  title="Desactivar"
                                  aria-label={`Desactivar ${emp.nombre}`}
                                >
                                  <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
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
                <label className={MODAL_LABEL}>
                  Correo principal de contacto y notificaciones{formData.role !== 'cliente' ? ' *' : ''}
                </label>
                <input
                  type="email"
                  required={formData.role !== 'cliente' && (!formData.username?.trim() || (!editingEmployee && !formData.password))}
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="Ej. cmartinez@itzamna.mx"
                  className={`${MODAL_FIELD} font-mono text-xs`}
                />
              </div>

              <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3 dark:border-neutral-800 dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                    Correos adicionales ({formData.correos.length})
                  </span>
                </div>

                {formData.correos.length > 0 && (
                  <div className="divide-y divide-stone-200/80 rounded-md border border-stone-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141416]">
                    {formData.correos.map((c) => (
                      <div key={c.email} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-mono text-[11px] text-stone-800 dark:text-neutral-200">
                            {c.email}
                          </span>
                          <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600 dark:bg-neutral-800 dark:text-neutral-400">
                            {c.origen === 'entra' ? 'Entra' : c.origen === 'migracion' ? 'Migrado' : 'Manual'}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMakePrincipalEmail(c.email)}
                            title="Convertir en correo principal"
                            aria-label={`Hacer principal ${c.email}`}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-stone-400 transition-colors hover:bg-amber-50 hover:text-amber-600 dark:text-neutral-500 dark:hover:bg-[#FEC926]/10 dark:hover:text-[#FEC926]"
                          >
                            <Star className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraEmail(c.email)}
                            title="Quitar correo"
                            aria-label={`Quitar ${c.email}`}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-stone-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-500 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="email"
                    value={newEmailInput}
                    onChange={(e) => setNewEmailInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddExtraEmail();
                      }
                    }}
                    placeholder="Agregar otro correo (ej. usuario@mcclick.com.mx)"
                    className={`${MODAL_FIELD} flex-1 font-mono text-xs`}
                  />
                  <button
                    type="button"
                    onClick={handleAddExtraEmail}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Agregar</span>
                  </button>
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL}>Rol de acceso *</label>
                <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className={MODAL_FIELD}>
                  <option value="cliente">Cliente — ingresa con Microsoft</option>
                  <option value="tecnico">Técnico — atiende tickets asignados</option>
                  <option value="supervisor">Supervisor — aprueba y asigna tickets</option>
                  <option value="admin">Administrador — menú y control completo</option>
                </select>
              </div>

              {formData.role === 'cliente' ? (
                <p className="border-l-2 border-[#FEC926] pl-3 text-xs text-stone-600 dark:text-neutral-400">
                  El acceso se vincula con la cuenta Microsoft en Cuentas Microsoft.
                </p>
              ) : (
                <div className="space-y-3">
                  <p className="border-l-2 border-[#FEC926] pl-3 text-xs text-stone-600 dark:text-neutral-400">
                    El acceso web utiliza la cuenta vinculada de Microsoft Entra. El correo principal se usa para contacto y avisos.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={MODAL_LABEL}>Usuario local (opcional)</label>
                      <input value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} className={MODAL_FIELD} placeholder="ej. j.tovar" />
                    </div>
                    <div>
                      <label className={MODAL_LABEL}>{editingEmployee ? 'Nueva contraseña (opcional)' : 'Contraseña local (opcional)'}</label>
                      <input type="password" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className={MODAL_FIELD} placeholder={editingEmployee ? 'Sin cambio' : 'Opcional con Entra ID'} />
                    </div>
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
                  <label className={MODAL_LABEL}>Empresa (nombre completo)</label>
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
                  <button
                    key={eq.id}
                    type="button"
                    onClick={() => setSelectedEquipmentId(eq.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 px-1 py-2.5 text-left text-xs transition-colors hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FEC926] dark:hover:bg-white/[0.06]"
                    title="Ver información del equipo"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono font-semibold text-stone-950 dark:text-white">
                        {eq.hostname || 'SIN HOSTNAME'}
                      </div>
                      <div className="truncate font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                        S/N: {eq.serial} ({eq.marca} {eq.modelo})
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {eq.estado_nombre || 'Asignado'}
                      </span>
                      <ChevronRight className="h-4 w-4 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  </button>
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

      {selectedIdentityEmployee && (
        <Modal isOpen={Boolean(selectedIdentityEmployee)} onClose={() => setSelectedIdentityEmployee(null)}
          titleId="employee-entra-modal-title" className={`${MODAL_PANEL} max-w-lg`}>
          <ModalHeader title="Cuentas Microsoft" titleId="employee-entra-modal-title"
            subtitle={selectedIdentityEmployee.nombre} icon={UserCheck}
            onClose={() => setSelectedIdentityEmployee(null)} />
          <div className="space-y-4 p-5">
            {(selectedIdentityEmployee.identidades_entra || []).length ? (
              <div className="space-y-2">
                {(selectedIdentityEmployee.identidades_entra || []).map(identity => (
                  <p key={identity.object_id} className="break-all rounded-md bg-stone-50 p-2 font-mono text-xs dark:bg-neutral-800">
                    {identity.object_id}{identity.es_principal ? ' · Principal' : ''}
                  </p>
                ))}
              </div>
            ) : <p className="text-sm text-stone-600 dark:text-neutral-300">Aún no hay una cuenta vinculada.</p>}
            <div className="space-y-2 border-t border-stone-200 pt-4 dark:border-neutral-800">
              <label htmlFor="employee-entra-object-id" className={MODAL_LABEL}>Vincular otra cuenta por ID de objeto</label>
              <input id="employee-entra-object-id" className={MODAL_FIELD} value={entraObjectId}
                onChange={event => setEntraObjectId(event.target.value)} placeholder="ID de objeto de Entra" />
              <button type="button" className={MODAL_BTN_SECONDARY} onClick={handleLinkEntraIdentity}>Vincular cuenta</button>
              {entraLinkError && <p role="alert" className="text-xs text-red-600">{entraLinkError}</p>}
            </div>
          </div>
          <ModalFooter><button type="button" onClick={() => setSelectedIdentityEmployee(null)} className={MODAL_BTN_SECONDARY}>Cerrar</button></ModalFooter>
        </Modal>
      )}

      {selectedEmployeeDetail && selectedEquipmentId && (
        <EquipmentDetailModal
          equipmentId={selectedEquipmentId}
          token={token}
          onClose={() => setSelectedEquipmentId(null)}
        />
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
