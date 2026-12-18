import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toApiUrl } from '../utils/apiBaseUrl';
import QrScannerModal from './pwa/QrScannerModal';
import MaintenanceReportModal from './MaintenanceReportModal';
import ClosedTicketStatsModal from './ClosedTicketStatsModal';
import ticketMotives, { findTicketMotive, motiveValue } from '../utils/ticketMotives';
import { buildTicketSubmission } from '../utils/ticketSubmission';
import { Building2, BriefcaseBusiness, Mail, Plus, RefreshCw, Search, Send, UserRound, UsersRound } from 'lucide-react';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200 dark:border-neutral-600 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-amber-400 dark:focus:ring-amber-900';
const button = 'client-action rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-50 hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2';
const secondary = 'client-action rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-950 dark:hover:bg-neutral-800';
const card = 'rounded-xl border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950';
const stamp = date => date ? new Date(date).toLocaleString('es-MX') : 'Pendiente';
const stateLabels = { nuevo:'Nuevo',asignado:'Asignado',abierto:'Abierto',en_proceso:'En proceso',cerrado:'Cerrado',rechazado:'Rechazado' };
const stateTone = state => state === 'cerrado' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : state === 'en_proceso' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
const newForm = () => ({ para:'self',motivo_grupo:'',motivo_opcion:'',motivo_otro:'',observaciones:'',descripcion:'',prioridad:'baja',beneficiario_oid:'',beneficiario_empleado_id:'' });
const motiveLabel = ticket => ticket?.motivo_otro ? `${ticket.motivo_opcion || 'Otros'}: ${ticket.motivo_otro}` : ticket?.motivo_opcion || ticket?.titulo || ticket?.categoria_falla || 'Solicitud de servicio';
const ratingOptions = [
  { value:1, face:'☹️', label:'Muy insatisfecho' },
  { value:2, face:'🙁', label:'Insatisfecho' },
  { value:3, face:'😐', label:'Neutral' },
  { value:4, face:'🙂', label:'Satisfecho' },
  { value:5, face:'😀', label:'Muy satisfecho' }
];
const ratingLabel = value => ratingOptions.find(option=>Number(option.value)===Number(value));
function RatingFaces({ value, onChange, legend }) {
  return <fieldset className="space-y-2">
    <legend className="font-semibold">{legend}</legend>
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={legend}>
      {ratingOptions.map(option=><button key={option.value} type="button" role="radio" aria-checked={String(value)===String(option.value)} aria-label={`${option.value} de 5: ${option.label}`} className={`client-action min-w-[88px] rounded-lg border px-2 py-2 text-center transition ${String(value)===String(option.value)?'border-amber-500 bg-amber-100 dark:bg-amber-950':'border-slate-300 hover:border-amber-400 dark:border-neutral-600'}`} onClick={()=>onChange(String(option.value))}>
        <span className="block text-3xl leading-none" aria-hidden="true">{option.face}</span><span className="mt-1 block text-xs">{option.label}</span>
      </button>)}
    </div>
  </fieldset>;
}
export default function HelpdeskBoard({ token, currentUser, onlyAssigned = false }) {
  const isStaff = ['admin','supervisor','tecnico'].includes(currentUser?.role);
  const isManager = ['admin','supervisor'].includes(currentUser?.role);
  const [tickets,setTickets] = useState([]), [operators,setOperators] = useState([]);
  const [profile,setProfile] = useState(null), [error,setError] = useState(''), [notice,setNotice] = useState(''), [busy,setBusy] = useState(false);
  const [creating,setCreating] = useState(!isStaff), [form,setForm] = useState(newForm), [query,setQuery] = useState(''), [results,setResults] = useState([]), [selected,setSelected] = useState(null), [observationsEnabled,setObservationsEnabled] = useState(false);
  const [searchingPeople,setSearchingPeople] = useState(false), [peopleError,setPeopleError] = useState('');
  const [ticket,setTicket] = useState(null), [filter,setFilter] = useState('activos'), [search,setSearch] = useState('');
  const [pages,setPages] = useState(1), [hasMore,setHasMore] = useState(false);
  const refreshGeneration = useRef(0);
  const [assignee,setAssignee] = useState(''), [reason,setReason] = useState(''), [qr,setQr] = useState(''), [scanner,setScanner] = useState(false);
  const [confirmation,setConfirmation] = useState(null), [justification,setJustification] = useState(''), [noEquipment,setNoEquipment] = useState(false);
  const [closure,setClosure] = useState({ diagnostico:'',solucion:'',observaciones:'',mantenimiento_id:'',calificacion:'' }), [message,setMessage] = useState(''), [rating,setRating] = useState('');
  const [maintenanceEquipment,setMaintenanceEquipment] = useState(null);
  const [showStats,setShowStats] = useState(false);
  const idempotency = useRef(null), active = useRef(null);
  const selectedMotive = findTicketMotive(form.motivo_grupo, form.motivo_opcion);
  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(toApiUrl(`/api/mesa${path}`), { ...options, headers:{ Authorization:`Bearer ${token}`, 'Content-Type':'application/json', ...options.headers }, cache:'no-store' });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw Object.assign(new Error(data.error || `Error ${response.status}`),data,{ status:response.status });
    }
    return options.pdf ? response : response.json();
  },[token]);
  const refresh = useCallback(async () => {
    const generation=++refreshGeneration.current;
    const params=new URLSearchParams({q:search,estado:filter,mios:onlyAssigned?'true':'false'});
    const list=[];let last=[];
    for(let page=0;page<pages;page++){
      if(list.length)params.set('before',String(list[list.length-1].id));
      last=await api(`/tickets?${params}`);list.push(...last);if(last.length<100)break;
    }
    const who = await api('/perfil');
    if(generation!==refreshGeneration.current)return;
    setTickets(list); setProfile(who);
    setHasMore(last.length===100);
    if (isStaff) setOperators(await api('/responsables'));
    if (active.current) setTicket(await api(`/tickets/${active.current}`));
  },[api,isStaff,pages,search,filter,onlyAssigned]);
  useEffect(() => {
    const first=setTimeout(()=>refresh().catch(e=>setError(e.message)),300);
    const timer = setInterval(()=>refresh().catch(()=>{}),15000); return ()=>{clearTimeout(first);clearInterval(timer);};
  },[refresh]);
  useEffect(()=>{
    if (!creating || form.para !== 'other' || selected || query.trim().length < 2) { setResults([]); setSearchingPeople(false); setPeopleError(''); return; }
    const controller = new AbortController();
    setSearchingPeople(true);
    setPeopleError('');
    const timer = setTimeout(()=>api(`/personas?q=${encodeURIComponent(query)}`,{ signal:controller.signal })
      .then((rows) => { setResults(Array.isArray(rows) ? rows : []); })
      .catch(e=>{ if(e.name!=='AbortError') { setResults([]); setPeopleError(e.message); } })
      .finally(()=>{ if(!controller.signal.aborted) setSearchingPeople(false); }),300);
    return ()=>{ clearTimeout(timer); controller.abort(); };
  },[query,form.para,creating,selected,api]);
  async function run(fn) {
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(); await refresh(); } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  async function open(id) {
    setCreating(false); setError(''); setNotice(''); setConfirmation(null); setQr(''); setJustification(''); setNoEquipment(false);
    setClosure({ diagnostico:'',solucion:'',observaciones:'',mantenimiento_id:'',calificacion:'' }); setRating(''); setAssignee(''); setReason('');
    try { active.current = id; setTicket(await api(`/tickets/${id}`)); } catch(e) { active.current=null; setError(e.message); }
  }
  function update(key,value) { setForm(f=>({...f,[key]:value})); idempotency.current=null; setError(''); }
  async function submit(event) {
    event.preventDefault();
    let payload;
    try {
      payload = buildTicketSubmission(form, selected);
    } catch (e) {
      setError(e.message);
      return;
    }
    await run(async()=>{
      idempotency.current ||= crypto.randomUUID();
      const result = await api('/tickets',{ method:'POST',headers:{ 'Idempotency-Key':idempotency.current },body:JSON.stringify(payload) });
      setCreating(false); setForm(newForm()); setObservationsEnabled(false); setSelected(null); setQuery(''); idempotency.current=null;
      setFilter('activos');setSearch('');setPages(1);
      await open(result.ticket.id);
      setNotice(result.posibles_duplicados ? `Solicitud ${result.ticket.folio} registrada. Hay una solicitud similar en tu seguimiento; revisa si corresponden al mismo incidente.` : `Solicitud ${result.ticket.folio} registrada.`);
    });
  }
  const action = (name,body={}) => api(`/tickets/${ticket.id}/${name}`,{ method:'POST',body:JSON.stringify(body) });
  async function associate() {
    await run(async()=>{
      try {
        await action('equipo', noEquipment ? { no_aplica:true,motivo:'No requiere equipo físico' } : { qr,confirmar:!!confirmation,justificacion:justification });
        setConfirmation(null); setNotice('Asociación registrada. La asignación del inventario se conserva.');
      } catch(e) {
        if(e.confirmationRequired) { setConfirmation(e.equipment); setNotice(e.message); } else throw e;
      }
    });
  }
  async function download() {
    await run(async()=>{
      const response = await api(`/tickets/${ticket.id}/pdf`,{ pdf:true });
      const blob = await response.blob(), url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href=url; link.download=`${ticket.folio}.pdf`; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000); setNotice('PDF descargado. Puedes abrirlo e imprimirlo.');
    });
  }
  const visible = tickets.filter(t=>(filter==='todos' || (filter==='cerrados' ? ['cerrado','rechazado'].includes(t.estado) : !['cerrado','rechazado'].includes(t.estado))) &&
    `${t.folio} ${motiveLabel(t)} ${t.solicitante_nombre}`.toLowerCase().includes(search.toLowerCase()));
  const work = ticket && isStaff && (isManager || Number(ticket.tecnico_id)===Number(currentUser.id));
  const closed = ticket?.estado==='cerrado';
  const participant = ticket && (Number(ticket.creador_id)===Number(currentUser.id) || Number(ticket.empleado_id)===Number(currentUser.empleado_id));
  const subject = form.para==='self' ? profile : selected;
  const subjectInitials = String(subject?.nombre || currentUser?.nombre || 'ITZ').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <div className="client-portal-reveal mx-auto w-full max-w-none space-y-6 p-4 text-slate-900 dark:text-neutral-100 md:p-6 lg:px-10 lg:py-8">
    <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-neutral-800 sm:flex-row sm:items-end sm:justify-between"><div className="space-y-1"><h1 className="text-2xl font-bold tracking-tight md:text-3xl">{isStaff?'Mesa de trabajo':'Mis solicitudes'}</h1><p className="text-sm text-slate-500 dark:text-neutral-400">Crea y consulta tus tickets.</p></div>
      <div className="flex flex-wrap gap-2"><button className={`${secondary} inline-flex min-h-10 items-center gap-2 bg-white dark:bg-neutral-950`} onClick={()=>run(refresh)} disabled={busy}><RefreshCw aria-hidden="true" className="h-4 w-4" />Actualizar</button><button className={`${button} inline-flex min-h-10 items-center gap-2`} onClick={()=>{setCreating(true);setTicket(null);active.current=null;setForm(newForm());setObservationsEnabled(false);setSelected(null);setQuery('');setResults([]);setError('');setNotice('');}}><Plus aria-hidden="true" className="h-4 w-4" />Nueva solicitud</button></div>
    </header>
    {error && <div role="alert" aria-live="assertive" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" aria-live="polite" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{notice}</div>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,0.88fr)_minmax(0,1.45fr)]">
    {creating && <section className={`${card} order-2 min-w-0 p-5 md:p-6 lg:col-start-2 lg:row-start-1`}>
      <header className="mb-5 flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between"><div className="space-y-1"><h2 className="text-xl font-bold">Nueva solicitud</h2><p className="text-xs text-slate-500 dark:text-neutral-400">Completa los datos</p></div><div role="radiogroup" aria-label="Destinatario de la solicitud" className="inline-flex w-fit gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-neutral-700 dark:bg-neutral-900">
        <label className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition ${form.para==='self'?'bg-white font-semibold text-slate-900 shadow-sm dark:bg-neutral-800 dark:text-white':'text-slate-500 dark:text-neutral-400'}`}><input className="sr-only" type="radio" name="para" checked={form.para==='self'} onChange={()=>{update('para','self');update('beneficiario_oid','');update('beneficiario_empleado_id','');setSelected(null);}}/><UserRound aria-hidden="true" className="h-4 w-4" />Para mí</label>
        <label className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition ${form.para==='other'?'bg-white font-semibold text-slate-900 shadow-sm dark:bg-neutral-800 dark:text-white':'text-slate-500 dark:text-neutral-400'}`}><input className="sr-only" type="radio" name="para" checked={form.para==='other'} onChange={()=>update('para','other')}/><UsersRound aria-hidden="true" className="h-4 w-4" />Para otra persona</label>
      </div></header>
      <form onSubmit={submit} className="space-y-4">
      {form.para==='other' && <div className="space-y-2"><label className="block text-sm font-semibold">Buscar persona por nombre o correo<input aria-label="Buscar persona por nombre o correo" className={`${field} mt-1`} value={query} placeholder="Ej. alejandro o alejandro@itzamna.mx" onChange={e=>{setQuery(e.target.value);setSelected(null);update('beneficiario_oid','');update('beneficiario_empleado_id','');}} maxLength={100}/></label>
        {searchingPeople && <p className="text-xs text-slate-500">Buscando en el directorio…</p>}
        {peopleError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">{peopleError}</p>}
        {!!results.length && <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border border-slate-200 dark:divide-neutral-800 dark:border-neutral-700" aria-label="Personas del directorio">{results.map(p=><li key={p.object_id || `emp-${p.empleado_id}`}><button type="button" className="w-full p-3 text-left text-sm hover:bg-amber-50 dark:hover:bg-neutral-800" onClick={()=>{setSelected(p);setQuery(p.nombre);update('beneficiario_oid',p.object_id || '');update('beneficiario_empleado_id',p.empleado_id || '');setResults([]);}}><div className="font-semibold">{p.nombre}</div><div className="text-xs text-slate-500">{p.email || 'Sin correo'}{p.area ? ` · ${p.area}` : ''}{p.puesto ? ` · ${p.puesto}` : ''}</div></button></li>)}</ul>}
        {!searchingPeople && !peopleError && !selected && query.trim().length>=2 && !results.length && <p className="text-xs text-slate-500">Selecciona una persona del directorio. Si no aparece, verifica el nombre o correo.</p>}</div>}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-100 p-4 dark:border-neutral-700 dark:bg-neutral-900 sm:flex-row sm:items-center"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400 font-bold text-amber-950">{subjectInitials}</div><div className="grid flex-1 grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2"><div className="sm:col-span-2"><span className="mr-1 text-xs text-slate-500">Persona atendida:</span><b>{subject?.nombre || 'Pendiente de seleccionar'}</b></div><div className="flex min-w-0 items-center gap-1 truncate text-slate-600 dark:text-neutral-300"><Mail aria-hidden="true" className="h-4 w-4 shrink-0" />{subject?.email || 'Sin correo disponible'}</div><div className="flex items-center gap-1 text-slate-600 dark:text-neutral-300"><Building2 aria-hidden="true" className="h-4 w-4 shrink-0" />Departamento: {subject?.area || 'Sin dato'}</div><div className="flex items-center gap-1 text-slate-600 dark:text-neutral-300"><BriefcaseBusiness aria-hidden="true" className="h-4 w-4 shrink-0" />Puesto: {subject?.puesto || 'Sin dato'}</div><div className="flex items-center gap-1 text-slate-600 dark:text-neutral-300"><Building2 aria-hidden="true" className="h-4 w-4 shrink-0" />Empresa: {subject?.empresa || 'Sin dato'}</div></div></div>
      <label className="block text-sm font-semibold">Motivo<select required className={`${field} mt-1`} value={motiveValue(form.motivo_grupo,form.motivo_opcion)} onChange={e=>{const [groupId,optionId]=e.target.value.split(':');update('motivo_grupo',groupId||'');update('motivo_opcion',optionId||'');update('motivo_otro','');}}><option value="">Selecciona el motivo de la solicitud</option>{ticketMotives.map(group=><optgroup key={group.id} label={group.label}>{group.options.map(option=><option key={`${group.id}:${option.id}`} value={`${group.id}:${option.id}`}>{option.label}</option>)}</optgroup>)}</select></label>
      {selectedMotive?.requiresDetail&&<label className="block text-sm font-semibold">Otros / motivo registrado:<input required minLength={3} maxLength={1000} className={`${field} mt-1`} value={form.motivo_otro} onChange={e=>update('motivo_otro',e.target.value)} placeholder="Especifica el motivo"/></label>}
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={observationsEnabled} onChange={e=>{setObservationsEnabled(e.target.checked);if(!e.target.checked)update('observaciones','');}}/> Agregar observaciones <span className="font-normal text-slate-500">(opcional)</span></label>
      {observationsEnabled&&<label className="block text-sm font-semibold">Observaciones<textarea maxLength={12000} rows={3} className={`${field} mt-1 resize-y`} value={form.observaciones} onChange={e=>update('observaciones',e.target.value)} placeholder="Agrega información adicional de la solicitud"/></label>}
      <label className="block text-sm font-semibold">Descripción<textarea required minLength={10} maxLength={12000} rows={4} className={`${field} mt-1 resize-y`} value={form.descripcion} onChange={e=>update('descripcion',e.target.value)} placeholder="Describe brevemente el problema o requerimiento"/></label>
      <label className="block max-w-sm text-sm font-semibold">Prioridad<select className={`${field} mt-1`} value={form.prioridad} onChange={e=>update('prioridad',e.target.value)}>{['baja','media','alta','urgente'].map(p=><option key={p}>{p}</option>)}</select></label>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-neutral-800"><button type="button" className={secondary} onClick={()=>{setCreating(false);setForm(newForm());setObservationsEnabled(false);setSelected(null);setQuery('');setResults([]);}}>Cancelar</button><button className={`${button} inline-flex items-center gap-2`} disabled={busy || (form.para==='other'&&!selected)}><Send aria-hidden="true" className="h-4 w-4" />Enviar solicitud</button></footer>
      </form>
    </section>}
      <section className={`${card} order-1 min-w-0 space-y-4 p-4 md:p-5 lg:col-start-1 lg:row-start-1`}>
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-neutral-800"><div><h2 className="text-lg font-bold">Mis tickets</h2><p className="text-xs text-slate-500 dark:text-neutral-400">Consulta rápida</p></div><span className="rounded-full bg-slate-100 px-2 py-1 font-mono text-xs text-slate-600 dark:bg-neutral-800 dark:text-neutral-300">{visible.length}</span></header>
        <div className="space-y-3"><label className="block text-sm font-semibold">Buscar<div className="relative mt-1"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input aria-label="Buscar solicitudes" maxLength={100} className={`${field} pl-9`} value={search} onChange={e=>{setSearch(e.target.value);setPages(1);}} placeholder="Folio o motivo..."/></div></label><div className="grid gap-2 sm:grid-cols-2"><label className="block text-sm font-semibold">Mostrar<select aria-label="Mostrar" className={`${field} mt-1`} value={filter} onChange={e=>{setFilter(e.target.value);setPages(1);}}><option value="activos">Activos</option><option value="cerrados">Cerrados</option><option value="todos">Todos</option></select></label><button className={`${secondary} mt-auto min-h-10 w-full`} onClick={()=>{setFilter('cerrados');setPages(1);}}>Ver cerrados</button></div></div>
        <div className="max-h-none space-y-2 overflow-visible lg:max-h-[70vh] lg:overflow-y-auto">{visible.map(t=><button key={t.id} className={`client-list-item min-h-[94px] w-full rounded-lg border p-3 text-left ${ticket?.id===t.id?'border-amber-500 bg-amber-50 shadow-sm dark:bg-amber-950/30':'border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/50 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:bg-neutral-900'}`} onClick={()=>open(t.id)}>
        <div className="flex items-center justify-between gap-2 text-xs"><b className="font-mono tracking-wide text-slate-500 dark:text-neutral-400">{t.folio}</b><span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${stateTone(t.estado)}`}>{stateLabels[t.estado]||t.estado}</span></div><h2 className="mt-2 font-bold">{motiveLabel(t)}</h2><p className="mt-1 text-sm">{t.solicitante_nombre} · <span className="capitalize text-slate-600 dark:text-neutral-300">{t.prioridad}</span></p><p className="mt-1 text-xs text-slate-500 dark:text-neutral-400">{t.area_afectada} · {t.tecnico_nombre||'Sin asignar'}</p></button>)}{!visible.length&&<div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400"><p className="font-semibold text-slate-700 dark:text-neutral-200">No hay tickets aquí.</p><p className="mt-1 text-xs">Crea uno nuevo para empezar.</p></div>}{hasMore&&<button disabled={busy} className={secondary} onClick={()=>setPages(n=>n+1)}>Cargar más</button>}</div>
      </section>
      {ticket && !creating && <article className={`${card} order-2 min-w-0 space-y-5 p-5 md:p-6 lg:col-start-2 lg:row-start-1`}>
        <header className="space-y-2 border-b border-slate-200 pb-4 dark:border-neutral-800"><p className="font-mono text-xs text-amber-700">{ticket.folio} · {stateLabels[ticket.estado]||ticket.estado}</p><h2 className="text-xl font-bold">{motiveLabel(ticket)}</h2>{ticket.observaciones_solicitante&&<p className="whitespace-pre-wrap break-words text-sm"><b>Observaciones:</b> {ticket.observaciones_solicitante}</p>}<p className="whitespace-pre-wrap break-words text-sm"><b>Descripción:</b> {ticket.descripcion_problema}</p></header>
        <dl className="grid md:grid-cols-2 gap-2 text-sm"><div><dt className="text-slate-500">Registró</dt><dd>{ticket.creador_snapshot?.nombre||'Registro histórico'}</dd></div><div><dt className="text-slate-500">Persona atendida</dt><dd>{ticket.solicitante_nombre} · {ticket.solicitante_email}</dd></div><div><dt className="text-slate-500">Área de la persona atendida</dt><dd>{ticket.area_afectada||'Sin dato en Entra'}</dd></div><div><dt className="text-slate-500">Responsable TI</dt><dd>{ticket.tecnico_nombre||'Sin asignar'}</dd></div><div><dt className="text-slate-500">Registrado</dt><dd>{stamp(ticket.created_at)}</dd></div><div><dt className="text-slate-500">Cierre</dt><dd>{stamp(ticket.fecha_resolucion)}</dd></div></dl>
        {isStaff&&!closed&&!['rechazado','cancelado'].includes(ticket.estado)&&<section className="border-t pt-4 space-y-3"><h3 className="font-bold">Asignación y atención</h3>
          {isManager?<><label className="block">Responsable<select className={field} value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">Selecciona un responsable</option>{operators.map(o=><option key={o.id} value={o.id}>{o.nombre} ({o.role})</option>)}</select></label>
            {!!ticket.tecnico_id&&<label className="block">Motivo de reasignación<input className={field} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
            <button className={secondary} disabled={busy||!assignee} onClick={()=>run(()=>action('asignar',{responsable_id:Number(assignee),motivo:reason}))}>Asignar responsable</button></>:
            ticket.estado==='nuevo'&&<button className={button} disabled={busy} onClick={()=>run(()=>action('asignar',{responsable_id:currentUser.id}))}>Tomar ticket</button>}
          {isManager&&!ticket.tecnico_id&&<button className={button} disabled={busy} onClick={()=>run(async()=>{await action('asignar',{responsable_id:currentUser.id});await action('iniciar');})}>Resolver directamente</button>}
          {Number(ticket.tecnico_id)===Number(currentUser.id)&&['asignado','abierto'].includes(ticket.estado)&&<button className={button} disabled={busy} onClick={()=>run(()=>action('iniciar'))}>Iniciar atención</button>}
        </section>}
        {work&&ticket.estado==='en_proceso'&&<section className="border-t pt-4 space-y-3"><h3 className="font-bold">Equipo y cierre</h3>
          <p className="text-sm">{ticket.equipo_id?`Equipo vinculado: ${ticket.equipo_id} · QR ${ticket.equipo_qr||'pendiente de escanear'}`:ticket.sin_equipo_motivo?`No aplica equipo: ${ticket.sin_equipo_motivo}`:'Pendiente de asociar equipo o justificar que no aplica.'}</p>
          <label className="block"><input type="checkbox" checked={noEquipment} onChange={e=>{setNoEquipment(e.target.checked);setConfirmation(null);}}/> No aplica equipo</label>
          {noEquipment?<p className="text-sm text-slate-500">Se registrará automáticamente que esta solicitud no requiere equipo físico.</p>:<>
            <label className="block">QR del equipo (lector o cámara)<input className={field} value={qr} onChange={e=>{setQr(e.target.value);setConfirmation(null);}} placeholder="Escanea la etiqueta del equipo"/></label>
            <button className={secondary} onClick={()=>setScanner(true)}>Escanear con cámara</button>
            {confirmation&&<div className="p-3 rounded-lg bg-amber-50 text-amber-900"><b>Confirma el equipo: {confirmation.hostname} · {confirmation.serial}</b><p>Está compartido o asignado a otra persona.</p><label>Justificación obligatoria<textarea className={field} value={justification} onChange={e=>setJustification(e.target.value)} minLength={5} maxLength={1000}/></label></div>}
          </>}
          <button className={secondary} disabled={busy} onClick={associate}>{confirmation?'Confirmar equipo y justificación':'Registrar asociación'}</button>
          {ticket.equipo_id&&ticket.equipo_qr&&!ticket.mantenimiento_id&&<button className={secondary} disabled={busy} onClick={()=>run(async()=>{
            const response=await fetch(toApiUrl(`/api/equipos/${ticket.equipo_id}`),{headers:{Authorization:`Bearer ${token}`}});
            if(!response.ok)throw new Error('No fue posible cargar el equipo para su mantenimiento.');
            setMaintenanceEquipment(await response.json());
          })}>Registrar mantenimiento, evidencias y firmas</button>}
          {ticket.mantenimiento_id&&<p className="text-sm">Mantenimiento vinculado: {ticket.mantenimiento_id}</p>}
          <form className="space-y-3" onSubmit={e=>{e.preventDefault();run(async()=>{const result=await action('cerrar',closure);setNotice(result.documento_estado==='listo'?'Ticket cerrado. El PDF está listo para descargar.':'Ticket cerrado e historial conservado. La generación del PDF falló; usa Descargar PDF para reintentarlo.');});}}>
            <label className="block">Diagnóstico<textarea required minLength={5} maxLength={12000} className={field} value={closure.diagnostico} onChange={e=>setClosure(c=>({...c,diagnostico:e.target.value}))}/></label>
            <label className="block">Solución<textarea required minLength={5} maxLength={12000} className={field} value={closure.solucion} onChange={e=>setClosure(c=>({...c,solucion:e.target.value}))}/></label>
            <label className="block">Observaciones<textarea maxLength={12000} className={field} value={closure.observaciones} onChange={e=>setClosure(c=>({...c,observaciones:e.target.value}))}/></label>
            <RatingFaces value={closure.calificacion} onChange={value=>setClosure(c=>({...c,calificacion:value}))} legend="Calificación del cliente (opcional, si está presente)" />
            <p className="text-xs text-slate-500">La calificación se registra junto con el cierre. Si el cliente no está presente, podrá responder después.</p>
            <p className="text-xs text-slate-500">Las evidencias, firmas y materiales del mantenimiento vinculado quedarán en la captura de cierre.</p>
            <button className={button} disabled={busy}>Cerrar ticket y generar PDF</button>
          </form>
        </section>}
        {closed&&<section className="border-t pt-4 space-y-3"><h3 className="font-bold">Documento de cierre</h3><p className="whitespace-pre-wrap">Diagnóstico: {ticket.cierre_snapshot?.diagnostico_tecnico||ticket.diagnostico_tecnico}</p><p className="whitespace-pre-wrap">Solución: {ticket.cierre_snapshot?.solucion_tecnico||ticket.solucion_tecnico}</p>
          <p>{ticket.cierre_snapshot?.equipo?`Equipo: ${ticket.cierre_snapshot.equipo.hostname} · ${ticket.cierre_snapshot.equipo.serial}`:ticket.sin_equipo_motivo?`No aplica equipo: ${ticket.sin_equipo_motivo}`:''}</p>
          {(ticket.tiene_pdf||ticket.cierre_snapshot)&&<button className={button} disabled={busy} onClick={download}>Descargar PDF</button>}
          {isStaff&&<button className={secondary} onClick={()=>setShowStats(true)}>Estadísticas del ticket</button>}
          {!ticket.tiene_pdf&&!ticket.cierre_snapshot&&<p>Este registro histórico no tiene PDF guardado. Su historial se conserva.</p>}
          {participant&&ticket.calificacion_servicio?<p className="text-sm text-slate-600 dark:text-neutral-300">Calificación registrada: {ratingLabel(ticket.calificacion_servicio)?.face} {ratingLabel(ticket.calificacion_servicio)?.label}. Ya no puede modificarse.</p>:participant&&<div className="space-y-2"><RatingFaces value={rating} onChange={setRating} legend="Encuesta de satisfacción opcional" /><div className="flex flex-wrap items-center gap-2"><button className={secondary} disabled={busy||!rating} onClick={()=>run(()=>action('calificar',{calificacion:Number(rating)}))}>Enviar calificación</button><p className="text-xs">Puedes descargar el PDF y crear otra solicitud sin responder.</p></div></div>}
        </section>}
        <section className="border-t pt-4 space-y-3"><h3 className="font-bold">Conversación</h3><div className="max-h-64 overflow-y-auto space-y-2">{ticket.mensajes.map(m=><div key={m.id} className="rounded-lg bg-slate-100 dark:bg-neutral-800 p-3 text-sm"><b>{m.autor_nombre}</b><span className="text-xs text-slate-500"> · {stamp(m.created_at)}</span><p className="whitespace-pre-wrap break-words">{m.contenido}</p></div>)}</div>
          <form className="flex gap-2" onSubmit={e=>{e.preventDefault();run(async()=>{await action('mensajes',{contenido:message});setMessage('');});}}><label className="flex-1">Mensaje<textarea required maxLength={4000} className={field} value={message} onChange={e=>setMessage(e.target.value)}/></label><button className={secondary} disabled={busy||!message.trim()}>Enviar mensaje</button></form></section>
        <section className="border-t pt-4"><h3 className="font-bold mb-2">Historial</h3>{!ticket.eventos.length&&<p className="text-sm">Registro anterior al nuevo flujo. Se conservan sus datos y mensajes.</p>}<ol className="space-y-2 text-sm">{ticket.eventos.map(e=><li key={e.id}><b>{e.tipo.replaceAll('_',' ')}</b> · {e.actor_nombre} · {stamp(e.created_at)}{e.datos.motivo&&<p>{e.datos.motivo}</p>}{e.datos.justificacion&&<p>{e.datos.justificacion}</p>}</li>)}</ol></section>
      </article>}
      {!creating && !ticket && <section className={`${card} order-2 flex min-h-[360px] flex-col items-center justify-center p-8 text-center lg:col-start-2 lg:row-start-1`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"><Plus aria-hidden="true" className="h-6 w-6" /></div>
        <h2 className="mt-4 text-lg font-bold">Crea una solicitud</h2>
        <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-neutral-400">Elige un ticket para ver su detalle o abre una nueva solicitud.</p>
        <button className={`${button} mt-5 inline-flex min-h-11 items-center gap-2`} onClick={()=>{setCreating(true);setForm(newForm());setError('');setNotice('');}}><Plus aria-hidden="true" className="h-4 w-4" />Nueva solicitud</button>
      </section>}
    </div>
    <QrScannerModal isOpen={scanner} onClose={()=>setScanner(false)} rawPayload onScanSuccess={value=>{setQr(String(value));setScanner(false);setConfirmation(null);}}/>
    {showStats&&ticket&&<ClosedTicketStatsModal ticket={ticket} isPinned onClose={()=>setShowStats(false)}/>}
    {maintenanceEquipment&&<MaintenanceReportModal isOpen saveLabel="Guardar reporte y volver al ticket" equipment={maintenanceEquipment} currentUser={currentUser} onClose={()=>setMaintenanceEquipment(null)} onSave={data=>run(async()=>{
      const response=await fetch(toApiUrl('/api/mantenimientos/reporte'),{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...data,ticket_id:ticket.id})});
      const result=await response.json();if(!response.ok)throw new Error(result.error||'No fue posible guardar el mantenimiento.');
      setClosure(c=>({...c,mantenimiento_id:result.reporte.id}));setMaintenanceEquipment(null);setNotice('Mantenimiento vinculado al ticket. Ya puedes completar el cierre.');
    })}/>}
  </div>;
}
