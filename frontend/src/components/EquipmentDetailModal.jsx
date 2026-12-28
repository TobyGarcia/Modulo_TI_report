import React, { useEffect, useState } from 'react';
import Modal, { MODAL_BTN_SECONDARY, MODAL_PANEL, MODAL_SECTION_TITLE, ModalFooter } from './ui/Modal';
import { formatInventoryNumber } from '../utils/inventoryNumber';

// Ficha de solo lectura de un equipo. El contenido es el mismo de
// "Información del equipo" en EquipmentList; si cambia allá, actualizar aquí.
export default function EquipmentDetailModal({ equipmentId, token, onClose }) {
  const [detail, setDetail] = useState({ loading: true, equipment: null, error: '' });
  const [tiposEquipo, setTiposEquipo] = useState([]);
  const [showBitlockerKey, setShowBitlockerKey] = useState(false);
  const catalogosOptions = { tipos_equipo: tiposEquipo };

  useEffect(() => {
    let active = true;
    const headers = { Authorization: `Bearer ${token}` };
    setShowBitlockerKey(false);
    setDetail({ loading: true, equipment: null, error: '' });

    // Solo sirve para mostrar el nombre de los atributos de la categoría.
    fetch('/api/catalogos', { headers })
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (active) setTiposEquipo(Array.isArray(data?.tipos_equipo) ? data.tipos_equipo : []); })
      .catch(() => {});

    (async () => {
      try {
        const res = await fetch(`/api/equipos/${equipmentId}`, { headers });
        if (!res.ok) throw new Error('No fue posible consultar la información del equipo.');
        const data = await res.json();
        const auditResponse = await fetch(`/api/auditorias/equipo/${equipmentId}`, { headers }).catch(() => null);
        const auditData = auditResponse?.ok ? await auditResponse.json().catch(() => ({ auditorias: [] })) : { auditorias: [] };
        if (active) setDetail({ loading: false, equipment: { ...data, auditorias: auditData.auditorias || [] }, error: '' });
      } catch (err) {
        if (active) setDetail({ loading: false, equipment: null, error: err.message });
      }
    })();

    return () => { active = false; };
  }, [equipmentId, token]);

  return (
    <Modal
      isOpen
      onClose={onClose}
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
            <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
              Volver
            </button>
          </ModalFooter>
    </Modal>
  );
}
