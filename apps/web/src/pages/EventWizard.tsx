import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CalendarDays, Clock3, MapPin, Plus, ShieldCheck, Ticket, UploadCloud, Users, XCircle } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useCurrentUser } from "../api/queries";
import { PhysicalBatches } from "./Credentials";
import AppShell from "../components/AppShell";
import PublicNav from "../components/PublicNav";
import { Badge, State } from "../components/ui";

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

  max_capacity: number;

  status: string;

  access_mode: string;

  physicalTicketCount?: number;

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

    users: { id: string; first_name: string; last_name: string; email: string };

  }[];

  event_businesses: { businesses: { id: string; name: string } }[];

  event_stores: { stores: { id: string; name: string } }[];

  capacity: {

    total: number;

    confirmed: number;

    reserved: number;

    available: number;

  };

  media_assets_events_banner_asset_idTomedia_assets?: { url: string };

  media_assets_events_logo_asset_idTomedia_assets?: { url: string };

  media_assets_events_bank_qr_asset_idTomedia_assets?: { url: string };

};

const money = (v: string | number) =>

  new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(

    Number(v),

  );

const date = (v: string) =>

  new Intl.DateTimeFormat("es-BO", {

    dateStyle: "medium",

    timeStyle: "short",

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



type Draft = {

  name: string;

  description: string;

  organizationId: string;

  newOrganizationName: string;

  startAt: string;

  endAt: string;

  location: string;

  maxCapacity: string;

  accessMode: string;

  wristbandCutoffAt: string;

  primaryColor: string;

  accentColor: string;

  ticketTypes: {

    name: string;

    description: string;

    price: string;

    quota: string;

    isActive: boolean;

  }[];

  businessIds: string[];

  storeIds: string[];

  staff: { userId: string; role: string; scope: string }[];

  organizerUserIds: string[];

};

const emptyDraft: Draft = {

  name: "",

  description: "",

  organizationId: "",

  newOrganizationName: "",

  startAt: "",

  endAt: "",

  location: "",

  maxCapacity: "",

  accessMode: "VIRTUAL_QR",

  wristbandCutoffAt: "",

  primaryColor: "#7c5cfc",

  accentColor: "#25d6e9",

  ticketTypes: [

    { name: "General", description: "", price: "", quota: "", isActive: true },

  ],

  businessIds: [],

  storeIds: [],

  staff: [],

  organizerUserIds: [],

};

const iso = (v: string) => (v ? new Date(v).toISOString() : undefined);

export function EventWizard() {

  const { data: session } = useCurrentUser();

  const nav = useNavigate();

  const [step, setStep] = useState(0);

  const [d, setD] = useState<Draft>(emptyDraft);

  const [logo, setLogo] = useState<File>();

  const [banner, setBanner] = useState<File>();

  const q = useQueryClient();

  const { data: catalogs } = useQuery({

    queryKey: ["management", "catalogs"],

    queryFn: () => api<Catalogs>("/management/catalogs"),

  });

  const create = useMutation({

    mutationFn: async () => {

      const logoAssetId = logo ? (await upload(logo)).id : undefined;

      const bannerAssetId = banner ? (await upload(banner)).id : undefined;

      return api<Event>("/management/events", {

        method: "POST",

        body: JSON.stringify({

          name: d.name,

          description: d.description,

          organizationId: d.organizationId || undefined,

          newOrganization: d.newOrganizationName

            ? { name: d.newOrganizationName }

            : undefined,

          startAt: iso(d.startAt),

          endAt: iso(d.endAt),

          location: d.location,

          maxCapacity: Number(d.maxCapacity),

          accessMode: d.accessMode,

          wristbandCutoffAt:

            d.accessMode === "PHYSICAL_WRISTBAND"

              ? iso(d.wristbandCutoffAt)

              : undefined,

          primaryColor: d.primaryColor,

          accentColor: d.accentColor,

          logoAssetId,

          bannerAssetId,

          ticketTypes: d.ticketTypes.map((t) => ({

            name: t.name,

            description: t.description,

            price: Number(t.price),

            quota: Number(t.quota),

            isActive: t.isActive,

          })),

          businessIds: d.businessIds,

          storeIds: d.storeIds,

          staff: d.staff.map((s) => ({

            userId: s.userId,

            role: s.role,

            scope: s.role === "SUPERVISOR" ? s.scope : undefined,

          })),

          organizerUserIds: d.organizerUserIds,

        }),

      });

    },

    onSuccess: (e) => {

      q.invalidateQueries({ queryKey: ["management", "events"] });

      toast.success("Evento programado.");

      nav(`/admin/events/${e.id}`);

    },

    onError: (e) => toast.error(error(e)),

  });

  if (session && session.user.globalRole !== "ADMIN")

    return <Navigate to={session.homeRoute} />;

  const set = (key: keyof Draft, value: any) =>

    setD((v) => ({ ...v, [key]: value }));

  const steps = [

    "Información",

    "Entradas",

    "Acceso",

    "Negocios",

    "Personal",

    "Confirmación",

  ];

  const next = () => {

    if (

      step === 0 &&

      (!d.name ||

        !d.location ||

        !d.startAt ||

        !d.endAt ||

        !d.maxCapacity ||

        (!d.organizationId && !d.newOrganizationName))

    )

      return toast.error("Completa los datos obligatorios del evento.");

    if (step === 0 && new Date(d.endAt) <= new Date(d.startAt))

      return toast.error("La fecha de fin debe ser posterior al inicio.");

    if (

      step === 1 &&

      (d.ticketTypes.some((t) => !t.name || !t.quota || t.price === "") ||

        d.ticketTypes.reduce((n, t) => n + Number(t.quota), 0) >

          Number(d.maxCapacity))

    )

      return toast.error(

        "Revisa nombres, precios y cupos; la suma no puede superar el aforo.",

      );

    if (

      step === 2 &&

      d.accessMode === "PHYSICAL_WRISTBAND" &&

      !d.wristbandCutoffAt

    )

      return toast.error("Indica el límite de manilla física.");

    if (step === 2 && d.accessMode === "PHYSICAL_WRISTBAND" && new Date(d.wristbandCutoffAt) > new Date(d.endAt))

      return toast.error("El límite de manilla debe ser anterior al fin del evento.");

    setStep(step + 1);

  };

  return (

    <AppShell>

      <div className="s2-page">

        <Link className="s2-back" to="/admin/events">

          <ArrowLeft size={17} /> Mis eventos

        </Link>

        <header className="s2-heading">

          <div>

            <span>

              NUEVA EXPERIENCIA / {String(step + 1).padStart(2, "0")} DE 06

            </span>

            <h1>Crear evento</h1>

            <p>

              Los datos se guardan al confirmar. El evento comenzará en estado

              PROGRAMADO.

            </p>

          </div>

        </header>

        <div className="s2-steps">

          {steps.map((s, i) => (

            <button

              key={s}

              type="button"

              className={i === step ? "active" : ""}

              onClick={() => i < step && setStep(i)}

            >

              <b>{i + 1}</b>

              <span>{s}</span>

            </button>

          ))}

        </div>

        <div className="s2-panel">

          {step === 0 && (

            <div className="s2-form-grid">

              {input(

                "Nombre del evento",

                d.name,

                (v) => set("name", v),

                "text",

                true,

              )}

              {input(

                "Ubicación",

                d.location,

                (v) => set("location", v),

                "text",

                true,

              )}

              <label className="s2-field s2-wide">

                <span>Descripción</span>

                <textarea

                  value={d.description}

                  onChange={(e) => set("description", e.target.value)}

                />

              </label>

              {select(

                "Organizador existente",

                d.organizationId,

                (v) => {

                  set("organizationId", v);

                  set("newOrganizationName", "");

                },

                catalogs?.organizations.map((o) => ({

                  value: o.id,

                  label: o.name,

                })) || [],

              )}

              {input(

                "O registra un organizador nuevo",

                d.newOrganizationName,

                (v) => {

                  set("newOrganizationName", v);

                  set("organizationId", "");

                },

              )}

              {input(

                "Inicio",

                d.startAt,

                (v) => set("startAt", v),

                "datetime-local",

                true,

              )}

              {input(

                "Fin",

                d.endAt,

                (v) => set("endAt", v),

                "datetime-local",

                true,

              )}

              {input(

                "Aforo máximo",

                d.maxCapacity,

                (v) => set("maxCapacity", v),

                "number",

                true,

              )}

              {input(

                "Color principal",

                d.primaryColor,

                (v) => set("primaryColor", v),

                "color",

              )}

              {input(

                "Color de acento",

                d.accentColor,

                (v) => set("accentColor", v),

                "color",

              )}

              <label className="s2-field">

                <span>Logo (JPEG, PNG, WEBP)</span>

                <input

                  type="file"

                  accept="image/jpeg,image/png,image/webp"

                  onChange={(e) => setLogo(e.target.files?.[0])}

                />

              </label>

              <label className="s2-field">

                <span>Banner (JPEG, PNG, WEBP)</span>

                <input

                  type="file"

                  accept="image/jpeg,image/png,image/webp"

                  onChange={(e) => setBanner(e.target.files?.[0])}

                />

              </label>

            </div>

          )}

          {step === 1 && (

            <div className="s2-stack">

              <p>

                Define cupos por tipo. La suma debe ser menor o igual al aforo

                de {d.maxCapacity || "—"} personas.

              </p>

              {d.ticketTypes.map((t, i) => (

                <div className="s2-line" key={i}>

                  {input("Tipo", t.name, (v) =>

                    set(

                      "ticketTypes",

                      d.ticketTypes.map((x, j) =>

                        j === i ? { ...x, name: v } : x,

                      ),

                    ),

                  )}

                  {input(

                    "Precio (Bs)",

                    t.price,

                    (v) =>

                      set(

                        "ticketTypes",

                        d.ticketTypes.map((x, j) =>

                          j === i ? { ...x, price: v } : x,

                        ),

                      ),

                    "number",

                  )}

                  {input(

                    "Cupo",

                    t.quota,

                    (v) =>

                      set(

                        "ticketTypes",

                        d.ticketTypes.map((x, j) =>

                          j === i ? { ...x, quota: v } : x,

                        ),

                      ),

                    "number",

                  )}

                  <button

                    type="button"

                    className="s2-icon"

                    onClick={() =>

                      set(

                        "ticketTypes",

                        d.ticketTypes.filter((_, j) => j !== i),

                      )

                    }

                    disabled={d.ticketTypes.length === 1}

                  >

                    <XCircle />

                  </button>

                </div>

              ))}

              <button

                type="button"

                className="s2-outline"

                onClick={() =>

                  set("ticketTypes", [

                    ...d.ticketTypes,

                    {

                      name: "",

                      description: "",

                      price: "",

                      quota: "",

                      isActive: true,

                    },

                  ])

                }

              >

                <Plus size={17} /> Agregar tipo

              </button>

            </div>

          )}

          {step === 2 && (

            <div className="s2-form-grid">

              {select(

                "Modalidad prevista",

                d.accessMode,

                (v) => set("accessMode", v),

                [

                  { value: "VIRTUAL_QR", label: "Virtual" },

                  { value: "PHYSICAL_WRISTBAND", label: "Manilla física" },

                ],

              )}

              {d.accessMode === "PHYSICAL_WRISTBAND" &&

                input(

                  "Límite para manilla física",

                  d.wristbandCutoffAt,

                  (v) => set("wristbandCutoffAt", v),

                  "datetime-local",

                  true,

                )}

              <p className="s2-wide s2-note">

                Las entradas físicas aprobadas antes del límite reciben manilla.

                Las aprobadas después reciben un QR virtual.

              </p>

            </div>

          )}

          {step === 3 && (

            <div className="s2-stack">

              <p>

                Selecciona negocios y las tiendas específicas que participarán.

              </p>

              {catalogs?.businesses.map((b) => (

                <div className="s2-choice" key={b.id}>

                  <label>

                    <input

                      type="checkbox"

                      checked={d.businessIds.includes(b.id)}

                      onChange={(e) => {

                        set(

                          "businessIds",

                          e.target.checked

                            ? [...d.businessIds, b.id]

                            : d.businessIds.filter((x) => x !== b.id),

                        );

                        if (!e.target.checked)

                          set(

                            "storeIds",

                            d.storeIds.filter(

                              (id) => !b.stores.some((s) => s.id === id),

                            ),

                          );

                      }}

                    />

                    {b.name}

                  </label>

                  {d.businessIds.includes(b.id) && (

                    <div className="s2-checks">

                      {b.stores.map((s) => (

                        <label key={s.id}>

                          <input

                            type="checkbox"

                            checked={d.storeIds.includes(s.id)}

                            onChange={(e) =>

                              set(

                                "storeIds",

                                e.target.checked

                                  ? [...d.storeIds, s.id]

                                  : d.storeIds.filter((x) => x !== s.id),

                              )

                            }

                          />

                          {s.name}

                        </label>

                      ))}

                    </div>

                  )}

                </div>

              ))}

              {!catalogs?.businesses.length && (

                <p>No hay negocios registrados todavía.</p>

              )}

            </div>

          )}

          {step === 4 && (

            <div className="s2-stack">

              <p>

                Asigna cuentas existentes. Las asignaciones pueden ajustarse

                después.

              </p>

              {select(

                "Representante del organizador",

                d.organizerUserIds[0] || "",

                (v) => set("organizerUserIds", v ? [v] : []),

                catalogs?.users.map((u) => ({

                  value: u.id,

                  label: `${u.first_name} ${u.last_name} · ${u.email}`,

                })) || [],

              )}

              {d.staff.map((s, i) => (

                <div className="s2-line" key={i}>

                  {select(

                    "Cuenta",

                    s.userId,

                    (v) =>

                      set(

                        "staff",

                        d.staff.map((x, j) =>

                          j === i ? { ...x, userId: v } : x,

                        ),

                      ),

                    catalogs?.users.map((u) => ({

                      value: u.id,

                      label: `${u.first_name} ${u.last_name}`,

                    })) || [],

                  )}

                  {select(

                    "Rol",

                    s.role,

                    (v) =>

                      set(

                        "staff",

                        d.staff.map((x, j) =>

                          j === i

                            ? {

                                ...x,

                                role: v,

                                scope: v === "SUPERVISOR" ? "ACCESOS" : "",

                              }

                            : x,

                        ),

                      ),

                    [

                      { value: "SUPERVISOR", label: "Supervisor" },

                      { value: "RECARGADOR", label: "Recargador" },

                      { value: "REFUND_OPERATOR", label: "Devoluciones" },

                    ],

                  )}

                  {s.role === "SUPERVISOR" &&

                    select(

                      "Especialidad",

                      s.scope,

                      (v) =>

                        set(

                          "staff",

                          d.staff.map((x, j) =>

                            j === i ? { ...x, scope: v } : x,

                          ),

                        ),

                      [

                        { value: "ACCESOS", label: "Accesos" },

                        { value: "MANILLAS", label: "Manillas" },

                      ],

                    )}

                  <button

                    type="button"

                    className="s2-icon"

                    onClick={() =>

                      set(

                        "staff",

                        d.staff.filter((_, j) => j !== i),

                      )

                    }

                  >

                    <XCircle />

                  </button>

                </div>

              ))}

              <button

                type="button"

                className="s2-outline"

                onClick={() =>

                  set("staff", [

                    ...d.staff,

                    { userId: "", role: "SUPERVISOR", scope: "ACCESOS" },

                  ])

                }

              >

                <Plus size={17} /> Agregar personal

              </button>

            </div>

          )}

          {step === 5 && (

            <div className="s2-preview">

              <Badge>PROGRAMADO</Badge>

              <h2>{d.name}</h2>

              <p>{d.description}</p>

              <div className="s2-facts">

                <span>

                  <CalendarDays size={17} />

                  {d.startAt && date(d.startAt)}

                </span>

                <span>

                  <MapPin size={17} />

                  {d.location}

                </span>

                <span>

                  <Users size={17} />

                  Aforo {d.maxCapacity}

                </span>

              </div>

              <hr />

              <p>

                Organizador:{" "}

                {d.newOrganizationName ||

                  catalogs?.organizations.find((o) => o.id === d.organizationId)

                    ?.name}

              </p>

              <p>

                Acceso: {stamp(d.accessMode)} · {d.ticketTypes.length} tipo(s) ·{" "}

                {d.businessIds.length} negocio(s) · {d.staff.length}{" "}

                operador(es)

              </p>

            </div>

          )}

        </div>

        <div className="s2-actions">

          <button

            type="button"

            className="s2-outline"

            onClick={() => (step ? setStep(step - 1) : nav("/admin/events"))}

          >

            {step ? "Anterior" : "Cancelar"}

          </button>

          {step < 5 ? (

            <button type="button" className="button" onClick={next}>

              Continuar <ArrowRight size={17} />

            </button>

          ) : (

            <button

              type="button"

              className="button"

              disabled={create.isPending}

              onClick={() => {

                if (!d.staff.every((s) => s.userId))

                  return toast.error("Selecciona la cuenta de cada operador.");

                create.mutate();

              }}

            >

              {create.isPending ? "Guardando…" : "Confirmar y crear"}

            </button>

          )}

        </div>

      </div>

    </AppShell>

  );

}





export function AdminEvents() {

  const { data: session } = useCurrentUser();

  const [search, setSearch] = useState("");

  const [status, setStatus] = useState("");

  const { data, isLoading, isError } = useQuery({

    queryKey: ["management", "events", status, search],

    queryFn: () =>

      api<Event[]>(

        `/management/events?status=${encodeURIComponent(status)}&search=${encodeURIComponent(search)}`,

      ),

    enabled: session?.user.globalRole === "ADMIN",

  });

  if (session && session.user.globalRole !== "ADMIN")

    return <Navigate to={session.homeRoute} />;

  return (

    <AppShell>

      <div className="s2-page">

        <header className="s2-heading">

          <div>

            <span>ADMINISTRACIÓN / EVENTOS</span>

            <h1>Mis eventos</h1>

            <p>Controla cada experiencia desde su propio espacio.</p>

          </div>

          <Link className="button" to="/admin/events/new">

            <Plus size={18} /> Crear evento

          </Link>

        </header>

        <div className="s2-toolbar">

          {input("Buscar evento", search, setSearch)}

          {select(

            "Estado",

            status,

            setStatus,

            ["PROGRAMADO", "ACTIVO", "FINALIZADO", "CANCELADO"].map((x) => ({

              value: x,

              label: x,

            })),

          )}

        </div>

        {isLoading ? (

          <State />

        ) : isError ? (

          <State type="error">No se pudieron cargar los eventos.</State>

        ) : !data?.length ? (

          <State type="empty">No hay eventos para estos filtros.</State>

        ) : (

          <div className="s2-event-grid">

            {data.map((e) => (

              <article className="s2-card" key={e.id}>

                <Badge>{e.status}</Badge>

                <h2>{e.name}</h2>

                <p>{e.organizations.name}</p>

                <div className="s2-facts">

                  <span>

                    <CalendarDays size={16} />

                    {date(e.start_at)}

                  </span>

                  <span>

                    <MapPin size={16} />

                    {e.location || "Sin ubicación"}

                  </span>

                  <span>

                    <Users size={16} />

                    Aforo {e.max_capacity}

                  </span>

                  <span><Ticket size={16} />{stamp(e.access_mode)}</span>

                </div>

                <Link to={`/admin/events/${e.id}`}>

                  Gestionar evento <ArrowRight size={17} />

                </Link>

              </article>

            ))}

          </div>

        )}

      </div>

    </AppShell>

  );

}


export function EventWorkspace() {
  const { eventId = "" } = useParams();
  const q = useQueryClient();
  const [typeId, setTypeId] = useState("");
  const [typeName, setTypeName] = useState("General");
  const [typePrice, setTypePrice] = useState("0");
  const [typeQuota, setTypeQuota] = useState("1");
  const [typeDescription, setTypeDescription] = useState("");
  const [staffUserId, setStaffUserId] = useState("");
  const [staffRole, setStaffRole] = useState("SUPERVISOR");
  const [staffScope, setStaffScope] = useState("ACCESOS");
  const [businessId, setBusinessId] = useState("");
  const [storeIds, setStoreIds] = useState<string[]>([]);
  const [bankInstructions, setBankInstructions] = useState("");
  const [bankQrFile, setBankQrFile] = useState<File>();
  const { data: session } = useCurrentUser();
  const { data: event, isLoading, isError } = useQuery({
    queryKey: ["management", "event", eventId],
    queryFn: () => api<Event>(`/management/events/${eventId}`),
    enabled: !!eventId,
  });
  const { data: catalogs } = useQuery({ queryKey: ["management", "catalogs"], queryFn: () => api<Catalogs>("/management/catalogs") });
  const { data: pendingPayments = [] } = useQuery({ queryKey: ["management", "pending-payments", eventId], queryFn: () => api<any[]>(`/management/events/${eventId}/pending-payments`), enabled: session?.user.globalRole === "ADMIN" });
  const reviewPayment = useMutation({
    mutationFn: ({ orderId, decision, reason }: { orderId: string; decision: "approve" | "reject"; reason?: string }) => api(`/management/events/${eventId}/orders/${orderId}/${decision}`, { method: "POST", body: decision === "reject" ? JSON.stringify({ reason }) : undefined }),
    onSuccess: async () => { await q.invalidateQueries({ queryKey: ["management", "pending-payments", eventId] }); toast.success("Pago actualizado."); },
    onError: (e) => toast.error(error(e)),
  });
  const saveType = useMutation({
    mutationFn: () => api(`/management/events/${eventId}/ticket-types${typeId ? `/${typeId}` : ""}`, {
      method: typeId ? "PATCH" : "POST",
      body: JSON.stringify({ name: typeName, price: Number(typePrice), quota: Number(typeQuota), description: typeDescription || undefined }),
    }),
    onSuccess: async () => { await q.invalidateQueries({ queryKey: ["management", "event", eventId] }); setTypeId(""); setTypeName("General"); setTypePrice("0"); setTypeQuota("1"); setTypeDescription(""); toast.success("Tipo de entrada guardado."); },
    onError: (e) => toast.error(error(e)),
  });
  const disableType = useMutation({
    mutationFn: (id: string) => api(`/management/events/${eventId}/ticket-types/${id}`, { method: "DELETE" }),
    onSuccess: () => q.invalidateQueries({ queryKey: ["management", "event", eventId] }),
    onError: (e) => toast.error(error(e)),
  });
  const addStaff = useMutation({
    mutationFn: () => api(`/management/events/${eventId}/staff`, { method: "POST", body: JSON.stringify({ userId: staffUserId, role: staffRole, ...(staffRole === "SUPERVISOR" ? { scope: staffScope } : {}) }) }),
    onSuccess: async () => { await q.invalidateQueries({ queryKey: ["management", "event", eventId] }); setStaffUserId(""); toast.success("Personal asignado al evento."); },
    onError: (e) => toast.error(error(e)),
  });
  const endStaff = useMutation({
    mutationFn: (id: string) => api(`/management/events/${eventId}/staff/${id}`, { method: "DELETE" }),
    onSuccess: () => q.invalidateQueries({ queryKey: ["management", "event", eventId] }),
    onError: (e) => toast.error(error(e)),
  });
  const saveBankQr = useMutation({
    mutationFn: async () => {
      const assetId = bankQrFile ? (await upload(bankQrFile)).id : undefined;
      return api(`/management/events/${eventId}`, { method: "PATCH", body: JSON.stringify({ ...(assetId ? { bankQrAssetId: assetId } : {}), bankInstructions }) });
    },
    onSuccess: async () => { await q.invalidateQueries({ queryKey: ["management", "event", eventId] }); setBankQrFile(undefined); toast.success("Datos de pago externo guardados."); },
    onError: (e) => toast.error(error(e)),
  });
  const addBusiness = useMutation({
    mutationFn: () => api(`/management/events/${eventId}/businesses`, { method: "POST", body: JSON.stringify({ businessId, storeIds }) }),
    onSuccess: async () => { await q.invalidateQueries({ queryKey: ["management", "event", eventId] }); setBusinessId(""); setStoreIds([]); toast.success("Negocio asociado al evento."); },
    onError: (e) => toast.error(error(e)),
  });
  if (isLoading) return <AppShell><main className="s2-page"><State /></main></AppShell>;
  if (isError || !event) return <AppShell><main className="s2-page"><State type="error">No se pudo abrir este evento.</State></main></AppShell>;
  return <AppShell><main className="s2-page">
    <Link className="back" to="/admin/events">← Mis eventos</Link>
    <header className="s2-heading"><div><span>ESPACIO DEL EVENTO</span><h1>{event.name}</h1><p>{event.organizations.name}</p></div></header>
    <section className="s2-card"><h2>Resumen</h2><div className="s2-facts">
      <span>Estado: {event.status}</span><span>Ubicación: {event.location}</span>
      <span>Aforo: {event.max_capacity}</span><span>Modalidad: {stamp(event.access_mode)}</span>
    </div><p>{event.description || "Sin descripción."}</p></section>
    <section className="s2-card"><h2>Tipos de entrada</h2>
      {event.ticket_types.filter((x) => x.is_active).map((type) => <article className="s2-facts" key={type.id}>
        <span>{type.name} · {money(type.price)} · Cupo {type.quota ?? event.max_capacity}</span>
        <button className="button button-secondary" type="button" onClick={() => { setTypeId(type.id); setTypeName(type.name); setTypePrice(String(type.price)); setTypeQuota(String(type.quota ?? event.max_capacity)); setTypeDescription(type.description || ""); }}>Editar</button>
        <button className="button button-secondary" type="button" onClick={() => disableType.mutate(type.id)}>Desactivar</button>
      </article>)}
      <form className="s2-toolbar" onSubmit={(e) => { e.preventDefault(); saveType.mutate(); }}>
        <label className="s2-field"><span>Nombre (General o VIP)</span><input required value={typeName} onChange={(e) => setTypeName(e.target.value)} /></label>
        <label className="s2-field"><span>Precio (Bs)</span><input required type="number" min="0" step="0.01" value={typePrice} onChange={(e) => setTypePrice(e.target.value)} /></label>
        <label className="s2-field"><span>Cantidad disponible</span><input required type="number" min="1" max={event.max_capacity} value={typeQuota} onChange={(e) => setTypeQuota(e.target.value)} /></label>
        <label className="s2-field"><span>Descripción</span><input value={typeDescription} onChange={(e) => setTypeDescription(e.target.value)} /></label>
        <button className="button" disabled={saveType.isPending}>{typeId ? "Guardar cambios" : "Agregar tipo"}</button>
      </form>
    </section>
    <section className="s2-card"><h2>Personal del evento</h2>
      {event.event_assignments.filter((a) => a.status === "ACTIVA").map((a) => <article className="s2-facts" key={a.id}>
        <span>{a.users.first_name} {a.users.last_name} · {stamp(a.role)}{a.scope ? ` / ${stamp(a.scope)}` : ""}</span>
        <button className="button button-secondary" type="button" onClick={() => endStaff.mutate(a.id)}>Quitar del evento</button>
      </article>)}
      <form className="s2-toolbar" onSubmit={(e) => { e.preventDefault(); addStaff.mutate(); }}>
        <label className="s2-field"><span>Integrante</span><select required value={staffUserId} onChange={(e) => setStaffUserId(e.target.value)}><option value="">Seleccionar persona</option>{catalogs?.users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name} · {u.email}</option>)}</select></label>
        <label className="s2-field"><span>Función</span><select value={staffRole} onChange={(e) => setStaffRole(e.target.value)}>{["ORGANIZER", "SUPERVISOR", "RECARGADOR", "BUSINESS_USER", "HELPER", "REFUND_OPERATOR"].map((role) => <option key={role} value={role}>{stamp(role)}</option>)}</select></label>
        {staffRole === "SUPERVISOR" && <label className="s2-field"><span>Especialidad</span><select value={staffScope} onChange={(e) => setStaffScope(e.target.value)}><option value="ACCESOS">Accesos</option><option value="MANILLAS">Manillas</option><option value="AMBOS">Ambos</option></select></label>}
        <button className="button" disabled={addStaff.isPending}>Asignar personal</button>
      </form>
    </section>
    <section className="s2-card"><h2>Negocios y tiendas</h2>
      <div className="s2-facts">{event.event_businesses.map((relation) => <span key={relation.businesses.id}>{relation.businesses.name}</span>)}</div>
      <form className="s2-toolbar" onSubmit={(e) => { e.preventDefault(); addBusiness.mutate(); }}>
        <label className="s2-field"><span>Negocio</span><select required value={businessId} onChange={(e) => { setBusinessId(e.target.value); setStoreIds([]); }}><option value="">Seleccionar negocio</option>{catalogs?.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="s2-field"><span>Tiendas del evento</span><select multiple value={storeIds} onChange={(e) => setStoreIds(Array.from(e.currentTarget.selectedOptions, (o) => o.value))}>{catalogs?.businesses.find((b) => b.id === businessId)?.stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
        <button className="button" disabled={!businessId || addBusiness.isPending}>Asociar negocio</button>
      </form>
    </section>
    {session?.user.globalRole === "ADMIN" && <PhysicalBatches eventId={eventId} />}
    {session?.user.globalRole === "ADMIN" && <section className="s2-card"><h2>Pagos pendientes</h2>
      {!pendingPayments.length ? <State type="empty">No hay pagos por revisar.</State> : pendingPayments.map((payment) => <article className="s2-facts" key={payment.id}>
        <span>Orden {payment.id} · {payment.users.first_name} {payment.users.last_name} · {money(payment.total_amount)}</span>
        {payment.payment_receipts.map((receipt: any) => <a key={receipt.id} href={receipt.receiptUrl} target="_blank" rel="noreferrer">Ver comprobante</a>)}
        <button className="button" type="button" disabled={reviewPayment.isPending} onClick={() => reviewPayment.mutate({ orderId: payment.id, decision: "approve" })}>Aprobar</button>
        <button className="button button-secondary" type="button" disabled={reviewPayment.isPending} onClick={() => { const reason = window.prompt("Motivo del rechazo:"); if (reason?.trim()) reviewPayment.mutate({ orderId: payment.id, decision: "reject", reason }); }}>Rechazar</button>
      </article>)}
    </section>}
    <section className="s2-card"><h2>Pago mediante QR bancario externo</h2>
      <p>El pago se realiza fuera de la plataforma; no hay pasarela bancaria integrada.</p>
      {event.media_assets_events_bank_qr_asset_idTomedia_assets?.url && <img className="s2-qr-preview" src={event.media_assets_events_bank_qr_asset_idTomedia_assets.url} alt="QR bancario del evento" />}
      <form className="s2-toolbar" onSubmit={(e) => { e.preventDefault(); saveBankQr.mutate(); }}>
        <label className="s2-field"><span>QR bancario (imagen)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setBankQrFile(e.target.files?.[0])} /></label>
        <label className="s2-field"><span>Instrucciones de pago</span><textarea value={bankInstructions} onChange={(e) => setBankInstructions(e.target.value)} rows={3} /></label>
        <button className="button" disabled={saveBankQr.isPending}>Guardar datos de pago</button>
      </form>
    </section>
  </main></AppShell>;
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
                <Badge>{e.status}</Badge>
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
                <Link to={`/admin/events/${e.id}`}>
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


type Availability = { event: { id: string; name: string; bankQrUrl?: string | null; bankInstructions?: string | null }; capacity: { available: number }; types: { id: string; name: string; description?: string; price: string; available: number }[] };
export function CheckoutPage() {
  const { eventId = "" } = useParams();
  const [typeId, setTypeId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [beneficiaries, setBeneficiaries] = useState([{ name: "", email: "" }]);
  const [order, setOrder] = useState<{ id: string }>();
  const [receiptFile, setReceiptFile] = useState<File>();
  const q = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: ["checkout", "availability", eventId], queryFn: () => api<Availability>(`/events/${eventId}/availability`), enabled: !!eventId });
  const uploadReceipt = useMutation({
    mutationFn: () => { if (!order || !receiptFile) throw new Error("Selecciona el comprobante."); const body = new FormData(); body.set("file", receiptFile); return api(`/orders/${order.id}/receipt`, { method: "POST", body }); },
    onSuccess: () => { toast.success("Comprobante enviado para revisión."); setReceiptFile(undefined); },
    onError: (e) => toast.error(error(e)),
  });
  const purchase = useMutation({
    mutationFn: () => api<{ id: string }>(`/events/${eventId}/orders`, { method: "POST", body: JSON.stringify({ ticketTypeId: typeId, beneficiaries: beneficiaries.slice(0, Number(quantity)) }) }),
    onSuccess: async (created) => { setOrder(created); await q.invalidateQueries({ queryKey: ["checkout", "availability", eventId] }); toast.success(`Solicitud de compra creada: ${created.id}`); },
    onError: (e) => toast.error(error(e)),
  });
  if (isLoading) return <><PublicNav /><main className="s2-public"><State /></main></>;
  if (isError || !data) return <><PublicNav /><main className="s2-public"><State type="error">No se pudo cargar la disponibilidad.</State></main></>;
  const chosen = data.types.find((type) => type.id === typeId);
  return <><PublicNav /><main className="s2-public"><Link className="back" to={`/events/${eventId}`}>← Volver al evento</Link><header className="s2-heading"><div><span>COMPRA DE ENTRADAS</span><h1>{data.event.name}</h1><p>Cupos disponibles: {data.capacity.available}</p></div></header>
    <form className="s2-card s2-toolbar" onSubmit={(e) => { e.preventDefault(); purchase.mutate(); }}>
      <label className="s2-field"><span>Tipo de entrada</span><select required value={typeId} onChange={(e) => setTypeId(e.target.value)}><option value="">Seleccionar</option>{data.types.map((type) => <option key={type.id} value={type.id} disabled={type.available < 1}>{type.name} · {money(type.price)} · disponibles {type.available}</option>)}</select></label>
      <label className="s2-field"><span>Cantidad</span><input required type="number" min="1" max={Math.min(20, chosen?.available ?? 20)} value={quantity} onChange={(e) => { const n = Math.max(1, Number(e.target.value)); setQuantity(e.target.value); setBeneficiaries((old) => Array.from({ length: n }, (_, i) => old[i] || { name: "", email: "" })); }} /></label>
      {beneficiaries.slice(0, Number(quantity)).map((person, index) => <div className="s2-toolbar" key={index}>
        <label className="s2-field"><span>Beneficiario {index + 1}</span><input required value={person.name} onChange={(e) => setBeneficiaries((old) => old.map((x, i) => i === index ? { ...x, name: e.target.value } : x))} placeholder="Nombre completo" /></label>
        <label className="s2-field"><span>Correo del beneficiario</span><input required type="email" value={person.email} onChange={(e) => setBeneficiaries((old) => old.map((x, i) => i === index ? { ...x, email: e.target.value } : x))} placeholder="correo@ejemplo.com" /></label>
      </div>)}
      <p>Total estimado: {chosen ? money(Number(chosen.price) * Number(quantity)) : money(0)}</p>
      <button className="button" disabled={!typeId || purchase.isPending}>Solicitar compra</button>
    </form>
    {order && <section className="s2-card"><h2>Orden {order.id}</h2><p>La orden queda pendiente mientras completas el pago externo.</p>
      {data.event.bankQrUrl ? <><img className="s2-qr-preview" src={data.event.bankQrUrl} alt="QR bancario para pagar" />{data.event.bankInstructions && <p>{data.event.bankInstructions}</p>}<p>No hay pasarela bancaria integrada.</p><form className="s2-toolbar" onSubmit={(e) => { e.preventDefault(); uploadReceipt.mutate(); }}><label className="s2-field"><span>Comprobante de transferencia</span><input required type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setReceiptFile(e.target.files?.[0])} /></label><button className="button" disabled={!receiptFile || uploadReceipt.isPending}>Enviar comprobante</button></form></> : <p>El organizador todavía no configuró el QR bancario del evento. No completes una transferencia hasta que se publiquen las instrucciones.</p>}
    </section>}
  </main></>;
}
