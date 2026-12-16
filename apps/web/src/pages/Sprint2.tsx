import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  MapPin,
  Plus,
  Ticket,
  UploadCloud,
  Users,
  XCircle,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { publicImageUrl } from "../api/media-url";
import { eventTheme } from "../api/event-theme";
import { accessNotice } from "../api/access-mode";
import { useCurrentUser } from "../api/queries";
import AppShell from "../components/AppShell";
import PublicNav from "../components/PublicNav";
import { Badge, State } from "../components/ui";
import { PhysicalBatches, VirtualPass } from "./Credentials";
import { AccessActivityPanel } from "../components/AccessActivityPanel";
import { EventAuditPanel } from "../components/EventAuditPanel";
import AdminWallet from "./AdminWallet";
import StaffPicker from "../components/StaffPicker";
import { BusinessesPanel, DayCoverage, DayTags, EventDaysPanel, EventReportPanel, PointsExpiryPanel, StaffPanel, type WorkspaceDay } from "./EventOps";
import { useConfirm } from "../components/confirm";
import { APP_TZ, zonedInput, zonedIso } from "../api/tz";
const EVENT_STATUS_LABEL: Record<string, string> = { PROGRAMADO: "Programado", ACTIVO: "En curso", FINALIZADO: "Finalizado", CANCELADO: "Cancelado" };

const MapLinkField = lazy(() => import('../components/MapLinkField'));

type TicketType = {
  id: string;
  name: string;
  description?: string;
  price: string;
  quota: number | null;
  is_active: boolean;
  sale_start_at?: string | null;
  sale_end_at?: string | null;
  available?: number;
  day_ids?: string[];
  full_pass?: boolean;
};
type Business = {
  id: string;
  name: string;
  stores: { id: string; name: string }[];
};
type Catalogs = {
  organizations: { id: string; name: string }[];
  businesses: Business[];
  users: { id: string; first_name: string; last_name: string; email: string }[];
};
type Event = {
  id: string;
  name: string;
  description?: string;
  start_at: string;
  end_at: string;
  location: string;
  venue_name?: string;
  address?: string;
  latitude?: string;
  longitude?: string;
  max_capacity: number;
  status: string;
  access_mode: string;
  physicalTicketCount?: number;
  event_days?: WorkspaceDay[];
  points_expire_at?: string;
  points_expiry_is_default?: boolean;
  wristband_cutoff_at?: string;
  primary_color?: string;
  accent_color?: string;
  bank_instructions?: string;
  bank_qr_asset_id?: string;
  organizations: { id: string; name: string };
  ticket_types: TicketType[];
  event_assignments: {
    id: string;
    role: string;
    scope?: string;
    status: string;
    can_pay_settlements?: boolean;
    users: { id: string; first_name: string; last_name: string; email: string };
  }[];
  event_businesses: { businesses: { id: string; name: string } }[];
  event_stores: { stores: { id: string; name: string } }[];
  capacity: {
    total: number;
    confirmed: number;
    reserved: number;
    available: number;
    days?: { id: string; date: string; name: string | null; capacity: number; confirmed: number; reserved: number; available: number; status: string }[];
  };
  media_assets_events_banner_asset_idTomedia_assets?: { url: string };
  media_assets_events_logo_asset_idTomedia_assets?: { url: string };
  media_assets_events_bank_qr_asset_idTomedia_assets?: { url: string };
};
type Order = {
  id: string;
  status: string;
  users: { first_name: string; last_name: string; email: string };
  total_amount: string;
  reservation_expires_at?: string;
  created_at: string;
  events: {
    id: string;
    name: string;
    start_at: string;
    location: string;
    primary_color?: string | null;
    accent_color?: string | null;
    bank_instructions?: string;
    media_assets_events_bank_qr_asset_idTomedia_assets?: { url: string };
    media_assets_events_banner_asset_idTomedia_assets?: { url: string };
    media_assets_events_logo_asset_idTomedia_assets?: { url: string };
  };
  tickets: {
    id: string;
    beneficiary_user_id?: string;
    beneficiary_name: string;
    beneficiary_email: string;
    status: string;
    unit_price_snapshot: string;
    ticket_types: { name: string };
  }[];
  payment_receipts: {
    id: string;
    url: string;
    original_filename: string;
    approved?: boolean;
    rejection_reason?: string;
  }[];
  invitationWarning?: string;
};
type MyTicket = {
  id: string;
  status: string;
  valid: boolean;
  beneficiary_name: string;
  beneficiary_email: string;
  access_mode?: string;
  events: {
    id: string;
    name: string;
    status?: string;
    start_at: string;
    end_at?: string;
    location: string;
    access_mode: string;
    media_assets_events_banner_asset_idTomedia_assets?: { url: string };
    media_assets_events_logo_asset_idTomedia_assets?: { url: string };
    primary_color?: string;
    accent_color?: string;
  };
  ticket_types: { name: string; days?: { id: string; day_date: string; name: string | null }[] };
  orders: { status: string };
  access_credentials: { public_code: string; type: string }[];
};
const money = (v: string | number) =>
  new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(
    Number(v),
  );
const date = (v: string) =>
  new Intl.DateTimeFormat("es-BO", {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
    timeZone: APP_TZ,
  }).format(new Date(v));
const error = (e: unknown) =>
  e instanceof ApiError ? e.message : "No se pudo completar la operación.";
const input = (
  label: string,
  value: string | number,
  onChange: (v: string) => void,
  type = "text",
  required = false,
) => (
  <label className="s2-field">
    <span>{label}</span>
    <input
      type={type}
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </label>
);
const select = (
  label: string,
  value: string,
  onChange: (v: string) => void,
  options: { value: string; label: string }[],
) => (
  <label className="s2-field">
    <span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Seleccionar</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);
const stamp = (s: string) => s.replaceAll("_", " ");
/** Modalidad de acceso en lenguaje claro. */
const MODE_LABEL: Record<string, string> = { VIRTUAL_QR: "QR en el teléfono", PHYSICAL_WRISTBAND: "Manilla física con QR", VIRTUAL: "QR en el teléfono", PHYSICAL: "Manilla física" };
const modeLabel = (m?: string | null) => MODE_LABEL[m || ""] ?? stamp(m || "");
const ORDER_LABEL: Record<string, string> = { ESPERANDO_PAGO: "Esperando pago", PENDIENTE_APROBACION: "En revisión", APROBADA: "Aprobada", RECHAZADA: "Rechazada", EXPIRADA: "Vencida", CANCELADA: "Cancelada", VALIDA: "Válida", PENDIENTE: "Pendiente" };
const orderLabel = (s: string) => ORDER_LABEL[s] ?? stamp(s);
const upload = async (file: File) => {
  const f = new FormData();
  f.set("file", file);
  return api<{ id: string; url: string }>("/management/assets", {
    method: "POST",
    body: f,
  });
};
function useObjectUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) { setUrl(undefined); return; }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

type ListEvent = Event & { sold?: number; pendingPayments?: number; _count?: { event_days: number } };
export function AdminEvents() {
  const { data: session } = useCurrentUser();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["management", "events", status, search],
    queryFn: () => api<ListEvent[]>(`/management/events?search=${encodeURIComponent(search)}`),
    enabled: session?.user.globalRole === "ADMIN",
  });
  if (session && session.user.globalRole !== "ADMIN") return <Navigate to={session.homeRoute} />;
  // El filtro usa el estado efectivo (por fechas) que devuelve la API.
  const counts = (data ?? []).reduce((acc, e) => { acc[e.status] = (acc[e.status] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const rows = (data ?? []).filter(e => !status || e.status === status);
  const order = ["ACTIVO", "PROGRAMADO", "FINALIZADO", "CANCELADO"];
  const sorted = [...rows].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (a.status === "PROGRAMADO" ? +new Date(a.start_at) - +new Date(b.start_at) : +new Date(b.start_at) - +new Date(a.start_at)));
  return (
    <AppShell>
      <div className="s2-page">
        <header className="s2-heading">
          <div>
            <span>OPERACIÓN / EVENTOS</span>
            <h1>Eventos</h1>
            <p>Cada evento tiene su propio espacio: entradas, pagos, personal, negocios, operación en vivo, reportes y configuración.</p>
          </div>
          <Link className="button" to="/admin/events/new"><Plus size={18} /> Crear evento</Link>
        </header>
        <div className="adm-ev-toolbar">
          <label className="explore-search"><input type="search" placeholder="Buscar evento por nombre" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar evento" /></label>
          <div className="ds-tabs" role="tablist">{[["", "Todos"], ["ACTIVO", "En curso"], ["PROGRAMADO", "Programados"], ["FINALIZADO", "Finalizados"], ["CANCELADO", "Cancelados"]].map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={status === v} className={status === v ? "active" : ""} onClick={() => setStatus(v)}>{l}<b>{v ? counts[v] ?? 0 : data?.length ?? 0}</b></button>)}</div>
        </div>
        {isLoading ? <State /> : isError ? <State type="error">No se pudieron cargar los eventos.</State> : !sorted.length ? <State type="empty">No hay eventos para estos filtros.</State> : (
          <div className="adm-ev-grid">
            {sorted.map((e) => {
              const pct = e.max_capacity ? Math.min(100, Math.round(((e.sold ?? 0) / e.max_capacity) * 100)) : 0;
              return <Link to={`/admin/events/${e.id}`} className={`adm-ev is-${e.status.toLowerCase()}`} key={e.id} style={eventTheme(e)}>
                <div className="adm-ev-media">
                  {e.media_assets_events_banner_asset_idTomedia_assets?.url ? <img loading="lazy" src={publicImageUrl(e.media_assets_events_banner_asset_idTomedia_assets.url, 720)} alt="" /> : <span className="ev-fallback" />}
                  <Badge tone={e.status === "ACTIVO" ? "success" : e.status === "CANCELADO" ? "danger" : e.status === "FINALIZADO" ? "neutral" : "violet"}>{EVENT_STATUS_LABEL[e.status] ?? e.status}</Badge>
                  {e.media_assets_events_logo_asset_idTomedia_assets?.url && <span className="adm-ev-logo"><img loading="lazy" src={publicImageUrl(e.media_assets_events_logo_asset_idTomedia_assets.url, 240)} alt="" /></span>}
                  {!!e.pendingPayments && <span className="adm-ev-alert">{e.pendingPayments} pago(s) por revisar</span>}
                </div>
                <div className="adm-ev-body">
                  <small>{e.organizations.name}</small>
                  <h2>{e.name}</h2>
                  <div className="adm-ev-facts">
                    <span><CalendarDays size={15} />{date(e.start_at)}{(e._count?.event_days ?? 1) > 1 ? ` · ${e._count!.event_days} jornadas` : ""}</span>
                    <span><MapPin size={15} />{e.venue_name ? `${e.venue_name}, ` : ""}{e.location || "Sin ubicación"}</span>
                    <span><Ticket size={15} />{modeLabel(e.access_mode)}</span>
                  </div>
                  <div className="adm-ev-meter"><div><span>Entradas vendidas</span><b>{(e.sold ?? 0).toLocaleString("es-BO")} / {e.max_capacity.toLocaleString("es-BO")}</b></div><span className="ds-meter"><i style={{ width: `${pct}%` }} /></span></div>
                  <span className="adm-ev-cta">Abrir evento <ArrowRight size={16} /></span>
                </div>
              </Link>;
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

// Fechas de la configuración: se escriben en hora de Bolivia (ver api/tz.ts).
const iso = (v: string) => zonedIso(v);

const tabs = [
  "Resumen",
  "Días",
  "Entradas",
  "Pagos",
  "Billeteras",
  "QRs y Manillas",
  "Personal",
  "Negocios",
  "Operaciones",
  "Auditoría",
  "Reportes",
  "Configuración",
];
export function EventWorkspace() {
  const { eventId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: session } = useCurrentUser();
  const [tab, setTab] = useState(searchParams.get('tab') || "Resumen");
  useEffect(() => { const requested = searchParams.get('tab'); if (requested && tabs.includes(requested)) setTab(requested); }, [searchParams]);
  const selectTab = (next: string) => { setTab(next); setSearchParams(next === 'Resumen' ? {} : { tab: next }); };
  const q = useQueryClient();
  const {
    data: e,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["management", "event", eventId],
    queryFn: () => api<Event>(`/management/events/${eventId}`),
    enabled: !!eventId,
  });
  const { data: catalogs } = useQuery({
    queryKey: ["management", "catalogs"],
    queryFn: () => api<Catalogs>("/management/catalogs"),
    enabled: session?.user.globalRole === "ADMIN",
  });
  const admin = session?.user.globalRole === "ADMIN";
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [type, setType] = useState({
    id: "",
    name: "",
    description: "",
    price: "",
    quota: "",
    saleStartAt: "",
    saleEndAt: "",
    isActive: true,
    dayIds: [] as string[],
  });
  const confirm = useConfirm();
  const [bankFile, setBankFile] = useState<File>();
  const [logoFile, setLogoFile] = useState<File>();
  const [bannerFile, setBannerFile] = useState<File>();
  const logoPreview = useObjectUrl(logoFile);
  const bannerPreview = useObjectUrl(bannerFile);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    q.invalidateQueries({ queryKey: ["management", "event", eventId] });
    q.invalidateQueries({ queryKey: ["management", "events"] });
    q.invalidateQueries({ queryKey: ["pending", eventId] });
    q.invalidateQueries({ queryKey: ["public", "events"] });
  };
  const run = async (work: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(success);
      refresh();
    } catch (err) {
      toast.error(error(err));
    } finally {
      setBusy(false);
    }
  };
  const { data: pending, isLoading: paymentsLoading } = useQuery({
    queryKey: ["pending", eventId],
    queryFn: () =>
      api<Order[]>(`/management/events/${eventId}/pending-payments`),
    enabled: tab === "Pagos" && !!admin,
  });
  if (isLoading)
    return (
      <AppShell>
        <State />
      </AppShell>
    );
  if (isError || !e)
    return (
      <AppShell>
        <State type="error">No se pudo abrir este evento.</State>
      </AppShell>
    );
  const update = (data: Record<string, unknown>) =>
    api(`/management/events/${eventId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  return (
    <AppShell>
      <div className="s2-page event-workspace" style={eventTheme(e)}>
        <Link className="s2-back" to={tab === 'Resumen' ? '/admin/events' : `/admin/events?tab=${encodeURIComponent(tab)}`}>
          <ArrowLeft size={17} /> Mis eventos
        </Link>
        <header className="s2-heading s2-event-heading" style={{ borderColor: e.primary_color || undefined, backgroundImage: e.media_assets_events_banner_asset_idTomedia_assets?.url ? `linear-gradient(90deg,rgba(7,10,18,.96),rgba(7,10,18,.65)),url(${e.media_assets_events_banner_asset_idTomedia_assets.url})` : undefined }}>
          <div>
            {e.media_assets_events_logo_asset_idTomedia_assets?.url && <img className="workspace-event-logo" src={e.media_assets_events_logo_asset_idTomedia_assets.url} alt="" />}
            <span>EVENTO #{e.id} · {e.organizations.name.toUpperCase()}</span>
            <h1>{e.name}</h1>
            <div className="s2-facts">
              <span>
                <CalendarDays size={17} />
                {date(e.start_at)}
              </span>
              <span>
                <MapPin size={17} />
                {e.location}
              </span>
              <span>
                <Users size={17} />
                Aforo {e.max_capacity}
              </span>
            </div>
          </div>
          <Badge>{EVENT_STATUS_LABEL[e.status] ?? e.status}</Badge>
        </header>
        <nav className="s2-tabs">
          {tabs.map((t) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => selectTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        {tab === "Resumen" && (
          <div className="s2-stack">
            <div className="s2-metrics">
              {[
                ["Aforo total", e.capacity.total],
                ["Confirmadas", e.capacity.confirmed],
                ["Reservadas / pendientes", e.capacity.reserved],
                ["Disponibles", e.capacity.available],
              ].map(([name, n]) => (
                <article key={name}>
                  <span>{name}</span>
                  <strong>{n}</strong>
                </article>
              ))}
            </div>
            {(e.capacity.days?.length ?? 0) > 1 && <div className="day-strip">{e.capacity.days!.map(d => <button type="button" key={d.id} className="day-chip" onClick={() => selectTab('Días')}><small>{new Date(`${d.date}T12:00:00Z`).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</small><b>{d.name || 'Jornada'}</b><small>{d.confirmed + d.reserved} de {d.capacity} ocupados</small><span className="ds-meter"><i style={{ width: `${Math.min(100, Math.round(((d.confirmed + d.reserved) / Math.max(1, d.capacity)) * 100))}%` }} /></span></button>)}</div>}
            <div className="s2-panel">
              <h2>Estado del evento</h2>
              <p>{e.description || "Sin descripción."}</p>
              <p>
                Organizador: <b>{e.organizations.name}</b>
              </p>
              <p>
                Modalidad de acceso: <b>{modeLabel(e.access_mode)}</b> · {(e.event_days?.length ?? 1) > 1 ? `${e.event_days!.length} jornadas` : 'Jornada única'}
              </p>
              {e.points_expire_at && <p>Los puntos de las billeteras vencen el <b>{date(e.points_expire_at)}</b>{e.points_expiry_is_default ? ' (fin + 30 días)' : ''}.</p>}
              <div className="s2-row-actions">
                <Link className="s2-outline" to={`/events/${e.id}`}>
                  Ver ficha pública <ArrowRight size={16} />
                </Link>
                <button className="s2-outline" onClick={() => selectTab('Reportes')}>Ver reporte integral</button>
              </div>
            </div>
          </div>
        )}
        {tab === "Días" && <EventDaysPanel eventId={eventId} days={e.event_days ?? []} usage={e.capacity.days ?? []} maxCapacity={e.max_capacity} onChanged={refresh} />}
        {(tab === "Entradas" || tab === "Pagos") && (
          <div className="s2-stack">
            {tab === "Entradas" && (
            <div className="s2-panel">
              <h2>Tipos de entrada</h2>
              <div className="s2-table">
                {e.ticket_types.map((t) => (
                  <div key={t.id}>
                    <div>
                      <b>{t.name}</b>
                      <small>
                        {money(t.price)} · cupo {t.quota ?? "sin límite"} ·{" "}
                        {t.is_active ? "En venta" : "Inactivo"}
                      </small>
                      <DayTags days={e.event_days ?? []} ids={t.day_ids ?? []} />
                    </div>
                    {admin && (
                      <div className="s2-row-actions">
                        <button
                          className="s2-outline"
                          onClick={() =>
                            setType({
                              id: t.id,
                              name: t.name,
                              description: t.description || "",
                              price: t.price,
                              quota: String(t.quota || ""),
                              saleStartAt: zonedInput(t.sale_start_at),
                              saleEndAt: zonedInput(t.sale_end_at),
                              isActive: t.is_active,
                              dayIds: (t.day_ids?.length ?? 0) >= (e.event_days ?? []).filter(d => d.status === "ACTIVO").length ? [] : t.day_ids ?? [],
                            })
                          }
                        >
                          Editar
                        </button>
                        {t.is_active && (
                          <button
                            className="s2-outline"
                            disabled={busy}
                            onClick={async () => {
                              if (await confirm({ title: "Desactivar tipo de entrada", description: "Dejará de venderse. Las entradas ya vendidas siguen siendo válidas.", confirmLabel: "Desactivar", tone: "danger" }))
                                run(
                                  () =>
                                    api(
                                      `/management/events/${eventId}/ticket-types/${t.id}`,
                                      { method: "DELETE" },
                                    ),
                                  "Tipo desactivado.",
                                );
                            }}
                          >
                            Desactivar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {admin && (
                <form
                  className="s2-line"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    run(
                      () =>
                        api(
                          `/management/events/${eventId}/ticket-types${type.id ? `/${type.id}` : ""}`,
                          {
                            method: type.id ? "PATCH" : "POST",
                            body: JSON.stringify({
                              name: type.name,
                              description: type.description,
                              price: Number(type.price),
                              quota: Number(type.quota),
                              saleStartAt: iso(type.saleStartAt),
                              saleEndAt: iso(type.saleEndAt),
                              isActive: type.isActive,
                              dayIds: type.dayIds,
                            }),
                          },
                        ),
                      "Tipo de entrada guardado.",
                    );
                    setType({
                      id: "",
                      name: "",
                      description: "",
                      price: "",
                      quota: "",
                      saleStartAt: "",
                      saleEndAt: "",
                      isActive: true,
                      dayIds: [],
                    });
                  }}
                >
                  {input(
                    "Nombre",
                    type.name,
                    (v) => setType((x) => ({ ...x, name: v })),
                    "text",
                    true,
                  )}
                  {input(
                    "Precio Bs",
                    type.price,
                    (v) => setType((x) => ({ ...x, price: v })),
                    "number",
                    true,
                  )}
                  {input(
                    "Cupo",
                    type.quota,
                    (v) => setType((x) => ({ ...x, quota: v })),
                    "number",
                    true,
                  )}
                  {input("Descripción", type.description, (v) =>
                    setType((x) => ({ ...x, description: v })),
                  )}
                  <label className="s2-field"><span>Inicio de venta <em className="opt">(opcional)</em></span><input type="datetime-local" max={zonedInput(e.end_at)} value={type.saleStartAt} onChange={(ev) => setType((x) => ({ ...x, saleStartAt: ev.target.value }))} /><small className="field-hint">Vacío = se vende desde ya.</small></label>
                  <label className="s2-field"><span>Fin de venta <em className="opt">(opcional)</em></span><input type="datetime-local" min={type.saleStartAt || undefined} max={zonedInput(e.end_at)} value={type.saleEndAt} onChange={(ev) => setType((x) => ({ ...x, saleEndAt: ev.target.value }))} /><small className="field-hint">Vacío = hasta que termine el evento. Útil para preventas.</small></label>
                  <DayCoverage days={e.event_days ?? []} value={type.dayIds} onChange={(ids) => setType((x) => ({ ...x, dayIds: ids }))} />
                  <label className="s2-check">
                    <input
                      type="checkbox"
                      checked={type.isActive}
                      onChange={(ev) =>
                        setType((x) => ({ ...x, isActive: ev.target.checked }))
                      }
                    />{" "}
                    En venta
                  </label>
                  <button className="button" disabled={busy}>
                    Guardar
                  </button>
                </form>
              )}
            </div>
            )}
            {tab === "Pagos" && (
            <div className="s2-panel">
              <h2>Comprobantes pendientes</h2>
              {paymentsLoading ? (
                <State />
              ) : !pending?.length ? (
                <State type="empty">No hay pagos pendientes de revisión.</State>
              ) : (
                pending.map((o) => (
                  <article className="s2-payment" key={o.id}>
                    <div>
                      <Badge>PENDIENTE DE APROBACIÓN</Badge>
                      <h3>
                        Orden #{o.id} · {money(o.total_amount)}
                      </h3>
                      <p>Comprador: {o.users.first_name} {o.users.last_name} · {o.users.email}</p>
                      <p>
                        {o.tickets
                          .map(
                            (t) =>
                              `${t.beneficiary_name} (${t.beneficiary_email})`,
                          )
                          .join(" · ")}
                      </p>
                      <a
                        href={o.payment_receipts[0]?.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ver comprobante:{" "}
                        {o.payment_receipts[0]?.original_filename}
                      </a>
                    </div>
                    <div className="s2-review">
                      <button
                        disabled={busy}
                        className="button"
                        onClick={async () => {
                          if (await confirm({ title: `Aprobar la orden #${o.id}`, description: "Las entradas pasan a válidas y se notifica a los beneficiarios por correo.", confirmLabel: "Aprobar pago" }))
                            run(
                              () =>
                                api(
                                  `/management/events/${eventId}/orders/${o.id}/approve`,
                                  { method: "POST" },
                                ),
                              "Orden aprobada.",
                            );
                        }}
                      >
                        <CheckCircle2 size={16} /> Aprobar
                      </button>
                      <input
                        placeholder="Motivo del rechazo"
                        value={reason[o.id] || ""}
                        onChange={(ev) =>
                          setReason((x) => ({ ...x, [o.id]: ev.target.value }))
                        }
                      />
                      <button
                        disabled={busy || !reason[o.id]?.trim()}
                        className="s2-outline"
                        onClick={async () => {
                          if (await confirm({ title: `Rechazar la orden #${o.id}`, description: "Se liberan los cupos y se revocan las invitaciones de la orden.", confirmLabel: "Rechazar", tone: "danger" }))
                            run(
                              () =>
                                api(
                                  `/management/events/${eventId}/orders/${o.id}/reject`,
                                  {
                                    method: "POST",
                                    body: JSON.stringify({
                                      reason: reason[o.id],
                                    }),
                                  },
                                ),
                              "Orden rechazada y cupos liberados.",
                            );
                        }}
                      >
                        <XCircle size={16} /> Rechazar
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
            )}
          </div>
        )}
        {tab === "Personal" && (admin ? <div className="ds-stack"><StaffPanel eventId={eventId} assignments={e.event_assignments} businesses={e.event_businesses.map((b) => b.businesses)} days={e.event_days ?? []} onChanged={refresh} /><div className="s2-panel"><StaffPicker eventId={eventId} onUpdated={refresh} /></div></div> : <div className="s2-panel"><p>Solo administración gestiona el personal.</p></div>)}
        {tab === "Negocios" && (admin ? <BusinessesPanel eventId={eventId} catalog={catalogs?.businesses ?? []} onChanged={refresh} /> : <div className="s2-panel"><p>Solo administración asocia negocios.</p></div>)}
        {tab === "Configuración" && admin && e.points_expire_at && <PointsExpiryPanel eventId={eventId} endAt={e.end_at} expireAt={e.points_expire_at} isDefault={!!e.points_expiry_is_default} onChanged={refresh} />}
        {tab === "Configuración" && (
          <div className="s2-panel" style={{ marginTop: 16 }}>
            <h2>Configuración general</h2>
            {admin ? (
              <div className="s2-form-grid">
                {input("Nombre", edit.name ?? e.name, (v) =>
                  setEdit((x) => ({ ...x, name: v })),
                )}
                {input("Ubicación", edit.location ?? e.location, (v) =>
                  setEdit((x) => ({ ...x, location: v })),
                )}
                {input("Nombre del recinto", edit.venueName ?? e.venue_name ?? '', (v) => setEdit((x) => ({ ...x, venueName: v })))}
                {input("Dirección", edit.address ?? e.address ?? '', (v) => setEdit((x) => ({ ...x, address: v })))}
                <Suspense fallback={<State />}><MapLinkField latitude={edit.latitude ?? e.latitude ?? ''} longitude={edit.longitude ?? e.longitude ?? ''} onChange={(latitude, longitude) => setEdit((x) => ({ ...x, latitude, longitude }))} onPlaceName={(name) => setEdit((x) => (x.venueName ?? e.venue_name) ? x : { ...x, venueName: name })} /></Suspense>
                {input(
                  "Aforo",
                  edit.maxCapacity ?? String(e.max_capacity),
                  (v) => setEdit((x) => ({ ...x, maxCapacity: v })),
                  "number",
                )}
                <label className="s2-field"><span>Estado</span><select value={edit.status ?? e.status} onChange={(ev) => setEdit((x) => ({ ...x, status: ev.target.value }))}><option value={e.status}>{EVENT_STATUS_LABEL[e.status] ?? e.status} (actual)</option>{e.status !== "CANCELADO" && e.status !== "FINALIZADO" && <option value="CANCELADO">Cancelar el evento</option>}</select><small className="field-hint">Programado → En curso → Finalizado cambia solo según las fechas. Aquí solo puedes cancelar el evento.</small></label>
                {select(
                  "Organizador",
                  edit.organizationId ?? e.organizations.id,
                  (v) => setEdit((x) => ({ ...x, organizationId: v })),
                  catalogs?.organizations.map((o) => ({
                    value: o.id,
                    label: o.name,
                  })) || [],
                )}
                {(e.event_days?.length ?? 1) > 1 ? <p className="s2-note s2-wide">Este evento tiene {e.event_days!.length} jornadas: sus fechas se ajustan en la pestaña <b>Días</b>.</p> : <>
                <label className="s2-field"><span>Inicio</span><input type="datetime-local" min={e.status === "PROGRAMADO" ? zonedInput(new Date()) : undefined} disabled={e.status !== "PROGRAMADO"} value={edit.startAt ?? zonedInput(e.start_at)} onChange={(ev) => setEdit((x) => ({ ...x, startAt: ev.target.value }))} /><small className="field-hint">{e.status === "PROGRAMADO" ? "Hora de Bolivia. No puede quedar en el pasado." : "El evento ya empezó: el inicio no se puede mover."}</small></label>
                <label className="s2-field"><span>Fin</span><input type="datetime-local" min={edit.startAt ?? zonedInput(e.start_at)} disabled={["FINALIZADO", "CANCELADO"].includes(e.status)} value={edit.endAt ?? zonedInput(e.end_at)} onChange={(ev) => setEdit((x) => ({ ...x, endAt: ev.target.value }))} /><small className="field-hint">Debe ser posterior al inicio. Si cambia, el vencimiento de puntos por defecto se mueve con él.</small></label>
                </>}
                {select(
                  "Acceso previsto",
                  edit.accessMode ?? e.access_mode,
                  (v) => setEdit((x) => ({ ...x, accessMode: v })),
                  [
                    { value: "VIRTUAL_QR", label: "QR en el teléfono" },
                    { value: "PHYSICAL_WRISTBAND", label: "Manilla física con QR" },
                  ],
                )}
                {(edit.accessMode ?? e.access_mode) === "PHYSICAL_WRISTBAND" &&
                  input(
                    "Límite para recibir manilla",
                    edit.wristbandCutoffAt ??
                      (e.wristband_cutoff_at ? zonedInput(e.wristband_cutoff_at) : undefined) ??
                      "",
                    (v) => setEdit((x) => ({ ...x, wristbandCutoffAt: v })),
                    "datetime-local",
                  )}
                {input(
                  "Color principal",
                  edit.primaryColor ?? e.primary_color ?? "#7c5cfc",
                  (v) => setEdit((x) => ({ ...x, primaryColor: v })),
                  "color",
                )}
                {input(
                  "Color acento",
                  edit.accentColor ?? e.accent_color ?? "#25d6e9",
                  (v) => setEdit((x) => ({ ...x, accentColor: v })),
                  "color",
                )}
                <label className="s2-field">
                  <span>Logo del evento</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(ev) => setLogoFile(ev.target.files?.[0])} />
                  {(logoPreview || e.media_assets_events_logo_asset_idTomedia_assets?.url) && <img className="s2-media-preview s2-logo-preview" src={logoPreview || e.media_assets_events_logo_asset_idTomedia_assets?.url} alt="Vista previa del logo" />}
                </label>
                <label className="s2-field">
                  <span>Banner del evento</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(ev) => setBannerFile(ev.target.files?.[0])} />
                  {(bannerPreview || e.media_assets_events_banner_asset_idTomedia_assets?.url) && <img className="s2-media-preview" src={bannerPreview || e.media_assets_events_banner_asset_idTomedia_assets?.url} alt="Vista previa del banner" />}
                </label>
                <label className="s2-field s2-wide"><span>Descripción</span><textarea value={edit.description ?? e.description ?? ''} onChange={(ev) => setEdit((x) => ({ ...x, description: ev.target.value }))} /></label>
                <label className="s2-field s2-wide">
                  <span>Instrucciones de pago bancario QPass</span>
                  <textarea
                    value={edit.bankInstructions ?? e.bank_instructions ?? ""}
                    onChange={(ev) =>
                      setEdit((x) => ({
                        ...x,
                        bankInstructions: ev.target.value,
                      }))
                    }
                    placeholder="Indica entidad, referencia y pasos oficiales."
                  />
                </label>
                <label className="s2-field">
                  <span>QR bancario oficial</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(ev) => setBankFile(ev.target.files?.[0])}
                  />
                </label>
                {e.media_assets_events_bank_qr_asset_idTomedia_assets?.url && (
                  <img
                    className="s2-bank-preview"
                    src={
                      e.media_assets_events_bank_qr_asset_idTomedia_assets.url
                    }
                    alt="QR bancario configurado"
                  />
                )}
                <div className="s2-wide">
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const assetId = bankFile
                          ? (await upload(bankFile)).id
                          : undefined;
                        const logoAssetId = logoFile ? (await upload(logoFile)).id : undefined;
                        const bannerAssetId = bannerFile ? (await upload(bannerFile)).id : undefined;
                        await update({
                          name: edit.name,
                          description: edit.description,
                          location: edit.location,
                          venueName: edit.venueName,
                          address: edit.address,
                          latitude: edit.latitude ? Number(edit.latitude) : undefined,
                          longitude: edit.longitude ? Number(edit.longitude) : undefined,
                          maxCapacity: edit.maxCapacity
                            ? Number(edit.maxCapacity)
                            : undefined,
                          status: edit.status,
                          organizationId: edit.organizationId,
                          startAt: iso(edit.startAt),
                          endAt: iso(edit.endAt),
                          accessMode: edit.accessMode,
                          wristbandCutoffAt: iso(edit.wristbandCutoffAt),
                          primaryColor: edit.primaryColor,
                          accentColor: edit.accentColor,
                          bankInstructions: edit.bankInstructions,
                          bankQrAssetId: assetId,
                          logoAssetId,
                          bannerAssetId,
                        });
                        setLogoFile(undefined);
                        setBannerFile(undefined);
                      }, "Configuración guardada.")
                    }
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            ) : (
              <p>Solo administración puede editar la configuración.</p>
            )}
          </div>
        )}
        {tab === "QRs y Manillas" && (admin && (e.access_mode === 'PHYSICAL_WRISTBAND' || (e.physicalTicketCount ?? 0) > 0) ? <PhysicalBatches eventId={eventId} /> : <div className="s2-panel"><p>{admin ? 'Este evento no tiene entradas físicas confirmadas.' : 'Solo administración puede generar lotes QR.'}</p></div>)}
        {tab === "Operaciones" && <AccessActivityPanel eventId={eventId} />}
        {tab === "Billeteras" && (admin ? <AdminWallet eventId={eventId} /> : <div className="s2-panel"><p>Solo administración puede ajustar billeteras.</p></div>)}
        {tab === "Auditoría" && (admin ? <EventAuditPanel eventId={eventId} /> : <div className="s2-panel"><p>Solo administración puede consultar la auditoría.</p></div>)}
        {tab === "Reportes" && (admin ? <EventReportPanel eventId={eventId} /> : <div className="s2-panel"><p>Solo administración consulta el reporte integral.</p></div>)}
      </div>
    </AppShell>
  );
}

export function Checkout() {
  const { eventId = "" } = useParams();
  const { data: session } = useCurrentUser();
  const nav = useNavigate();
  const { data: e, isLoading } = useQuery({
    queryKey: ["public", "events", eventId],
    queryFn: () => api<Event>(`/public/events/${eventId}`),
    enabled: !!eventId,
  });
  const { data: availability } = useQuery({
    queryKey: ["availability", eventId],
    queryFn: () =>
      api<{
        capacity: { available: number };
        bankConfigured: boolean;
        configuredAccessMode: string;
        effectiveAccessMode: 'PHYSICAL' | 'VIRTUAL';
        physicalCutoffAt: string | null;
        physicalCutoffExpired: boolean;
        types: TicketType[];
        days: { id: string; date: string; name: string | null; capacity: number; available: number; status: string }[];
      }>(`/events/${eventId}/availability`),
    enabled: !!eventId,
  });
  const [typeId, setTypeId] = useState("");
  const [people, setPeople] = useState([{ name: "", email: "" }]);
  const q = useQueryClient();
  const create = useMutation({
    mutationFn: () =>
      api<Order>(`/events/${eventId}/orders`, {
        method: "POST",
        body: JSON.stringify({
          lines: [{ ticketTypeId: typeId, beneficiaries: people }],
        }),
      }),
    onSuccess: (o) => {
      q.invalidateQueries({ queryKey: ["availability", eventId] });
      toast.success(o.invitationWarning || "Reserva creada.");
      nav(`/orders/${o.id}`);
    },
    onError: (err) => toast.error(error(err)),
  });
  if (isLoading) return <State />;
  if (!e) return <State type="error">Evento no disponible.</State>;
  const types = availability?.types || [];
  const chosen = types.find((t) => t.id === typeId);
  const total = Number(chosen?.price || 0) * people.length;
  return (
    <>
      <PublicNav />
      <main className="s2-public s2-checkout event-workspace" style={eventTheme(e)}>
        <Link className="s2-back" to={`/events/${eventId}`}>
          <ArrowLeft size={17} /> Volver al evento
        </Link>
        <header className="s2-heading checkout-event-heading" style={{ backgroundImage: e.media_assets_events_banner_asset_idTomedia_assets?.url ? `linear-gradient(90deg,rgba(9,13,24,.94),rgba(9,13,24,.52)),url(${publicImageUrl(e.media_assets_events_banner_asset_idTomedia_assets.url, 1200)})` : undefined }}>
          <div>
            <span>COMPRA DE ENTRADAS</span>
            {e.media_assets_events_logo_asset_idTomedia_assets?.url && <img className="checkout-event-logo" src={publicImageUrl(e.media_assets_events_logo_asset_idTomedia_assets.url, 240)} alt="" />}
            <h1>{e.name}</h1>
            <p>
              {date(e.start_at)} · {e.location}
            </p>
          </div>
          <Badge>{availability?.capacity.available ?? "—"} disponibles</Badge>
        </header>
        <div className="s2-checkout-grid">
          <div className="s2-panel">
            <h2>1. Elige tu entrada</h2>
            {!types.length ? (
              <State type="empty">Todavía no hay entradas disponibles.</State>
            ) : (
              <div className="s2-ticket-options">
                {types.map((t) => (
                  <button
                    key={t.id}
                    className={typeId === t.id ? "selected" : ""}
                    disabled={!t.available}
                    onClick={() => setTypeId(t.id)}
                  >
                    <span>
                      <b>{t.name}</b>
                      <small>{t.available} disponibles</small>
                      {(availability?.days?.length ?? 0) > 1 && <span className="day-tags" style={{ marginTop: 8 }}>{t.full_pass ? <span className="day-tag full">Pase completo · {t.day_ids?.length} días</span> : availability!.days.filter((day) => t.day_ids?.includes(day.id)).map((day) => <span className="day-tag" key={day.id}>{day.name || new Date(`${day.date}T12:00:00Z`).toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>)}</span>}
                    </span>
                    <strong>{money(t.price)}</strong>
                  </button>
                ))}
              </div>
            )}
            <h2>2. Beneficiarios</h2>
            <p>
              Cada entrada pertenece a una persona. Usa su correo real para que
              reciba la invitación si aún no tiene cuenta.
            </p>
            {people.map((p, i) => (
              <div className="s2-person" key={i}>
                <b>Entrada {i + 1}</b>
                <div className="s2-line">
                  {input("Nombre completo", p.name, (v) =>
                    setPeople((a) =>
                      a.map((x, j) => (j === i ? { ...x, name: v } : x)),
                    ),
                  )}
                  {input(
                    "Correo",
                    p.email,
                    (v) =>
                      setPeople((a) =>
                        a.map((x, j) => (j === i ? { ...x, email: v } : x)),
                      ),
                    "email",
                  )}
                </div>
                {i === 0 && session && (
                  <button
                    className="s2-text"
                    onClick={() =>
                      setPeople((a) =>
                        a.map((x, j) =>
                          j === 0
                            ? {
                                name: `${session.user.firstName} ${session.user.lastName}`,
                                email: session.user.email,
                              }
                            : x,
                        ),
                      )
                    }
                  >
                    Esta entrada es para mí
                  </button>
                )}
                {i > 0 && (
                  <button
                    className="s2-text"
                    onClick={() =>
                      setPeople((a) => a.filter((_, j) => j !== i))
                    }
                  >
                    Quitar beneficiario
                  </button>
                )}
              </div>
            ))}
            <button
              className="s2-outline"
              disabled={
                people.length >= 20 || people.length >= (chosen?.available || 0)
              }
              onClick={() => setPeople([...people, { name: "", email: "" }])}
            >
              <Plus size={16} /> Agregar beneficiario
            </button>
          </div>
          <aside className="s2-panel s2-summary">
            <span>RESUMEN</span>
            <h2>{e.name}</h2>
            <p>{chosen?.name || "Selecciona un tipo"}</p>
            <div>
              <span>Precio unitario</span>
              <b>{money(chosen?.price || 0)}</b>
            </div>
            <div>
              <span>Cantidad</span>
              <b>{people.length}</b>
            </div>
            <div className="s2-total">
              <span>Total a pagar</span>
              <strong>{money(total)}</strong>
            </div>
            {availability && <div className="co-mode" role="status"><Ticket size={18} aria-hidden /><div><b>Acceso: {accessNotice(availability).label}</b><p>{accessNotice(availability).message}</p></div></div>}
            {session?.profile?.documentMissing && <p className="s2-alert">Tu cuenta no tiene CI registrado. <Link to="/profile" className="s2-text">Complétalo en tu perfil</Link> para poder comprar.</p>}
            {!availability?.bankConfigured && (
              <p className="s2-alert">
                El QR bancario oficial todavía no está configurado. La compra se
                habilitará cuando esté disponible.
              </p>
            )}
            <ol className="co-steps"><li><b>Reserva</b> tus entradas: los lugares quedan apartados unos minutos.</li><li><b>Paga</b> el total con el QR bancario de QPass desde la app de tu banco.</li><li><b>Sube</b> la captura del comprobante. Administración lo revisa y tus entradas se activan.</li></ol>
            {session ? (
              <button
                className="button"
                disabled={
                  !availability?.bankConfigured ||
                  !!session.profile?.documentMissing ||
                  !typeId ||
                  people.some(
                    (p) => !p.name.trim() || !p.email.includes("@"),
                  ) ||
                  people.length > (chosen?.available || 0) ||
                  create.isPending
                }
                onClick={() => create.mutate()}
              >
                {create.isPending ? "Reservando…" : "Reservar entradas"}{" "}
                <ArrowRight size={17} />
              </button>
            ) : (
              <Link
                className="button"
                to={`/login?return=/events/${eventId}/checkout`}
              >
                Inicia sesión para comprar
              </Link>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}

export function OrderDetail() {
  const { orderId = "" } = useParams();
  const confirmDialog = useConfirm();
  const q = useQueryClient();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  useEffect(() => { if (!file) { setPreview(undefined); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  const resend = useMutation({
    mutationFn: () =>
      api<{ message: string }>(`/orders/${orderId}/invitations/resend`, {
        method: "POST",
      }),
    onSuccess: (r) => toast.success(r.message),
    onError: (e) => toast.error(error(e)),
  });
  const {
    data: o,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["order", orderId],
    queryFn: () => api<Order>(`/orders/${orderId}`),
  });
  const uploadReceipt = useMutation({
    mutationFn: () => {
      const f = new FormData();
      f.set("file", file!);
      return api<Order>(`/orders/${orderId}/receipt`, {
        method: "POST",
        body: f,
      });
    },
    onSuccess: () => {
      q.invalidateQueries({ queryKey: ["order", orderId] });
      q.invalidateQueries({ queryKey: ["my-orders"] });
      toast.success("Comprobante enviado para revisión.");
    },
    onError: (e) => toast.error(error(e)),
  });
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${orderId}/cancel`, { method: "POST" }),
    onSuccess: () => {
      q.invalidateQueries({ queryKey: ["order", orderId] });
      toast.success("Reserva cancelada.");
    },
    onError: (e) => toast.error(error(e)),
  });
  if (isLoading)
    return (
      <AppShell>
        <State />
      </AppShell>
    );
  if (isError || !o)
    return (
      <AppShell>
        <State type="error">No se pudo consultar esta orden.</State>
      </AppShell>
    );
  const active =
    o.status === "ESPERANDO_PAGO" &&
    !!o.reservation_expires_at &&
    new Date(o.reservation_expires_at) > new Date();
  return (
    <AppShell>
      <div className="s2-page event-workspace" style={eventTheme(o.events)}>
        <Link className="s2-back" to="/my-orders">
          <ArrowLeft size={17} /> Mis compras
        </Link>
        <header className="s2-heading checkout-event-heading" style={{ backgroundImage: o.events.media_assets_events_banner_asset_idTomedia_assets?.url ? `linear-gradient(90deg,rgba(9,13,24,.94),rgba(9,13,24,.52)),url(${publicImageUrl(o.events.media_assets_events_banner_asset_idTomedia_assets.url, 1200)})` : undefined }}>
          <div>
            <span>ORDEN #{o.id}</span>
            {o.events.media_assets_events_logo_asset_idTomedia_assets?.url && <img className="checkout-event-logo" src={publicImageUrl(o.events.media_assets_events_logo_asset_idTomedia_assets.url, 240)} alt="" />}
            <h1>{o.events.name}</h1>
            <p>
              {date(o.events.start_at)} · {o.events.location}
            </p>
          </div>
          <Badge>{orderLabel(o.status)}</Badge>
        </header>
        {o.invitationWarning && (
          <p className="s2-alert">{o.invitationWarning}</p>
        )}
        <div className="s2-checkout-grid">
          <div className="s2-panel">
            <h2>Entradas individuales</h2>
            <div className="s2-table">
              {o.tickets.map((t) => (
                <div key={t.id}>
                  <div>
                    <b>{t.beneficiary_name}</b>
                    <small>
                      {t.beneficiary_email} · {t.ticket_types.name} ·{" "}
                      {orderLabel(t.status)}
                    </small>
                  </div>
                  <strong>{money(t.unit_price_snapshot)}</strong>
                </div>
              ))}
            </div>
            <p className="s2-note">
              Las entradas solo son válidas después de aprobar el pago. La
              credencial se habilitará más adelante.
            </p>
            {o.tickets.some((t) => !t.beneficiary_user_id) &&
              !["CANCELADA", "RECHAZADA", "EXPIRADA"].includes(o.status) && (
                <button
                  className="s2-outline"
                  disabled={resend.isPending}
                  onClick={() => resend.mutate()}
                >
                  Reenviar invitaciones
                </button>
              )}
          </div>
          <aside className="s2-panel s2-summary">
            <span>PAGO BANCARIO EXTERNO</span>
            <h2>{money(o.total_amount)}</h2>
            <p>
              Referencia de orden: <b>QP-{o.id}</b>
            </p>
            {o.events.media_assets_events_bank_qr_asset_idTomedia_assets
              ?.url ? (
              <img
                className="s2-bank-qr"
                src={
                  o.events.media_assets_events_bank_qr_asset_idTomedia_assets
                    .url
                }
                alt="QR bancario oficial configurado"
              />
            ) : (
              <p className="s2-alert">
                El QR bancario oficial aún no está configurado. Contacta al
                organizador antes de pagar.
              </p>
            )}
            {o.events.bank_instructions && <p>{o.events.bank_instructions}</p>}
            {active && (
              <>
                <p>
                  <Clock3 size={16} /> Reserva válida hasta{" "}
                  {date(o.reservation_expires_at!)}
                </p>
                <ol className="co-steps"><li>Escanea el QR con la app de tu banco y paga <b>exactamente {money(o.total_amount)}</b>.</li><li>En la glosa escribe <b>QP-{o.id}</b>.</li><li>Sube aquí la captura del comprobante.</li></ol>
                <label className={`co-drop${preview ? " has-file" : ""}`} onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => { ev.preventDefault(); const f = ev.dataTransfer.files?.[0]; if (f) setFile(f); }}>
                  {preview ? <img src={preview} alt="Vista previa del comprobante" /> : <span><UploadCloud size={26} aria-hidden /><b>Arrastra la captura o toca para elegirla</b><small>JPG, PNG o WEBP · máximo 8 MB</small></span>}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(ev) => { const f = ev.target.files?.[0]; if (f && f.size > 8 * 1024 * 1024) { toast.error("La imagen pesa más de 8 MB."); return; } setFile(f); }} />
                </label>
                {file && <small className="ds-muted">{file.name} · {(file.size / 1024).toFixed(0)} KB · <button type="button" className="s2-text" onClick={() => setFile(undefined)}>cambiar</button></small>}
                <button
                  className="button"
                  disabled={
                    !file ||
                    uploadReceipt.isPending ||
                    !o.events.media_assets_events_bank_qr_asset_idTomedia_assets
                      ?.url
                  }
                  onClick={() => uploadReceipt.mutate()}
                >
                  <UploadCloud size={17} />{" "}
                  {uploadReceipt.isPending ? "Enviando…" : "Enviar comprobante"}
                </button>
                <button
                  className="s2-text"
                  disabled={cancel.isPending}
                  onClick={async () => {
                    if (await confirmDialog({ title: "Cancelar reserva", description: "Se liberan los cupos y la orden no podrá pagarse.", confirmLabel: "Cancelar reserva", tone: "danger" })) cancel.mutate();
                  }}
                >
                  Cancelar reserva
                </button>
              </>
            )}
            {o.status === "ESPERANDO_PAGO" && !active && (
              <p className="s2-alert">
                La reserva venció antes de recibir un comprobante. Los cupos
                fueron liberados.
              </p>
            )}
            {o.status === "PENDIENTE_APROBACION" && (
              <p className="s2-success">
                Comprobante recibido. Espera la revisión administrativa.
              </p>
            )}
            {o.status === "APROBADA" && (
              <p className="s2-success">
                Pago aprobado. Las entradas figuran en Mis entradas del
                beneficiario.
              </p>
            )}
            {o.status === "RECHAZADA" && (
              <p className="s2-alert">
                Pago rechazado:{" "}
                {o.payment_receipts[0]?.rejection_reason ||
                  "Consulta a soporte."}
              </p>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}

export function MyOrders() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => api<Order[]>("/orders/mine"),
  });
  return (
    <AppShell>
      <div className="s2-page">
        <header className="s2-heading">
          <div>
            <span>CUENTA / COMPRAS</span>
            <h1>Mis compras</h1>
            <p>Consulta pagos y comprobantes de las órdenes que hiciste.</p>
          </div>
        </header>
        {isLoading ? (
          <State />
        ) : isError ? (
          <State type="error">No se pudieron cargar tus compras.</State>
        ) : !data?.length ? (
          <State type="empty">Todavía no hiciste compras.</State>
        ) : (
          <div className="s2-event-grid">
            {data.map((o) => (
              <article className="s2-card branded-admin-card event-workspace" key={o.id} style={eventTheme(o.events)}>
                {o.events.media_assets_events_banner_asset_idTomedia_assets?.url && <img className="admin-card-banner" loading="lazy" src={publicImageUrl(o.events.media_assets_events_banner_asset_idTomedia_assets.url, 720)} alt="" />}
                {o.events.media_assets_events_logo_asset_idTomedia_assets?.url && <img className="admin-card-logo" loading="lazy" src={publicImageUrl(o.events.media_assets_events_logo_asset_idTomedia_assets.url, 240)} alt="" />}
                <Badge>{orderLabel(o.status)}</Badge>
                <h2>{o.events.name}</h2>
                <p>
                  Orden #{o.id} · {o.tickets.length} entrada(s)
                </p>
                <strong>{money(o.total_amount)}</strong>
                <Link to={`/orders/${o.id}`}>
                  Ver orden <ArrowRight size={17} />
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

/** Estado del evento visto por el asistente: vigente (próximo o en curso), finalizado o cancelado. */
const ticketPhase = (t: MyTicket) => t.events.status === "CANCELADO" ? "cancelled" : new Date(t.events.end_at ?? t.events.start_at).getTime() < Date.now() ? "past" : "current";
function TicketCard({ t }: { t: MyTicket }) {
  const phase = ticketPhase(t);
  return <article className={`s2-card s2-pass tk-card is-${phase}`} style={eventTheme(t.events)}>
    {t.events.media_assets_events_banner_asset_idTomedia_assets?.url && <img className="s2-ticket-banner" src={publicImageUrl(t.events.media_assets_events_banner_asset_idTomedia_assets.url, 720)} alt={`Banner de ${t.events.name}`} loading="lazy" />}
    {t.events.media_assets_events_logo_asset_idTomedia_assets?.url && <img className="ticket-event-logo" src={publicImageUrl(t.events.media_assets_events_logo_asset_idTomedia_assets.url, 240)} alt="" />}
    <Badge tone={phase === "cancelled" ? "danger" : phase === "past" ? "neutral" : t.valid ? "success" : "violet"}>{phase === "cancelled" ? "Evento cancelado" : phase === "past" ? "Evento finalizado" : t.valid ? "Válida" : orderLabel(t.orders.status)}</Badge>
    <h2>{t.events.name}</h2>
    <p>{t.ticket_types.name} · {t.beneficiary_name || t.beneficiary_email}</p>
    {(t.ticket_types.days?.length ?? 0) > 1 && <span className="day-tags">{t.ticket_types.days!.map((day) => <span className="day-tag" key={day.id}>{day.name || new Date(`${day.day_date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-BO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</span>)}</span>}
    <div className="s2-facts">
      <span><CalendarDays size={16} />{date(t.events.start_at)}</span>
      <span><MapPin size={16} />{t.events.location}</span>
      <span><Ticket size={16} />{modeLabel(t.access_mode || t.events.access_mode)}</span>
    </div>
    {phase === "cancelled" ? <small className="tk-note">La organización canceló este evento. Revisa tus correos o abre un caso en Soporte para el reembolso.</small>
      : phase === "past" ? <small className="tk-note">Gracias por asistir. Tu historial de consumo está en «Mi billetera».</small>
      : t.valid && t.access_mode === "VIRTUAL" ? <VirtualPass ticketId={t.id} />
      : t.valid && t.access_mode === "PHYSICAL" ? <small className="tk-note">{t.access_credentials[0] ? `Manilla asignada: ${t.access_credentials[0].public_code}` : "Entrada aprobada. Presenta tu CI al supervisor de manillas para recibir tu manilla."}</small>
      : <small className="tk-note">Pago en revisión: la entrada se activa cuando administración apruebe el comprobante.</small>}
  </article>;
}

export function MyTickets() {
  const { data, isLoading, isError } = useQuery({ queryKey: ["my-tickets"], queryFn: () => api<MyTicket[]>("/tickets/mine") });
  const current = (data ?? []).filter(t => ticketPhase(t) === "current").sort((a, b) => +new Date(a.events.start_at) - +new Date(b.events.start_at));
  const history = (data ?? []).filter(t => ticketPhase(t) !== "current").sort((a, b) => +new Date(b.events.start_at) - +new Date(a.events.start_at));
  return (
    <AppShell>
      <div className="s2-page">
        <header className="s2-heading">
          <div>
            <span>CUENTA / ENTRADAS</span>
            <h1>Mis entradas</h1>
            <p>Cada entrada es personal: muestra tu QR en la puerta junto con tu CI. Las entradas con pago en revisión aún no habilitan el acceso.</p>
          </div>
          <Link className="button" to="/eventos">Comprar más entradas <ArrowRight size={17} /></Link>
        </header>
        {isLoading ? <State /> : isError ? <State type="error">No se pudieron cargar tus entradas.</State> : !data?.length ? <State type="empty">Todavía no tienes entradas asignadas.</State> : <>
          <h2 className="tk-section">Próximas y en curso <b>{current.length}</b></h2>
          {current.length ? <div className="s2-event-grid">{current.map(t => <TicketCard key={t.id} t={t} />)}</div> : <p className="ds-muted">No tienes entradas para eventos próximos. <Link className="s2-text" to="/eventos">Explora la agenda</Link>.</p>}
          {!!history.length && <><h2 className="tk-section">Historial <b>{history.length}</b></h2><div className="s2-event-grid">{history.map(t => <TicketCard key={t.id} t={t} />)}</div></>}
        </>}
      </div>
    </AppShell>
  );
}

export function OrganizerEvents() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["management", "organizer-events"],
    queryFn: () => api<Event[]>("/management/events"),
  });
  return (
    <AppShell>
      <div className="s2-page">
        <header className="s2-heading">
          <div>
            <span>ORGANIZACIÓN</span>
            <h1>Eventos asociados</h1>
            <p>
              Consulta únicamente los eventos vinculados a tu organización o
              asignación.
            </p>
          </div>
        </header>
        {isLoading ? (
          <State />
        ) : isError ? (
          <State type="error">No se pudieron consultar tus eventos.</State>
        ) : !data?.length ? (
          <State type="empty">Todavía no tienes eventos asociados.</State>
        ) : (
          <div className="s2-event-grid">
            {data.map((e) => (
              <article className="s2-card" key={e.id}>
                <Badge>{EVENT_STATUS_LABEL[e.status] ?? e.status}</Badge>
                <h2>{e.name}</h2>
                <p>{e.organizations.name}</p>
                <div className="s2-facts">
                  <span>
                    <CalendarDays size={16} />
                    {date(e.start_at)}
                  </span>
                  <span>
                    <MapPin size={16} />
                    {e.location}
                  </span>
                </div>
                <Link to={`/organizer/events/${e.id}`}>
                  Ver evento <ArrowRight size={17} />
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export function OrganizerEventDetail() {
  const { eventId = '' } = useParams();
  const { data: event, isLoading, isError } = useQuery({ queryKey: ['management', 'event', eventId], queryFn: () => api<Event>(`/management/events/${eventId}`), enabled: !!eventId });
  return <AppShell><div className="s2-page"><Link className="s2-back" to="/organizer/events"><ArrowLeft size={17} /> Eventos asociados</Link>{isLoading ? <State /> : isError || !event ? <State type="error">No se pudo consultar el evento.</State> : <><header className="s2-heading"><div><span>CONSULTA DE ORGANIZACIÓN</span><h1>{event.name}</h1><p>{event.description || event.organizations.name}</p></div><Badge>{EVENT_STATUS_LABEL[event.status] ?? event.status}</Badge></header><div className="s2-metrics"><article><small>Aforo</small><strong>{event.capacity.total}</strong></article><article><small>Confirmadas</small><strong>{event.capacity.confirmed}</strong></article><article><small>Reservadas</small><strong>{event.capacity.reserved}</strong></article><article><small>Disponibles</small><strong>{event.capacity.available}</strong></article></div><section className="s2-panel"><h2>Información del evento</h2><p>{event.location} · {date(event.start_at)}</p><p>Modalidad: {modeLabel(event.access_mode)}</p><h3>Tipos de entrada</h3><div className="s2-table">{event.ticket_types.map(type => <div key={type.id}><b>{type.name}</b><small>{money(type.price)} · cupo {type.quota ?? 'sin límite específico'}</small></div>)}</div></section></>}</div></AppShell>;
}
