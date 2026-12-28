import React, { useState, useEffect, useRef } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BatteryCharging,
  Building2,
  Camera,
  CheckCircle2,
  Cpu,
  Download,
  Edit3,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileText,
  Filter,
  Laptop,
  Layers,
  MapPin,
  Monitor,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Router,
  Search,
  Server,
  ShieldAlert,
  Smartphone,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import Pagination from './Pagination';
import BajaModal from './BajaModal';
import { generarFormatoBajaPDF, generarReportePDF } from '../utils/pdfGenerator';
import Modal, { MODAL_BTN_PRIMARY, MODAL_BTN_SECONDARY, MODAL_PANEL, MODAL_SECTION_TITLE, ModalFooter, ModalHeader } from './ui/Modal';
import { useDialog } from './ui/DialogProvider';
import { nextSort, sortRows } from '../utils/tableSort';
import { formatInventoryNumber } from '../utils/inventoryNumber';

function getCategoryIcon(tipoNombre, tipoId) {
  const name = String(tipoNombre || '').toLowerCase();
  const id = Number(tipoId);
  if (id === 1 || name.includes('cómputo') || name.includes('computo') || name.includes('laptop') || name.includes('pc')) return Laptop;
  if (id === 2 || name.includes('impresora') || name.includes('multifuncional')) return Printer;
  if (id === 3 || name.includes('monitor') || name.includes('pantalla')) return Monitor;
  if (id === 4 || name.includes('red') || name.includes('comunicaci')) return Router;
  if (id === 6 || name.includes('servidor') || name.includes('almacenamiento')) return Server;
  if (id === 7 || name.includes('movil') || name.includes('smartphone') || name.includes('tablet') || name.includes('celular')) return Smartphone;
  if (id === 8 || name.includes('ups') || name.includes('no break') || name.includes('bater')) return BatteryCharging;
  if (id === 9 || name.includes('vigilancia') || name.includes('cámara') || name.includes('camara')) return Camera;
  return Layers;
}

function getStatusMeta(eq) {
  const hasAssignedPerson = Boolean(
    eq.empleado_id ||
    (eq.personal_asignado && !['no asignado', 'sin asignar', 'resguardo'].includes(eq.personal_asignado.trim().toLowerCase()))
  );
  const label = hasAssignedPerson && eq.estado_nombre === 'Resguardo'
    ? 'Asignado'
    : (eq.estado_nombre || (hasAssignedPerson ? 'Asignado' : 'Resguardo'));
  const normalized = label.trim().toLowerCase();

  if (normalized.includes('asign')) {
    return { label, Icon: CheckCircle2, colorClass: 'text-emerald-700 dark:text-emerald-400' };
  }
  if (normalized.includes('manten') || normalized.includes('revisi') || normalized.includes('repar')) {
    return { label, Icon: Wrench, colorClass: 'text-amber-700 dark:text-[#FEC926]' };
  }
  if (normalized.includes('baja') || normalized.includes('dañ')) {
    return { label, Icon: ShieldAlert, colorClass: 'text-red-600 dark:text-red-400' };
  }
  return { label, Icon: Archive, colorClass: 'text-stone-600 dark:text-neutral-300' };
}

function formatHardwareLines(eq) {
  const cpu = String(eq.cpu || '').trim();
  const ram = String(eq.ram_capacidad || '').trim();
  const disk = String(eq.disco_capacidad || '').trim();
  const memParts = [ram ? (/\bram\b/i.test(ram) ? ram : `${ram} RAM`) : '', disk].filter(Boolean);
  return {
    cpu,
    memory: memParts.join(' · '),
    hasAny: Boolean(cpu || memParts.length > 0),
  };
}

// Columnas ordenables: cada una ordena por lo que se ve en la celda (de arriba hacia abajo).
const ACTIVE_COLUMNS = {
  numero: { label: 'No. inventario', values: eq => [eq.numero_inventario] },
  equipo: { label: 'Equipo / Serial', values: eq => [eq.hostname, eq.serial] },
  asignacion: { label: 'Asignación', values: eq => [eq.empleado_nombre || eq.personal_asignado, eq.ciudad] },
  empresa: { label: 'Empresa / Área', values: eq => [eq.empresa, eq.area] },
  marca: { label: 'Marca y modelo', values: eq => [eq.marca, eq.modelo] },
  hardware: { label: 'Hardware', values: eq => { const hw = formatHardwareLines(eq); return [hw.cpu, hw.memory]; } },
  estado: { label: 'Estado', values: eq => [getStatusMeta(eq).label, eq.estado_fisico || 'Excelente'] },
};

const BAJA_COLUMNS = {
  numero: { label: 'No. inventario', values: b => [b.numero_inventario] },
  fecha: { label: 'Fecha / Formato', values: b => [String(b.fecha_baja || '').split('T')[0], b.codigo_formato] },
  equipo: { label: 'Equipo', values: b => [b.hostname, b.serial] },
  marca: { label: 'Marca y modelo', values: b => [b.marca, b.modelo] },
  motivo: { label: 'Motivo de baja', values: b => [b.motivo] },
  empresa: { label: 'Empresa / Área', values: b => [b.empresa || 'ITZ OIL & GAS', b.area] },
  solicito: { label: 'Solicitó / Autorizó', values: b => [b.solicitante_nombre || 'Soporte TI', b.autoriza_nombre || 'Jefe de TI'] },
};

function SortableHeaders({ columns, sort, onSort }) {
  return Object.entries(columns).map(([key, column]) => {
    const active = sort?.key === key;
    const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th key={key} className="px-4 py-3" aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
        <button
          type="button"
          onClick={() => onSort(key)}
          title={`Ordenar por ${column.label}`}
          className={`inline-flex cursor-pointer items-center gap-1 text-left font-semibold uppercase tracking-wider hover:text-stone-950 dark:hover:text-white ${active ? 'text-stone-950 dark:text-white' : ''}`}
        >
          {column.label}
          <Icon className={`h-3 w-3 shrink-0 ${active ? '' : 'opacity-40'}`} strokeWidth={2} aria-hidden="true" />
        </button>
      </th>
    );
  });
}

function SortSelect({ columns, sort, onChange }) {
  return (
    <select
      aria-label="Ordenar por"
      value={sort ? `${sort.key}:${sort.direction}` : ''}
      onChange={(e) => {
        const [key, direction] = e.target.value.split(':');
        onChange(key ? { key, direction } : null);
      }}
      className="min-w-0 rounded-md border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium text-stone-700 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-200"
    >
      <option value="">Orden original</option>
      {Object.entries(columns).map(([key, column]) => (
        <React.Fragment key={key}>
          <option value={`${key}:asc`}>{column.label} (A→Z)</option>
          <option value={`${key}:desc`}>{column.label} (Z→A)</option>
        </React.Fragment>
      ))}
    </select>
  );
}

export default function EquipmentList({
  token,
  currentUser,
  onAddClick,
  onEditClick,
  onImportClick,
  onAuditImportClick,
  onPrintLabelsClick,
  refreshVersion = 0
}) {
  const dialog = useDialog();
  const [equipments, setEquipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshError, setRefreshError] = useState(false);
  const latestRequest = useRef(0);
  const initialRefreshVersion = useRef(refreshVersion);
  const searchRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [qrModalEquipo, setQrModalEquipo] = useState(null);
  const [detail, setDetail] = useState(null);
  const detailRequest = useRef(0);
  const [showBitlockerKey, setShowBitlockerKey] = useState(false);
  const [bajaModalEquipo, setBajaModalEquipo] = useState(null);
  const [maintHistoryModal, setMaintHistoryModal] = useState(null);
  const maintHistoryRequest = useRef(0);
  const [statusFilter, setStatusFilter] = useState('activos'); // 'activos' | 'bajas'
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;
  const [sort, setSort] = useState(null); // { key, direction } | null = orden del servidor

  // Filtros activos por catálogos
  const [filterTipoEquipo, setFilterTipoEquipo] = useState('');
  const [filterEmpresa, setFilterEmpresa] = useState('');
  const [filterCiudad, setFilterCiudad] = useState('');
  const [filterArea, setFilterArea] = useState('');
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const [catalogosOptions, setCatalogosOptions] = useState({
    tipos_equipo: [],
    empresas: [],
    bases: [],
    areas: []
  });

  // URL o IP para los códigos QR
  const [customBaseUrl, setCustomBaseUrl] = useState(() => {
    const saved = localStorage.getItem('qr_base_url');
    if (saved) return saved;

    const envDomain = import.meta.env.VITE_NGROK_DOMAIN;
    if (envDomain && envDomain.trim() !== '') {
      return envDomain.startsWith('http') ? envDomain.trim() : `https://${envDomain.trim()}`;
    }

    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      return window.location.origin;
    }
    return '';
  });

  const handleBaseUrlChange = (val) => {
    setCustomBaseUrl(val);
    localStorage.setItem('qr_base_url', val);
  };

  const [authError, setAuthError] = useState(false);

  // Cargar catálogos para filtros desplegables
  useEffect(() => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    fetch('/api/catalogos', { headers })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          setCatalogosOptions({
            tipos_equipo: Array.isArray(data.tipos_equipo) ? data.tipos_equipo : [],
            empresas: Array.isArray(data.empresas) ? data.empresas : [],
            bases: Array.isArray(data.bases) ? data.bases : [],
            areas: Array.isArray(data.areas) ? data.areas : []
          });
        }
      })
      .catch(err => console.error('Error al cargar catálogos para filtros:', err));
  }, [token]);

  const fetchEquipments = async (query = search, filter = statusFilter, { preserveView = false } = {}) => {
    const requestId = ++latestRequest.current;
    if (!preserveView) setLoading(true);
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      let endpoint = filter === 'bajas'
        ? `/api/bajas?q=${encodeURIComponent(query)}`
        : `/api/equipos?q=${encodeURIComponent(query)}`;

      if (filter === 'activos') {
        if (filterTipoEquipo) endpoint += `&tipo_equipo_id=${encodeURIComponent(filterTipoEquipo)}`;
        if (filterEmpresa) endpoint += `&empresa=${encodeURIComponent(filterEmpresa)}`;
        if (filterCiudad) endpoint += `&ciudad=${encodeURIComponent(filterCiudad)}`;
        if (filterArea) endpoint += `&area=${encodeURIComponent(filterArea)}`;
      }

      const res = await fetch(endpoint, { headers });
      if (requestId !== latestRequest.current) return;
      if (res.status === 401 || res.status === 403) {
        setAuthError(true);
        setEquipments([]);
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }
      const data = await res.json();
      if (requestId !== latestRequest.current) return;
      const nextEquipments = Array.isArray(data) ? data : [];
      const focusedElement = document.activeElement;
      setAuthError(false);
      setRefreshError(false);
      setEquipments(nextEquipments);
      setCurrentPage(page => preserveView ? Math.min(page, Math.max(1, Math.ceil(nextEquipments.length / pageSize))) : 1);
      if (preserveView && focusedElement && focusedElement !== document.body) {
        window.requestAnimationFrame(() => {
          if (!focusedElement.isConnected && document.activeElement === document.body) searchRef.current?.focus();
        });
      }
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      console.error('Error al cargar datos:', err);
      if (preserveView) setRefreshError(true);
      if (!preserveView) setEquipments([]);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchEquipments(search, statusFilter);
  }, [token, statusFilter, filterTipoEquipo, filterEmpresa, filterCiudad, filterArea]);

  useEffect(() => {
    if (initialRefreshVersion.current === refreshVersion) return;
    initialRefreshVersion.current = refreshVersion;
    fetchEquipments(search, statusFilter, { preserveView: true });
  }, [refreshVersion]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    fetchEquipments(val, statusFilter);
  };

  const handleFilterChange = (filter) => {
    setStatusFilter(filter);
    setSort(null);
    setSelectedIds([]);
    fetchEquipments(search, filter);
  };

  const clearActiveFilters = () => {
    setFilterTipoEquipo('');
    setFilterEmpresa('');
    setFilterCiudad('');
    setFilterArea('');
    setSearch('');
  };

  const totalPages = Math.ceil(equipments.length / pageSize) || 1;
  const columns = statusFilter === 'bajas' ? BAJA_COLUMNS : ACTIVE_COLUMNS;
  const sortedEquipments = sortRows(equipments, columns, sort);
  const changeSort = (next) => {
    setSort(next);
    setCurrentPage(1);
  };
  const handleSort = (key) => changeSort(nextSort(sort, key));
  const currentEquipments = sortedEquipments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(equipments.map(eq => eq.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleRestore = async (baja) => {
    if (!baja?.equipo_id) return;
    const label = baja.hostname || baja.serial || `ID #${baja.equipo_id}`;
    const ok = await dialog.confirm(
      `¿Deseas restaurar el equipo "${label}" al inventario activo en estado Resguardo? El acta R3PTI1 se conservará en auditoría.`,
      {
        title: 'Restaurar equipo al inventario',
        confirmText: 'Sí, restaurar',
        variant: 'primary'
      }
    );
    if (!ok) return;
    try {
      const res = await fetch(`/api/bajas/equipos/${baja.equipo_id}/restaurar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ motivo: `Restaurado desde historial R3PTI1` })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        dialog.alert(data.message || 'Equipo restaurado al inventario en estado Resguardo', { variant: 'success' });
        fetchEquipments(search, statusFilter);
      } else {
        dialog.alert(data.error || 'Error al restaurar el equipo', { variant: 'danger' });
      }
    } catch (err) {
      console.error('Error al restaurar:', err);
      dialog.alert('Error de conexión al restaurar el equipo', { variant: 'danger' });
    }
  };

  const handleDelete = async (id) => {
    const ok = await dialog.confirm('¿Estás seguro de que deseas eliminar este registro permanentemente de la base de datos?', {
      title: 'Eliminar equipo',
      confirmText: 'Sí, eliminar',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/equipos/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        fetchEquipments(search, statusFilter);
        setSelectedIds(prev => prev.filter(itemId => itemId !== id));
      } else {
        const data = await res.json();
        dialog.alert(data.error || 'Error al eliminar', { variant: 'danger' });
      }
    } catch (err) {
      console.error('Error al eliminar:', err);
    }
  };

  const getEffectiveBaseUrl = () => {
    if (customBaseUrl.trim()) {
      let url = customBaseUrl.trim();
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = `https://${url}`;
      }
      return url.replace(/\/$/, '');
    }
    return window.location.origin;
  };

  const effectiveBaseUrl = getEffectiveBaseUrl();

  const validateQrEligibility = (equipo) => {
    return Number.isSafeInteger(Number(equipo?.id)) && Number(equipo.id)>0
      ? {valid:true} : {valid:false,reason:'Guarda el equipo antes de generar su QR.'};
  };

  const getQrUrlForEquipment = (equipo) => {
    return `${effectiveBaseUrl}/scan/${equipo.id}`;
  };

  const handleOpenQrModal = (equipo) => {
    const check = validateQrEligibility(equipo);
    if (!check.valid) {
      dialog.alert(check.reason, { title: 'Equipo requerido para QR', variant: 'warning' });
      return;
    }
    setQrModalEquipo({ ...equipo, hostname: check.hostname || equipo.hostname });
  };

  const handlePrintSelected = () => {
    const selectedList = sortedEquipments.filter(eq => selectedIds.includes(eq.id));
    const validList = selectedList.filter(eq => validateQrEligibility(eq).valid);
    if (validList.length === 0) {
      dialog.alert(
        'Ninguno de los equipos seleccionados es de cómputo con Hostname válido (ej. ITZCAMACHA).',
        { title: 'Sin equipos válidos para QR', variant: 'warning' }
      );
      return;
    }
    if (validList.length < selectedList.length) {
      dialog.alert(
        `Se imprimirán ${validList.length} etiquetas. Se omitieron ${selectedList.length - validList.length} equipos por no ser de cómputo o no tener Hostname válido (ej. ITZCAMACHA).`,
        { title: 'Filtro de QR aplicado', variant: 'info' }
      );
    }
    onPrintLabelsClick(validList, effectiveBaseUrl);
  };

  const openDetail = async (equipment) => {
    const requestId = ++detailRequest.current;
    setShowBitlockerKey(false);
    setDetail({ loading: true, equipment: null, error: '' });
    try {
      const res = await fetch(`/api/equipos/${equipment.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible consultar la información del equipo.');
      const data = await res.json();
      const auditResponse = await fetch(`/api/auditorias/equipo/${equipment.id}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
      const auditData = auditResponse?.ok ? await auditResponse.json().catch(() => ({ auditorias: [] })) : { auditorias: [] };
      if (requestId === detailRequest.current) setDetail({ loading: false, equipment: { ...data, auditorias: auditData.auditorias || [] }, error: '' });
    } catch (err) {
      if (requestId === detailRequest.current) setDetail({ loading: false, equipment: null, error: err.message });
    }
  };

  const openMaintenanceHistory = async (equipment) => {
    const requestId = ++maintHistoryRequest.current;
    setMaintHistoryModal({ loading: true, equipment, records: [], error: '' });
    try {
      const res = await fetch(`/api/mantenimientos/equipo/${equipment.id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data?.error || 'No fue posible consultar el historial de mantenimientos.');
      const completed = (Array.isArray(data) ? data : []).filter(
        (m) => String(m.estado || '').toLowerCase() === 'completado'
      );
      if (requestId === maintHistoryRequest.current) {
        setMaintHistoryModal({ loading: false, equipment, records: completed, error: '' });
      }
    } catch (err) {
      if (requestId === maintHistoryRequest.current) {
        setMaintHistoryModal({ loading: false, equipment, records: [], error: err.message });
      }
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const response = await fetch('/api/equipos/export', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'No fue posible generar el archivo de Excel');
      }

      const blob = await response.blob();
      const fileName = response.headers.get('content-disposition')
        ?.match(/filename="?([^";]+)"?/i)?.[1] || 'inventario-qr.xlsx';
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      dialog.alert(err.message, { variant: 'danger' });
    } finally {
      setExporting(false);
    }
  };

  const activeFilterCount = [filterTipoEquipo, filterEmpresa, filterCiudad, filterArea].filter(Boolean).length;
  const hasAnyFilter = Boolean(activeFilterCount > 0 || search);
  const canManageBulk = currentUser?.role === 'admin' || currentUser?.role === 'supervisor';

  const toolBtnClass =
    'client-action inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-2 text-[11px] font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 sm:gap-1.5 sm:px-3 sm:text-xs dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-200 dark:hover:bg-white/[0.06]';
  const selectClass =
    'w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-900 outline-none transition-colors focus:border-stone-950 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-100 dark:focus:border-[#FEC926]';
  const iconActionBtnClass =
    'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      {/* Encabezado editorial */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-stone-950 sm:text-2xl dark:text-white">
              Inventario de equipos
            </h1>
            {!loading && (
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {equipments.length} {equipments.length === 1 ? 'registro' : 'registros'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
            Activos TI, etiquetas QR y bajas R3PTI1
          </p>
        </div>

        <div className="space-y-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:space-y-0">
          <div className={`grid gap-1.5 sm:contents ${canManageBulk ? 'grid-cols-3' : 'grid-cols-1'}`}>
            {canManageBulk && (
              <button
                type="button"
                onClick={handleExport}
                disabled={exporting}
                className={toolBtnClass}
                title="Genera un archivo Excel con una hoja por categoría"
              >
                <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{exporting ? 'Exportando…' : 'Exportar'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onImportClick}
              className={toolBtnClass}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">Importar</span>
            </button>

            {canManageBulk && (
              <button
                type="button"
                onClick={onAuditImportClick}
                className={toolBtnClass}
                title="Cruza auditorías de equipos Windows y conserva el historial"
              >
                <FileJson className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">Auditorías</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onAddClick}
            className={`${MODAL_BTN_PRIMARY} w-full sm:w-auto`}
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Nuevo equipo</span>
          </button>
        </div>
      </header>

      {/* Pestañas planas con línea inferior */}
      <div className="flex flex-col gap-3 border-b border-stone-200 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800">
        <div role="tablist" aria-label="Vista del inventario" className="-mb-px flex items-center gap-6 overflow-x-auto no-scrollbar">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'activos'}
            onClick={() => handleFilterChange('activos')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
              statusFilter === 'activos'
                ? 'border-[#FEC926] text-stone-950 dark:text-white'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <Monitor className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Equipos activos</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'bajas'}
            onClick={() => handleFilterChange('bajas')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
              statusFilter === 'bajas'
                ? 'border-red-500 text-stone-950 dark:text-white'
                : 'border-transparent text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            <ShieldAlert className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Historial de bajas (R3PTI1)</span>
          </button>
        </div>

        {statusFilter === 'activos' && selectedIds.length > 0 && (
          <div className="flex items-center justify-between gap-2.5 pb-2.5 sm:justify-end">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="cursor-pointer text-xs font-medium text-stone-500 transition-colors hover:text-stone-900 dark:text-neutral-400 dark:hover:text-white"
            >
              Deseleccionar ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={handlePrintSelected}
              className="client-action inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md bg-[#FEC926] px-3 py-1.5 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515]"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Imprimir {selectedIds.length} {selectedIds.length === 1 ? 'etiqueta' : 'etiquetas'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Búsqueda y filtros integrados */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={handleSearchChange}
              placeholder={statusFilter === 'bajas' ? 'Buscar por hostname, serial o motivo…' : equipments.some(eq => eq.numero_inventario) ? 'Buscar por número, serial, persona o marca…' : 'Buscar por hostname, serial, persona, marca o área…'}
              className="w-full rounded-md border border-stone-300 bg-white py-2 pl-9 pr-8 text-xs text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-950 sm:text-sm dark:border-neutral-800 dark:bg-[#141416] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926]"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  fetchEquipments('', statusFilter);
                }}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-stone-400 hover:text-stone-900 dark:text-neutral-500 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>

          {statusFilter === 'activos' && (
            <button
              type="button"
              onClick={() => setShowMobileFilters((prev) => !prev)}
              className={`${toolBtnClass} md:hidden`}
              aria-expanded={showMobileFilters}
            >
              <Filter className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Filtros</span>
              {activeFilterCount > 0 && (
                <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-[#FEC926]">
                  ({activeFilterCount})
                </span>
              )}
            </button>
          )}

          {statusFilter === 'activos' && hasAnyFilter && (
            <button
              type="button"
              onClick={clearActiveFilters}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-2 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>

        {/* Desplegables por catálogo */}
        {statusFilter === 'activos' && (
          <div className={`${showMobileFilters ? 'grid' : 'hidden'} grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid md:grid-cols-4`}>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                Categoría
              </label>
              <select
                value={filterTipoEquipo}
                onChange={(e) => setFilterTipoEquipo(e.target.value)}
                className={selectClass}
              >
                <option value="">Todas las categorías</option>
                {catalogosOptions.tipos_equipo.map(t => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                Empresa
              </label>
              <select
                value={filterEmpresa}
                onChange={(e) => setFilterEmpresa(e.target.value)}
                className={selectClass}
              >
                <option value="">Todas las empresas</option>
                {catalogosOptions.empresas.map(emp => (
                  <option key={emp.id} value={emp.nombre}>{emp.nombre}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                Base / Ciudad
              </label>
              <select
                value={filterCiudad}
                onChange={(e) => setFilterCiudad(e.target.value)}
                className={selectClass}
              >
                <option value="">Todas las bases</option>
                {catalogosOptions.bases.map(b => (
                  <option key={b.id} value={b.nombre}>{b.nombre}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                Área / Departamento
              </label>
              <select
                value={filterArea}
                onChange={(e) => setFilterArea(e.target.value)}
                className={selectClass}
              >
                <option value="">Todas las áreas</option>
                {catalogosOptions.areas.map(a => (
                  <option key={a.id} value={a.nombre}>{a.nombre}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {refreshError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <span>No se pudo actualizar la lista con los datos más recientes.</span>
          <button
            type="button"
            onClick={() => fetchEquipments(search, statusFilter)}
            className="cursor-pointer font-semibold underline"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Superficie principal de datos */}
      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center text-xs text-stone-500 dark:text-neutral-400">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
            <span>Cargando inventario…</span>
          </div>
        ) : equipments.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
            {statusFilter === 'bajas' ? (
              <ShieldAlert className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Monitor className="h-8 w-8 text-stone-300 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
            )}
            <p className="text-sm font-medium text-stone-900 dark:text-white">
              {authError
                ? 'Sesión de TI expirada'
                : statusFilter === 'bajas'
                ? 'No hay bajas registradas'
                : 'No se encontraron equipos'}
            </p>
            <p className="max-w-md text-xs text-stone-500 dark:text-neutral-400">
              {authError
                ? 'Tu sesión ha vencido; vuelve a iniciar sesión para consultar el inventario.'
                : statusFilter === 'bajas'
                ? 'Los equipos desincorporados aparecerán aquí junto con su acta R3PTI1.'
                : hasAnyFilter
                ? 'Prueba ajustando los filtros activos o limpiando la búsqueda.'
                : 'Importa una plantilla de Excel o registra un nuevo equipo.'}
            </p>
          </div>
        ) : statusFilter === 'bajas' ? (
          /* HISTORIAL DE BAJAS (R3PTI1) */
          <>
            {/* Móvil y tablet (< lg) */}
            <div className="flex justify-end border-b border-stone-200 bg-[#FAFAF8] px-4 py-2 lg:hidden dark:border-neutral-800 dark:bg-[#111113]">
              <SortSelect columns={BAJA_COLUMNS} sort={sort} onChange={changeSort} />
            </div>
            <div className="divide-y divide-stone-200 lg:hidden dark:divide-neutral-800">
              {currentEquipments.map((baja) => {
                const fechaStr = baja.fecha_baja ? String(baja.fecha_baja).split('T')[0] : 'N/A';
                return (
                  <article key={baja.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-stone-950 dark:text-white">{fechaStr}</span>
                          <span className="font-mono text-[11px] font-medium text-red-600 dark:text-red-400">
                            {baja.codigo_formato || 'R3PTI1'}
                          </span>
                        </div>
                        <p className="mt-1 truncate font-mono text-sm font-semibold text-stone-950 dark:text-white">
                          {baja.hostname || 'Sin hostname'}
                        </p>
                        <p className="font-mono text-xs text-stone-500 dark:text-neutral-400">
                          S/N: {baja.serial || 'N/A'}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="font-medium text-stone-900 dark:text-neutral-200">{baja.marca || '—'}</p>
                        <p className="text-stone-500 dark:text-neutral-400">{baja.modelo || ''}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 border-t border-stone-100 pt-2.5 text-xs sm:grid-cols-2 dark:border-neutral-800/80">
                      <div>
                        <span className="text-[11px] text-stone-500 dark:text-neutral-400">Motivo</span>
                        <p className="font-medium text-stone-900 dark:text-neutral-100">{baja.motivo || '—'}</p>
                        {baja.observaciones && (
                          <p className="mt-0.5 line-clamp-2 text-stone-500 dark:text-neutral-400">{baja.observaciones}</p>
                        )}
                      </div>
                      <div>
                        <span className="text-[11px] text-stone-500 dark:text-neutral-400">Ubicación / Autorización</span>
                        <p className="font-medium text-stone-900 dark:text-neutral-100">
                          {baja.empresa || 'ITZ OIL & GAS'}{baja.area ? ` · ${baja.area}` : ''}
                        </p>
                        <p className="mt-0.5 text-stone-500 dark:text-neutral-400">
                          Solicitó: {baja.solicitante_nombre || 'Soporte TI'} · Autorizó: {baja.autoriza_nombre || 'Jefe de TI'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2.5 dark:border-neutral-800/80">
                      <button
                        type="button"
                        onClick={() => generarFormatoBajaPDF(baja, baja)}
                        className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>PDF R3PTI1</span>
                      </button>

                      {baja.equipo_id && canManageBulk && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRestore(baja)}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-emerald-200 bg-transparent px-2.5 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
                          >
                            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Restaurar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditClick({
                              ...baja,
                              id: baja.equipo_id,
                              ciudad: baja.equipo_ciudad ?? baja.ciudad,
                              observaciones: baja.equipo_observaciones ?? baja.observaciones
                            })}
                            className={iconActionBtnClass}
                            title="Editar equipo"
                            aria-label="Editar equipo"
                          >
                            <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </>
                      )}

                      {baja.equipo_id && (
                        <button
                          type="button"
                          onClick={() => handleOpenQrModal({ id: baja.equipo_id, hostname: baja.hostname, serial: baja.serial, tipo_equipo_id: baja.tipo_equipo_id })}
                          className={iconActionBtnClass}
                          title="Ver código QR"
                          aria-label="Ver código QR"
                        >
                          <QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}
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
                    <SortableHeaders columns={BAJA_COLUMNS} sort={sort} onSort={handleSort} />
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                  {currentEquipments.map((baja) => {
                    const fechaStr = baja.fecha_baja ? String(baja.fecha_baja).split('T')[0] : 'N/A';

                    return (
                      <tr key={baja.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02]">
                        <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-xs font-semibold text-stone-950 dark:text-white">
                          {formatInventoryNumber(baja.numero_inventario) || '—'}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-mono text-xs font-semibold text-stone-950 dark:text-white">{fechaStr}</div>
                          <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] font-medium text-red-600 dark:text-red-400">
                            <ShieldAlert className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            <span>{baja.codigo_formato || 'R3PTI1'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-mono text-xs font-semibold text-stone-950 dark:text-white">{baja.hostname || 'Sin hostname'}</div>
                          <div className="mt-0.5 font-mono text-xs text-stone-500 dark:text-neutral-400">S/N: {baja.serial || 'N/A'}</div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">{baja.marca || '—'}</div>
                          <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{baja.modelo || ''}</div>
                        </td>
                        <td className="max-w-xs px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">{baja.motivo || '—'}</div>
                          {baja.observaciones && (
                            <div className="mt-0.5 line-clamp-1 text-xs text-stone-500 dark:text-neutral-400">{baja.observaciones}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">{baja.empresa || 'ITZ OIL & GAS'}</div>
                          <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{baja.area || '—'}</div>
                        </td>
                        <td className="px-4 py-3.5 align-top text-xs">
                          <div className="text-stone-800 dark:text-neutral-200">
                            <span className="text-stone-500 dark:text-neutral-400">Solicitó: </span>
                            {baja.solicitante_nombre || 'Soporte TI'}
                          </div>
                          <div className="mt-0.5 text-stone-600 dark:text-neutral-400">
                            <span>Autorizó: </span>
                            {baja.autoriza_nombre || 'Jefe de TI'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => generarFormatoBajaPDF(baja, baja)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                              title="Descargar acta de baja R3PTI1 en PDF"
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>PDF</span>
                            </button>

                            {baja.equipo_id && canManageBulk && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleRestore(baja)}
                                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-emerald-200 bg-transparent px-2.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
                                  title="Restaurar equipo al inventario activo (Resguardo)"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                                  <span>Restaurar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onEditClick({
                                    ...baja,
                                    id: baja.equipo_id,
                                    ciudad: baja.equipo_ciudad ?? baja.ciudad,
                                    observaciones: baja.equipo_observaciones ?? baja.observaciones
                                  })}
                                  className={iconActionBtnClass}
                                  title="Editar equipo"
                                  aria-label="Editar equipo"
                                >
                                  <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </>
                            )}

                            {baja.equipo_id && (
                              <button
                                type="button"
                                onClick={() => handleOpenQrModal({ id: baja.equipo_id, hostname: baja.hostname, serial: baja.serial, tipo_equipo_id: baja.tipo_equipo_id })}
                                className={iconActionBtnClass}
                                title="Ver código QR"
                                aria-label="Ver código QR"
                              >
                                <QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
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
              totalItems={equipments.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </>
        ) : (
          /* EQUIPOS ACTIVOS */
          <>
            {/* Cabecera de selección rápida en móvil/tablet */}
            <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAFAF8] px-4 py-2.5 lg:hidden dark:border-neutral-800 dark:bg-[#111113]">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-600 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={selectedIds.length === equipments.length && equipments.length > 0}
                  onChange={handleSelectAll}
                  className="h-4 w-4 rounded border-stone-300 accent-[#FEC926] dark:border-neutral-600"
                />
                <span>Seleccionar todos ({equipments.length})</span>
              </label>
              <div className="flex min-w-0 items-center gap-2">
                <SortSelect columns={ACTIVE_COLUMNS} sort={sort} onChange={changeSort} />
                <span className="whitespace-nowrap font-mono text-[11px] tabular-nums text-stone-500 dark:text-neutral-400">
                  Pág. {currentPage}/{totalPages}
                </span>
              </div>
            </div>

            {/* Vista móvil y tablet (< lg): tarjetas apiladas sin scroll horizontal */}
            <div className="divide-y divide-stone-200 lg:hidden dark:divide-neutral-800">
              {currentEquipments.map((eq) => {
                const isSelected = selectedIds.includes(eq.id);
                const CategoryIcon = getCategoryIcon(eq.tipo_equipo_nombre, eq.tipo_equipo_id);
                const status = getStatusMeta(eq);
                const StatusIcon = status.Icon;
                const hw = formatHardwareLines(eq);
                const assignee = eq.empleado_nombre || eq.personal_asignado;
                const qrValid = validateQrEligibility(eq).valid;

                return (
                  <article
                    key={eq.id}
                    className={`space-y-3 p-4 transition-colors ${
                      isSelected ? 'bg-[#FEC926]/[0.07] dark:bg-[#FEC926]/[0.08]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectOne(eq.id)}
                          aria-label={`Seleccionar ${eq.hostname || eq.serial || 'equipo'}`}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-[#FEC926] dark:border-neutral-600"
                        />
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                            <CategoryIcon className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                            <span className="truncate">{eq.tipo_equipo_nombre || 'Equipo de Cómputo'}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => openDetail(eq)}
                            className="mt-0.5 block max-w-full cursor-pointer truncate text-left font-mono text-sm font-semibold text-stone-950 hover:underline dark:text-white"
                          >
                            {eq.hostname || 'Sin hostname'}
                          </button>
                          <p className="truncate font-mono text-xs text-stone-500 dark:text-neutral-400">
                            S/N: {eq.serial || 'N/A'}
                          </p>
                          {eq.numero_inventario && (
                            <p className="font-mono text-xs font-semibold text-stone-700 dark:text-neutral-200">{formatInventoryNumber(eq.numero_inventario)}</p>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${status.colorClass}`}>
                          <StatusIcon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>{status.label}</span>
                        </span>
                        <p className="mt-0.5 text-[11px] text-stone-500 dark:text-neutral-400">
                          {eq.estado_fisico || 'Excelente'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-stone-100 pt-2.5 text-xs dark:border-neutral-800/80">
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-neutral-400">
                          <User className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          <span>Asignado a</span>
                        </span>
                        <p className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-100">
                          {assignee || 'Sin asignar'}
                        </p>
                        {eq.ciudad && (
                          <p className="truncate text-[11px] text-stone-500 dark:text-neutral-400">{eq.ciudad}</p>
                        )}
                      </div>

                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-neutral-400">
                          <Building2 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          <span>Empresa / Área</span>
                        </span>
                        <p className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-100">
                          {eq.empresa || '—'}
                        </p>
                        {eq.area && (
                          <p className="truncate text-[11px] text-stone-500 dark:text-neutral-400">{eq.area}</p>
                        )}
                      </div>

                      <div className="min-w-0">
                        <span className="text-[11px] text-stone-500 dark:text-neutral-400">Marca y modelo</span>
                        <p className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-100">
                          {[eq.marca, eq.modelo].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </div>

                      {hw.hasAny && (
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-neutral-400">
                            <Cpu className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            <span>Hardware</span>
                          </span>
                          {hw.cpu && <p className="mt-0.5 truncate text-stone-800 dark:text-neutral-200">{hw.cpu}</p>}
                          {hw.memory && <p className="truncate text-[11px] text-stone-500 dark:text-neutral-400">{hw.memory}</p>}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1 border-t border-stone-100 pt-2 dark:border-neutral-800/80">
                      <button
                        type="button"
                        onClick={() => openDetail(eq)}
                        className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Ver detalle</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openMaintenanceHistory(eq)}
                          className={iconActionBtnClass}
                          title="Historial de mantenimientos (R2PTI1)"
                          aria-label="Historial de mantenimientos"
                        >
                          <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenQrModal(eq)}
                          className={`${iconActionBtnClass} ${!qrValid ? 'opacity-40' : ''}`}
                          title={qrValid ? 'Ver código QR' : validateQrEligibility(eq).reason}
                          aria-label="Ver código QR"
                        >
                          <QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditClick(eq)}
                          className={iconActionBtnClass}
                          title="Editar equipo"
                          aria-label="Editar equipo"
                        >
                          <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setBajaModalEquipo(eq)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-amber-50 hover:text-amber-700 dark:text-neutral-400 dark:hover:bg-[#FEC926]/10 dark:hover:text-[#FEC926]"
                          title="Dar de baja (R3PTI1)"
                          aria-label="Dar de baja equipo"
                        >
                          <ShieldAlert className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(eq.id)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          title="Eliminar de base de datos"
                          aria-label="Eliminar equipo"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Vista escritorio (lg+): tabla editorial limpia */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-200 bg-[#FAFAF8] text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === equipments.length && equipments.length > 0}
                        onChange={handleSelectAll}
                        aria-label="Seleccionar todos los equipos"
                        className="h-4 w-4 rounded border-stone-300 accent-[#FEC926] dark:border-neutral-600"
                      />
                    </th>
                    <SortableHeaders columns={ACTIVE_COLUMNS} sort={sort} onSort={handleSort} />
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-neutral-800/90">
                  {currentEquipments.map((eq) => {
                    const isSelected = selectedIds.includes(eq.id);
                    const CategoryIcon = getCategoryIcon(eq.tipo_equipo_nombre, eq.tipo_equipo_id);
                    const status = getStatusMeta(eq);
                    const StatusIcon = status.Icon;
                    const hw = formatHardwareLines(eq);
                    const assignee = eq.empleado_nombre || eq.personal_asignado;
                    const qrValid = validateQrEligibility(eq).valid;

                    return (
                      <tr
                        key={eq.id}
                        className={`transition-colors hover:bg-stone-50/80 dark:hover:bg-white/[0.02] ${
                          isSelected ? 'bg-[#FEC926]/[0.06] dark:bg-[#FEC926]/[0.07]' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleSelectOne(eq.id)}
                            aria-label={`Seleccionar ${eq.hostname || eq.serial || 'equipo'}`}
                            className="mt-1 h-4 w-4 rounded border-stone-300 accent-[#FEC926] dark:border-neutral-600"
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-xs font-semibold text-stone-950 dark:text-white">
                          {formatInventoryNumber(eq.numero_inventario) || '—'}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                            <CategoryIcon className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                            <span>{eq.tipo_equipo_nombre || 'Equipo de Cómputo'}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => openDetail(eq)}
                            className="mt-0.5 block cursor-pointer whitespace-nowrap text-left font-mono text-xs font-semibold text-stone-950 hover:underline dark:text-white"
                          >
                            {eq.hostname || 'Sin hostname'}
                          </button>
                          <div className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            S/N: {eq.serial || 'N/A'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className={`text-xs font-medium ${assignee ? 'text-stone-900 dark:text-neutral-100' : 'text-stone-400 dark:text-neutral-500'}`}>
                            {assignee || 'Sin asignar (Resguardo)'}
                          </div>
                          {eq.ciudad && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-stone-500 dark:text-neutral-400">
                              <MapPin className="h-3 w-3 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                              <span>{eq.ciudad}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">{eq.empresa || '—'}</div>
                          <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{eq.area || '—'}</div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="text-xs font-medium text-stone-900 dark:text-neutral-100">{eq.marca || '—'}</div>
                          <div className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{eq.modelo || ''}</div>
                        </td>
                        <td className="px-4 py-3.5 align-top text-xs">
                          {hw.hasAny ? (
                            <>
                              {hw.cpu && <div className="text-stone-800 dark:text-neutral-200">{hw.cpu}</div>}
                              {hw.memory && <div className="mt-0.5 text-stone-500 dark:text-neutral-400">{hw.memory}</div>}
                            </>
                          ) : (
                            <span className="text-stone-400 dark:text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.colorClass}`}>
                            <StatusIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{status.label}</span>
                          </span>
                          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-neutral-400">
                            {eq.estado_fisico || 'Excelente'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleOpenQrModal(eq)}
                              className={`${iconActionBtnClass} ${!qrValid ? 'opacity-40' : ''}`}
                              title={
                                qrValid
                                  ? `Generar QR (${String(eq.hostname || eq.serial || eq.id).trim().toUpperCase()})`
                                  : validateQrEligibility(eq).reason
                              }
                              aria-label={`Generar QR de ${eq.hostname || eq.serial || 'equipo'}`}
                            >
                              <QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => openMaintenanceHistory(eq)}
                              className={iconActionBtnClass}
                              title="Historial de reportes de mantenimiento (R2PTI1)"
                              aria-label={`Historial de mantenimientos de ${eq.hostname || eq.serial || 'equipo'}`}
                            >
                              <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => openDetail(eq)}
                              className={iconActionBtnClass}
                              title="Ver información del equipo"
                              aria-label={`Ver información de ${eq.hostname || eq.serial || 'equipo'}`}
                            >
                              <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onEditClick(eq)}
                              className={iconActionBtnClass}
                              title="Editar equipo"
                              aria-label={`Editar ${eq.hostname || eq.serial || 'equipo'}`}
                            >
                              <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setBajaModalEquipo(eq)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-amber-50 hover:text-amber-700 dark:text-neutral-400 dark:hover:bg-[#FEC926]/10 dark:hover:text-[#FEC926]"
                              title="Dar de baja equipo (Formato R3PTI1)"
                              aria-label={`Dar de baja ${eq.hostname || eq.serial || 'equipo'}`}
                            >
                              <ShieldAlert className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDelete(eq.id)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                              title="Eliminar de base de datos"
                              aria-label={`Eliminar ${eq.hostname || eq.serial || 'equipo'}`}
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

            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={equipments.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </>
        )}
      </div>

      {detail && (
        <Modal
          isOpen
          onClose={() => { detailRequest.current++; setDetail(null); }}
          title="Información del equipo"
          subtitle={detail.equipment ? `${detail.equipment.hostname || 'Sin hostname'} · ${detail.equipment.serial || 'Sin serie'}` : undefined}
          subtitleMono
          showCloseButton
          className={`${MODAL_PANEL} max-w-3xl`}
        >
          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            {detail.loading && <p role="status" className="text-sm text-stone-500 dark:text-neutral-400">Cargando información del equipo…</p>}
            {detail.error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">{detail.error}</p>}
            {detail.equipment && (() => {
              const eq = detail.equipment;
              const category = catalogosOptions.tipos_equipo.find(item => Number(item.id) === Number(eq.tipo_equipo_id));
              let extra = eq.especificaciones_extra || {};
              if (typeof extra === 'string') { try { extra = JSON.parse(extra); } catch { extra = {}; } }
              const sections = [
                ['Identificación', [['Número de inventario', formatInventoryNumber(eq.numero_inventario)], ['Ítem', eq.item], ['Categoría', eq.tipo_equipo_nombre], ['Hostname', eq.hostname], ['Marca', eq.marca], ['Modelo', eq.modelo], ['Número de serie', eq.serial], ['UUID de hardware', eq.uuid_hardware], ['Estado', eq.estado_nombre], ['Estado físico', eq.estado_fisico]]],
                ['Asignación y ubicación', [['Personal asignado', eq.empleado_nombre || eq.personal_asignado], ['Número de empleado', eq.no_empleado], ['Empresa', eq.empresa], ['Base / ciudad', eq.ciudad], ['Área', eq.area]]],
                ['Especificaciones', [['Sistema operativo', eq.so], ['Procesador', eq.cpu], ['Memoria RAM', eq.ram_capacidad], ['Almacenamiento', eq.disco_capacidad], ['Tipo de GPU', eq.gpu_tipo], ['Modelo de GPU', eq.gpu_modelo], ['MAC Wi-Fi', eq.mac_wifi], ['Uso recomendado', eq.uso_recomendado], ['Observaciones', eq.observaciones], ['BitLocker habilitado', eq.bitlocker_habilitado == null ? null : eq.bitlocker_habilitado ? 'Sí' : 'No'], ['Identificador BitLocker', eq.bitlocker_identificador]]],
                ['Atributos de la categoría', Object.entries(eq.atributos_categoria || {}).map(([key, value]) => [category?.atributos?.find(item => item.clave === key)?.nombre || key.replace(/_/g, ' '), value])],
                ['Especificaciones adicionales', Object.entries(extra && typeof extra === 'object' ? extra : {}).map(([key, value]) => [key.replace(/_/g, ' '), value])],
              ];
              const present = value => value !== null && value !== undefined && value !== '';
              const display = value => typeof value === 'boolean' ? (value ? 'Sí' : 'No') : typeof value === 'object' ? JSON.stringify(value) : String(value);
              return <div className="space-y-6">{sections.map(([title, fields]) => {
                const available = fields.filter(([, value]) => present(value));
                if (!available.length) return null;
                return <section key={title} aria-label={title}><h3 className={`${MODAL_SECTION_TITLE} mb-3 border-b border-stone-200 pb-2 dark:border-neutral-800`}>{title}</h3><dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{available.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs font-medium text-stone-500 capitalize dark:text-neutral-400">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-950 dark:text-white">{display(value)}</dd></div>)}</dl></section>;
              })}{(eq.auditorias || []).length > 0 && <section aria-label="Historial de auditorías"><h3 className={`${MODAL_SECTION_TITLE} mb-3 border-b border-stone-200 pb-2 dark:border-neutral-800`}>Auditorías automáticas ({eq.auditorias.length})</h3><div className="divide-y divide-stone-200 border-y border-stone-200 dark:divide-neutral-800 dark:border-neutral-800">{eq.auditorias.map((audit, index) => <article key={`${audit.fecha_recoleccion}-${index}`} className="py-3"><div className="flex flex-wrap justify-between gap-2"><strong className="text-xs font-semibold text-stone-950 dark:text-white">{new Date(audit.fecha_recoleccion).toLocaleString('es-MX')}</strong><span className="font-mono text-xs text-stone-500 dark:text-neutral-400">Cruce por {audit.metodo_coincidencia}</span></div><p className="mt-1 text-xs text-stone-600 dark:text-neutral-400">{audit.fabricante} {audit.modelo} · {audit.sistema_operativo} {audit.version_so} · RAM {audit.ram_gib ?? 's/d'} GiB · Base {audit.base || 's/d'}</p><p className="mt-0.5 text-xs text-stone-600 dark:text-neutral-400">{audit.programas} programas · {audit.discos} discos · {audit.interfaces_red} interfaces de red · Entra: {audit.estado_entra || 's/d'}</p></article>)}</div></section>}{eq.bitlocker_clave && <section><h3 className={`${MODAL_SECTION_TITLE} mb-2 border-b border-stone-200 pb-2 dark:border-neutral-800`}>Clave de recuperación BitLocker</h3><p className="break-all font-mono text-sm text-stone-950 dark:text-white">{showBitlockerKey ? eq.bitlocker_clave : '••••••••••••'}</p><button type="button" onClick={() => setShowBitlockerKey(!showBitlockerKey)} className="mt-2 cursor-pointer text-xs font-medium text-stone-700 underline hover:text-stone-950 dark:text-[#FEC926] dark:hover:text-[#ffd95c]">{showBitlockerKey ? 'Ocultar clave' : 'Mostrar clave'}</button></section>}</div>;
            })()}
          </div>
          <ModalFooter>
            <button type="button" onClick={() => { detailRequest.current++; setDetail(null); }} className={MODAL_BTN_SECONDARY}>
              Cerrar
            </button>
          </ModalFooter>
        </Modal>
      )}

      {/* Modal de Previsualización de QR Individual para bajas */}
      {qrModalEquipo && (
        <Modal
          isOpen={Boolean(qrModalEquipo)}
          onClose={() => setQrModalEquipo(null)}
          titleId="qr-preview-modal-title"
          className={`${MODAL_PANEL} max-w-sm`}
        >
          <ModalHeader
            title="Código QR del equipo"
            titleId="qr-preview-modal-title"
            subtitle={`${String(qrModalEquipo.hostname || '').trim().toUpperCase()} · S/N: ${qrModalEquipo.serial || 'N/A'}${qrModalEquipo.numero_inventario ? ` · ${formatInventoryNumber(qrModalEquipo.numero_inventario)}` : ''}`}
            subtitleMono
            onClose={() => setQrModalEquipo(null)}
          />

          <div className="space-y-4 p-6 text-center">
            <div className="inline-block rounded-lg border border-stone-200 bg-white p-4 dark:border-neutral-700">
              <QRCodeSVG
                value={getQrUrlForEquipment(qrModalEquipo)}
                size={180}
                level="M"
              />
            </div>

            <p className="break-all border-t border-stone-200 pt-3 font-mono text-xs text-stone-600 dark:border-neutral-800 dark:text-neutral-400">
              {getQrUrlForEquipment(qrModalEquipo)}
            </p>
          </div>

          <ModalFooter>
            <button
              type="button"
              onClick={() => {
                onPrintLabelsClick([qrModalEquipo], effectiveBaseUrl);
                setQrModalEquipo(null);
              }}
              className={`${MODAL_BTN_PRIMARY} w-full`}
            >
              <Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Imprimir etiqueta de este equipo</span>
            </button>
          </ModalFooter>
        </Modal>
      )}

      {/* Modal de Baja de Equipos (Formato R3PTI1) */}
      <BajaModal
        isOpen={!!bajaModalEquipo}
        onClose={() => setBajaModalEquipo(null)}
        equipment={bajaModalEquipo}
        token={token}
        currentUser={currentUser}
        onBajaSuccess={() => {
          setBajaModalEquipo(null);
          fetchEquipments(search, statusFilter);
        }}
      />

      {/* Modal de Historial de Reportes de Mantenimiento (R2PTI1) */}
      {maintHistoryModal && (
        <Modal
          isOpen={Boolean(maintHistoryModal)}
          onClose={() => { maintHistoryRequest.current++; setMaintHistoryModal(null); }}
          titleId="equipment-maint-history-title"
          className={`${MODAL_PANEL} max-w-2xl`}
        >
          <ModalHeader
            title="Historial de reportes de mantenimiento"
            titleId="equipment-maint-history-title"
            subtitle={
              maintHistoryModal.equipment
                ? `${maintHistoryModal.equipment.hostname || 'Sin hostname'} · S/N: ${maintHistoryModal.equipment.serial || 'N/A'}`
                : undefined
            }
            subtitleMono
            icon={FileText}
            onClose={() => { maintHistoryRequest.current++; setMaintHistoryModal(null); }}
          />

          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            {maintHistoryModal.loading && (
              <p role="status" className="text-sm text-stone-500 dark:text-neutral-400">
                Consultando historial de mantenimientos…
              </p>
            )}
            {maintHistoryModal.error && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {maintHistoryModal.error}
              </p>
            )}
            {!maintHistoryModal.loading && !maintHistoryModal.error && maintHistoryModal.records.length === 0 && (
              <p className="py-8 text-center text-sm text-stone-500 dark:text-neutral-400">
                Este equipo aún no tiene reportes de mantenimiento finalizados.
              </p>
            )}
            {!maintHistoryModal.loading && !maintHistoryModal.error && maintHistoryModal.records.length > 0 && (
              <div className="divide-y divide-stone-200 border-y border-stone-200 dark:divide-neutral-800 dark:border-neutral-800">
                {maintHistoryModal.records.map((m) => {
                  const rawDate = String(m.fecha_realizado || m.fecha_programada || '').replace(' ', 'T').split('T')[0];
                  const dateParts = rawDate.split('-');
                  const formattedDate = dateParts.length === 3 && dateParts[0].length === 4
                    ? `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`
                    : (rawDate || 'N/A');
                  const tipo = String(m.tipo_mantenimiento || 'preventivo').toUpperCase();
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-4 py-3.5 text-xs">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-stone-950 dark:text-white">
                            R2PTI1 · {tipo}
                          </span>
                          <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            {formattedDate}
                          </span>
                        </div>
                        {m.tecnico_nombre && (
                          <p className="text-[11px] text-stone-500 dark:text-neutral-400">
                            Técnico: {m.tecnico_nombre}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => generarReportePDF(m, maintHistoryModal.equipment)}
                        className={`${MODAL_BTN_SECONDARY} shrink-0`}
                      >
                        <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Ver PDF</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <ModalFooter>
            <button
              type="button"
              onClick={() => { maintHistoryRequest.current++; setMaintHistoryModal(null); }}
              className={MODAL_BTN_SECONDARY}
            >
              Cerrar
            </button>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
