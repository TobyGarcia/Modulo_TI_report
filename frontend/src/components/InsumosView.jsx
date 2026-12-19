import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Package,
  Plus,
  Search,
  Edit,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  FileSpreadsheet,
  Layers,
  BookOpen,
  TrendingUp,
  Filter,
  Calendar,
  Building2,
  ArrowUpRight,
  ArrowDownLeft,
  Boxes,
  Info,
  Wrench,
  X
} from 'lucide-react';
import { getAuthToken } from '../utils/authStorage';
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

const PRESET_CATEGORIAS = [
  'General',
  'Limpieza y Mantenimiento',
  'Pastas y Disipadores Térmicos',
  'Componentes y Refacciones',
  'Cables y Conectores',
  'Consumibles e Impresión',
  'Herramientas y Accesorios',
  'Redes y Comunicaciones'
];

const PRESET_UNIDADES_MEDIDA = [
  'Pza',
  'ml',
  'L',
  'g',
  'kg',
  'Lata',
  'Bote / Frasco',
  'Caja / Paquete',
  'Metro',
  'Kit'
];

export default function InsumosView({ token: tokenProp, user }) {
  const [activeTab, setActiveTab] = useState('inventario'); // 'inventario' | 'recetas' | 'reportes' | 'movimientos'

  // Token robusto (prop > authStorage > token)
  const token = tokenProp || getAuthToken() || localStorage.getItem('token');

  // Estados del inventario de insumos
  const [insumos, setInsumos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState('');
  const [solobajoStock, setSoloBajoStock] = useState(false);
  const [centroStock, setCentroStock] = useState('PERU');

  // Estados de Modales
  const [showInsumoModal, setShowInsumoModal] = useState(false);
  const [editingInsumo, setEditingInsumo] = useState(null);
  const [insumoForm, setInsumoForm] = useState({
    codigo: '',
    nombre: '',
    descripcion: '',
    categoria: 'General',
    unidad_medida: 'Pza',
    presentacion: 1.0,
    stock_actual: 0,
    stock_minimo: 1
  });

  const [showReabastecerModal, setShowReabastecerModal] = useState(false);
  const [reabastecerItem, setReabastecerItem] = useState(null);
  const [reabastecerForm, setReabastecerForm] = useState({
    cantidad: 1,
    motivo: 'Reabastecimiento de inventario'
  });

  // Estados de Recetas
  const [recetas, setRecetas] = useState([]);
  const [servicios, setServicios] = useState([]);
  const [servicioNombre, setServicioNombre] = useState('');
  const [servicioCategoria, setServicioCategoria] = useState('preventivo');
  const [loadingRecetas, setLoadingRecetas] = useState(false);
  const [showRecetaModal, setShowRecetaModal] = useState(false);
  const [editingReceta, setEditingReceta] = useState(null);
  const [recetaForm, setRecetaForm] = useState({
    nombre: '',
    tipo_mantenimiento: 'preventivo',
    descripcion: '',
    insumos: [] // [{ insumo_id, cantidad }]
  });

  // Estados del Reporte de Consumo / Control por Área
  const [reporteData, setReporteData] = useState(null);
  const [loadingReporte, setLoadingReporte] = useState(false);
  const [errorReporte, setErrorReporte] = useState('');
  const reporteRequest = useRef(null);
  useEffect(() => () => reporteRequest.current?.abort(), []);
  const [filtrosReporte, setFiltrosReporte] = useState({
    fecha_inicio: '',
    fecha_fin: '',
    area: '',
    empresa: '',
    tipo_mantenimiento: '',
    centro_reporte: ''
  });

  // Estados del Historial de Movimientos
  const [movimientos, setMovimientos] = useState([]);
  const [loadingMovimientos, setLoadingMovimientos] = useState(false);

  const fetchInsumos = async () => {
    try {
      setLoading(true);
      const queryParams = new URLSearchParams();
      if (searchQuery) queryParams.append('q', searchQuery);
      if (categoriaFilter) queryParams.append('categoria', categoriaFilter);
      if (solobajoStock) queryParams.append('bajo_stock', 'true');
      queryParams.append('centro_stock_id', centroStock);

      const res = await fetch(`/api/insumos?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setInsumos(data);
      }
    } catch (err) {
      console.error('Error al cargar insumos:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchRecetas = async () => {
    try {
      setLoadingRecetas(true);
      const res = await fetch('/api/insumos/recetas/list', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setRecetas(data);
      }
      const serviciosRes = await fetch('/api/insumos/servicios/list', { headers: { Authorization: `Bearer ${token}` } });
      if (serviciosRes.ok) setServicios(await serviciosRes.json());
    } catch (err) {
      console.error('Error al cargar recetas:', err);
    } finally {
      setLoadingRecetas(false);
    }
  };

  const crearServicio = async (event) => {
    event.preventDefault();
    try {
      const res = await fetch('/api/insumos/servicios/list', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: servicioNombre, categoria: servicioCategoria }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo crear el servicio');
      setServicioNombre('');
      await fetchRecetas();
    } catch (err) { alert(err.message); }
  };

  const fetchReporteConsumo = async () => {
    reporteRequest.current?.abort();
    const controller = new AbortController();
    reporteRequest.current = controller;
    try {
      setLoadingReporte(true);
      setErrorReporte('');
      const queryParams = new URLSearchParams();
      if (filtrosReporte.fecha_inicio) queryParams.append('fecha_inicio', filtrosReporte.fecha_inicio);
      if (filtrosReporte.fecha_fin) queryParams.append('fecha_fin', filtrosReporte.fecha_fin);
      if (filtrosReporte.area) queryParams.append('area', filtrosReporte.area);
      if (filtrosReporte.empresa) queryParams.append('empresa', filtrosReporte.empresa);
      if (filtrosReporte.tipo_mantenimiento) queryParams.append('tipo_mantenimiento', filtrosReporte.tipo_mantenimiento);
      if (filtrosReporte.centro_reporte) queryParams.append('centro_reporte', filtrosReporte.centro_reporte);

      const res = await fetch(`/api/insumos/reportes/consumo?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }, signal: controller.signal
      });
      if (!res.ok) throw new Error('No fue posible generar el reporte de consumo.');
      const data = await res.json();
      if (!controller.signal.aborted) setReporteData(data);
    } catch (err) {
      if (controller.signal.aborted) return;
      setReporteData(null);
      setErrorReporte('No fue posible generar el reporte de consumo.');
      console.error('Error al cargar reporte:', err);
    } finally {
      if (reporteRequest.current === controller) setLoadingReporte(false);
    }
  };

  const fetchMovimientos = async () => {
    try {
      setLoadingMovimientos(true);
      const res = await fetch('/api/insumos/historial/movimientos', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMovimientos(data);
      }
    } catch (err) {
      console.error('Error al cargar movimientos:', err);
    } finally {
      setLoadingMovimientos(false);
    }
  };

  useEffect(() => {
    fetchInsumos();
  }, [searchQuery, categoriaFilter, solobajoStock, centroStock]);

  useEffect(() => {
    if (activeTab === 'recetas') fetchRecetas();
    if (activeTab === 'reportes') fetchReporteConsumo();
    if (activeTab === 'movimientos') fetchMovimientos();
  }, [activeTab]);

  // Obtener categorías únicas para filtro
  const categoriasUnicas = useMemo(() => {
    const set = new Set([...PRESET_CATEGORIAS, ...insumos.map((i) => i.categoria).filter(Boolean)]);
    return Array.from(set);
  }, [insumos]);

  // Contadores rápidos
  const totalBajoStockCount = useMemo(() => {
    return insumos.filter((i) => parseFloat(i.stock_actual) <= parseFloat(i.stock_minimo)).length;
  }, [insumos]);

  // -------------------------------------------------------------
  // HANDLERS INSUMOS
  // -------------------------------------------------------------
  const handleOpenAddInsumo = () => {
    setEditingInsumo(null);
    setInsumoForm({
      codigo: '',
      nombre: '',
      descripcion: '',
      categoria: 'General',
      unidad_medida: 'Pza',
      presentacion: 1.0,
      stock_actual: 0,
      stock_minimo: 1
    });
    setShowInsumoModal(true);
  };

  const handleOpenEditInsumo = (item) => {
    setEditingInsumo(item);
    setInsumoForm({
      codigo: item.codigo || '',
      nombre: item.nombre || '',
      descripcion: item.descripcion || '',
      categoria: item.categoria || 'General',
      unidad_medida: item.unidad_medida || 'Pza',
      presentacion: item.presentacion || 1.0,
      stock_actual: item.stock_actual || 0,
      stock_minimo: item.stock_minimo || 1
    });
    setShowInsumoModal(true);
  };

  const handleSaveInsumo = async (e) => {
    e.preventDefault();
    try {
      const url = editingInsumo ? `/api/insumos/${editingInsumo.id}` : '/api/insumos';
      const method = editingInsumo ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ ...insumoForm, centro_stock_id: centroStock })
      });

      if (res.ok) {
        setShowInsumoModal(false);
        fetchInsumos();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || `Error ${res.status}: No se pudo guardar el insumo`);
      }
    } catch (err) {
      console.error('Error al guardar insumo:', err);
      alert('Error de comunicación con el servidor: ' + (err.message || err));
    }
  };

  const handleDeleteInsumo = async (id) => {
    if (!window.confirm('¿Está seguro de eliminar/desactivar este insumo?')) return;
    try {
      const res = await fetch(`/api/insumos/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchInsumos();
      } else {
        const errData = await res.json();
        alert(errData.error || 'Error al eliminar insumo');
      }
    } catch (err) {
      console.error('Error al eliminar insumo:', err);
    }
  };

  // Reabastecimiento
  const handleOpenReabastecer = (item) => {
    setReabastecerItem(item);
    setReabastecerForm({ cantidad: 1, modo_cantidad: 'unidades', numero_lote: '', proveedor: '', fecha_caducidad: '', motivo: 'Reabastecimiento de inventario' });
    setShowReabastecerModal(true);
  };

  const handleSaveReabastecer = async (e) => {
    e.preventDefault();
    if (!reabastecerItem) return;
    try {
      const res = await fetch(`/api/insumos/${reabastecerItem.id}/reabastecer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ ...reabastecerForm, centro_stock_id: centroStock })
      });

      if (res.ok) {
        setShowReabastecerModal(false);
        fetchInsumos();
      } else {
        const errData = await res.json();
        alert(errData.error || 'Error al reabastecer');
      }
    } catch (err) {
      console.error('Error al reabastecer:', err);
    }
  };

  // -------------------------------------------------------------
  // HANDLERS RECETAS
  // -------------------------------------------------------------
  const handleOpenAddReceta = () => {
    setEditingReceta(null);
    setRecetaForm({
      nombre: '',
      tipo_mantenimiento: 'preventivo',
      servicio_id: '',
      descripcion: '',
      insumos: []
    });
    setShowRecetaModal(true);
  };

  const handleOpenEditReceta = (receta) => {
    setEditingReceta(receta);
    setRecetaForm({
      nombre: receta.nombre || '',
      tipo_mantenimiento: receta.tipo_mantenimiento || 'preventivo',
      servicio_id: receta.servicio_id || '',
      descripcion: receta.descripcion || '',
      insumos: (receta.insumos || []).map((i) => ({
        insumo_id: i.insumo_id,
        cantidad: i.cantidad
      }))
    });
    setShowRecetaModal(true);
  };

  const handleAddInsumoToReceta = () => {
    if (insumos.length === 0) return;
    const firstInsumoId = insumos[0].id;
    setRecetaForm((prev) => ({
      ...prev,
      insumos: [...prev.insumos, { insumo_id: firstInsumoId, cantidad: 1 }]
    }));
  };

  const handleRemoveInsumoFromReceta = (index) => {
    setRecetaForm((prev) => ({
      ...prev,
      insumos: prev.insumos.filter((_, idx) => idx !== index)
    }));
  };

  const handleInsumoChangeInReceta = (index, field, value) => {
    setRecetaForm((prev) => {
      const updated = [...prev.insumos];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, insumos: updated };
    });
  };

  const handleSaveReceta = async (e) => {
    e.preventDefault();
    try {
      const url = editingReceta
        ? `/api/insumos/recetas/list/${editingReceta.id}`
        : '/api/insumos/recetas/list';
      const method = editingReceta ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(recetaForm)
      });

      if (res.ok) {
        setShowRecetaModal(false);
        fetchRecetas();
      } else {
        const errData = await res.json();
        alert(errData.error || 'Error al guardar receta');
      }
    } catch (err) {
      console.error('Error al guardar receta:', err);
    }
  };

  const handleDeleteReceta = async (id) => {
    if (!window.confirm('¿Desea eliminar esta receta de mantenimiento?')) return;
    try {
      const res = await fetch(`/api/insumos/recetas/list/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchRecetas();
      }
    } catch (err) {
      console.error('Error al eliminar receta:', err);
    }
  };

  // -------------------------------------------------------------
  // RENDERIZADO
  // -------------------------------------------------------------
  const filterSelectClass =
    'w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-900 outline-none transition-colors focus:border-stone-950 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-100 dark:focus:border-[#FEC926]';
  const iconActionBtnClass =
    'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white';

  const headerCount =
    activeTab === 'inventario'
      ? `${insumos.length} ${insumos.length === 1 ? 'insumo' : 'insumos'}`
      : activeTab === 'recetas'
      ? `${recetas.length} ${recetas.length === 1 ? 'receta' : 'recetas'}`
      : activeTab === 'movimientos'
      ? `${movimientos.length} ${movimientos.length === 1 ? 'movimiento' : 'movimientos'}`
      : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Encabezado editorial */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-stone-950 sm:text-2xl dark:text-white">
              Insumos y consumibles
            </h1>
            {headerCount && (
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {headerCount}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
            Stock por base, recetas de mantenimiento y bitácora de consumos
          </p>
        </div>

        {activeTab === 'inventario' && (
          <button
            type="button"
            onClick={handleOpenAddInsumo}
            className={`${MODAL_BTN_PRIMARY} w-full sm:w-auto`}
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Nuevo insumo</span>
          </button>
        )}

        {activeTab === 'recetas' && (
          <button
            type="button"
            onClick={handleOpenAddReceta}
            className={`${MODAL_BTN_PRIMARY} w-full sm:w-auto`}
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Nueva receta</span>
          </button>
        )}
      </header>

      {/* Pestañas planas con línea inferior */}
      <div className="border-b border-stone-200 dark:border-neutral-800">
        <div role="tablist" aria-label="Secciones de insumos" className="-mb-px flex items-center gap-6 overflow-x-auto no-scrollbar">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'inventario'}
            onClick={() => setActiveTab('inventario')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'inventario'
                ? 'border-[#FEC926] text-stone-950 dark:text-white'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <Boxes className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Materiales</span>
            {totalBajoStockCount > 0 && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-red-600 dark:text-red-400">
                <AlertTriangle className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                {totalBajoStockCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'recetas'}
            onClick={() => setActiveTab('recetas')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'recetas'
                ? 'border-[#FEC926] text-stone-950 dark:text-white'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Recetas</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reportes'}
            onClick={() => setActiveTab('reportes')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'reportes'
                ? 'border-[#FEC926] text-stone-950 dark:text-white'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <TrendingUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Consumos por área</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'movimientos'}
            onClick={() => setActiveTab('movimientos')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'movimientos'
                ? 'border-[#FEC926] text-stone-950 dark:text-white'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <Layers className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Movimientos</span>
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* PESTAÑA 1: INVENTARIO DE INSUMOS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'inventario' && (
        <div className="space-y-4">
          {/* Barra de filtros */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-1 lg:flex-wrap lg:items-center">
              <div className="relative min-w-0 sm:col-span-2 lg:w-72 lg:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Buscar por código o nombre…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-md border border-stone-300 bg-white py-2 pl-9 pr-8 text-xs text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-950 sm:text-sm dark:border-neutral-800 dark:bg-[#141416] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-stone-400 hover:text-stone-900 dark:text-neutral-500 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="lg:w-52">
                <select
                  aria-label="Filtrar por categoría"
                  value={categoriaFilter}
                  onChange={(e) => setCategoriaFilter(e.target.value)}
                  className={filterSelectClass}
                >
                  <option value="">Todas las categorías</option>
                  {categoriasUnicas.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:w-36">
                <select
                  aria-label="Base de almacén"
                  value={centroStock}
                  onChange={(e) => setCentroStock(e.target.value)}
                  className={filterSelectClass}
                >
                  <option value="PERU">Base Perú</option>
                  <option value="YL">Base YL</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={solobajoStock}
              onClick={() => setSoloBajoStock(!solobajoStock)}
              className="inline-flex cursor-pointer items-center justify-between gap-2.5 self-start rounded-md border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 lg:self-auto dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-300 dark:hover:bg-white/[0.04]"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className={`h-3.5 w-3.5 ${solobajoStock ? 'text-red-600 dark:text-red-400' : 'text-stone-400 dark:text-neutral-500'}`} strokeWidth={1.75} aria-hidden="true" />
                <span>Solo bajo stock</span>
              </span>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  solobajoStock ? 'bg-red-500' : 'bg-stone-300 dark:bg-neutral-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                    solobajoStock ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Superficie principal de materiales */}
          <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center text-xs text-stone-500 dark:text-neutral-400">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
                <span>Cargando insumos…</span>
              </div>
            ) : insumos.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <Package className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
                <p className="text-sm font-medium text-stone-900 dark:text-white">Sin insumos registrados</p>
                <p className="text-xs text-stone-500 dark:text-neutral-400">
                  No se encontraron materiales en {centroStock === 'PERU' ? 'Base Perú' : 'Base YL'} con los filtros actuales.
                </p>
              </div>
            ) : (
              <>
                {/* Móvil y tablet (< lg) */}
                <div className="divide-y divide-stone-200 lg:hidden dark:divide-neutral-800">
                  {insumos.map((item) => {
                    const stockVal = parseFloat(item.stock_actual);
                    const minVal = parseFloat(item.stock_minimo);
                    const esBajo = stockVal <= minVal;
                    const esAgotado = stockVal === 0;

                    return (
                      <article key={item.id} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                              {item.codigo} · {item.categoria}
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-stone-950 dark:text-white">
                              {item.nombre}
                            </p>
                            {item.descripcion && (
                              <p className="mt-0.5 line-clamp-1 text-xs text-stone-500 dark:text-neutral-400">
                                {item.descripcion}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0 text-right">
                            {esAgotado ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Agotado</span>
                              </span>
                            ) : esBajo ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-[#FEC926]">
                                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Reabastecer</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                <span>Suficiente</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 border-t border-stone-100 pt-2.5 text-xs dark:border-neutral-800/80">
                          <div>
                            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">
                              Stock {centroStock === 'PERU' ? 'Perú' : 'YL'}
                            </span>
                            <span className={`font-mono text-sm font-semibold tabular-nums ${
                              esAgotado
                                ? 'text-red-600 dark:text-red-400'
                                : esBajo
                                ? 'text-amber-700 dark:text-[#FEC926]'
                                : 'text-stone-950 dark:text-white'
                            }`}>
                              {stockVal} {item.unidad_medida}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Mínimo</span>
                            <span className="font-mono text-sm tabular-nums text-stone-700 dark:text-neutral-300">
                              {minVal}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Presentación</span>
                            <span className="font-mono text-sm tabular-nums text-stone-700 dark:text-neutral-300">
                              {parseFloat(item.presentacion)} {item.unidad_medida}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                          <button
                            type="button"
                            onClick={() => handleOpenReabastecer(item)}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Reabastecer</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditInsumo(item)}
                              className={iconActionBtnClass}
                              title="Editar insumo"
                              aria-label={`Editar ${item.nombre}`}
                            >
                              <Edit className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteInsumo(item.id)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              title="Eliminar insumo"
                              aria-label={`Eliminar ${item.nombre}`}
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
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
                        <th className="px-4 py-3">Código</th>
                        <th className="px-4 py-3">Material / Insumo</th>
                        <th className="px-4 py-3">Categoría</th>
                        <th className="px-4 py-3">Medida</th>
                        <th className="px-4 py-3 text-right">Presentación</th>
                        <th className="px-4 py-3 text-right">Stock {centroStock === 'PERU' ? 'Perú' : 'YL'}</th>
                        <th className="px-4 py-3 text-right">Mínimo</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                      {insumos.map((item) => {
                        const stockVal = parseFloat(item.stock_actual);
                        const minVal = parseFloat(item.stock_minimo);
                        const esBajo = stockVal <= minVal;
                        const esAgotado = stockVal === 0;

                        return (
                          <tr key={item.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                            <td className="px-4 py-3.5 align-top whitespace-nowrap font-mono text-xs font-medium text-stone-600 dark:text-neutral-300">
                              {item.codigo}
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <div className="text-xs font-semibold text-stone-950 dark:text-white">{item.nombre}</div>
                              {item.descripcion && (
                                <div className="mt-0.5 max-w-xs truncate text-xs text-stone-500 dark:text-neutral-400">
                                  {item.descripcion}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 align-top text-xs text-stone-600 dark:text-neutral-400">
                              {item.categoria}
                            </td>
                            <td className="px-4 py-3.5 align-top font-mono text-xs text-stone-600 dark:text-neutral-400">
                              {item.unidad_medida}
                            </td>
                            <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-stone-700 dark:text-neutral-300">
                              {parseFloat(item.presentacion)}
                            </td>
                            <td className="px-4 py-3.5 align-top text-right font-mono text-sm font-semibold tabular-nums">
                              <span className={
                                esAgotado
                                  ? 'text-red-600 dark:text-red-400'
                                  : esBajo
                                  ? 'text-amber-700 dark:text-[#FEC926]'
                                  : 'text-stone-950 dark:text-white'
                              }>
                                {stockVal}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                              {minVal}
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              {esAgotado ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  <span>Agotado</span>
                                </span>
                              ) : esBajo ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-[#FEC926]">
                                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  <span>Reabastecer</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  <span>Suficiente</span>
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenReabastecer(item)}
                                  title="Reabastecer almacén (+ stock)"
                                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-stone-200 bg-transparent px-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                                >
                                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  <span>Entrada</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditInsumo(item)}
                                  title="Editar insumo"
                                  aria-label={`Editar ${item.nombre}`}
                                  className={iconActionBtnClass}
                                >
                                  <Edit className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteInsumo(item.id)}
                                  title="Eliminar / desactivar insumo"
                                  aria-label={`Eliminar ${item.nombre}`}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* PESTAÑA 2: RECETAS DE MANTENIMIENTO */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'recetas' && (
        <div className="space-y-5">
          <form
            onSubmit={crearServicio}
            className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-white p-4 sm:flex-row sm:items-end dark:border-neutral-800 dark:bg-[#141416]"
          >
            <div className="min-w-0 flex-1">
              <label className={MODAL_LABEL}>Nuevo tipo de servicio</label>
              <input
                required
                maxLength={150}
                value={servicioNombre}
                onChange={e => setServicioNombre(e.target.value)}
                placeholder="Ej. Limpieza interna y cambio de pasta térmica"
                className={MODAL_FIELD}
              />
            </div>
            <div className="sm:w-44">
              <label className={MODAL_LABEL}>Categoría</label>
              <select
                value={servicioCategoria}
                onChange={e => setServicioCategoria(e.target.value)}
                className={MODAL_FIELD}
              >
                <option value="preventivo">Preventivo</option>
                <option value="correctivo">Correctivo</option>
                <option value="especializado">Especializado</option>
              </select>
            </div>
            <button type="submit" className={`${MODAL_BTN_SECONDARY} shrink-0`}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Crear servicio</span>
            </button>
          </form>

          {loadingRecetas ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-stone-200 bg-white py-16 text-xs text-stone-500 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-400">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
              <span>Cargando recetas…</span>
            </div>
          ) : recetas.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-6 py-16 text-center dark:border-neutral-800 dark:bg-[#141416]">
              <BookOpen className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-medium text-stone-900 dark:text-white">No hay recetas registradas</p>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                Crea una plantilla para agilizar la captura de insumos en mantenimientos.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {recetas.map((receta) => (
                <article
                  key={receta.id}
                  className="flex flex-col justify-between rounded-lg border border-stone-200 bg-white p-5 transition-colors hover:border-stone-300 dark:border-neutral-800 dark:bg-[#141416] dark:hover:border-neutral-700"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium capitalize text-stone-500 dark:text-neutral-400">
                        <Wrench className="h-3.5 w-3.5 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                        <span>{receta.tipo_mantenimiento}</span>
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditReceta(receta)}
                          className={iconActionBtnClass}
                          title="Editar receta"
                          aria-label={`Editar ${receta.nombre}`}
                        >
                          <Edit className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReceta(receta.id)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          title="Eliminar receta"
                          aria-label={`Eliminar ${receta.nombre}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <h3 className="mt-2 text-sm font-semibold leading-snug text-stone-950 dark:text-white">
                      {receta.nombre}
                    </h3>
                    {receta.descripcion && (
                      <p className="mt-1 text-xs text-stone-500 dark:text-neutral-400">{receta.descripcion}</p>
                    )}

                    <div className="mt-4 border-t border-stone-200 pt-3 dark:border-neutral-800">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                        Materiales ({receta.insumos?.length || 0})
                      </p>
                      <ul className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                        {(receta.insumos || []).map((item) => (
                          <li
                            key={item.id || item.insumo_id}
                            className="flex items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0"
                          >
                            <span className="truncate font-medium text-stone-800 dark:text-neutral-200">
                              {item.insumo_nombre}
                            </span>
                            <span className="shrink-0 font-mono font-semibold tabular-nums text-stone-950 dark:text-[#FEC926]">
                              {parseFloat(item.cantidad)} {item.unidad_medida}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* PESTAÑA 3: CONSUMOS POR ÁREA & REPORTES */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'reportes' && (
        <div className="space-y-5">
          {/* Filtros del reporte */}
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-neutral-800 dark:bg-[#141416]">
            <div>
              <label className={MODAL_LABEL}>Fecha inicio</label>
              <input
                type="date"
                value={filtrosReporte.fecha_inicio}
                onChange={(e) => setFiltrosReporte({ ...filtrosReporte, fecha_inicio: e.target.value })}
                className={MODAL_FIELD}
              />
            </div>

            <div>
              <label className={MODAL_LABEL}>Fecha término</label>
              <input
                type="date"
                value={filtrosReporte.fecha_fin}
                onChange={(e) => setFiltrosReporte({ ...filtrosReporte, fecha_fin: e.target.value })}
                className={MODAL_FIELD}
              />
            </div>

            <div>
              <label className={MODAL_LABEL}>Tipo de mantenimiento</label>
              <select
                value={filtrosReporte.tipo_mantenimiento}
                onChange={(e) => setFiltrosReporte({ ...filtrosReporte, tipo_mantenimiento: e.target.value })}
                className={MODAL_FIELD}
              >
                <option value="">Todos los tipos</option>
                <option value="preventivo">Preventivo</option>
                <option value="correctivo">Correctivo</option>
              </select>
            </div>

            <div>
              <label htmlFor="centro-reporte" className={MODAL_LABEL}>Almacén</label>
              <select
                id="centro-reporte"
                value={filtrosReporte.centro_reporte}
                onChange={(e) => {
                  reporteRequest.current?.abort();
                  reporteRequest.current = null;
                  setLoadingReporte(false);
                  setReporteData(null);
                  setErrorReporte('');
                  setFiltrosReporte({ ...filtrosReporte, centro_reporte: e.target.value });
                }}
                className={MODAL_FIELD}
              >
                <option value="">Todos los almacenes</option>
                <option value="PERU">Base Perú</option>
                <option value="YL">Base YL</option>
                <option value="SIN_IDENTIFICAR">Sin identificar</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-2 lg:col-span-1">
              <button
                type="button"
                onClick={fetchReporteConsumo}
                className={`${MODAL_BTN_PRIMARY} w-full`}
              >
                <Filter className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Generar reporte</span>
              </button>
            </div>
          </div>

          {errorReporte && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {errorReporte}
            </p>
          )}

          {/* Resumen KPI plano */}
          {reporteData && (
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 dark:border-neutral-800 dark:bg-neutral-800">
              <div className="bg-white p-4 dark:bg-[#141416]">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                  <TrendingUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Mantenimientos con consumo</span>
                </span>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-white">
                  {reporteData.resumen?.total_mantenimientos || 0}
                </p>
              </div>
              <div className="bg-white p-4 dark:bg-[#141416]">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                  <Boxes className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Ítems de insumo utilizados</span>
                </span>
                <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-stone-950 dark:text-[#FEC926]">
                  {reporteData.resumen?.total_registros_consumo || 0}
                </p>
              </div>
            </div>
          )}

          {/* Tablas de desglose */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Consumo por área */}
            <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
              <div className="flex items-center gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
                <Building2 className="h-4 w-4 text-stone-500 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-neutral-200">
                  Consumo por área
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stone-200 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-2.5">Área</th>
                      <th className="px-4 py-2.5">Almacén</th>
                      <th className="px-4 py-2.5">Insumo</th>
                      <th className="px-4 py-2.5 text-right">Mant.</th>
                      <th className="px-4 py-2.5 text-right">Consumido</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-neutral-800">
                    {loadingReporte ? (
                      <tr>
                        <td colSpan="5" className="px-4 py-8 text-center text-stone-500 dark:text-neutral-400">
                          Cargando consumos por área…
                        </td>
                      </tr>
                    ) : !reporteData?.consumo_por_area || reporteData.consumo_por_area.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-4 py-8 text-center text-stone-500 dark:text-neutral-400">
                          {reporteData ? 'No hay consumos registrados con estos filtros.' : 'Selecciona los filtros y genera el reporte.'}
                        </td>
                      </tr>
                    ) : (
                      reporteData.consumo_por_area.map((row, idx) => (
                        <tr key={idx} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-semibold text-stone-950 dark:text-white">{row.area}</td>
                          <td className="px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {row.centro_stock_id === 'PERU' ? 'Base Perú' : row.centro_stock_id === 'YL' ? 'Base YL' : 'Sin identificar'}
                          </td>
                          <td className="px-4 py-3 text-stone-800 dark:text-neutral-200">{row.insumo_nombre}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-600 dark:text-neutral-400">
                            {row.mantenimientos_count}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-stone-950 dark:text-[#FEC926]">
                            {parseFloat(row.unidades_consumidas)} {row.unidad_medida}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Consumo por insumo */}
            <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
              <div className="flex items-center gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
                <Package className="h-4 w-4 text-stone-500 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-neutral-200">
                  Consumo por insumo
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stone-200 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-2.5">Código</th>
                      <th className="px-4 py-2.5">Almacén</th>
                      <th className="px-4 py-2.5">Insumo</th>
                      <th className="px-4 py-2.5">Unidad</th>
                      <th className="px-4 py-2.5 text-right">Cantidad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-neutral-800">
                    {loadingReporte ? (
                      <tr>
                        <td colSpan="5" className="px-4 py-8 text-center text-stone-500 dark:text-neutral-400">
                          Cargando consumo por insumo…
                        </td>
                      </tr>
                    ) : !reporteData?.top_insumos || reporteData.top_insumos.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-4 py-8 text-center text-stone-500 dark:text-neutral-400">
                          {reporteData ? 'No hay consumos registrados con estos filtros.' : 'Selecciona los filtros y genera el reporte.'}
                        </td>
                      </tr>
                    ) : (
                      reporteData.top_insumos.map((row) => (
                        <tr key={`${row.insumo_id}-${row.centro_stock_id || 'sin-centro'}`} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-mono font-medium text-stone-600 dark:text-neutral-300">{row.codigo}</td>
                          <td className="px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {row.centro_stock_id === 'PERU' ? 'Base Perú' : row.centro_stock_id === 'YL' ? 'Base YL' : 'Sin identificar'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-stone-950 dark:text-white">{row.nombre}</td>
                          <td className="px-4 py-3 font-mono text-stone-600 dark:text-neutral-400">{row.unidad_medida}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-stone-950 dark:text-[#FEC926]">
                            {parseFloat(row.cantidad_consumida)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* PESTAÑA 4: HISTORIAL DE MOVIMIENTOS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'movimientos' && (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          {loadingMovimientos ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-xs text-stone-500 dark:text-neutral-400">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
              <span>Cargando movimientos…</span>
            </div>
          ) : movimientos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
              <Layers className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-medium text-stone-900 dark:text-white">Sin movimientos registrados</p>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                Las entradas y salidas de almacén aparecerán aquí automáticamente.
              </p>
            </div>
          ) : (
            <>
              {/* Móvil (< md) */}
              <div className="divide-y divide-stone-200 md:hidden dark:divide-neutral-800">
                {movimientos.map((m) => (
                  <article key={m.id} className="space-y-2 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-stone-950 dark:text-white">{m.insumo_nombre}</p>
                        <p className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">{m.insumo_codigo}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        {m.tipo_movimiento === 'entrada' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <ArrowDownLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>+{parseFloat(m.cantidad)} {m.unidad_medida}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-[#FEC926]">
                            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>-{parseFloat(m.cantidad)} {m.unidad_medida}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    {m.motivo && (
                      <p className="text-stone-600 dark:text-neutral-300">{m.motivo}</p>
                    )}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-neutral-400">
                      <span>{m.usuario_nombre || 'Sistema'}</span>
                      <span className="font-mono">{new Date(m.created_at).toLocaleString()}</span>
                    </div>
                  </article>
                ))}
              </div>

              {/* Escritorio (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 bg-[#FAFAF8] text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3">Insumo</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3 text-right">Cantidad</th>
                      <th className="px-4 py-3">Motivo / Referencia</th>
                      <th className="px-4 py-3">Usuario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                    {movimientos.map((m) => (
                      <tr key={m.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                        <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-stone-500 dark:text-neutral-400">
                          {new Date(m.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="text-xs font-semibold text-stone-950 dark:text-white">{m.insumo_nombre}</div>
                          <div className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">{m.insumo_codigo}</div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {m.tipo_movimiento === 'entrada' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              <ArrowDownLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Entrada</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-[#FEC926]">
                              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Salida</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-stone-950 dark:text-white">
                          {parseFloat(m.cantidad)} {m.unidad_medida}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-stone-700 dark:text-neutral-300">{m.motivo || '—'}</td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs text-stone-500 dark:text-neutral-400">
                          {m.usuario_nombre || 'Sistema'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: CREAR / EDITAR INSUMO */}
      {/* ------------------------------------------------------------- */}
      {showInsumoModal && (
        <Modal
          isOpen={showInsumoModal}
          onClose={() => setShowInsumoModal(false)}
          titleId="insumo-form-modal-title"
          className={`${MODAL_PANEL} max-w-lg`}
        >
          <ModalHeader
            title={editingInsumo ? 'Editar insumo' : 'Registrar nuevo insumo'}
            titleId="insumo-form-modal-title"
            subtitle="Catálogo de insumos y consumibles TI"
            icon={Package}
            onClose={() => setShowInsumoModal(false)}
          />

          <form onSubmit={handleSaveInsumo} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Código (autogenerado opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej: INS-0001"
                    value={insumoForm.codigo}
                    onChange={(e) => setInsumoForm({ ...insumoForm, codigo: e.target.value })}
                    className={`${MODAL_FIELD} font-mono`}
                  />
                </div>

                <div>
                  <label className={MODAL_LABEL}>Categoría *</label>
                  <select
                    value={insumoForm.categoria}
                    onChange={(e) => setInsumoForm({ ...insumoForm, categoria: e.target.value })}
                    className={MODAL_FIELD}
                  >
                    {PRESET_CATEGORIAS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL}>Nombre del material / insumo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Alcohol isopropílico, Pasta térmica Arctic MX-4"
                  value={insumoForm.nombre}
                  onChange={(e) => setInsumoForm({ ...insumoForm, nombre: e.target.value })}
                  className={MODAL_FIELD}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Unidad de medida *</label>
                  <select
                    value={insumoForm.unidad_medida}
                    onChange={(e) => setInsumoForm({ ...insumoForm, unidad_medida: e.target.value })}
                    className={MODAL_FIELD}
                  >
                    {PRESET_UNIDADES_MEDIDA.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={MODAL_LABEL}>Presentación (cantidad por envase)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="Ej: 500 para 500 ml, 1 para pza"
                    value={insumoForm.presentacion}
                    onChange={(e) => setInsumoForm({ ...insumoForm, presentacion: e.target.value })}
                    className={`${MODAL_FIELD} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Stock actual (existencias)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={insumoForm.stock_actual}
                    disabled={Boolean(editingInsumo)}
                    onChange={(e) => setInsumoForm({ ...insumoForm, stock_actual: e.target.value })}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                  />
                </div>

                <div>
                  <label className={MODAL_LABEL}>Stock mínimo (alerta)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={insumoForm.stock_minimo}
                    onChange={(e) => setInsumoForm({ ...insumoForm, stock_minimo: e.target.value })}
                    className={`${MODAL_FIELD} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL}>Descripción / observaciones</label>
                <textarea
                  rows="2"
                  value={insumoForm.descripcion}
                  onChange={(e) => setInsumoForm({ ...insumoForm, descripcion: e.target.value })}
                  className={`${MODAL_FIELD} resize-y`}
                />
              </div>
            </div>

            <ModalFooter>
              <button
                type="button"
                onClick={() => setShowInsumoModal(false)}
                className={MODAL_BTN_SECONDARY}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={MODAL_BTN_PRIMARY}
              >
                {editingInsumo ? 'Guardar cambios' : 'Registrar insumo'}
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: REABASTECER ALMACÉN */}
      {/* ------------------------------------------------------------- */}
      {showReabastecerModal && reabastecerItem && (
        <Modal
          isOpen={showReabastecerModal && Boolean(reabastecerItem)}
          onClose={() => setShowReabastecerModal(false)}
          titleId="reabastecer-modal-title"
          className={`${MODAL_PANEL} max-w-md`}
        >
          <ModalHeader
            title="Reabastecer almacén"
            titleId="reabastecer-modal-title"
            subtitle={reabastecerItem.nombre}
            icon={Plus}
            onClose={() => setShowReabastecerModal(false)}
          />

          <form onSubmit={handleSaveReabastecer} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-3 border-b border-stone-200 pb-3.5 text-xs dark:border-neutral-800">
                <div>
                  <span className="block text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                    Código
                  </span>
                  <span className="mt-0.5 block font-mono font-semibold text-stone-950 dark:text-white">
                    {reabastecerItem.codigo}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                    Stock actual
                  </span>
                  <span className="mt-0.5 block font-mono font-semibold text-stone-950 dark:text-[#FEC926]">
                    {parseFloat(reabastecerItem.stock_actual)} {reabastecerItem.unidad_medida}
                  </span>
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL}>Cantidad expresada en</label>
                <select
                  value={reabastecerForm.modo_cantidad || 'unidades'}
                  onChange={(e) => setReabastecerForm({ ...reabastecerForm, modo_cantidad: e.target.value })}
                  className={MODAL_FIELD}
                >
                  <option value="unidades">Unidades de {reabastecerItem.unidad_medida}</option>
                  <option value="presentaciones">Presentaciones de {reabastecerItem.presentacion} {reabastecerItem.unidad_medida}</option>
                </select>
              </div>

              <div>
                <label className={MODAL_LABEL}>Cantidad a ingresar *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={reabastecerForm.cantidad}
                  onChange={(e) => setReabastecerForm({ ...reabastecerForm, cantidad: e.target.value })}
                  className={`${MODAL_FIELD} font-mono text-base font-semibold`}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Número de lote (opcional)</label>
                  <input
                    value={reabastecerForm.numero_lote || ''}
                    onChange={(e) => setReabastecerForm({ ...reabastecerForm, numero_lote: e.target.value })}
                    className={MODAL_FIELD}
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Proveedor (opcional)</label>
                  <input
                    value={reabastecerForm.proveedor || ''}
                    onChange={(e) => setReabastecerForm({ ...reabastecerForm, proveedor: e.target.value })}
                    className={MODAL_FIELD}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={MODAL_LABEL}>Caducidad (opcional)</label>
                  <input
                    type="date"
                    value={reabastecerForm.fecha_caducidad || ''}
                    onChange={(e) => setReabastecerForm({ ...reabastecerForm, fecha_caducidad: e.target.value })}
                    className={MODAL_FIELD}
                  />
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL}>Motivo / referencia</label>
                <input
                  type="text"
                  value={reabastecerForm.motivo}
                  onChange={(e) => setReabastecerForm({ ...reabastecerForm, motivo: e.target.value })}
                  className={MODAL_FIELD}
                />
              </div>
            </div>

            <ModalFooter>
              <button
                type="button"
                onClick={() => setShowReabastecerModal(false)}
                className={MODAL_BTN_SECONDARY}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={MODAL_BTN_PRIMARY}
              >
                Confirmar entrada
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: CREAR / EDITAR RECETA DE MANTENIMIENTO */}
      {/* ------------------------------------------------------------- */}
      {showRecetaModal && (
        <Modal
          isOpen={showRecetaModal}
          onClose={() => setShowRecetaModal(false)}
          titleId="receta-modal-title"
          className={`${MODAL_PANEL} max-w-xl`}
        >
          <ModalHeader
            title={editingReceta ? 'Editar receta de mantenimiento' : 'Nueva receta / plantilla'}
            titleId="receta-modal-title"
            subtitle="Consumo estándar de materiales por procedimiento"
            icon={BookOpen}
            onClose={() => setShowRecetaModal(false)}
          />

          <form onSubmit={handleSaveReceta} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Nombre de la receta *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Preventivo laptop estándar"
                    value={recetaForm.nombre}
                    onChange={(e) => setRecetaForm({ ...recetaForm, nombre: e.target.value })}
                    className={MODAL_FIELD}
                  />
                </div>

                <div>
                  <label className={MODAL_LABEL}>Tipo de mantenimiento</label>
                  <select
                    value={recetaForm.tipo_mantenimiento}
                    onChange={(e) => setRecetaForm({ ...recetaForm, tipo_mantenimiento: e.target.value, servicio_id: '' })}
                    className={MODAL_FIELD}
                  >
                    <option value="preventivo">Preventivo</option>
                    <option value="correctivo">Correctivo</option>
                    <option value="especializado">Especializado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={MODAL_LABEL}>Servicio asociado (opcional)</label>
                <select
                  value={recetaForm.servicio_id || ''}
                  onChange={e => setRecetaForm({ ...recetaForm, servicio_id: e.target.value })}
                  className={MODAL_FIELD}
                >
                  <option value="">Sin servicio asociado</option>
                  {servicios.filter(s => s.categoria === recetaForm.tipo_mantenimiento).map(s => (
                    <option key={s.id} value={s.id}>{s.nombre}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={MODAL_LABEL}>Descripción de la plantilla</label>
                <textarea
                  rows="2"
                  placeholder="Detalles sobre cuándo aplicar esta receta..."
                  value={recetaForm.descripcion}
                  onChange={(e) => setRecetaForm({ ...recetaForm, descripcion: e.target.value })}
                  className={`${MODAL_FIELD} resize-y`}
                />
              </div>

              {/* Lista de Insumos Requeridos */}
              <div className="space-y-2.5 border-t border-stone-200 pt-4 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-2">
                  <span className={MODAL_SECTION_TITLE}>
                    Insumos y cantidades requeridas
                  </span>
                  <button
                    type="button"
                    onClick={handleAddInsumoToReceta}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Añadir material</span>
                  </button>
                </div>

                {recetaForm.insumos.length === 0 ? (
                  <p className="rounded-md border border-dashed border-stone-300 py-5 text-center text-xs text-stone-500 dark:border-neutral-700 dark:text-neutral-400">
                    No has agregado insumos a esta receta. Haz clic en «Añadir material».
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recetaForm.insumos.map((item, idx) => {
                      const selectedInsumo = insumos.find((i) => i.id === parseInt(item.insumo_id, 10));
                      return (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center gap-2 rounded-md border border-stone-200 bg-[#FAFAF8] p-2 sm:flex-nowrap dark:border-neutral-800 dark:bg-[#111113]"
                        >
                          <select
                            value={item.insumo_id}
                            onChange={(e) => handleInsumoChangeInReceta(idx, 'insumo_id', e.target.value)}
                            className={`${MODAL_FIELD} min-w-0 flex-1 text-xs`}
                          >
                            {insumos.map((ins) => (
                              <option key={ins.id} value={ins.id}>
                                {ins.nombre} ({ins.codigo}) [{ins.unidad_medida}]
                              </option>
                            ))}
                          </select>

                          <div className="flex w-28 shrink-0 items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={item.cantidad}
                              onChange={(e) => handleInsumoChangeInReceta(idx, 'cantidad', e.target.value)}
                              className={`${MODAL_FIELD} px-2 text-center font-mono text-xs font-semibold`}
                            />
                            <span className="truncate font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                              {selectedInsumo?.unidad_medida || 'Pza'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveInsumoFromReceta(idx)}
                            aria-label="Eliminar material"
                            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <ModalFooter>
              <button
                type="button"
                onClick={() => setShowRecetaModal(false)}
                className={MODAL_BTN_SECONDARY}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={MODAL_BTN_PRIMARY}
              >
                {editingReceta ? 'Guardar receta' : 'Crear receta'}
              </button>
            </ModalFooter>
          </form>
        </Modal>
      )}
    </div>
  );
}
