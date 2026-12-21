import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileCheck,
  X,
  Check,
  Laptop,
  Camera,
  Trash2,
  ShieldCheck,
  Search,
  Upload,
  Package,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Wrench
} from 'lucide-react';
import SignatureCanvas from './SignatureCanvas';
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
import { useDialog } from './ui/DialogProvider';
import { getAuthToken } from '../utils/authStorage';

const centroPorBase = (base) => {
  const value = String(base || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (value === 'PERU' || value === 'BASE PERU') return 'PERU';
  if (value === 'YL' || value === 'BASE YL') return 'YL';
  return '';
};

// Presets predefinidos de Tipo de Trabajo y Material Utilizado según especificación SGI
const WORK_TYPES_PRESETS = [
  {
    id: 'general',
    label: 'Mantenimiento General (mantenimiento normal)',
    acciones: '- Limpieza general de motherboard\n- Limpieza general de ventiladores y salida de aire\n- Cambio de pasta térmica\n- Limpieza de plástico\n- Limpieza de pantalla',
    materiales: 'Alcohol Isopropílico, Pasta térmica regular, Toallitas húmedas para electrónicos, Espuma limpiadora, Hisopos, Líquido limpiador de pantallas'
  },
  {
    id: 'especializado',
    label: 'Mantenimiento especializado (para ciertos equipos)',
    acciones: '- Limpieza general de motherboard\n- Limpieza general de ventiladores y salida de aire\n- Cambio de pasta térmica\n- Cambio de termal Pads',
    materiales: 'Alcohol isopropílico, Pasta térmica especializada, Termal Pads, Toallitas húmedas, Hisopos, Líquido limpiador de pantalla'
  },
  {
    id: 'cambio_pieza',
    label: 'Cambio de pieza',
    acciones: '- Limpieza general\n- Limpieza de terminal\n- Cambio de pieza (especificar la pieza cambiada): ',
    materiales: 'Alcohol isopropílico, Hisopos, Toallitas húmedas'
  },
  {
    id: 'expansion',
    label: 'Expansión de componentes',
    acciones: '- Limpieza general\n- Limpieza de terminal\n- Colocación de componente (especificar la pieza): ',
    materiales: 'Alcohol isopropílico, Hisopos, Toallitas húmedas'
  },
  {
    id: 'otros',
    label: 'Otros (Especificar manualmente)',
    acciones: '',
    materiales: ''
  }
];

const WIZARD_STEPS = [
  { id: 'datos', title: 'Datos Generales', shortTitle: 'Datos' },
  { id: 'checklist', title: 'Checklist Operativo y Físico', shortTitle: 'Checklist' },
  { id: 'trabajo', title: 'Trabajo e Insumos', shortTitle: 'Trabajo' },
  { id: 'evidencias', title: 'Evidencias, Firma y Resumen', shortTitle: 'Evidencias' }
];

const OPERATIVE_CHECKLIST_ITEMS = [
  { key: 'procesador', label: 'Procesador' },
  { key: 'ram', label: 'Memoria RAM' },
  { key: 'storage', label: 'Almacenamiento' },
  { key: 'cargador', label: 'Cargador / Adaptador' }
];

const PHYSICAL_CHECKLIST_ITEMS = ['Teclado', 'Pantalla', 'Carcasa', 'Puertos', 'Batería'];

// Helper seguro para guardar borradores en localStorage omitiendo datos pesados Base64
const saveLightDraft = (key, data) => {
  if (!key) return;
  try {
    const { imagenes_evidencia, firma_tecnico, ...textOnly } = data;
    localStorage.setItem(key, JSON.stringify(textOnly));
  } catch (err) {
    try {
      // Si la memoria localStorage se llenó por residuos, vaciar únicamente borradores viejos
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('draft_report_')) localStorage.removeItem(k);
      });
    } catch (e) {}
  }
};

const parseImagesEvidence = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

export default function MaintenanceReportModal({
  isOpen,
  onClose,
  onSave,
  equipment,
  equiposList = [],
  currentUser,
  existingMaintenance = null,
  saveLabel = 'Guardar Reporte y Finalizar'
}) {
  const dialog = useDialog();
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const bodyScrollRef = useRef(null);
  const stepHeadingRef = useRef(null);
  const hasMountedStepRef = useRef(false);

  const [selectedEq, setSelectedEq] = useState(equipment);
  const [eqSearchFilter, setEqSearchFilter] = useState('');
  const [currentStep, setCurrentStep] = useState(0);
  const [maxVisitedStep, setMaxVisitedStep] = useState(0);
  const [stepError, setStepError] = useState(null);

  const DRAFT_KEY = selectedEq ? `draft_report_${selectedEq.id}` : null;

  const [formData, setFormData] = useState({
    id: null,
    equipo_id: '',
    tipo_mantenimiento: 'preventivo',
    receta_version_id: null,
    turno: 'Matutino',
    empleado_responsable: '',
    area_responsable: '',
    tecnico_nombre: '',
    tecnico_no_empleado: '',
    obs_procesador: 'Operativo',
    obs_ram: 'Sin fallas',
    obs_storage: 'Salud OK',
    obs_cargador: 'Funcional',
    checklist_estado: {},
    observaciones_equipo: '',
    trabajo_realizado: '',
    material_utilizado: '',
    insumos_usados: [],
    centro_stock_id: '',
    imagenes_evidencia: [],
    firma_tecnico: null,
    auto_programar_siguiente: true
  });

  const [uploadingImage, setUploadingImage] = useState(false);
  const [catalogInsumos, setCatalogInsumos] = useState([]);
  const [catalogRecetas, setCatalogRecetas] = useState([]);

  // Inicialización ÚNICA al abrir el modal o cambiar el equipo base/mantenimiento
  useEffect(() => {
    if (!isOpen) {
      hasMountedStepRef.current = false;
      return;
    }

    setCurrentStep(0);
    setMaxVisitedStep(0);
    setStepError(null);

    const token = getAuthToken() || localStorage.getItem('token');
    fetch('/api/insumos/recetas/list', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => Array.isArray(data) && setCatalogRecetas(data))
      .catch(err => console.error('Error al cargar catálogo de recetas:', err));

    const activeEq = equipment || (equiposList.length > 0 ? equiposList[0] : null);
    setSelectedEq(activeEq);

    if (!activeEq) return;

    let savedDraft = null;
    try {
      const rawDraft = localStorage.getItem(`draft_report_${activeEq.id}`);
      if (rawDraft) savedDraft = JSON.parse(rawDraft);
    } catch (e) {
      console.error('Error al cargar borrador:', e);
    }

    if (savedDraft) {
      setFormData(prev => ({
        ...prev,
        ...savedDraft,
        tecnico_nombre: currentUser?.nombre || savedDraft.tecnico_nombre || '',
        id: existingMaintenance?.id || savedDraft.id || null,
        equipo_id: activeEq.id,
        imagenes_evidencia: existingMaintenance?.imagenes_evidencia
          ? parseImagesEvidence(existingMaintenance.imagenes_evidencia)
          : (Array.isArray(prev.imagenes_evidencia) ? prev.imagenes_evidencia : [])
      }));
    } else {
      setFormData({
        id: existingMaintenance?.id || null,
        equipo_id: activeEq.id,
        tipo_mantenimiento: existingMaintenance?.tipo_mantenimiento || 'preventivo',
        receta_version_id: existingMaintenance?.receta_version_id || null,
        turno: existingMaintenance?.turno || 'Matutino',
        empleado_responsable: existingMaintenance?.empleado_responsable || activeEq.personal_asignado || activeEq.empleado_nombre || '',
        area_responsable: existingMaintenance?.area_responsable || activeEq.area || activeEq.empleado_area || '',
        tecnico_nombre: existingMaintenance?.tecnico_nombre || currentUser?.nombre || '',
        tecnico_no_empleado: existingMaintenance?.tecnico_no_empleado || '',
        obs_procesador: existingMaintenance?.obs_procesador || 'Operativo',
        obs_ram: existingMaintenance?.obs_ram || 'Sin fallas',
        obs_storage: existingMaintenance?.obs_storage || 'Salud OK',
        obs_cargador: existingMaintenance?.obs_cargador || 'Funcional',
        checklist_estado: existingMaintenance?.checklist_estado || {},
        observaciones_equipo: existingMaintenance?.observaciones_equipo || '',
        trabajo_realizado: existingMaintenance?.trabajo_realizado || '',
        material_utilizado: existingMaintenance?.material_utilizado || '',
        insumos_usados: existingMaintenance?.insumos_usados || [],
        centro_stock_id: existingMaintenance?.centro_stock_id || '',
        imagenes_evidencia: parseImagesEvidence(existingMaintenance?.imagenes_evidencia),
        firma_tecnico: existingMaintenance?.firma_tecnico || null,
        auto_programar_siguiente: true
      });
    }
    setEqSearchFilter('');
  }, [isOpen, equipment?.id, existingMaintenance?.id]);

  // Mover el foco al encabezado del paso cuando el usuario navega entre pasos
  useEffect(() => {
    if (!isOpen) return;
    if (!hasMountedStepRef.current) {
      hasMountedStepRef.current = true;
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      stepHeadingRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [currentStep, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setFormData(prev => ({ ...prev, centro_stock_id: existingMaintenance?.centro_stock_id || centroPorBase(selectedEq?.ciudad) }));
  }, [isOpen, selectedEq?.id, selectedEq?.ciudad, existingMaintenance?.centro_stock_id]);

  useEffect(() => {
    if (!isOpen || !formData.centro_stock_id) { setCatalogInsumos([]); return; }
    const controller = new AbortController();
    setCatalogInsumos([]);
    const token = getAuthToken() || localStorage.getItem('token');
    fetch(`/api/insumos?centro_stock_id=${encodeURIComponent(formData.centro_stock_id)}`, { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => setCatalogInsumos(Array.isArray(data) ? data : []))
      .catch(err => { if (err.name !== 'AbortError') { setCatalogInsumos([]); console.error('Error al cargar catálogo de insumos:', err); } });
    return () => controller.abort();
  }, [isOpen, formData.centro_stock_id]);

  // Auto-cargar la receta predefinida cuando hay insumos seleccionados
  useEffect(() => {
    if (!isOpen || !catalogInsumos.length) return;
    setFormData(prev => ({
      ...prev,
      material_utilizado: (prev.insumos_usados || []).map(item => {
        const insumo = catalogInsumos.find(i => Number(i.id) === Number(item.insumo_id));
        return insumo ? `${insumo.nombre} (${item.cantidad} ${insumo.unidad_medida})` : '';
      }).filter(Boolean).join(', ')
    }));
  }, [isOpen, catalogInsumos, formData.insumos_usados]);

  // Memorización de la lista de equipos filtrados
  const filteredEquipments = useMemo(() => {
    if (!eqSearchFilter.trim()) return equiposList || [];
    const term = eqSearchFilter.toLowerCase();
    return (equiposList || []).filter(eq =>
      (eq.hostname && eq.hostname.toLowerCase().includes(term)) ||
      (eq.serial && eq.serial.toLowerCase().includes(term)) ||
      (eq.personal_asignado && eq.personal_asignado.toLowerCase().includes(term)) ||
      (eq.marca && eq.marca.toLowerCase().includes(term)) ||
      (eq.modelo && eq.modelo.toLowerCase().includes(term)) ||
      (eq.area && eq.area.toLowerCase().includes(term))
    );
  }, [equiposList, eqSearchFilter]);

  // Manejo directo de búsqueda para auto-seleccionar sin bucles de useEffect
  const handleSearchFilterChange = (e) => {
    const val = e.target.value;
    setEqSearchFilter(val);

    if (val.trim()) {
      const term = val.toLowerCase();
      const matches = (equiposList || []).filter(eq =>
        (eq.hostname && eq.hostname.toLowerCase().includes(term)) ||
        (eq.serial && eq.serial.toLowerCase().includes(term)) ||
        (eq.personal_asignado && eq.personal_asignado.toLowerCase().includes(term)) ||
        (eq.marca && eq.marca.toLowerCase().includes(term)) ||
        (eq.modelo && eq.modelo.toLowerCase().includes(term)) ||
        (eq.area && eq.area.toLowerCase().includes(term))
      );

      if (matches.length > 0 && !matches.some(eq => eq.id === selectedEq?.id)) {
        const firstMatch = matches[0];
        setSelectedEq(firstMatch);
        setStepError(null);
        setFormData(prev => ({
          ...prev,
          equipo_id: firstMatch.id,
          empleado_responsable: firstMatch.personal_asignado || prev.empleado_responsable,
          area_responsable: firstMatch.area || prev.area_responsable
        }));
      }
    }
  };

  const handleSelectEquipment = (e) => {
    const eqId = parseInt(e.target.value, 10);
    const found = equiposList.find(item => item.id === eqId);
    if (found) {
      setSelectedEq(found);
      setStepError(null);
      setFormData(prev => ({
        ...prev,
        equipo_id: found.id,
        empleado_responsable: found.personal_asignado || prev.empleado_responsable,
        area_responsable: found.area || prev.area_responsable
      }));
    }
  };

  // Helper seguro para actualizar formData
  const updateFormField = (field, value) => {
    setStepError(null);
    setFormData(prev => {
      const next = { ...prev, [field]: value };
      if (isOpen && DRAFT_KEY) {
        saveLightDraft(DRAFT_KEY, next);
      }
      return next;
    });
  };

  const handleMarkAllChecklistOk = () => {
    const updatedChecklist = { ...(formData.checklist_estado || {}) };
    OPERATIVE_CHECKLIST_ITEMS.forEach(({ key }) => {
      updatedChecklist[key] = 'OK';
    });
    PHYSICAL_CHECKLIST_ITEMS.forEach((label) => {
      updatedChecklist[label] = 'OK';
    });
    updateFormField('checklist_estado', updatedChecklist);
  };

  const handleClose = () => {
    if (DRAFT_KEY) {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch (e) {}
    }
    onClose();
  };

  // Procesamiento altamente compatible con móviles usando FileReader
  const processSingleFile = (file) => {
    return new Promise((resolve) => {
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onerror = (err) => {
        console.error('Error al leer archivo en FileReader:', err);
        resolve(null);
      };
      reader.onload = (e) => {
        const dataUrl = e.target.result;
        if (!dataUrl) {
          resolve(null);
          return;
        }

        const img = new Image();
        img.onerror = (err) => {
          console.error('Error al cargar imagen en objeto Image:', err);
          resolve(dataUrl);
        };
        img.onload = () => {
          try {
            const maxDim = 600;
            let width = img.width;
            let height = img.height;

            if (!width || !height) {
              resolve(dataUrl);
              return;
            }

            if (width > height && width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            const compressed = canvas.toDataURL('image/jpeg', 0.55);
            img.onload = null;
            img.onerror = null;
            canvas.width = 0;
            canvas.height = 0;
            resolve(compressed || dataUrl);
          } catch (err) {
            console.error('Error al comprimir en canvas:', err);
            resolve(dataUrl);
          }
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleImageCapture = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (e && e.stopPropagation) e.stopPropagation();

    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setUploadingImage(true);
    try {
      const compressedResults = [];
      for (const file of files) {
        const result = await processSingleFile(file);
        if (result) compressedResults.push(result);
      }

      if (compressedResults.length > 0) {
        setFormData((prev) => {
          const currentImgs = Array.isArray(prev.imagenes_evidencia) ? prev.imagenes_evidencia : [];
          const nextImgs = [...currentImgs, ...compressedResults];
          const updated = { ...prev, imagenes_evidencia: nextImgs };
          if (DRAFT_KEY) {
            saveLightDraft(DRAFT_KEY, updated);
          }
          return updated;
        });
      }
    } catch (err) {
      console.error('Error al procesar imágenes de evidencia:', err);
    } finally {
      setUploadingImage(false);
      if (e.target) e.target.value = '';
    }
  };

  const removeImage = (index) => {
    setFormData(prev => {
      const nextImgs = prev.imagenes_evidencia.filter((_, i) => i !== index);
      const updated = { ...prev, imagenes_evidencia: nextImgs };
      if (DRAFT_KEY) {
        saveLightDraft(DRAFT_KEY, updated);
      }
      return updated;
    });
  };

  // Validación por paso antes de avanzar
  const validateStep = (stepIndex) => {
    if (stepIndex === 0) {
      if (!selectedEq || !formData.equipo_id) {
        return 'Selecciona un equipo válido antes de continuar.';
      }
    }
    if (stepIndex === 2) {
      if (!formData.trabajo_realizado.trim()) {
        return 'Por favor ingresa la descripción de las acciones o trabajo realizado.';
      }
      if (formData.insumos_usados?.length && !formData.centro_stock_id) {
        return 'Asigna al equipo la base Perú o YL antes de registrar insumos.';
      }
    }
    return null;
  };

  const goToStep = (targetStep) => {
    if (targetStep === currentStep) return;
    if (targetStep < 0 || targetStep >= WIZARD_STEPS.length) return;

    // Retroceder siempre está permitido sin bloquear
    if (targetStep < currentStep) {
      setStepError(null);
      setCurrentStep(targetStep);
      return;
    }

    // Al avanzar, validar los pasos intermedios hasta el destino
    for (let s = currentStep; s < targetStep; s += 1) {
      const err = validateStep(s);
      if (err) {
        setCurrentStep(s);
        setStepError(err);
        return;
      }
    }

    setStepError(null);
    setCurrentStep(targetStep);
    setMaxVisitedStep(prev => Math.max(prev, targetStep));
  };

  const handleNext = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const err = validateStep(currentStep);
    if (err) {
      setStepError(err);
      return;
    }
    const nextStep = Math.min(currentStep + 1, WIZARD_STEPS.length - 1);
    setStepError(null);
    setCurrentStep(nextStep);
    setMaxVisitedStep(prev => Math.max(prev, nextStep));
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setStepError(null);
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // Si se presiona Enter en un paso intermedio, avanzar en lugar de enviar incompleto
    if (currentStep < WIZARD_STEPS.length - 1) {
      handleNext();
      return;
    }

    if (uploadingImage) {
      return;
    }

    if (!formData.trabajo_realizado.trim()) {
      setCurrentStep(2);
      setStepError('Por favor ingresa la descripción del trabajo realizado.');
      dialog.alert('Por favor ingrese la descripción del trabajo realizado.', { variant: 'warning' });
      return;
    }
    if (formData.insumos_usados?.length && !formData.centro_stock_id) {
      setCurrentStep(2);
      setStepError('Asigna al equipo la base Perú o YL antes de registrar insumos.');
      dialog.alert('Asigna al equipo la base Perú o YL antes de registrar insumos.', { variant: 'warning' });
      return;
    }
    if (DRAFT_KEY) {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch (err) {}
    }
    onSave(formData);
  };

  if (!isOpen || !selectedEq) return null;

  const isLastStep = currentStep === WIZARD_STEPS.length - 1;
  const activeStepMeta = WIZARD_STEPS[currentStep];

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      titleId="maintenance-report-modal-title"
      className={`${MODAL_PANEL} max-w-2xl rounded-t-lg sm:rounded-lg`}
    >
      <ModalHeader
        title="Reporte de mantenimiento (SGI R2PTI1)"
        titleId="maintenance-report-modal-title"
        subtitle="Sistema de Gestión Integral · Versión 02"
        icon={FileCheck}
        onClose={handleClose}
      />

      {/* Navegación por pestañas arquitectónica con iconos (sin círculos numerados) */}
      <nav
        aria-label="Secciones del reporte de mantenimiento"
        className="shrink-0 border-b border-stone-200 bg-[#FAFAF8] px-3 sm:px-6 dark:border-neutral-800 dark:bg-[#111113]"
      >
        <ol className="grid grid-cols-4 divide-x divide-stone-200/70 dark:divide-neutral-800/70">
          {WIZARD_STEPS.map((step, index) => {
            const StepIcon = [Laptop, ClipboardCheck, Wrench, Camera][index] || FileCheck;
            const isActive = index === currentStep;
            const isCompleted = index < currentStep;
            const isClickable = index <= maxVisitedStep || index === currentStep + 1;

            return (
              <li key={step.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => isClickable && goToStep(index)}
                  disabled={!isClickable}
                  aria-current={isActive ? 'step' : undefined}
                  className={`relative flex w-full items-center justify-center gap-1.5 px-2 py-3 text-xs transition-colors ${
                    isActive
                      ? 'font-semibold text-stone-950 dark:text-white'
                      : isCompleted
                        ? 'cursor-pointer font-medium text-stone-700 hover:text-stone-950 dark:text-neutral-300 dark:hover:text-white'
                        : isClickable
                          ? 'cursor-pointer font-normal text-stone-500 hover:text-stone-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                          : 'cursor-not-allowed font-normal text-stone-400 opacity-55 dark:text-neutral-600'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <StepIcon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-amber-700 dark:text-[#FEC926]' : 'text-stone-400 dark:text-neutral-500'
                      }`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{step.shortTitle}</span>
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Formulario Wizard */}
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div ref={bodyScrollRef} className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          <h3
            ref={stepHeadingRef}
            tabIndex={-1}
            className="text-sm font-semibold tracking-tight text-stone-950 outline-none dark:text-white"
          >
            {activeStepMeta.title}
          </h3>

          {stepError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{stepError}</span>
            </div>
          )}

          {/* PASO 1: DATOS GENERALES */}
          {currentStep === 0 && (
            <div className="space-y-5">
              {equiposList.length > 0 && (
                <div className="space-y-2.5 border-b border-stone-200 pb-5 dark:border-neutral-800">
                  <label className={MODAL_LABEL}>Seleccionar equipo</label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      placeholder="Filtrar por hostname, serial, personal, área o marca..."
                      value={eqSearchFilter}
                      onChange={handleSearchFilterChange}
                      className={`${MODAL_FIELD} pl-9`}
                    />
                  </div>
                  <select
                    value={selectedEq?.id || ''}
                    onChange={handleSelectEquipment}
                    className={MODAL_FIELD}
                  >
                    {filteredEquipments.length === 0 ? (
                      <option value="">No se encontraron equipos con esa búsqueda</option>
                    ) : (
                      filteredEquipments.map((eq) => (
                        <option key={eq.id} value={eq.id}>
                          [{eq.hostname || 'SIN HOSTNAME'}] · Serie: {eq.serial} ({eq.marca} {eq.modelo}) · {eq.personal_asignado || 'N/A'}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {/* Ficha técnica limpia del equipo seleccionado (sin dobles líneas) */}
              {selectedEq && (
                <div className="space-y-3 rounded-md border border-stone-200/90 bg-stone-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5 dark:border-neutral-800">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-white">
                      <Laptop className="h-4 w-4 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                      <span className="font-mono">{selectedEq.hostname || 'SIN HOSTNAME'}</span>
                    </span>
                    <span className="font-mono text-xs text-stone-500 dark:text-neutral-400">
                      S/N: {selectedEq.serial || 'N/A'}
                    </span>
                  </div>
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs text-stone-600 sm:grid-cols-2 dark:text-neutral-400">
                    <div className="min-w-0">
                      <dt className="text-[11px] text-stone-400 dark:text-neutral-500">Marca / Modelo</dt>
                      <dd className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-200">
                        {[selectedEq.marca, selectedEq.modelo].filter(Boolean).join(' ') || 'N/A'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] text-stone-400 dark:text-neutral-500">Sistema operativo</dt>
                      <dd className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-200">
                        {selectedEq.so || 'N/A'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] text-stone-400 dark:text-neutral-500">Responsable</dt>
                      <dd className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-200">
                        {selectedEq.personal_asignado || selectedEq.empleado_nombre || 'No asignado'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] text-stone-400 dark:text-neutral-500">Área</dt>
                      <dd className="mt-0.5 truncate font-medium text-stone-900 dark:text-neutral-200">
                        {selectedEq.area || 'N/A'}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="wizard-tipo-mantenimiento" className={MODAL_LABEL}>
                    Tipo de mantenimiento
                  </label>
                  <select
                    id="wizard-tipo-mantenimiento"
                    value={formData.tipo_mantenimiento}
                    onChange={(e) => { updateFormField('tipo_mantenimiento', e.target.value); updateFormField('receta_version_id', null); }}
                    className={MODAL_FIELD}
                  >
                    <option value="preventivo">Preventivo</option>
                    <option value="correctivo">Correctivo</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="wizard-area-responsable" className={MODAL_LABEL}>
                    Área del responsable
                  </label>
                  <input
                    id="wizard-area-responsable"
                    type="text"
                    value={formData.area_responsable}
                    onChange={(e) => updateFormField('area_responsable', e.target.value)}
                    placeholder="Ej. Procura, Sistemas..."
                    className={MODAL_FIELD}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="wizard-empleado-responsable" className={MODAL_LABEL}>
                  Empleado / Responsable del equipo
                </label>
                <input
                  id="wizard-empleado-responsable"
                  type="text"
                  value={formData.empleado_responsable}
                  onChange={(e) => updateFormField('empleado_responsable', e.target.value)}
                  placeholder="Nombre del usuario que utiliza el equipo"
                  className={MODAL_FIELD}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="wizard-tecnico-nombre" className={MODAL_LABEL}>
                    Técnico TI
                  </label>
                  <input
                    id="wizard-tecnico-nombre"
                    type="text"
                    value={formData.tecnico_nombre}
                    onChange={(e) => updateFormField('tecnico_nombre', e.target.value)}
                    placeholder="Nombre del técnico"
                    className={MODAL_FIELD}
                  />
                </div>
                <div>
                  <label htmlFor="wizard-tecnico-no-empleado" className={MODAL_LABEL}>
                    No. Empleado TI
                  </label>
                  <input
                    id="wizard-tecnico-no-empleado"
                    type="text"
                    value={formData.tecnico_no_empleado}
                    onChange={(e) => updateFormField('tecnico_no_empleado', e.target.value)}
                    placeholder="Ej: TI-01"
                    className={MODAL_FIELD}
                  />
                </div>
              </div>
            </div>
          )}

          {/* PASO 2: CHECKLIST OPERATIVO Y FÍSICO */}
          {currentStep === 1 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={MODAL_SECTION_TITLE}>Estado operativo</span>
                <button
                  type="button"
                  onClick={handleMarkAllChecklistOk}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                  <span>Marcar todo OK</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {OPERATIVE_CHECKLIST_ITEMS.map(({ key, label }) => (
                  <label key={key} className="block">
                    <span className={MODAL_LABEL}>{label}</span>
                    <select
                      value={formData.checklist_estado?.[key] || ''}
                      onChange={e => updateFormField('checklist_estado', { ...formData.checklist_estado, [key]: e.target.value })}
                      className={MODAL_FIELD}
                    >
                      <option value="">Sin evaluar</option>
                      <option>OK</option>
                      <option>Regular</option>
                      <option>Requiere reemplazo</option>
                      <option>No aplica</option>
                    </select>
                  </label>
                ))}
              </div>

              <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-neutral-800">
                <p className={MODAL_SECTION_TITLE}>Observaciones de componentes</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={MODAL_LABEL}>Procesador</label>
                    <input
                      type="text"
                      value={formData.obs_procesador}
                      onChange={(e) => updateFormField('obs_procesador', e.target.value)}
                      className={MODAL_FIELD}
                    />
                  </div>
                  <div>
                    <label className={MODAL_LABEL}>Memoria RAM</label>
                    <input
                      type="text"
                      value={formData.obs_ram}
                      onChange={(e) => updateFormField('obs_ram', e.target.value)}
                      className={MODAL_FIELD}
                    />
                  </div>
                  <div>
                    <label className={MODAL_LABEL}>Almacenamiento</label>
                    <input
                      type="text"
                      value={formData.obs_storage}
                      onChange={(e) => updateFormField('obs_storage', e.target.value)}
                      className={MODAL_FIELD}
                    />
                  </div>
                  <div>
                    <label className={MODAL_LABEL}>Cargador / Adaptador</label>
                    <input
                      type="text"
                      value={formData.obs_cargador}
                      onChange={(e) => updateFormField('obs_cargador', e.target.value)}
                      className={MODAL_FIELD}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-neutral-800">
                <p className={MODAL_SECTION_TITLE}>Estado físico</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {PHYSICAL_CHECKLIST_ITEMS.map(label => (
                    <label key={label} className="block">
                      <span className={MODAL_LABEL}>{label}</span>
                      <select
                        value={formData.checklist_estado?.[label] || ''}
                        onChange={e => updateFormField('checklist_estado', { ...formData.checklist_estado, [label]: e.target.value })}
                        className={MODAL_FIELD}
                      >
                        <option value="">Sin evaluar</option>
                        <option>OK</option>
                        <option>Regular</option>
                        <option>Requiere reemplazo</option>
                        <option>No aplica</option>
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className={MODAL_LABEL}>Observaciones del estado físico</span>
                <textarea
                  rows={3}
                  value={formData.checklist_estado?.observaciones_fisicas || ''}
                  onChange={e => updateFormField('checklist_estado', { ...formData.checklist_estado, observaciones_fisicas: e.target.value })}
                  placeholder="Ej. tecla floja, pantalla rayada o golpe en la carcasa"
                  className={`${MODAL_FIELD} resize-y`}
                />
              </label>
            </div>
          )}

          {/* PASO 3: TRABAJO E INSUMOS */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="wizard-work-preset" className={MODAL_LABEL}>
                    Plantilla / Tipo de trabajo SGI
                  </label>
                  <select
                    id="wizard-work-preset"
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      const preset = WORK_TYPES_PRESETS.find(p => p.id === selectedId);
                      if (preset && preset.id !== 'otros') {
                        updateFormField('trabajo_realizado', preset.acciones);
                      }
                    }}
                    className={MODAL_FIELD}
                  >
                    <option value="">Selecciona para auto-llenar</option>
                    {WORK_TYPES_PRESETS.map(preset => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={MODAL_LABEL} htmlFor="centro-stock-reporte">
                    Almacén de insumos (base del equipo)
                  </label>
                  <select
                    id="centro-stock-reporte"
                    value={formData.centro_stock_id || ''}
                    disabled
                    className={MODAL_FIELD}
                  >
                    <option value="">Base no identificada (Perú o YL)</option>
                    <option value="PERU">Base Perú</option>
                    <option value="YL">Base YL</option>
                  </select>
                </div>
              </div>

              {catalogRecetas.length > 0 && (
                <div>
                  <label htmlFor="wizard-receta-select" className={MODAL_LABEL}>
                    <span className="inline-flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Cargar receta de insumos de almacén</span>
                    </span>
                  </label>
                  <select
                    id="wizard-receta-select"
                    onChange={(e) => {
                      const recetaId = e.target.value;
                      if (!recetaId) return;
                      const receta = catalogRecetas.find(r => r.id === parseInt(recetaId, 10));
                      if (receta && receta.insumos) {
                        const insumosFormatted = receta.insumos.map(item => ({
                          insumo_id: item.insumo_id,
                          cantidad: item.cantidad
                        }));
                        updateFormField('insumos_usados', insumosFormatted);
                        updateFormField('receta_version_id', receta.receta_version_id || null);
                        updateFormField('tipo_mantenimiento', receta.tipo_mantenimiento);
                        const textoMateriales = receta.insumos
                          .map(i => `${i.insumo_nombre} (${i.cantidad} ${i.unidad_medida})`)
                          .join(', ');
                        updateFormField('material_utilizado', textoMateriales);
                      }
                    }}
                    className={MODAL_FIELD}
                  >
                    <option value="">Seleccionar receta predefinida</option>
                    {catalogRecetas.map(rec => (
                      <option key={rec.id} value={rec.id}>
                        {rec.nombre} ({rec.tipo_mantenimiento}) · {rec.insumos?.length || 0} insumos
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Consumo de Insumos */}
              <div className="space-y-2.5 border-t border-stone-200 pt-4 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={MODAL_SECTION_TITLE}>Consumo de insumos</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (catalogInsumos.length === 0) return;
                      const firstId = catalogInsumos[0].id;
                      const current = formData.insumos_usados || [];
                      updateFormField('insumos_usados', [...current, { insumo_id: firstId, cantidad: 1 }]);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#FEC926] px-3 py-1.5 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515]"
                  >
                    <span>+ Agregar insumo</span>
                  </button>
                </div>

                {(formData.insumos_usados || []).length === 0 ? (
                  <p className="py-2 text-xs text-stone-500 dark:text-neutral-400">
                    Sin insumos asociados. Puedes seleccionar una receta arriba o agregar insumos manualmente.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(formData.insumos_usados || []).map((item, idx) => {
                      const insumoObj = catalogInsumos.find(i => i.id === parseInt(item.insumo_id, 10));
                      return (
                        <div key={idx} className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap">
                          <select
                            value={item.insumo_id}
                            onChange={(e) => {
                              const newInsumos = [...(formData.insumos_usados || [])];
                              newInsumos[idx].insumo_id = parseInt(e.target.value, 10);
                              updateFormField('insumos_usados', newInsumos);
                            }}
                            className={`${MODAL_FIELD} min-w-0 flex-1`}
                          >
                            {catalogInsumos.map(ins => (
                              <option key={ins.id} value={ins.id}>
                                {ins.nombre} ({ins.codigo}) · Stock: {parseFloat(ins.stock_actual)} {ins.unidad_medida}
                              </option>
                            ))}
                          </select>

                          <div className="flex w-28 items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={item.cantidad}
                              onChange={(e) => {
                                const newInsumos = [...(formData.insumos_usados || [])];
                                newInsumos[idx].cantidad = parseFloat(e.target.value) || 0;
                                updateFormField('insumos_usados', newInsumos);
                              }}
                              className={`${MODAL_FIELD} text-center font-mono`}
                            />
                            <span className="shrink-0 font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                              {insumoObj?.unidad_medida || 'Pza'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const newInsumos = (formData.insumos_usados || []).filter((_, iIdx) => iIdx !== idx);
                              updateFormField('insumos_usados', newInsumos);
                            }}
                            aria-label="Quitar insumo"
                            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-4 border-t border-stone-200 pt-4 dark:border-neutral-800">
                <div>
                  <label htmlFor="wizard-trabajo-realizado" className={MODAL_LABEL}>
                    Acciones / Trabajo realizado *
                  </label>
                  <textarea
                    id="wizard-trabajo-realizado"
                    rows={4}
                    required
                    value={formData.trabajo_realizado}
                    onChange={(e) => updateFormField('trabajo_realizado', e.target.value)}
                    placeholder="Detalla las acciones realizadas: limpieza física, depuración de sistema, cambio de piezas..."
                    className={`${MODAL_FIELD} resize-y font-mono text-xs`}
                  />
                </div>

                <div>
                  <label htmlFor="wizard-material-utilizado" className={MODAL_LABEL}>
                    Material utilizado / Repuestos
                  </label>
                  <input
                    id="wizard-material-utilizado"
                    type="text"
                    value={formData.material_utilizado}
                    readOnly
                    placeholder="Se completa automáticamente con los insumos registrados"
                    className={`${MODAL_FIELD} bg-stone-50 font-mono text-xs text-stone-600 dark:bg-neutral-900 dark:text-neutral-400`}
                  />
                </div>

                <div>
                  <label htmlFor="wizard-observaciones-generales" className={MODAL_LABEL}>
                    Observaciones generales
                  </label>
                  <input
                    id="wizard-observaciones-generales"
                    type="text"
                    value={formData.observaciones_equipo}
                    onChange={(e) => updateFormField('observaciones_equipo', e.target.value)}
                    placeholder="Observaciones adicionales sobre el estado del equipo"
                    className={MODAL_FIELD}
                  />
                </div>
              </div>
            </div>
          )}

          {/* PASO 4: EVIDENCIAS, FIRMAS Y RESUMEN */}
          {currentStep === 3 && (
            <div className="space-y-5">
              {/* Fotos de Evidencia */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-neutral-200">
                    <Camera className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Evidencias fotográficas ({formData.imagenes_evidencia.length})</span>
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className={MODAL_BTN_DARK}
                    >
                      <Camera className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Tomar foto</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className={MODAL_BTN_SECONDARY}
                    >
                      <Upload className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Galería</span>
                    </button>
                  </div>
                </div>

                {uploadingImage && (
                  <p className="animate-pulse text-xs font-medium text-stone-500 dark:text-neutral-400">
                    Procesando y optimizando imagen de evidencia…
                  </p>
                )}

                {formData.imagenes_evidencia.length > 0 && (
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                    {formData.imagenes_evidencia.map((imgSrc, idx) => (
                      <div key={idx} className="group relative aspect-square overflow-hidden rounded-md border border-stone-300 bg-black dark:border-neutral-700">
                        <img src={imgSrc} alt={`Evidencia ${idx + 1}`} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          aria-label={`Eliminar evidencia ${idx + 1}`}
                          className="absolute right-1 top-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-black/75 text-white transition-colors hover:bg-red-600"
                          title="Eliminar foto"
                        >
                          <Trash2 className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Interruptor de ciclo automático a 6 meses */}
              <div className="border-t border-stone-200 pt-4 dark:border-neutral-800">
                <label className="flex cursor-pointer items-start gap-3 select-none">
                  <span className="relative mt-0.5 inline-flex shrink-0 items-center">
                    <input
                      type="checkbox"
                      role="switch"
                      aria-checked={formData.auto_programar_siguiente ?? true}
                      checked={formData.auto_programar_siguiente ?? true}
                      onChange={(e) => updateFormField('auto_programar_siguiente', e.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="h-5 w-10 rounded-full bg-stone-300 transition-colors duration-150 peer-checked:bg-[#FEC926] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#c68a1d] dark:bg-neutral-700"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 peer-checked:translate-x-5 peer-checked:bg-neutral-950"
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-stone-900 dark:text-neutral-100">
                      Agendar automáticamente el siguiente ciclo a 6 meses
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-stone-500 dark:text-neutral-400">
                      Calcula la fecha del próximo mantenimiento preventivo (lunes a sábado) con hora pendiente de asignación.
                    </span>
                  </span>
                </label>
              </div>

              {/* Firma Digital */}
              <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-neutral-800">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Firma digital de conformidad (SGI)</span>
                </h4>
                <SignatureCanvas
                  label="Firma del Técnico de TI"
                  savedSignature={formData.firma_tecnico}
                  onSave={(sigData) => updateFormField('firma_tecnico', sigData)}
                />
              </div>

              {/* Resumen estructurado antes de guardar */}
              <div className="space-y-2.5 rounded-md border border-stone-200/90 bg-stone-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                <p className={MODAL_SECTION_TITLE}>Resumen del reporte</p>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs text-stone-600 sm:grid-cols-2 dark:text-neutral-400">
                  <div><span className="text-stone-400">Equipo:</span> <strong className="font-mono font-medium text-stone-950 dark:text-white">{selectedEq.hostname || selectedEq.serial}</strong></div>
                  <div><span className="text-stone-400">Tipo:</span> <strong className="font-medium capitalize text-stone-950 dark:text-white">{formData.tipo_mantenimiento}</strong></div>
                  <div><span className="text-stone-400">Responsable:</span> <strong className="font-medium text-stone-950 dark:text-white">{formData.empleado_responsable || 'N/A'}</strong></div>
                  <div><span className="text-stone-400">Técnico TI:</span> <strong className="font-medium text-stone-950 dark:text-white">{formData.tecnico_nombre || 'N/A'}</strong></div>
                  <div><span className="text-stone-400">Insumos:</span> <strong className="font-medium tabular-nums text-stone-950 dark:text-white">{(formData.insumos_usados || []).length} registrados</strong></div>
                  <div><span className="text-stone-400">Evidencias:</span> <strong className="font-medium text-stone-950 dark:text-white">{formData.imagenes_evidencia.length} fotos · {formData.firma_tecnico ? 'Firmado' : 'Sin firma'}</strong></div>
                </dl>
              </div>
            </div>
          )}
        </div>

        {/* Footer Fijo limpio y simétrico */}
        <ModalFooter className="justify-between">
          <button type="button" onClick={handleClose} className={MODAL_BTN_SECONDARY}>
            Cancelar
          </button>

          <div className="ml-auto flex items-center gap-2">
            {currentStep > 0 && (
              <button type="button" onClick={handlePrev} className={MODAL_BTN_SECONDARY}>
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Anterior</span>
              </button>
            )}

            {!isLastStep ? (
              <button key="wizard-next-btn" type="button" onClick={handleNext} className={MODAL_BTN_DARK}>
                <span>Siguiente</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : (
              <button
                key="wizard-submit-btn"
                type="submit"
                disabled={uploadingImage}
                className={MODAL_BTN_PRIMARY}
              >
                <Check className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>{uploadingImage ? 'Procesando imagen…' : saveLabel}</span>
              </button>
            )}
          </div>
        </ModalFooter>
      </form>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleImageCapture}
        className="hidden"
      />

      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageCapture}
        className="hidden"
      />
    </Modal>
  );
}
