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
  CheckCircle2
} from 'lucide-react';
import SignatureCanvas from './SignatureCanvas';
import Modal from './ui/Modal';
import { useDialog } from './ui/DialogProvider';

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
  { id: 'evidencias', title: 'Evidencias, Firmas y Resumen', shortTitle: 'Evidencias' }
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
    const { imagenes_evidencia, firma_responsable, firma_tecnico, ...textOnly } = data;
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
  existingMaintenance = null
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
    firma_responsable: null,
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

    const token = localStorage.getItem('jwt_token') || localStorage.getItem('token');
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
        empleado_responsable: existingMaintenance?.empleado_responsable || activeEq.personal_asignado || '',
        area_responsable: existingMaintenance?.area_responsable || activeEq.area || '',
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
        firma_responsable: existingMaintenance?.firma_responsable || null,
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
    const token = localStorage.getItem('jwt_token') || localStorage.getItem('token');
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
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in"
      className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full my-auto overflow-hidden border border-gray-100 max-h-[92vh] flex flex-col"
    >
      {/* Encabezado SGI R2PTI1 */}
      <div className="bg-gradient-to-r from-indigo-800 via-indigo-700 to-purple-800 p-4 text-white flex justify-between items-center shrink-0">
        <div className="flex items-center space-x-2.5 min-w-0">
          <FileCheck className="w-5 h-5 shrink-0 text-amber-300" />
          <div className="min-w-0">
            <h2 id="maintenance-report-modal-title" className="font-bold text-base truncate">
              Reporte de Mantenimiento (SGI R2PTI1)
            </h2>
            <p className="text-[11px] text-indigo-200 truncate">
              Sistema de Gestión Integral • Versión 02
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar"
          className="p-1.5 hover:bg-white/20 rounded-lg text-white/80 hover:text-white transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Stepper Visual del Wizard */}
      <nav
        aria-label="Progreso del reporte de mantenimiento"
        className="bg-slate-50 border-b border-slate-200 px-3 sm:px-6 py-3 shrink-0"
      >
        <ol className="grid grid-cols-4 gap-1.5 sm:gap-3">
          {WIZARD_STEPS.map((step, index) => {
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
                  className={`w-full flex flex-col sm:flex-row items-center sm:items-center gap-1.5 p-2 rounded-xl border text-left transition-all ${
                    isActive
                      ? 'bg-white border-indigo-600 shadow-sm ring-1 ring-indigo-600/20'
                      : isCompleted
                        ? 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-50 cursor-pointer'
                        : isClickable
                          ? 'bg-white/70 border-slate-200 hover:border-indigo-300 cursor-pointer'
                          : 'bg-slate-100/60 border-slate-200/70 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" /> : index + 1}
                  </span>
                  <div className="min-w-0 text-center sm:text-left">
                    <span
                      className={`block text-[11px] font-bold truncate ${
                        isActive
                          ? 'text-indigo-900'
                          : isCompleted
                            ? 'text-emerald-900'
                            : 'text-slate-600'
                      }`}
                    >
                      {step.shortTitle}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Formulario Wizard */}
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        {/* Cuerpo con Scroll */}
        <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Título accesible del paso actual (objetivo de foco al cambiar de paso) */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h3
              ref={stepHeadingRef}
              tabIndex={-1}
              className="text-sm sm:text-base font-bold text-slate-900 outline-none"
            >
              Paso {currentStep + 1}: {activeStepMeta.title}
            </h3>
            <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full shrink-0">
              {currentStep + 1} / {WIZARD_STEPS.length}
            </span>
          </div>

          {/* Alerta inline de validación del paso */}
          {stepError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="font-medium">{stepError}</span>
            </div>
          )}

          {/* PASO 1: DATOS GENERALES */}
          {currentStep === 0 && (
            <div className="space-y-4">
              {/* Selector de Equipo de la Base de Datos con Búsqueda */}
              {equiposList.length > 0 && (
                <div className="space-y-2 border-b border-slate-100 pb-4">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Seleccionar Equipo de la Base de Datos
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Filtrar por Hostname, Serial, Personal, Área, Marca..."
                      value={eqSearchFilter}
                      onChange={handleSearchFilterChange}
                      className="w-full text-xs pl-8 pr-3 py-2 rounded-lg border border-gray-300 bg-gray-50 focus:bg-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <select
                    value={selectedEq?.id || ''}
                    onChange={handleSelectEquipment}
                    className="w-full text-xs p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 font-medium focus:ring-2 focus:ring-indigo-500"
                  >
                    {filteredEquipments.length === 0 ? (
                      <option value="">No se encontraron equipos con esa búsqueda</option>
                    ) : (
                      filteredEquipments.map((eq) => (
                        <option key={eq.id} value={eq.id}>
                          [{eq.hostname || 'SIN HOSTNAME'}] - Serial: {eq.serial} ({eq.marca} {eq.modelo}) - Asignado: {eq.personal_asignado || 'N/A'}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              {/* Ficha Resumen del Equipo Seleccionado */}
              {selectedEq && (
                <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-xs space-y-1.5">
                  <div className="flex flex-wrap justify-between items-center gap-2 font-bold text-gray-900 border-b border-slate-200 pb-1.5">
                    <span className="flex items-center space-x-1.5">
                      <Laptop className="w-4 h-4 text-indigo-600" />
                      <span>{selectedEq.hostname || 'SIN HOSTNAME'}</span>
                    </span>
                    <span className="font-mono text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                      Serial: {selectedEq.serial}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-gray-600">
                    <div><span className="font-semibold text-gray-800">Marca/Modelo:</span> {selectedEq.marca} {selectedEq.modelo}</div>
                    <div><span className="font-semibold text-gray-800">SO:</span> {selectedEq.so || 'N/A'}</div>
                    <div><span className="font-semibold text-gray-800">Responsable:</span> {selectedEq.personal_asignado || 'No asignado'}</div>
                    <div><span className="font-semibold text-gray-800">Área:</span> {selectedEq.area || 'N/A'}</div>
                  </div>
                </div>
              )}

              {/* Configuración Mantenimiento */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="wizard-tipo-mantenimiento" className="block text-xs font-semibold text-gray-700 mb-1">
                    Tipo Mantenimiento
                  </label>
                  <select
                    id="wizard-tipo-mantenimiento"
                    value={formData.tipo_mantenimiento}
                    onChange={(e) => { updateFormField('tipo_mantenimiento', e.target.value); updateFormField('receta_version_id', null); }}
                    className="w-full text-xs p-2.5 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="preventivo">Preventivo</option>
                    <option value="correctivo">Correctivo</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="wizard-area-responsable" className="block text-xs font-semibold text-gray-700 mb-1">
                    Área del Responsable
                  </label>
                  <input
                    id="wizard-area-responsable"
                    type="text"
                    value={formData.area_responsable}
                    onChange={(e) => updateFormField('area_responsable', e.target.value)}
                    placeholder="Ej. Procura, Sistemas..."
                    className="w-full text-xs p-2.5 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Datos del Personal y Técnico */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="wizard-empleado-responsable" className="block text-xs font-semibold text-gray-700 mb-1">
                    Empleado / Responsable del Equipo
                  </label>
                  <input
                    id="wizard-empleado-responsable"
                    type="text"
                    value={formData.empleado_responsable}
                    onChange={(e) => updateFormField('empleado_responsable', e.target.value)}
                    placeholder="Nombre del usuario que utiliza el equipo"
                    className="w-full text-xs p-2.5 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="wizard-tecnico-nombre" className="block text-xs font-semibold text-gray-700 mb-1">
                      Técnico TI
                    </label>
                    <input
                      id="wizard-tecnico-nombre"
                      type="text"
                      value={formData.tecnico_nombre}
                      onChange={(e) => updateFormField('tecnico_nombre', e.target.value)}
                      placeholder="Nombre técnico"
                      className="w-full text-xs p-2.5 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="wizard-tecnico-no-empleado" className="block text-xs font-semibold text-gray-700 mb-1">
                      No. Empleado TI
                    </label>
                    <input
                      id="wizard-tecnico-no-empleado"
                      type="text"
                      value={formData.tecnico_no_empleado}
                      onChange={(e) => updateFormField('tecnico_no_empleado', e.target.value)}
                      placeholder="Ej: TI-01"
                      className="w-full text-xs p-2.5 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PASO 2: CHECKLIST OPERATIVO Y FÍSICO */}
          {currentStep === 1 && (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                  Checklist de Estado Físico y Operativo
                </span>
                <button
                  type="button"
                  onClick={handleMarkAllChecklistOk}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Marcar todo OK</span>
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-700">Estado operativo</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {OPERATIVE_CHECKLIST_ITEMS.map(({ key, label }) => (
                    <label key={key} className="text-[11px] font-semibold text-gray-600 space-y-1 block">
                      <span>{label}</span>
                      <select
                        value={formData.checklist_estado?.[key] || ''}
                        onChange={e => updateFormField('checklist_estado', { ...formData.checklist_estado, [key]: e.target.value })}
                        className="w-full text-xs p-2 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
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

              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-700">Observaciones de componentes</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Procesador</label>
                    <input
                      type="text"
                      value={formData.obs_procesador}
                      onChange={(e) => updateFormField('obs_procesador', e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Memoria RAM</label>
                    <input
                      type="text"
                      value={formData.obs_ram}
                      onChange={(e) => updateFormField('obs_ram', e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Almacenamiento</label>
                    <input
                      type="text"
                      value={formData.obs_storage}
                      onChange={(e) => updateFormField('obs_storage', e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Cargador / Adaptador</label>
                    <input
                      type="text"
                      value={formData.obs_cargador}
                      onChange={(e) => updateFormField('obs_cargador', e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-200">
                <p className="text-xs font-semibold text-gray-700">Estado físico</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PHYSICAL_CHECKLIST_ITEMS.map(label => (
                    <label key={label} className="text-[11px] font-semibold text-gray-600 space-y-1 block">
                      <span>{label}</span>
                      <select
                        value={formData.checklist_estado?.[label] || ''}
                        onChange={e => updateFormField('checklist_estado', { ...formData.checklist_estado, [label]: e.target.value })}
                        className="w-full text-xs p-2 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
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

              <label className="block text-[11px] font-semibold text-gray-700 space-y-1">
                <span>Observaciones del estado físico</span>
                <textarea
                  rows="3"
                  value={formData.checklist_estado?.observaciones_fisicas || ''}
                  onChange={e => updateFormField('checklist_estado', { ...formData.checklist_estado, observaciones_fisicas: e.target.value })}
                  placeholder="Ej. tecla floja, pantalla rayada o golpe en la carcasa"
                  className="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
                />
              </label>
            </div>
          )}

          {/* PASO 3: TRABAJO E INSUMOS */}
          {currentStep === 2 && (
            <div className="space-y-4 bg-indigo-50/40 p-4 rounded-xl border border-indigo-100">
              <div>
                <label htmlFor="wizard-work-preset" className="block text-xs font-bold text-indigo-900 mb-1">
                  Seleccionar Plantilla / Tipo de Trabajo SGI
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
                  className="w-full text-xs p-2.5 rounded-xl border border-indigo-300 font-bold bg-white text-indigo-950 focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">-- Seleccionar Tipo de Trabajo (Auto-llenar Acciones y Material) --</option>
                  {WORK_TYPES_PRESETS.map(preset => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-amber-900 mb-1" htmlFor="centro-stock-reporte">
                  Almacén de insumos según la base del equipo
                </label>
                <select
                  id="centro-stock-reporte"
                  value={formData.centro_stock_id || ''}
                  disabled
                  className="w-full text-xs p-2.5 rounded-xl border border-indigo-300 bg-white/80 text-gray-700"
                >
                  <option value="">Base no identificada: asigna Perú o YL al equipo</option>
                  <option value="PERU">Base Perú</option>
                  <option value="YL">Base YL</option>
                </select>
              </div>

              {/* Cargar Receta de Mantenimiento & Descuento de Almacén */}
              {catalogRecetas.length > 0 && (
                <div>
                  <label htmlFor="wizard-receta-select" className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-1">
                    <Package className="w-4 h-4" />
                    <span>Cargar Receta de Insumos de Almacén:</span>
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
                    className="w-full text-xs p-2.5 rounded-xl border border-amber-300 font-bold bg-amber-50/60 text-amber-950 focus:ring-2 focus:ring-amber-500 outline-none"
                  >
                    <option value="">-- Cargar Receta Predefinida de Insumos --</option>
                    {catalogRecetas.map(rec => (
                      <option key={rec.id} value={rec.id}>
                        {rec.nombre} ({rec.tipo_mantenimiento}) - {rec.insumos?.length || 0} insumos
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Captura Detallada de Insumos Consumidos */}
              <div className="space-y-2 border-t border-indigo-200 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-gray-800 uppercase tracking-wider font-mono">
                    Consumo de Insumos para Descuento de Stock:
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (catalogInsumos.length === 0) return;
                      const firstId = catalogInsumos[0].id;
                      const current = formData.insumos_usados || [];
                      updateFormField('insumos_usados', [...current, { insumo_id: firstId, cantidad: 1 }]);
                    }}
                    className="px-2.5 py-1 bg-brand-yellow-medium hover:bg-brand-ochre hover:text-white text-black font-bold text-[11px] rounded-lg transition shadow-sm"
                  >
                    + Agregar Insumo
                  </button>
                </div>

                {(formData.insumos_usados || []).length === 0 ? (
                  <p className="text-[11px] text-gray-500 italic bg-white p-2.5 rounded-lg border border-gray-200">
                    Sin insumos del catálogo asociados. Puedes seleccionar una receta arriba o hacer clic en "+ Agregar Insumo".
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(formData.insumos_usados || []).map((item, idx) => {
                      const insumoObj = catalogInsumos.find(i => i.id === parseInt(item.insumo_id, 10));
                      return (
                        <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-white p-2 rounded-lg border border-indigo-200 min-w-0">
                          <select
                            value={item.insumo_id}
                            onChange={(e) => {
                              const newInsumos = [...(formData.insumos_usados || [])];
                              newInsumos[idx].insumo_id = parseInt(e.target.value, 10);
                              updateFormField('insumos_usados', newInsumos);
                            }}
                            className="w-full sm:w-auto sm:flex-1 min-w-0 text-xs p-1.5 rounded-lg border border-gray-300 font-medium"
                          >
                            {catalogInsumos.map(ins => (
                              <option key={ins.id} value={ins.id}>
                                {ins.nombre} ({ins.codigo}) - Stock: {parseFloat(ins.stock_actual)} {ins.unidad_medida}
                              </option>
                            ))}
                          </select>

                          <div className="w-28 flex items-center space-x-1">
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
                              className="w-full text-xs p-1.5 rounded-lg border border-gray-300 font-mono font-bold text-center"
                            />
                            <span className="text-[10px] text-gray-600 font-mono">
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
                            className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-md font-bold transition-colors"
                          >
                            −
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="wizard-trabajo-realizado" className="block text-xs font-semibold text-gray-700 mb-1">
                  Acciones / Trabajo Realizado <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="wizard-trabajo-realizado"
                  rows="4"
                  required
                  value={formData.trabajo_realizado}
                  onChange={(e) => updateFormField('trabajo_realizado', e.target.value)}
                  placeholder="Detalle las acciones realizadas: limpieza física, depuración de sistema, cambio de piezas, formateo, etc."
                  className="w-full text-xs p-2.5 rounded-xl border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500 font-mono"
                />
              </div>

              <div>
                <label htmlFor="wizard-material-utilizado" className="block text-xs font-semibold text-gray-700 mb-1">
                  Material Utilizado / Repuestos
                </label>
                <input
                  id="wizard-material-utilizado"
                  type="text"
                  value={formData.material_utilizado}
                  readOnly
                  placeholder="Ej: Alcohol Isopropílico, Pasta térmica, toallitas húmedas, hisopos..."
                  className="w-full text-xs p-2.5 rounded-xl border border-gray-300 bg-white/80 focus:ring-2 focus:ring-indigo-500 font-mono text-gray-700"
                />
              </div>

              <div>
                <label htmlFor="wizard-observaciones-generales" className="block text-xs font-semibold text-gray-700 mb-1">
                  Observaciones Generales
                </label>
                <input
                  id="wizard-observaciones-generales"
                  type="text"
                  value={formData.observaciones_equipo}
                  onChange={(e) => updateFormField('observaciones_equipo', e.target.value)}
                  placeholder="Observaciones adicionales sobre el estado del equipo"
                  className="w-full text-xs p-2.5 rounded-xl border border-gray-300 bg-white focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}

          {/* PASO 4: EVIDENCIAS, FIRMAS Y RESUMEN */}
          {currentStep === 3 && (
            <div className="space-y-4">
              {/* Fotos de Evidencia */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-xs font-bold text-gray-700 flex items-center space-x-1.5">
                    <Camera className="w-4 h-4 text-indigo-600" />
                    <span>Imágenes de Prueba / Evidencias ({formData.imagenes_evidencia.length})</span>
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 rounded-lg border border-indigo-600 flex items-center space-x-1 shadow-sm transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Tomar Foto (Cámara)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg border border-indigo-200 flex items-center space-x-1 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Galería / Archivos</span>
                    </button>
                  </div>
                </div>

                {uploadingImage && (
                  <p className="text-[11px] text-indigo-600 animate-pulse font-medium">
                    Procesando y optimizando imagen de evidencia...
                  </p>
                )}

                {formData.imagenes_evidencia.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                    {formData.imagenes_evidencia.map((imgSrc, idx) => (
                      <div key={idx} className="relative group rounded-lg overflow-hidden border bg-white aspect-square">
                        <img src={imgSrc} alt={`Evidencia ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          aria-label={`Eliminar evidencia ${idx + 1}`}
                          className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-full opacity-90 hover:opacity-100 transition-opacity shadow-sm"
                          title="Eliminar foto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Opción de Ciclo Automático a 6 Meses */}
              <div className="bg-indigo-50/80 rounded-xl p-3.5 border border-indigo-200 text-xs space-y-1.5">
                <label className="flex items-start space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.auto_programar_siguiente ?? true}
                    onChange={(e) => updateFormField('auto_programar_siguiente', e.target.checked)}
                    className="mt-0.5 w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500 border-gray-300"
                  />
                  <div>
                    <span className="font-bold text-indigo-900 block">
                      Agendar automáticamente el siguiente ciclo a 6 meses
                    </span>
                    <p className="text-indigo-700 text-[11px] leading-relaxed">
                      Calcula automáticamente la fecha del próximo mantenimiento preventivo (ajustado de Lunes a Sábado). La hora se marcará como <i>Pendiente</i> para asignación del coordinador.
                    </p>
                  </div>
                </label>
              </div>

              {/* Firmas Digitales de Conformidad */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  <span>Firmas Digitales de Conformidad (SGI)</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <span className="block text-xs font-semibold text-gray-700 mb-1">
                      Firma del usuario o responsable del equipo
                    </span>
                    <SignatureCanvas
                      savedSignature={formData.firma_responsable}
                      onSave={(sigData) => updateFormField('firma_responsable', sigData)}
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-semibold text-gray-700 mb-1">
                      Firma del Técnico de TI
                    </span>
                    <SignatureCanvas
                      savedSignature={formData.firma_tecnico}
                      onSave={(sigData) => updateFormField('firma_tecnico', sigData)}
                    />
                  </div>
                </div>
              </div>

              {/* Resumen del Reporte antes de Guardar */}
              <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3.5 text-xs space-y-1.5">
                <p className="font-bold text-amber-950 uppercase tracking-wider text-[11px]">
                  Resumen del Reporte
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-amber-900">
                  <div>
                    <span className="font-semibold">Equipo:</span> {selectedEq.hostname || selectedEq.serial}
                  </div>
                  <div>
                    <span className="font-semibold">Tipo:</span>{' '}
                    <span className="capitalize">{formData.tipo_mantenimiento}</span>
                  </div>
                  <div>
                    <span className="font-semibold">Responsable:</span> {formData.empleado_responsable || 'N/A'}
                  </div>
                  <div>
                    <span className="font-semibold">Técnico TI:</span> {formData.tecnico_nombre || 'N/A'}
                  </div>
                  <div>
                    <span className="font-semibold">Insumos:</span> {(formData.insumos_usados || []).length} registrados
                  </div>
                  <div>
                    <span className="font-semibold">Evidencias:</span> {formData.imagenes_evidencia.length} fotos •{' '}
                    {formData.firma_tecnico ? 'Firmado' : 'Sin firma'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Fijo con Navegación del Wizard */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 text-xs font-semibold text-gray-600 bg-white border border-gray-300 hover:bg-gray-100 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <span className="hidden sm:inline text-[11px] font-medium text-slate-500">
              Paso {currentStep + 1} de {WIZARD_STEPS.length}
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {currentStep > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl flex items-center gap-1 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Anterior</span>
              </button>
            )}

            {!isLastStep ? (
              <button
                key="wizard-next-btn"
                type="button"
                onClick={handleNext}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm flex items-center gap-1 transition-colors"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                key="wizard-submit-btn"
                type="submit"
                disabled={uploadingImage}
                className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl shadow-md flex items-center space-x-1.5 transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>{uploadingImage ? 'Procesando imagen...' : 'Guardar Reporte y Finalizar'}</span>
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Inputs de captura de archivo fuera del formulario para inmunidad absoluta contra submit indeseados */}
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
