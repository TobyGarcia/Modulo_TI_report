import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  Briefcase,
  Building2,
  CheckCircle2,
  Edit3,
  Layers,
  Lock,
  MapPin,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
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

export default function CatalogosView({ token }) {
  const [catalogos, setCatalogos] = useState({
    tipos_equipo: [],
    empresas: [],
    bases: [],
    areas: [],
    procedimientos_mantenimiento: []
  });
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState('tipos'); // 'tipos' | 'empresas' | 'bases' | 'areas' | 'procedimientos'
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Forms
  const [newTipo, setNewTipo] = useState({ nombre: '', descripcion: '', atributos: [] });
  const [newEmpresa, setNewEmpresa] = useState({ nombre: '', acronimo: '' });
  const [newBase, setNewBase] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newProcedure, setNewProcedure] = useState({ nombre: '', categoria: 'preventivo' });
  const [editingCatalog, setEditingCatalog] = useState(null);
  const [editForm, setEditForm] = useState({ nombre: '', descripcion: '', acronimo: '', categoria: 'preventivo' });
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchCatalogos = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/catalogos', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Error al cargar la información de catálogos');
      const data = await res.json();
      setCatalogos({
        tipos_equipo: Array.isArray(data.tipos_equipo) ? data.tipos_equipo : [],
        empresas: Array.isArray(data.empresas) ? data.empresas : [],
        bases: Array.isArray(data.bases) ? data.bases : [],
        areas: Array.isArray(data.areas) ? data.areas : [],
        procedimientos_mantenimiento: Array.isArray(data.procedimientos_mantenimiento) ? data.procedimientos_mantenimiento : []
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCatalogos();
  }, [token]);

  const showNotification = (msg, isError = false) => {
    if (isError) {
      setError(msg);
      setSuccess(null);
    } else {
      setSuccess(msg);
      setError(null);
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  // --- Handlers for Tipos ---
  const handleAddTipo = async (e) => {
    e.preventDefault();
    if (!newTipo.nombre.trim()) return;
    const existing = catalogos.tipos_equipo.find(tipo =>
      tipo.nombre.trim().toLocaleLowerCase() === newTipo.nombre.trim().toLocaleLowerCase()
    );
    if (existing) {
      showNotification(`La categoría "${existing.nombre}" ya existe. Selecciónala en el modal de equipos para usarla.`, true);
      return;
    }
    try {
      const res = await fetch('/api/catalogos/tipos-equipo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(newTipo)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar tipo');
      setNewTipo({ nombre: '', descripcion: '', atributos: [] });
      showNotification('Categoría / Tipo de equipo añadido correctamente');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  const handleDeleteTipo = async (id, nombre) => {
    if (id === 1) {
      alert('No es posible eliminar la categoría predeterminada "Equipo de Cómputo".');
      return;
    }
    if (!window.confirm(`¿Estás seguro de eliminar la categoría "${nombre}"? Los equipos volverán a "Equipo de Cómputo" y se eliminará su tabla de atributos específicos.`)) return;

    try {
      const res = await fetch(`/api/catalogos/tipos-equipo/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar');
      showNotification('Categoría eliminada correctamente');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  // --- Handlers for Empresas ---
  const handleAddEmpresa = async (e) => {
    e.preventDefault();
    if (!newEmpresa.nombre.trim() || !/^[a-zA-Z]{3}$/.test(newEmpresa.acronimo.trim())) return;
    try {
      const res = await fetch('/api/catalogos/empresas', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(newEmpresa)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar empresa');
      setNewEmpresa({ nombre: '', acronimo: '' });
      showNotification('Empresa añadida al catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  const openEditCatalog = (type, item) => {
    setEditForm({ nombre: item.nombre || '', descripcion: item.descripcion || '', acronimo: item.acronimo || '', categoria: item.categoria || 'preventivo' });
    setEditingCatalog({ type, id: item.id });
  };

  const handleEditCatalog = async (e) => {
    e.preventDefault();
    if (!editingCatalog || !editForm.nombre.trim()) return;
    const { type, id } = editingCatalog;
    const payload = { nombre: editForm.nombre.trim() };
    if (type === 'empresas') {
      if (!/^[a-zA-Z]{3}$/.test(editForm.acronimo.trim())) {
        showNotification('El acrónimo debe tener exactamente 3 letras.', true);
        return;
      }
      payload.acronimo = editForm.acronimo.trim().toUpperCase();
    }
    if (type === 'tipos-equipo') payload.descripcion = editForm.descripcion.trim();
    if (type === 'procedimientos-mantenimiento') payload.categoria = editForm.categoria;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/catalogos/${type}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al actualizar');
      showNotification('Registro actualizado correctamente');
      setEditingCatalog(null);
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteEmpresa = async (id, nombre) => {
    if (!window.confirm(`¿Estás seguro de eliminar la empresa "${nombre}" del catálogo?`)) return;
    try {
      const res = await fetch(`/api/catalogos/empresas/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar');
      showNotification('Empresa eliminada del catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  // --- Handlers for Bases ---
  const handleAddBase = async (e) => {
    e.preventDefault();
    if (!newBase.trim()) return;
    try {
      const res = await fetch('/api/catalogos/bases', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ nombre: newBase })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar base');
      setNewBase('');
      showNotification('Base / Ciudad añadida al catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  const handleDeleteBase = async (id, nombre) => {
    if (!window.confirm(`¿Estás seguro de eliminar la base/ciudad "${nombre}" del catálogo?`)) return;
    try {
      const res = await fetch(`/api/catalogos/bases/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar');
      showNotification('Base / Ciudad eliminada del catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  // --- Handlers for Areas ---
  const handleAddArea = async (e) => {
    e.preventDefault();
    if (!newArea.trim()) return;
    try {
      const res = await fetch('/api/catalogos/areas', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ nombre: newArea })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar área');
      setNewArea('');
      showNotification('Área / Departamento añadido al catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  const handleDeleteArea = async (id, nombre) => {
    if (!window.confirm(`¿Estás seguro de eliminar el área "${nombre}" del catálogo?`)) return;
    try {
      const res = await fetch(`/api/catalogos/areas/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar');
      showNotification('Área eliminada del catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  // --- Handlers for Maintenance Procedures ---
  const handleAddProcedure = async (e) => {
    e.preventDefault();
    if (!newProcedure.nombre.trim()) return;
    try {
      const res = await fetch('/api/catalogos/procedimientos-mantenimiento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...newProcedure, nombre: newProcedure.nombre.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar el procedimiento');
      setNewProcedure({ nombre: '', categoria: 'preventivo' });
      showNotification('Procedimiento de mantenimiento añadido al catálogo');
      fetchCatalogos();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  const tabConfig = [
    { id: 'tipos', label: 'Categorías', listTitle: 'Categorías de equipo', formTitle: 'Añadir categoría de equipo', Icon: Layers, count: catalogos.tipos_equipo.length },
    { id: 'empresas', label: 'Empresas', listTitle: 'Empresas registradas', formTitle: 'Añadir nueva empresa', Icon: Building2, count: catalogos.empresas.length },
    { id: 'bases', label: 'Bases / Ciudades', listTitle: 'Bases y ciudades', formTitle: 'Añadir nueva base / ciudad', Icon: MapPin, count: catalogos.bases.length },
    { id: 'areas', label: 'Áreas', listTitle: 'Áreas y departamentos', formTitle: 'Añadir nueva área', Icon: Briefcase, count: catalogos.areas.length },
    { id: 'procedimientos', label: 'Procedimientos', listTitle: 'Procedimientos de mantenimiento', formTitle: 'Añadir procedimiento', Icon: Wrench, count: catalogos.procedimientos_mantenimiento.length },
  ];
  const currentTabMeta = tabConfig.find(t => t.id === activeSubTab) || tabConfig[0];
  const iconActionBtnClass =
    'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Encabezado editorial */}
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-stone-950 sm:text-2xl dark:text-white">
            Catálogos del sistema
          </h1>
          {!loading && (
            <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
              {currentTabMeta.count} {currentTabMeta.count === 1 ? 'registro' : 'registros'}
            </span>
          )}
        </div>
        <p className="text-xs text-stone-500 dark:text-neutral-400">
          Categorías de equipos, empresas, ubicaciones, áreas y procedimientos de mantenimiento
        </p>
      </header>

      {/* Alertas */}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Cerrar error"
            className="cursor-pointer rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {success && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{success}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccess(null)}
            aria-label="Cerrar aviso"
            className="cursor-pointer rounded p-0.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Pestañas planas con línea inferior */}
      <div className="border-b border-stone-200 dark:border-neutral-800">
        <div role="tablist" aria-label="Catálogos del sistema" className="-mb-px flex items-center gap-6 overflow-x-auto no-scrollbar">
          {tabConfig.map((tab) => {
            const TabIcon = tab.Icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveSubTab(tab.id)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
                  isActive
                    ? 'border-[#FEC926] text-stone-950 dark:text-white'
                    : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                <TabIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] font-normal tabular-nums text-stone-400 dark:text-neutral-500">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-stone-200 bg-white py-16 text-xs text-stone-500 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-400">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
          <span>Cargando catálogos…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Formulario de alta */}
          <section className="h-fit space-y-4 rounded-lg border border-stone-200 bg-white p-5 lg:col-span-4 dark:border-neutral-800 dark:bg-[#141416]">
            <h2 className="flex items-center gap-2 border-b border-stone-200 pb-3 text-sm font-semibold text-stone-950 dark:border-neutral-800 dark:text-white">
              <Plus className="h-4 w-4 text-amber-700 dark:text-[#FEC926]" strokeWidth={2} aria-hidden="true" />
              <span>{currentTabMeta.formTitle}</span>
            </h2>

            {activeSubTab === 'tipos' && (
              <form onSubmit={handleAddTipo} className="space-y-4">
                <div>
                  <label className={MODAL_LABEL}>Nombre de la categoría *</label>
                  <input
                    type="text"
                    required
                    value={newTipo.nombre}
                    onChange={(e) => setNewTipo({ ...newTipo, nombre: e.target.value })}
                    placeholder="Ej. Impresora / Multifuncional"
                    className={MODAL_FIELD}
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Descripción (opcional)</label>
                  <textarea
                    rows={2}
                    value={newTipo.descripcion}
                    onChange={(e) => setNewTipo({ ...newTipo, descripcion: e.target.value })}
                    placeholder="Ej. Impresoras láser, térmicas y multifuncionales"
                    className={`${MODAL_FIELD} resize-y`}
                  />
                </div>
                <div className="space-y-2.5 border-t border-stone-200 pt-3.5 dark:border-neutral-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className={MODAL_SECTION_TITLE}>Atributos específicos</span>
                    <button
                      type="button"
                      onClick={() => setNewTipo(prev => ({ ...prev, atributos: [...prev.atributos, { nombre: '', tipo: 'texto', requerido: false }] }))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                    >
                      <Plus className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                      <span>Atributo</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-neutral-400">
                    Se creará una tabla exclusiva para esta categoría con estos campos.
                  </p>
                  {newTipo.atributos.map((attribute, index) => (
                    <div key={index} className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                      <input
                        required
                        value={attribute.nombre}
                        placeholder="Ej. Capacidad de tóner"
                        onChange={(e) => setNewTipo(prev => ({ ...prev, atributos: prev.atributos.map((item, i) => i === index ? { ...item, nombre: e.target.value } : item) }))}
                        className={`${MODAL_FIELD} min-w-0 px-2.5 py-1.5 text-xs`}
                      />
                      <select
                        value={attribute.tipo}
                        onChange={(e) => setNewTipo(prev => ({ ...prev, atributos: prev.atributos.map((item, i) => i === index ? { ...item, tipo: e.target.value } : item) }))}
                        className="rounded-md border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-900 outline-none focus:border-stone-950 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926]"
                      >
                        <option value="texto">Texto</option>
                        <option value="numero">Número</option>
                        <option value="fecha">Fecha</option>
                        <option value="si_no">Sí / No</option>
                      </select>
                      <div className="flex items-center gap-1.5">
                        <label title="Obligatorio" className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-stone-600 dark:text-neutral-400">
                          <input
                            type="checkbox"
                            checked={attribute.requerido}
                            onChange={(e) => setNewTipo(prev => ({ ...prev, atributos: prev.atributos.map((item, i) => i === index ? { ...item, requerido: e.target.checked } : item) }))}
                            className="accent-[#FEC926]"
                          />
                          *
                        </label>
                        <button
                          type="button"
                          title="Quitar atributo"
                          aria-label="Quitar atributo"
                          onClick={() => setNewTipo(prev => ({ ...prev, atributos: prev.atributos.filter((_, i) => i !== index) }))}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-stone-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button type="submit" className={`${MODAL_BTN_PRIMARY} w-full`}>
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Guardar categoría</span>
                </button>
              </form>
            )}

            {activeSubTab === 'empresas' && (
              <form onSubmit={handleAddEmpresa} className="space-y-4">
                <div>
                  <label className={MODAL_LABEL}>Nombre completo de la empresa *</label>
                  <input
                    type="text"
                    required
                    value={newEmpresa.nombre}
                    onChange={(e) => setNewEmpresa({ ...newEmpresa, nombre: e.target.value })}
                    placeholder="Ej. ITZ OIL & GAS"
                    className={MODAL_FIELD}
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Acrónimo para equipos (3 letras) *</label>
                  <input
                    type="text"
                    required
                    maxLength="3"
                    value={newEmpresa.acronimo}
                    onChange={(e) => setNewEmpresa({ ...newEmpresa, acronimo: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
                    placeholder="Ej. ITZ"
                    className={`${MODAL_FIELD} font-mono uppercase`}
                  />
                  <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                    Se mostrará solo en los equipos asociados a esta empresa.
                  </p>
                </div>
                <button type="submit" className={`${MODAL_BTN_PRIMARY} w-full`}>
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Guardar empresa</span>
                </button>
              </form>
            )}

            {activeSubTab === 'bases' && (
              <form onSubmit={handleAddBase} className="space-y-4">
                <div>
                  <label className={MODAL_LABEL}>Nombre de la base / ciudad *</label>
                  <input
                    type="text"
                    required
                    value={newBase}
                    onChange={(e) => setNewBase(e.target.value)}
                    placeholder="Ej. Ciudad del Carmen, Campeche"
                    className={MODAL_FIELD}
                  />
                </div>
                <button type="submit" className={`${MODAL_BTN_PRIMARY} w-full`}>
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Guardar base / ciudad</span>
                </button>
              </form>
            )}

            {activeSubTab === 'areas' && (
              <form onSubmit={handleAddArea} className="space-y-4">
                <div>
                  <label className={MODAL_LABEL}>Nombre del área / departamento *</label>
                  <input
                    type="text"
                    required
                    value={newArea}
                    onChange={(e) => setNewArea(e.target.value)}
                    placeholder="Ej. Telecomunicaciones"
                    className={MODAL_FIELD}
                  />
                </div>
                <button type="submit" className={`${MODAL_BTN_PRIMARY} w-full`}>
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Guardar área</span>
                </button>
              </form>
            )}

            {activeSubTab === 'procedimientos' && (
              <form onSubmit={handleAddProcedure} className="space-y-4">
                <div>
                  <label className={MODAL_LABEL}>Nombre del procedimiento *</label>
                  <input
                    type="text"
                    required
                    maxLength="150"
                    value={newProcedure.nombre}
                    onChange={(e) => setNewProcedure({ ...newProcedure, nombre: e.target.value })}
                    placeholder="Ej. Limpieza interna de laptop"
                    className={MODAL_FIELD}
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Categoría *</label>
                  <select
                    value={newProcedure.categoria}
                    onChange={(e) => setNewProcedure({ ...newProcedure, categoria: e.target.value })}
                    className={MODAL_FIELD}
                  >
                    <option value="preventivo">Preventivo</option>
                    <option value="correctivo">Correctivo</option>
                    <option value="especializado">Especializado</option>
                  </select>
                </div>
                <p className="border-l-2 border-[#FEC926] pl-3 text-xs text-stone-600 dark:text-neutral-400">
                  Después puedes asociar el procedimiento a una receta de insumos en el módulo de Insumos.
                </p>
                <button type="submit" className={`${MODAL_BTN_PRIMARY} w-full`}>
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Guardar procedimiento</span>
                </button>
              </form>
            )}
          </section>

          {/* Lista de registros */}
          <section className="overflow-hidden rounded-lg border border-stone-200 bg-white lg:col-span-8 dark:border-neutral-800 dark:bg-[#141416]">
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                {currentTabMeta.listTitle}
              </h2>
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {currentTabMeta.count}
              </span>
            </div>

            <div className="max-h-[560px] divide-y divide-stone-200 overflow-y-auto no-scrollbar dark:divide-neutral-800/90">
              {activeSubTab === 'tipos' && (
                catalogos.tipos_equipo.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    No hay tipos de equipo registrados.
                  </p>
                ) : (
                  catalogos.tipos_equipo.map(item => (
                    <div key={item.id} className="flex items-start justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Layers className="h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                          <span className="text-sm font-semibold text-stone-950 dark:text-white">{item.nombre}</span>
                          {item.id === 1 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                              <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              <span>Predeterminado</span>
                            </span>
                          )}
                        </div>
                        {item.descripcion && (
                          <p className="mt-1 pl-6 text-xs text-stone-500 dark:text-neutral-400">{item.descripcion}</p>
                        )}
                        <p className="mt-1 pl-6 font-mono text-[11px] text-stone-400 dark:text-neutral-500">
                          {item.tabla_detalle || `equipos_categoria_${item.id}`} · {item.atributos?.length || 0} {item.atributos?.length === 1 ? 'atributo' : 'atributos'}
                        </p>
                      </div>
                      {item.id !== 1 ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditCatalog('tipos-equipo', item)}
                            className={iconActionBtnClass}
                            title="Editar categoría"
                            aria-label={`Editar ${item.nombre}`}
                          >
                            <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTipo(item.id, item.nombre)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            title="Eliminar categoría"
                            aria-label={`Eliminar ${item.nombre}`}
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <span className="shrink-0 text-xs text-stone-400 dark:text-neutral-500">Sistema</span>
                      )}
                    </div>
                  ))
                )
              )}

              {activeSubTab === 'empresas' && (
                catalogos.empresas.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    No hay empresas registradas en el catálogo.
                  </p>
                ) : (
                  catalogos.empresas.map(item => (
                    <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                      <div className="flex min-w-0 items-center gap-3">
                        <Building2 className="h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-stone-950 dark:text-white">{item.nombre}</div>
                          <p className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            Acrónimo: {item.acronimo || 'Sin definir'}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCatalog('empresas', item)}
                          className={iconActionBtnClass}
                          title="Editar empresa"
                          aria-label={`Editar ${item.nombre}`}
                        >
                          <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEmpresa(item.id, item.nombre)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          title="Eliminar empresa"
                          aria-label={`Eliminar ${item.nombre}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))
                )
              )}

              {activeSubTab === 'bases' && (
                catalogos.bases.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    No hay bases o ciudades registradas.
                  </p>
                ) : (
                  catalogos.bases.map(item => (
                    <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                      <div className="flex min-w-0 items-center gap-3">
                        <MapPin className="h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate text-sm font-semibold text-stone-950 dark:text-white">{item.nombre}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCatalog('bases', item)}
                          className={iconActionBtnClass}
                          title="Editar base / ciudad"
                          aria-label={`Editar ${item.nombre}`}
                        >
                          <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBase(item.id, item.nombre)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          title="Eliminar base / ciudad"
                          aria-label={`Eliminar ${item.nombre}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))
                )
              )}

              {activeSubTab === 'areas' && (
                catalogos.areas.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    No hay áreas registradas.
                  </p>
                ) : (
                  catalogos.areas.map(item => (
                    <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                      <div className="flex min-w-0 items-center gap-3">
                        <Briefcase className="h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate text-sm font-semibold text-stone-950 dark:text-white">{item.nombre}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCatalog('areas', item)}
                          className={iconActionBtnClass}
                          title="Editar área"
                          aria-label={`Editar ${item.nombre}`}
                        >
                          <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteArea(item.id, item.nombre)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          title="Eliminar área"
                          aria-label={`Eliminar ${item.nombre}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))
                )
              )}

              {activeSubTab === 'procedimientos' && (
                catalogos.procedimientos_mantenimiento.length === 0 ? (
                  <p className="px-6 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                    No hay procedimientos de mantenimiento registrados.
                  </p>
                ) : (
                  catalogos.procedimientos_mantenimiento.map(item => (
                    <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                      <div className="flex min-w-0 items-center gap-3">
                        <Wrench className="h-4 w-4 shrink-0 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-stone-950 dark:text-white">{item.nombre}</div>
                          <p className="text-xs capitalize text-stone-500 dark:text-neutral-400">{item.categoria}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditCatalog('procedimientos-mantenimiento', item)}
                        className={iconActionBtnClass}
                        title="Editar procedimiento"
                        aria-label={`Editar ${item.nombre}`}
                      >
                        <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )
              )}
            </div>
          </section>
        </div>
      )}

      {editingCatalog && (
        <Modal
          isOpen={Boolean(editingCatalog)}
          onClose={() => setEditingCatalog(null)}
          titleId="catalog-edit-modal-title"
          className={`${MODAL_PANEL} max-w-md`}
        >
          <ModalHeader
            title={`Editar ${editingCatalog.type === 'tipos-equipo' ? 'categoría' : editingCatalog.type === 'empresas' ? 'empresa' : editingCatalog.type === 'bases' ? 'base / ciudad' : editingCatalog.type === 'procedimientos-mantenimiento' ? 'procedimiento' : 'área'}`}
            titleId="catalog-edit-modal-title"
            subtitle="Actualiza la información y guarda los cambios"
            icon={Edit3}
            onClose={() => setEditingCatalog(null)}
          />

          <form onSubmit={handleEditCatalog} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div>
                <label className={MODAL_LABEL}>
                  {editingCatalog.type === 'empresas' ? 'Nombre completo de la empresa *' : 'Nombre *'}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={editForm.nombre}
                  onChange={(e) => setEditForm({ ...editForm, nombre: e.target.value })}
                  className={MODAL_FIELD}
                />
              </div>

              {editingCatalog.type === 'empresas' && (
                <div>
                  <label className={MODAL_LABEL}>Acrónimo para equipos (3 letras) *</label>
                  <input
                    type="text"
                    required
                    maxLength={3}
                    value={editForm.acronimo}
                    onChange={(e) => setEditForm({ ...editForm, acronimo: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
                    className={`${MODAL_FIELD} font-mono uppercase`}
                  />
                  <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                    Solo se mostrará en los equipos asociados a esta empresa.
                  </p>
                </div>
              )}

              {editingCatalog.type === 'tipos-equipo' && (
                <div>
                  <label className={MODAL_LABEL}>Descripción (opcional)</label>
                  <textarea
                    rows={3}
                    value={editForm.descripcion}
                    onChange={(e) => setEditForm({ ...editForm, descripcion: e.target.value })}
                    className={`${MODAL_FIELD} resize-y`}
                  />
                </div>
              )}

              {editingCatalog.type === 'procedimientos-mantenimiento' && (
                <div>
                  <label className={MODAL_LABEL}>Categoría *</label>
                  <select
                    value={editForm.categoria}
                    onChange={(e) => setEditForm({ ...editForm, categoria: e.target.value })}
                    className={MODAL_FIELD}
                  >
                    <option value="preventivo">Preventivo</option>
                    <option value="correctivo">Correctivo</option>
                    <option value="especializado">Especializado</option>
                  </select>
                </div>
              )}
            </div>

            <ModalFooter>
              <button type="button" onClick={() => setEditingCatalog(null)} className={MODAL_BTN_SECONDARY}>
                Cancelar
              </button>
              <button type="submit" disabled={savingEdit} className={MODAL_BTN_PRIMARY}>
                {savingEdit ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}
    </div>
  );
}
