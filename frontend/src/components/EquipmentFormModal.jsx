import React, { useState, useEffect } from 'react';
import { Save, Layers } from 'lucide-react';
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
import { getAuthToken } from '../utils/authStorage';

const ATTRIBUTE_OPTIONS = {
  tipo_impresora: ['Láser', 'Inyección de tinta', 'Térmica', 'Multifuncional'],
  conectividad: ['Wi-Fi', 'Ethernet', 'Wi-Fi y Ethernet'],
  anclaje: ['BASE MESA', 'PARED', 'SOPORTE MESA'],
  tipo_redes: ['ROUTER', 'SWITCH', 'HUB', 'ACCESS POINT'],
  tipo_periferico: ['Teclado', 'Mouse', 'Diadema', 'Webcam', 'Docking Station', 'Adaptador', 'Cable', 'Otro'],
  tipo_servidor: ['Servidor físico', 'Servidor virtual', 'NAS', 'SAN', 'Almacenamiento externo'],
  tipo_vigilancia: ['Cámara IP', 'Cámara analógica', 'NVR', 'DVR', 'Control de acceso', 'Otro'],
  so: ['Android', 'iOS', 'Windows', 'Windows Server', 'Linux', 'macOS'],
  tipo_ups: ['Torre', 'Rack', 'Online', 'Line Interactive'],
  gpu_tipo: ['INTEGRADA', 'DEDICADA'],
  estado_fisico: ['EXCELENTE', 'BUENO', 'REGULAR', 'DEFICIENTE']
};

const capacityWithGb = (value) => {
  const normalized = String(value ?? '').trim();
  return /^\d+(?:[.,]\d+)?$/.test(normalized) ? `${normalized} GB` : normalized;
};

const INITIAL_FORM = {
  item: '',
  personal_asignado: '',
  empleado_id: '',
  tipo_equipo_id: 1,
  empresa: '',
  ciudad: '',
  area: '',
  hostname: '',
  marca: '',
  modelo: '',
  serial: '',
  so: '',
  cpu: '',
  ram_capacidad: '',
  disco_capacidad: '',
  gpu_tipo: 'INTEGRADA',
  gpu_modelo: '',
  estado_fisico: 'EXCELENTE',
  mac_wifi: '',
  bitlocker_habilitado: false,
  bitlocker_identificador: '',
  bitlocker_clave: '',
  uso_recomendado: '',
  observaciones: '',
  especificaciones_extra: {},
  atributos_categoria: {}
};

export default function EquipmentFormModal({ isOpen, onClose, onSave, equipmentToEdit, token }) {
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [empleados, setEmpleados] = useState([]);
  const [catalogos, setCatalogos] = useState({
    tipos_equipo: [],
    empresas: [],
    bases: [],
    areas: []
  });

  useEffect(() => {
    if (isOpen) {
      const storedToken = token || getAuthToken();
      const headers = storedToken ? { Authorization: `Bearer ${storedToken}` } : {};

      // Cargar lista de empleados para la lista desplegable
      fetch('/api/empleados', { headers })
        .then(res => res.ok ? res.json() : [])
        .then(data => setEmpleados(Array.isArray(data) ? data : []))
        .catch(err => console.error('Error al cargar empleados:', err));

      // Cargar catálogos para llenar selectores
      fetch('/api/catalogos', { headers })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data) {
            setCatalogos({
              tipos_equipo: Array.isArray(data.tipos_equipo) ? data.tipos_equipo : [],
              empresas: Array.isArray(data.empresas) ? data.empresas : [],
              bases: Array.isArray(data.bases) ? data.bases : [],
              areas: Array.isArray(data.areas) ? data.areas : []
            });
          }
        })
        .catch(err => console.error('Error al cargar catálogos en modal:', err));

      if (equipmentToEdit) {
        let extra = equipmentToEdit.especificaciones_extra || {};
        if (typeof extra === 'string') {
          try { extra = JSON.parse(extra); } catch (e) { extra = {}; }
        }
        const rawAttrs = equipmentToEdit.atributos_categoria || {};
        const mergedAttrs = { ...rawAttrs };
        const hasVal = (v) => v !== undefined && v !== null && v !== '';
        for (const [k, v] of Object.entries(extra)) {
          if (!hasVal(mergedAttrs[k]) && hasVal(v)) mergedAttrs[k] = v;
        }
        for (const [k, v] of Object.entries(equipmentToEdit)) {
          if (k !== 'atributos_categoria' && k !== 'especificaciones_extra' && !hasVal(mergedAttrs[k]) && hasVal(v)) {
            mergedAttrs[k] = v;
          }
        }
        setFormData({
          ...INITIAL_FORM,
          ...equipmentToEdit,
          tipo_equipo_id: equipmentToEdit.tipo_equipo_id || 1,
          especificaciones_extra: extra,
          atributos_categoria: mergedAttrs
        });
      } else {
        setFormData(INITIAL_FORM);
      }
    }
  }, [equipmentToEdit, isOpen, token]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleExtraChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      especificaciones_extra: {
        ...(prev.especificaciones_extra || {}),
        [name]: value
      }
    }));
  };

  const handleBitLockerToggle = (e) => {
    const enabled = e.target.checked;
    setFormData(prev => ({
      ...prev,
      bitlocker_habilitado: enabled,
      bitlocker_identificador: enabled ? prev.bitlocker_identificador : '',
      bitlocker_clave: enabled ? prev.bitlocker_clave : ''
    }));
  };

  const handleCategoryAttributeChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      atributos_categoria: { ...(prev.atributos_categoria || {}), [name]: type === 'checkbox' ? checked : value }
    }));
  };

  const handleCategoryCapacityBlur = (key) => (event) => {
    setFormData(prev => ({
      ...prev,
      atributos_categoria: { ...(prev.atributos_categoria || {}), [key]: capacityWithGb(event.target.value) }
    }));
  };

  const handleCategoryMultiSelect = (key, option) => (event) => {
    setFormData(prev => {
      const selected = new Set(String(prev.atributos_categoria?.[key] || '').split(', ').filter(Boolean));
      if (event.target.checked) selected.add(option); else selected.delete(option);
      return { ...prev, atributos_categoria: { ...(prev.atributos_categoria || {}), [key]: [...selected].join(', ') } };
    });
  };

  const handleEmpleadoSelect = (e) => {
    const empId = e.target.value;
    if (!empId) {
      setFormData(prev => ({
        ...prev,
        empleado_id: '',
        personal_asignado: ''
      }));
      return;
    }

    const selectedEmp = empleados.find(emp => String(emp.id) === String(empId));
    if (selectedEmp) {
      setFormData(prev => ({
        ...prev,
        empleado_id: selectedEmp.id,
        personal_asignado: selectedEmp.nombre,
        empresa: prev.empresa || selectedEmp.empresa || '',
        area: prev.area || selectedEmp.area || ''
      }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const formattedAttributes = { ...(formData.atributos_categoria || {}) };
    for (const key of ['ram_capacidad', 'disco_capacidad']) {
      if (Object.prototype.hasOwnProperty.call(formattedAttributes, key)) {
        formattedAttributes[key] = capacityWithGb(formattedAttributes[key]);
      }
    }
    onSave({
      ...formData,
      ram_capacidad: capacityWithGb(formData.ram_capacidad),
      disco_capacidad: capacityWithGb(formData.disco_capacidad),
      atributos_categoria: formattedAttributes
    });
  };

  const currentTipoId = Number(formData.tipo_equipo_id || 1);
  const extraSpecs = formData.especificaciones_extra || {};
  const selectedTipo = catalogos.tipos_equipo.find(tipo => Number(tipo.id) === currentTipoId);
  const categoryAttributes = selectedTipo?.atributos || [];
  const usesStructuredSchema = categoryAttributes.some(attribute =>
    attribute.clave === 'estado_fisico' || attribute.clave === 'uso_recomendado'
  );
  const physicalAttributeKeys = new Set(['mac_wifi', 'estado_fisico', 'uso_recomendado', 'observaciones']);
  const hardwareAttributes = categoryAttributes.filter(attribute => !physicalAttributeKeys.has(attribute.clave));
  const physicalAttributes = categoryAttributes.filter(attribute =>
    ['mac_wifi', 'estado_fisico', 'uso_recomendado'].includes(attribute.clave)
  );
  const macAttribute = physicalAttributes.find(attribute => attribute.clave === 'mac_wifi');
  const observationsAttribute = categoryAttributes.find(attribute => attribute.clave === 'observaciones');

  const renderCategoryAttribute = (attribute, options = {}) => {
    const savedValue = formData.atributos_categoria?.[attribute.clave] ?? '';
    const value = attribute.clave === 'disponible_soporte' && savedValue === '' ? true : savedValue;
    const fieldClass = options.fullWidth ? 'md:col-span-3' : '';
    if (attribute.tipo === 'si_no') {
      return (
        <label key={attribute.clave} className={`flex items-center gap-2 self-end pb-2 text-xs font-medium text-stone-700 dark:text-neutral-300 ${fieldClass}`}>
          <input type="checkbox" name={attribute.clave} checked={Boolean(value)}
            onChange={handleCategoryAttributeChange} className="h-4 w-4 rounded border-stone-300 accent-[#FEC926] dark:border-neutral-600" />
          {attribute.nombre}{attribute.requerido ? ' *' : ''}
        </label>
      );
    }
    if (attribute.clave === 'tipo_ups') {
      const selected = new Set(String(value).split(', ').filter(Boolean));
      return (
        <fieldset key={attribute.clave} className={`rounded-md border border-stone-200 bg-[#FAFAF8] p-3 dark:border-neutral-800 dark:bg-[#111113] ${fieldClass}`}>
          <legend className="px-1 text-xs font-medium text-stone-700 dark:text-neutral-300">{attribute.nombre}</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {ATTRIBUTE_OPTIONS.tipo_ups.map(option => (
              <label key={option} className="flex items-center gap-1.5 text-xs text-stone-700 dark:text-neutral-300">
                <input type="checkbox" checked={selected.has(option)} onChange={handleCategoryMultiSelect(attribute.clave, option)} className="accent-[#FEC926]" />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    return (
      <div key={attribute.clave} className={fieldClass}>
        <label className={MODAL_LABEL}>{attribute.nombre}{attribute.requerido ? ' *' : ''}</label>
        {options.textarea ? (
          <textarea name={attribute.clave} rows={3} required={attribute.requerido} value={value}
            onChange={handleCategoryAttributeChange}
            className={`${MODAL_FIELD} resize-y`}
            placeholder="Detalles adicionales, accesorios o historial del equipo..." />
        ) : ATTRIBUTE_OPTIONS[attribute.clave] ? (
          <select name={attribute.clave} required={attribute.requerido} value={value}
            onChange={handleCategoryAttributeChange}
            className={MODAL_FIELD}>
            <option value="">Selecciona una opción</option>
            {value && !ATTRIBUTE_OPTIONS[attribute.clave].includes(value) && (
              <option value={value}>{value}</option>
            )}
            {ATTRIBUTE_OPTIONS[attribute.clave].map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        ) : (
          <input type={attribute.tipo === 'numero' ? 'number' : attribute.tipo === 'fecha' ? 'date' : 'text'}
            step={attribute.tipo === 'numero' ? 'any' : undefined} name={attribute.clave}
            required={attribute.requerido} value={value} onChange={handleCategoryAttributeChange}
            onBlur={['ram_capacidad', 'disco_capacidad'].includes(attribute.clave) ? handleCategoryCapacityBlur(attribute.clave) : undefined}
            className={MODAL_FIELD} />
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="equipment-form-modal-title"
      className={`${MODAL_PANEL} max-w-4xl`}
    >
      <ModalHeader
        title={equipmentToEdit ? 'Editar equipo' : 'Nuevo equipo de inventario'}
        titleId="equipment-form-modal-title"
        subtitle={equipmentToEdit ? `${equipmentToEdit.hostname || 'Sin hostname'} · ${equipmentToEdit.serial || 'Sin serie'}` : 'Registro de activo en inventario TI'}
        subtitleMono={Boolean(equipmentToEdit)}
        icon={Layers}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
          {/* Clasificación de Categoría & Datos Generales */}
          <div>
            <h3 className={`${MODAL_SECTION_TITLE} mb-3 border-b border-stone-200 pb-2 dark:border-neutral-800`}>
              Categoría del equipo y asignación
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-neutral-300 mb-1.5">
                  Tipo de equipo / Categoría *
                </label>
                <select
                  name="tipo_equipo_id"
                  value={formData.tipo_equipo_id || 1}
                  onChange={handleChange}
                  className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-950 outline-none focus:border-stone-950 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926]"
                >
                  {catalogos.tipos_equipo.length > 0 ? (
                    catalogos.tipos_equipo.map(t => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))
                  ) : (
                    <>
                      <option value={1}>Equipo de Cómputo</option>
                      <option value={2}>Impresora / Multifuncional</option>
                      <option value={3}>Monitor / Pantalla</option>
                      <option value={4}>Redes y Comunicaciones</option>
                      <option value={5}>Periféricos y Accesorios</option>
                      <option value={6}>Servidor / Almacenamiento</option>
                      <option value={7}>Movilidad / Smartphone / Tablet</option>
                      <option value={8}>No Break / UPS</option>
                      <option value={9}>Vigilancia</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className={MODAL_LABEL}>Ítem (Número)</label>
                <input
                  type="number"
                  name="item"
                  value={formData.item || ''}
                  onChange={handleChange}
                  className={MODAL_FIELD}
                  placeholder="ej. 1"
                />
              </div>

              <div>
                <label className={MODAL_LABEL}>Personal Asignado</label>
                <select
                  value={formData.empleado_id || ''}
                  onChange={handleEmpleadoSelect}
                  className={`${MODAL_FIELD} font-medium`}
                >
                  <option value="">-- Sin asignar (Resguardo) --</option>
                  {empleados.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.nombre} {emp.area ? `(${emp.area})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={MODAL_LABEL}>Empresa</label>
                <select
                  name="empresa"
                  value={formData.empresa || ''}
                  onChange={handleChange}
                  className={MODAL_FIELD}
                >
                  <option value="">Selecciona una empresa</option>
                  {formData.empresa && !catalogos.empresas.some(emp => (emp.acronimo || emp.nombre) === formData.empresa) && (
                    <option value={formData.empresa}>{formData.empresa}</option>
                  )}
                  {catalogos.empresas.map(emp => <option key={emp.id} value={emp.acronimo || emp.nombre}>{emp.acronimo ? `${emp.acronimo} — ${emp.nombre}` : emp.nombre}</option>)}
                </select>
              </div>

              <div>
                <label className={MODAL_LABEL}>Ciudad / Base</label>
                <select
                  name="ciudad"
                  value={formData.ciudad || ''}
                  onChange={handleChange}
                  className={MODAL_FIELD}
                >
                  <option value="">Selecciona una base / ciudad</option>
                  {catalogos.bases.map(b => <option key={b.id} value={b.nombre}>{b.nombre}</option>)}
                </select>
              </div>

              <div>
                <label className={MODAL_LABEL}>Área / Depto</label>
                <select
                  name="area"
                  value={formData.area || ''}
                  onChange={handleChange}
                  className={MODAL_FIELD}
                >
                  <option value="">Selecciona un área / departamento</option>
                  {catalogos.areas.map(a => <option key={a.id} value={a.nombre}>{a.nombre}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Especificaciones del Hardware Dinámicas según Categoría */}
          <div>
            <h3 className={`${MODAL_SECTION_TITLE} mb-3 border-b border-stone-200 pb-2 dark:border-neutral-800`}>
              Identificación y Hardware / Especificaciones
            </h3>

            {categoryAttributes.length > 0 && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {hardwareAttributes.map(attribute => renderCategoryAttribute(attribute))}
              </div>
            )}

            {/* Categoría 1: Equipo de Cómputo & Categoría 6: Servidor / Almacenamiento */}
            {categoryAttributes.length === 0 && (currentTipoId === 1 || currentTipoId === 6) && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Hostname (Nombre Red)</label>
                  <input
                    type="text"
                    name="hostname"
                    value={formData.hostname || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono`}
                    placeholder="PC-SYS-001"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Marca</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="Dell, Lenovo, HP"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="Latitude 5420"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Sistema Operativo</label>
                  <input
                    type="text"
                    name="so"
                    value={formData.so || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="Windows 11 Pro / Linux / N/A"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>CPU (Procesador)</label>
                  <input
                    type="text"
                    name="cpu"
                    value={formData.cpu || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="Intel i7 11th Gen"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Capacidad RAM</label>
                  <input
                    type="text"
                    name="ram_capacidad"
                    value={formData.ram_capacidad || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="16 GB"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Capacidad Disco</label>
                  <input
                    type="text"
                    name="disco_capacidad"
                    value={formData.disco_capacidad || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="512 GB SSD"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Tipo GPU</label>
                  <select
                    name="gpu_tipo"
                    value={String(formData.gpu_tipo || '').trim().toUpperCase().startsWith('DEDICAD') ? 'DEDICADA' : 'INTEGRADA'}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                  >
                    <option value="INTEGRADA">INTEGRADA</option>
                    <option value="DEDICADA">DEDICADA</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 2: Impresora / Multifuncional */}
            {categoryAttributes.length === 0 && currentTipoId === 2 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="HP, Epson, Canon, Brother"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="LaserJet Pro M404dn"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Tipo de Impresora</label>
                  <select
                    name="tipo_impresora"
                    value={extraSpecs.tipo_impresora || 'Tóner'}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                  >
                    <option value="Tóner">Tóner (Láser)</option>
                    <option value="Cartucho">Cartucho</option>
                    <option value="Tinta">Tinta Continua</option>
                    <option value="Térmica">Térmica</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 3: Monitor / Pantalla */}
            {categoryAttributes.length === 0 && currentTipoId === 3 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="Dell, Samsung, LG, HP"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="P2419H"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Tamaño de Pantalla</label>
                  <input
                    type="text"
                    name="tamano_pantalla"
                    value={extraSpecs.tamano_pantalla || ''}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                    placeholder="24 pulgadas, 27 pulgadas..."
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={MODAL_LABEL}>Anclaje / Soporte</label>
                  <select
                    name="anclaje"
                    value={extraSpecs.anclaje || 'Base de mesa'}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                  >
                    <option value="Base de mesa">Base de mesa</option>
                    <option value="Anclaje de pared">Anclaje de pared</option>
                    <option value="Brazo de mesa">Brazo de mesa</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 4: Redes y Comunicaciones */}
            {categoryAttributes.length === 0 && currentTipoId === 4 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="Cisco, Ubiquiti, TP-Link, Mikrotik"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="UniFi AP AC Pro"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Tipo de Dispositivo</label>
                  <select
                    name="tipo_redes"
                    value={extraSpecs.tipo_redes || 'Access Point'}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                  >
                    <option value="Access Point">Access Point</option>
                    <option value="Router">Router</option>
                    <option value="Switch">Switch</option>
                    <option value="Modem">Modem</option>
                    <option value="Firewall">Firewall</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 5: Periféricos y Accesorios */}
            {categoryAttributes.length === 0 && currentTipoId === 5 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="Logitech, Dell, Hikvision"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="MX Master 3 / Docking Station WD19"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Capacidad de Disco (Si aplica / NVR)</label>
                  <input
                    type="text"
                    name="disco_capacidad"
                    value={formData.disco_capacidad || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="Ej. 2 TB (Si es NVR) / N/A"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Tipo de accesorio</label>
                  <select name="tipo_periferico" value={extraSpecs.tipo_periferico || 'Cámara'} onChange={handleExtraChange} className={MODAL_FIELD}>
                    <option value="Cámara">Cámara</option><option value="Teclado">Teclado</option><option value="Mouse">Mouse</option><option value="Docking Station">Docking Station</option><option value="NVR">NVR</option><option value="Otro">Otro</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 7: Movilidad / Smartphone / Tablet */}
            {categoryAttributes.length === 0 && currentTipoId === 7 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="Apple, Samsung, Xiaomi"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="Galaxy S21 / iPhone 13"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Sistema Operativo</label>
                  <select
                    name="so"
                    value={formData.so || 'Android'}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                  >
                    <option value="Android">Android</option>
                    <option value="iOS">iOS</option>
                  </select>
                </div>
                <div>
                  <label className={MODAL_LABEL}>RAM</label>
                  <input
                    type="text"
                    name="ram_capacidad"
                    value={formData.ram_capacidad || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="4 GB, 6 GB, 8 GB"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Capacidad Almacenamiento</label>
                  <input
                    type="text"
                    name="disco_capacidad"
                    value={formData.disco_capacidad || ''}
                    onChange={handleChange}
                    className={MODAL_FIELD}
                    placeholder="128 GB, 256 GB"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Número de Teléfono (Si aplica)</label>
                  <input
                    type="text"
                    name="numero_telefono"
                    value={extraSpecs.numero_telefono || ''}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                    placeholder="ej. 9811234567"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>IMEI 1</label>
                  <input
                    type="text"
                    name="imei1"
                    value={extraSpecs.imei1 || ''}
                    onChange={handleExtraChange}
                    className={`${MODAL_FIELD} font-mono`}
                    placeholder="860123456789012"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>IMEI 2</label>
                  <input
                    type="text"
                    name="imei2"
                    value={extraSpecs.imei2 || ''}
                    onChange={handleExtraChange}
                    className={`${MODAL_FIELD} font-mono`}
                    placeholder="860123456789013"
                  />
                </div>
              </div>
            )}

            {/* Categoría 8: No Break / UPS */}
            {categoryAttributes.length === 0 && currentTipoId === 8 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={MODAL_LABEL}>Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="APC, CyberPower, Tripp Lite"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className={MODAL_FIELD}
                    placeholder="Smart-UPS 1500VA"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className={`${MODAL_FIELD} font-mono font-semibold`}
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Capacidad en Watts / VA</label>
                  <input
                    type="text"
                    name="capacidad_watts"
                    value={extraSpecs.capacidad_watts || ''}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                    placeholder="ej. 900W / 1500VA"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={MODAL_LABEL}>Tipo de UPS</label>
                  <select
                    name="tipo_ups"
                    value={extraSpecs.tipo_ups || 'Base'}
                    onChange={handleExtraChange}
                    className={MODAL_FIELD}
                  >
                    <option value="Base">Base / Torre</option>
                    <option value="Rack">Rack Mount</option>
                  </select>
                </div>
              </div>
            )}

            {currentTipoId === 1 && (
              <section className="mt-4 space-y-3 border-t border-stone-200 pt-4 md:col-span-3 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-stone-900 dark:text-white">
                      Este equipo tiene BitLocker habilitado
                    </p>
                    <p className="text-xs text-stone-500 dark:text-neutral-400">
                      Registra el identificador y la clave de recuperación de disco.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(formData.bitlocker_habilitado)}
                    aria-label="Este equipo tiene BitLocker habilitado"
                    onClick={() => handleBitLockerToggle({ target: { checked: !formData.bitlocker_habilitado } })}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      formData.bitlocker_habilitado ? 'bg-[#FEC926]' : 'bg-stone-300 dark:bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        formData.bitlocker_habilitado ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </button>
                </div>
                {formData.bitlocker_habilitado && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className={MODAL_LABEL}>Identificador BitLocker *</label>
                      <input
                        type="text"
                        name="bitlocker_identificador"
                        required
                        value={formData.bitlocker_identificador || ''}
                        onChange={handleChange}
                        className={`${MODAL_FIELD} font-mono`}
                        placeholder="Identificador de clave de recuperación"
                      />
                    </div>
                    <div>
                      <label className={MODAL_LABEL}>Clave de recuperación BitLocker *</label>
                      <input
                        type="text"
                        name="bitlocker_clave"
                        required
                        value={formData.bitlocker_clave || ''}
                        onChange={handleChange}
                        className={`${MODAL_FIELD} font-mono`}
                        placeholder="Clave de recuperación"
                      />
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Detalles Técnicos Adicionales */}
          {usesStructuredSchema ? <>
            <div>
              <h3 className={`${MODAL_SECTION_TITLE} mb-3 border-b border-stone-200 pb-2 dark:border-neutral-800`}>
                Estado Físico & Uso
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {!macAttribute && (
                  <div>
                    <label className={MODAL_LABEL}>MAC Wi-Fi / Red (Si aplica)</label>
                    <input
                      type="text"
                      name="mac_wifi"
                      value={formData.mac_wifi || ''}
                      onChange={handleChange}
                      className={`${MODAL_FIELD} font-mono`}
                      placeholder="AA:BB:CC:DD:EE:FF"
                    />
                  </div>
                )}
                {physicalAttributes.map(attribute => renderCategoryAttribute(attribute))}
              </div>
            </div>
            {observationsAttribute && (
              <div>{renderCategoryAttribute(observationsAttribute, { textarea: true, fullWidth: true })}</div>
            )}
          </> : <div>
            <h3 className={`${MODAL_SECTION_TITLE} mb-3 border-b border-stone-200 pb-2 dark:border-neutral-800`}>
              Estado Físico & Uso
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={MODAL_LABEL}>MAC Wi-Fi / Red (Si aplica)</label>
                <input
                  type="text"
                  name="mac_wifi"
                  value={formData.mac_wifi || ''}
                  onChange={handleChange}
                  className={`${MODAL_FIELD} font-mono`}
                  placeholder="AA:BB:CC:DD:EE:FF"
                />
              </div>
              <div>
                <label className={MODAL_LABEL}>Estado Físico</label>
                <select
                  name="estado_fisico"
                  value={formData.estado_fisico || 'EXCELENTE'}
                  onChange={handleChange}
                  className={MODAL_FIELD}
                >
                  {formData.estado_fisico && !ATTRIBUTE_OPTIONS.estado_fisico.includes(formData.estado_fisico) && (
                    <option value={formData.estado_fisico}>{formData.estado_fisico}</option>
                  )}
                  {ATTRIBUTE_OPTIONS.estado_fisico.map(option => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={MODAL_LABEL}>Uso Recomendado</label>
                <input
                  type="text"
                  name="uso_recomendado"
                  value={formData.uso_recomendado || ''}
                  onChange={handleChange}
                  className={MODAL_FIELD}
                  placeholder="Desarrollo, Diseño, Ofimática"
                />
              </div>
            </div>
          </div>}

          {/* Observaciones */}
          {!usesStructuredSchema && <div>
            <label className={MODAL_LABEL}>Observaciones</label>
            <textarea
              name="observaciones"
              rows={3}
              value={formData.observaciones || ''}
              onChange={handleChange}
              className={MODAL_FIELD}
              placeholder="Detalles adicionales, accesorios o historial del equipo..."
            ></textarea>
          </div>}

        </div>

        <ModalFooter>
          <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
            Cancelar
          </button>
          <button type="submit" className={MODAL_BTN_PRIMARY}>
            <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{equipmentToEdit ? 'Guardar cambios' : 'Crear equipo'}</span>
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
