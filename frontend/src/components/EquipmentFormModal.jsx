import React, { useState, useEffect } from 'react';
import { X, Save, Layers } from 'lucide-react';
import Modal from './ui/Modal';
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
  tipo_ups: ['Torre', 'Rack', 'Online', 'Line Interactive']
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
  gpu_tipo: 'Integrada',
  gpu_modelo: '',
  estado_fisico: 'Excelente',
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
        <label key={attribute.clave} className={`flex items-center gap-2 self-end pb-2 text-xs font-semibold text-gray-700 ${fieldClass}`}>
          <input type="checkbox" name={attribute.clave} checked={Boolean(value)}
            onChange={handleCategoryAttributeChange} className="h-4 w-4 rounded border-gray-300" />
          {attribute.nombre}{attribute.requerido ? ' *' : ''}
        </label>
      );
    }
    if (attribute.clave === 'tipo_ups') {
      const selected = new Set(String(value).split(', ').filter(Boolean));
      return (
        <fieldset key={attribute.clave} className={`rounded-lg border border-indigo-100 bg-indigo-50/40 p-3 ${fieldClass}`}>
          <legend className="px-1 text-xs font-semibold text-gray-700">{attribute.nombre}</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {ATTRIBUTE_OPTIONS.tipo_ups.map(option => (
              <label key={option} className="flex items-center gap-1.5 text-xs text-gray-700">
                <input type="checkbox" checked={selected.has(option)} onChange={handleCategoryMultiSelect(attribute.clave, option)} />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    return (
      <div key={attribute.clave} className={fieldClass}>
        <label className="mb-1 block text-xs font-semibold text-gray-700">{attribute.nombre}{attribute.requerido ? ' *' : ''}</label>
        {options.textarea ? (
          <textarea name={attribute.clave} rows={3} required={attribute.requerido} value={value}
            onChange={handleCategoryAttributeChange}
            className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            placeholder="Detalles adicionales, accesorios o historial del equipo..." />
        ) : ATTRIBUTE_OPTIONS[attribute.clave] ? (
          <select name={attribute.clave} required={attribute.requerido} value={value}
            onChange={handleCategoryAttributeChange}
            className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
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
            className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none" />
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="equipment-form-modal-title"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 overflow-y-auto animate-fade-in"
      className="bg-white rounded-xl shadow-2xl max-w-4xl w-full my-8 overflow-hidden"
    >
        <div className="flex justify-between items-center bg-indigo-700 px-6 py-4 text-white">
          <h2 id="equipment-form-modal-title" className="text-xl font-bold flex items-center space-x-2">
            <Layers className="w-5 h-5 text-amber-300" />
            <span>{equipmentToEdit ? 'Editar Equipo' : 'Nuevo Equipo de Inventario'}</span>
          </h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="hover:bg-indigo-600 p-1 rounded-lg transition">
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Clasificación de Categoría & Datos Generales */}
          <div>
            <h3 className="text-sm font-semibold text-indigo-700 uppercase tracking-wider mb-3 border-b pb-1">
              Categoría del Equipo & Asignación
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-indigo-900 mb-1">
                  Tipo de Equipo / Categoría *
                </label>
                <select
                  name="tipo_equipo_id"
                  value={formData.tipo_equipo_id || 1}
                  onChange={handleChange}
                  className="w-full border-2 border-indigo-200 rounded-lg px-3 py-2 text-sm font-bold bg-indigo-50/50 focus:ring-2 focus:ring-indigo-500 outline-none"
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
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ítem (Número)</label>
                <input
                  type="number"
                  name="item"
                  value={formData.item || ''}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="ej. 1"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Personal Asignado</label>
                <select
                  value={formData.empleado_id || ''}
                  onChange={handleEmpleadoSelect}
                  className="w-full border rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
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
                <label className="block text-xs font-semibold text-gray-700 mb-1">Empresa</label>
                <select
                  name="empresa"
                  value={formData.empresa || ''}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                >
                  <option value="">Selecciona una empresa</option>
                  {formData.empresa && !catalogos.empresas.some(emp => (emp.acronimo || emp.nombre) === formData.empresa) && (
                    <option value={formData.empresa}>{formData.empresa}</option>
                  )}
                  {catalogos.empresas.map(emp => <option key={emp.id} value={emp.acronimo || emp.nombre}>{emp.acronimo ? `${emp.acronimo} — ${emp.nombre}` : emp.nombre}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ciudad / Base</label>
                <select
                  name="ciudad"
                  value={formData.ciudad || ''}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                >
                  <option value="">Selecciona una base / ciudad</option>
                  {catalogos.bases.map(b => <option key={b.id} value={b.nombre}>{b.nombre}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Área / Depto</label>
                <select
                  name="area"
                  value={formData.area || ''}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                >
                  <option value="">Selecciona un área / departamento</option>
                  {catalogos.areas.map(a => <option key={a.id} value={a.nombre}>{a.nombre}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Especificaciones del Hardware Dinámicas según Categoría */}
          <div>
            <h3 className="text-sm font-semibold text-indigo-700 uppercase tracking-wider mb-3 border-b pb-1">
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
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Hostname (Nombre Red)</label>
                  <input
                    type="text"
                    name="hostname"
                    value={formData.hostname || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono"
                    placeholder="PC-SYS-001"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Dell, Lenovo, HP"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Latitude 5420"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Sistema Operativo</label>
                  <input
                    type="text"
                    name="so"
                    value={formData.so || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Windows 11 Pro / Linux / N/A"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">CPU (Procesador)</label>
                  <input
                    type="text"
                    name="cpu"
                    value={formData.cpu || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Intel i7 11th Gen"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Capacidad RAM</label>
                  <input
                    type="text"
                    name="ram_capacidad"
                    value={formData.ram_capacidad || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="16 GB"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Capacidad Disco</label>
                  <input
                    type="text"
                    name="disco_capacidad"
                    value={formData.disco_capacidad || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="512 GB SSD"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo GPU</label>
                  <select
                    name="gpu_tipo"
                    value={formData.gpu_tipo || 'Integrada'}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="Integrada">Integrada</option>
                    <option value="Dedicada">Dedicada</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 2: Impresora / Multifuncional */}
            {categoryAttributes.length === 0 && currentTipoId === 2 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="HP, Epson, Canon, Brother"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="LaserJet Pro M404dn"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo de Impresora</label>
                  <select
                    name="tipo_impresora"
                    value={extraSpecs.tipo_impresora || 'Tóner'}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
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
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Dell, Samsung, LG, HP"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="P2419H"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tamaño de Pantalla</label>
                  <input
                    type="text"
                    name="tamano_pantalla"
                    value={extraSpecs.tamano_pantalla || ''}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="24 pulgadas, 27 pulgadas..."
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Anclaje / Soporte</label>
                  <select
                    name="anclaje"
                    value={extraSpecs.anclaje || 'Base de mesa'}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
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
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Cisco, Ubiquiti, TP-Link, Mikrotik"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="UniFi AP AC Pro"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo de Dispositivo</label>
                  <select
                    name="tipo_redes"
                    value={extraSpecs.tipo_redes || 'Access Point'}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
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
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Logitech, Dell, Hikvision"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="MX Master 3 / Docking Station WD19"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Capacidad de Disco (Si aplica / NVR)</label>
                  <input
                    type="text"
                    name="disco_capacidad"
                    value={formData.disco_capacidad || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Ej. 2 TB (Si es NVR) / N/A"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo de accesorio</label>
                  <select name="tipo_periferico" value={extraSpecs.tipo_periferico || 'Cámara'} onChange={handleExtraChange} className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
                    <option value="Cámara">Cámara</option><option value="Teclado">Teclado</option><option value="Mouse">Mouse</option><option value="Docking Station">Docking Station</option><option value="NVR">NVR</option><option value="Otro">Otro</option>
                  </select>
                </div>
              </div>
            )}

            {/* Categoría 7: Movilidad / Smartphone / Tablet */}
            {categoryAttributes.length === 0 && currentTipoId === 7 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Apple, Samsung, Xiaomi"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Galaxy S21 / iPhone 13"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Sistema Operativo</label>
                  <select
                    name="so"
                    value={formData.so || 'Android'}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  >
                    <option value="Android">Android</option>
                    <option value="iOS">iOS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">RAM</label>
                  <input
                    type="text"
                    name="ram_capacidad"
                    value={formData.ram_capacidad || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="4 GB, 6 GB, 8 GB"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Capacidad Almacenamiento</label>
                  <input
                    type="text"
                    name="disco_capacidad"
                    value={formData.disco_capacidad || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="128 GB, 256 GB"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Número de Teléfono (Si aplica)</label>
                  <input
                    type="text"
                    name="numero_telefono"
                    value={extraSpecs.numero_telefono || ''}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="ej. 9811234567"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">IMEI 1</label>
                  <input
                    type="text"
                    name="imei1"
                    value={extraSpecs.imei1 || ''}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono"
                    placeholder="860123456789012"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">IMEI 2</label>
                  <input
                    type="text"
                    name="imei2"
                    value={extraSpecs.imei2 || ''}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono"
                    placeholder="860123456789013"
                  />
                </div>
              </div>
            )}

            {/* Categoría 8: No Break / UPS */}
            {categoryAttributes.length === 0 && currentTipoId === 8 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Marca *</label>
                  <input
                    type="text"
                    name="marca"
                    value={formData.marca || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="APC, CyberPower, Tripp Lite"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Modelo *</label>
                  <input
                    type="text"
                    name="modelo"
                    value={formData.modelo || ''}
                    onChange={handleChange}
                    required
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Smart-UPS 1500VA"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Serial (Número de Serie) *</label>
                  <input
                    type="text"
                    name="serial"
                    required
                    value={formData.serial || ''}
                    onChange={handleChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono font-semibold"
                    placeholder="SN12345678"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Capacidad en Watts / VA</label>
                  <input
                    type="text"
                    name="capacidad_watts"
                    value={extraSpecs.capacidad_watts || ''}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="ej. 900W / 1500VA"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tipo de UPS</label>
                  <select
                    name="tipo_ups"
                    value={extraSpecs.tipo_ups || 'Base'}
                    onChange={handleExtraChange}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  >
                    <option value="Base">Base / Torre</option>
                    <option value="Rack">Rack Mount</option>
                  </select>
                </div>
              </div>
            )}

            {currentTipoId === 1 && (
              <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 md:col-span-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-amber-950">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.bitlocker_habilitado)}
                    onChange={handleBitLockerToggle}
                    className="h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                  />
                  Este equipo tiene BitLocker habilitado
                </label>
                {formData.bitlocker_habilitado && (
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">Identificador BitLocker *</label>
                      <input
                        type="text"
                        name="bitlocker_identificador"
                        required
                        value={formData.bitlocker_identificador || ''}
                        onChange={handleChange}
                        className="w-full border rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-amber-500 outline-none"
                        placeholder="Identificador de clave de recuperación"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">Clave de recuperación BitLocker *</label>
                      <input
                        type="text"
                        name="bitlocker_clave"
                        required
                        value={formData.bitlocker_clave || ''}
                        onChange={handleChange}
                        className="w-full border rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-amber-500 outline-none"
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
              <h3 className="text-sm font-semibold text-indigo-700 uppercase tracking-wider mb-3 border-b pb-1">
                Estado Físico & Uso
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {!macAttribute && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">MAC Wi-Fi / Red (Si aplica)</label>
                    <input
                      type="text"
                      name="mac_wifi"
                      value={formData.mac_wifi || ''}
                      onChange={handleChange}
                      className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono"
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
            <h3 className="text-sm font-semibold text-indigo-700 uppercase tracking-wider mb-3 border-b pb-1">
              Estado Físico & Uso
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">MAC Wi-Fi / Red (Si aplica)</label>
                <input
                  type="text"
                  name="mac_wifi"
                  value={formData.mac_wifi || ''}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-mono"
                  placeholder="AA:BB:CC:DD:EE:FF"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Estado Físico</label>
                <input
                  type="text"
                  name="estado_fisico"
                  value={formData.estado_fisico || 'Excelente'}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="Excelente, Bueno, Regular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Uso Recomendado</label>
                <input
                  type="text"
                  name="uso_recomendado"
                  value={formData.uso_recomendado || ''}
                  onChange={handleChange}
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="Desarrollo, Diseño, Ofimática"
                />
              </div>
            </div>
          </div>}

          {/* Observaciones */}
          {!usesStructuredSchema && <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Observaciones</label>
            <textarea
              name="observaciones"
              rows={3}
              value={formData.observaciones || ''}
              onChange={handleChange}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              placeholder="Detalles adicionales, accesorios o historial del equipo..."
            ></textarea>
          </div>}

          <div className="flex justify-end space-x-3 pt-4 border-t">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center space-x-2 px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow transition"
            >
              <Save className="w-4 h-4" />
              <span>{equipmentToEdit ? 'Guardar Cambios' : 'Crear Equipo'}</span>
            </button>
          </div>
        </form>
    </Modal>
  );
}
