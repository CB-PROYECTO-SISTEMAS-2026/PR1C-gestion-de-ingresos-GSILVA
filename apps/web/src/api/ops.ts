import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './client';
import { APP_TZ } from './tz';

/* ---------- Tipos ---------- */
export type Brand = { id: string; name: string; start_at: string; end_at: string; status: string; primary_color?: string | null; accent_color?: string | null; points_expire_at?: string | null; media_assets_events_logo_asset_idTomedia_assets?: { url: string } | null; media_assets_events_banner_asset_idTomedia_assets?: { url: string } | null };
export type EventWallet = { walletId: string | null; event: Brand; balance: string; lastMovementAt: string | null; status: string; expiresAt: string; expired: boolean };
export type WalletsResponse = { pointsPerBob: number; currency: string; wallets: EventWallet[] };
export type WalletMovement = { id: string; type: string; amount: string; status: string; created_at: string; related_transaction_id?: string | null; detail?: string | null; events?: { id: string; name: string } | null };

export type CashSummary = { opening?: string; received: string; delivered: string; expected: string; detail: Record<string, string>; counts: Record<string, number> };
export type CashSession = { id: string; status: 'OPEN' | 'SUBMITTED' | 'REVIEWED' | 'CLOSED'; role: string; opened_at: string; closed_at?: string | null; opening_float?: string | null; expected_amount?: string | null; declared_amount?: string | null; difference?: string | null; notes?: string | null; review_notes?: string | null; reviewed_at?: string | null; summary?: CashSummary; live?: CashSummary; events?: { id: string; name: string }; operator?: { id: string; first_name: string; last_name: string }; reviewer?: { first_name: string; last_name: string } | null };

export type Settlement = { id: string; code: string; status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED'; period_start: string | null; period_end: string; sales_count: number; gross_points: string; gross_amount: string; adjustments_amount: string; adjustments_reason?: string | null; adjusted_at?: string | null; adjuster?: { first_name: string; last_name: string } | null; commission_rate: string; commission_amount: string; net_payable: string; requested_at: string; reviewed_at?: string | null; review_reason?: string | null; paid_at?: string | null; recipient_name_snapshot?: string | null; recipient_ci_snapshot?: string | null; notes?: string | null; events: { id: string; name: string; end_at: string; status: string }; businesses: { id: string; name: string }; requester: { first_name: string; last_name: string }; reviewer?: { first_name: string; last_name: string } | null; payer?: { first_name: string; last_name: string } | null };
export type SettlementView = { eventFinished: boolean; eventEndsAt?: string; allTime: { points: string; count: number }; preview: { periodStart: string | null; salesCount: number; grossPoints: string; grossAmount: string; commissionRate: string; commission: string; netPayable: string; pointsPerBob: number }; open: Settlement | null; history: Settlement[] };
export type PayableSettlement = Settlement & { representatives: { id: string; name: string; documentNumber: string | null; photoUrl: string | null; ready: boolean }[] };

export type StockStatus = 'SIN_CONTROL' | 'DISPONIBLE' | 'STOCK_BAJO' | 'AGOTADO';
export type InventoryItem = { storeId: string; storeName: string; storeActive: boolean; productId: string; productName: string; productActive: boolean; available: boolean; price: string; inventoryId: string | null; stock: number | null; threshold: number; tracked: boolean; status: StockStatus; updatedAt: string | null };
export type StockMovement = { id: string; type: string; quantity_delta: number; quantity_after: number; reason: string | null; sale_id: string | null; created_at: string; users: { first_name: string; last_name: string } };
export type BusinessOverview = { sales: { points: string; count: number }; today: { points: string; count: number }; stores: number; products: number; helpers: number; alerts: { product: string; store: string; stock: number; status: StockStatus }[]; settlement: { code: string; status: string; net_payable: string } | null };

export type InvitationRow = { id: string; kind: string; email: string; status: string; state: string; first_name: string | null; last_name: string | null; role: string | null; roleKey?: string; expires_at: string; created_at: string; accepted_at: string | null; events?: { id: string; name: string } | null; businesses?: { id: string; name: string } | null; stores?: { id: string; name: string } | null };
export type InvitationPreview = { kind: 'TICKET' | 'STAFF' | 'HELPER'; state: 'PENDIENTE' | 'ACEPTADA' | 'EXPIRADA' | 'REVOCADA'; email: string; firstName: string; lastName: string; roleKey: string; event: (Brand & { start_at: string }) | null; business: { id: string; name: string } | null; store: { id: string; name: string } | null; ticketType: string | null; orderApproved: boolean; invitedBy: string | null; expiresAt: string; accountExists: boolean; photoRequired: boolean };
export type InviteResult = { invitation: InvitationRow; emailSent: boolean; mail: MailStatus };
export type MailStatus = { provider: string; external: boolean; from: string };

export type EventDay = { id: string; date: string; name: string | null; startAt: string; endAt: string; status: string; capacity: number; confirmed: number; reserved: number; available: number };
export type Overview = {
  generatedAt: string; pointsPerBob: number;
  events: { active: number; upcoming: number; finished: number; total: number };
  tickets: { approved: number; revenue: string; pendingPayments: number };
  wallet: { recharges: string; rechargeCount: number; refunds: string; refundCount: number; outstandingPoints: string; expiredPoints: string };
  sales: { points: string; count: number }; inside: number; support: { open: number };
  stock: { low: number; out: number; alerts: { event: { id: string; name: string }; business: string; store: string; product: string; stock: number; status: StockStatus }[] };
  settlements: { pending: number; approved: number; approvedAmount: string; paidAmount: string };
  cash: { open: number; toReview: number };
  series: { day: string; tickets: string; recharges: string; sales: string }[];
  upcoming: (Brand & { max_capacity: number; capacity: { total: number; confirmed: number; reserved: number; days: number }; _count: { event_days: number } })[];
  recent: { id: string; action_type: string; result: string; created_at: string; events: { id: string; name: string } | null; users: { first_name: string; last_name: string } }[];
};
export type EventReport = {
  generatedAt: string; event: Brand & { location?: string; venue_name?: string; max_capacity: number; points_expiration_processed_at?: string | null };
  capacity: { total: number; confirmed: number; reserved: number; available: number; days: EventDay[] };
  ticketTypes: { id: string; name: string; price: string; quota: number | null; sold: number; revenue: string; days: number }[];
  orders: { status: string; count: number; amount: string }[];
  access: { dayId: string; label: string; entries: number; exits: number; denied: number; inside: number }[];
  wallet: { recharges: string; rechargeCount: number; purchases: string; purchaseCount: number; refunds: string; refundCount: number; adjustments: string; expired: string; outstanding: string; wallets: number; walletsWithBalance: number; walletsExpired: number; operators: { name: string; type: string; total: string; count: number }[] };
  sales: { total: string; byBusiness: { business_id: string; name: string; total: string; count: number }[]; topProducts: { product: string; business: string; quantity: number; total: string }[] };
  inventory: { business: string; store: string; product: string; stock: number; threshold: number; status: StockStatus }[];
  cash: (CashSession & { operator: string })[];
  settlements: { id: string; code: string; status: string; sales_count: number; gross_points: string; net_payable: string; requested_at: string; paid_at: string | null; businesses: { name: string } }[];
};

export const errorText = (error: unknown, fallback = 'No se pudo completar la operación.') => error instanceof ApiError ? error.message : fallback;

/** Descarga autenticada de archivos (PDF): el navegador recibe un blob, nunca un enlace con credenciales. */
export async function downloadFile(path: string, filename: string) {
  const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}${path}`, { credentials: 'include' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(response.status, body.message || 'No se pudo descargar el archivo.');
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* ---------- Billeteras por evento ---------- */
export const useMyWallets = () => useQuery({ queryKey: ['wallet', 'me'], queryFn: () => api<WalletsResponse>('/wallet/me') });
export const useWalletMovements = (eventId?: string) => useQuery({ queryKey: ['wallet', 'me', 'movements', eventId], queryFn: () => api<WalletMovement[]>(`/wallet/me/transactions?eventId=${eventId}`), enabled: !!eventId });

/* ---------- Caja ---------- */
export const useMyCash = (eventId?: string) => useQuery({ queryKey: ['cash', 'current', eventId], queryFn: () => api<{ open: CashSession | null; history: CashSession[] }>(`/cash/events/${eventId}/current`), enabled: !!eventId, refetchInterval: 20_000 });
export function useSetCashFloat(eventId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (amount: string) => api(`/cash/events/${eventId}/float`, { method: 'POST', body: JSON.stringify({ amount }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['cash'] }) }); }
export function useCloseCash(eventId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (data: { declaredAmount: string; notes?: string }) => api<CashSession>(`/cash/events/${eventId}/close`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => q.invalidateQueries({ queryKey: ['cash'] }) }); }
export const useCashSessions = (filters: { eventId?: string; status?: string }) => useQuery({ queryKey: ['cash', 'admin', filters], queryFn: () => api<CashSession[]>(`/management/cash-sessions?${new URLSearchParams(Object.entries(filters).filter(([, v]) => !!v) as [string, string][])}`) });
export function useReviewCash() { const q = useQueryClient(); return useMutation({ mutationFn: (data: { id: string; decision: 'CLOSE' | 'OBSERVE'; notes?: string }) => api(`/management/cash-sessions/${data.id}/review`, { method: 'POST', body: JSON.stringify({ decision: data.decision, notes: data.notes }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['cash'] }) }); }

/* ---------- Liquidaciones ---------- */
export const useSettlementView = (eventId: string, businessId: string) => useQuery({ queryKey: ['settlements', 'business', eventId, businessId], queryFn: () => api<SettlementView>(`/business/events/${eventId}/businesses/${businessId}/settlements`), enabled: !!eventId && !!businessId });
export function useRequestSettlement(eventId: string, businessId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (notes?: string) => api<Settlement>(`/business/events/${eventId}/businesses/${businessId}/settlements`, { method: 'POST', body: JSON.stringify({ notes }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['settlements'] }) }); }
export const useSettlements = (filters: { eventId?: string; status?: string }) => useQuery({ queryKey: ['settlements', 'admin', filters], queryFn: () => api<Settlement[]>(`/management/settlements?${new URLSearchParams(Object.entries(filters).filter(([, v]) => !!v) as [string, string][])}`) });
export function useReviewSettlement() { const q = useQueryClient(); return useMutation({ mutationFn: (data: { id: string; decision: 'APPROVE' | 'REJECT'; reason?: string }) => api<Settlement>(`/management/settlements/${data.id}/review`, { method: 'POST', body: JSON.stringify({ decision: data.decision, reason: data.reason }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['settlements'] }) }); }
export function useAdjustSettlement() { const q = useQueryClient(); return useMutation({ mutationFn: (data: { id: string; amount: string; reason: string }) => api<Settlement>(`/management/settlements/${data.id}/adjust`, { method: 'POST', body: JSON.stringify({ amount: data.amount, reason: data.reason }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['settlements'] }) }); }
export function useStaffWindow(eventId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (data: { assignmentId: string; activeFrom: string | null; activeUntil: string | null; dayIds: string[] }) => api(`/management/events/${eventId}/staff/${data.assignmentId}/window`, { method: 'PATCH', body: JSON.stringify({ activeFrom: data.activeFrom, activeUntil: data.activeUntil, dayIds: data.dayIds }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['management', 'event', eventId] }) }); }
export const usePayableSettlements = (enabled = true) => useQuery({ queryKey: ['settlements', 'payable'], queryFn: () => api<PayableSettlement[]>('/settlements/payable'), enabled });
export function usePaySettlement() { const q = useQueryClient(); return useMutation({ mutationFn: (data: { id: string; recipientUserId: string; identityVerified: boolean; notes?: string }) => api<Settlement>(`/settlements/${data.id}/pay`, { method: 'POST', body: JSON.stringify({ recipientUserId: data.recipientUserId, identityVerified: data.identityVerified, notes: data.notes }) }), onSuccess: () => { q.invalidateQueries({ queryKey: ['settlements'] }); q.invalidateQueries({ queryKey: ['cash'] }); } }); }
export function useSettlementPermission(eventId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (data: { assignmentId: string; allowed: boolean }) => api(`/management/events/${eventId}/staff/${data.assignmentId}/settlement-permission`, { method: 'PATCH', body: JSON.stringify({ allowed: data.allowed }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['management', 'event', eventId] }) }); }

/* ---------- Inventario y negocio ---------- */
export const useInventory = (eventId: string, businessId: string) => useQuery({ queryKey: ['business', eventId, businessId, 'inventory'], queryFn: () => api<{ items: InventoryItem[]; alerts: { low: number; out: number } }>(`/business/events/${eventId}/businesses/${businessId}/inventory`), enabled: !!eventId && !!businessId });
export function useMoveStock(eventId: string, businessId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (data: { storeId: string; productId: string; type: 'RESTOCK' | 'ADJUSTMENT' | 'CORRECTION'; quantity: number; reason?: string; lowStockThreshold?: number }) => api(`/business/events/${eventId}/businesses/${businessId}/stores/${data.storeId}/products/${data.productId}/stock`, { method: 'POST', body: JSON.stringify({ type: data.type, quantity: data.quantity, reason: data.reason, lowStockThreshold: data.lowStockThreshold }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['business', eventId, businessId] }) }); }
export function useInventorySettings(eventId: string, businessId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (data: { storeId: string; productId: string; lowStockThreshold?: number; isActive?: boolean }) => api(`/business/events/${eventId}/businesses/${businessId}/stores/${data.storeId}/products/${data.productId}/stock`, { method: 'PATCH', body: JSON.stringify({ lowStockThreshold: data.lowStockThreshold, isActive: data.isActive }) }), onSuccess: () => q.invalidateQueries({ queryKey: ['business', eventId, businessId] }) }); }
export const useStockMovements = (eventId: string, businessId: string, inventoryId?: string | null) => useQuery({ queryKey: ['business', eventId, businessId, 'movements', inventoryId], queryFn: () => api<StockMovement[]>(`/business/events/${eventId}/businesses/${businessId}/inventory/${inventoryId}/movements`), enabled: !!inventoryId });
export const useBusinessOverview = (eventId: string, businessId: string) => useQuery({ queryKey: ['business', eventId, businessId, 'overview'], queryFn: () => api<BusinessOverview>(`/business/events/${eventId}/businesses/${businessId}/overview`), enabled: !!eventId && !!businessId, refetchInterval: 30_000 });

/* ---------- Invitaciones ---------- */
export const useInvitationPreview = (token: string) => useQuery({ queryKey: ['invitation', token], queryFn: () => api<InvitationPreview>('/invitations/preview', { method: 'POST', body: JSON.stringify({ token }) }), enabled: /^[a-f0-9]{64}$/i.test(token), retry: false });
export function useAcceptInvitation() { const q = useQueryClient(); return useMutation({ mutationFn: (token: string) => api<{ kind: string; message: string }>('/invitations/accept', { method: 'POST', body: JSON.stringify({ token }) }), onSuccess: () => { q.invalidateQueries({ queryKey: ['auth', 'me'] }); q.invalidateQueries({ queryKey: ['my-tickets'] }); } }); }
export const useStaffInvitations = (eventId?: string) => useQuery({ queryKey: ['invitations', 'staff', eventId], queryFn: () => api<InvitationRow[]>(`/management/staff-invitations${eventId ? `?eventId=${eventId}` : ''}`) });
export function useInviteStaff() { const q = useQueryClient(); return useMutation({ mutationFn: (data: { firstName: string; lastName: string; email: string; role: string; eventId: string; businessId?: string }) => api<InviteResult>('/management/staff-invitations', { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => q.invalidateQueries({ queryKey: ['invitations'] }) }); }
export const useHelperInvitations = (eventId: string, businessId: string) => useQuery({ queryKey: ['invitations', 'helpers', eventId, businessId], queryFn: () => api<InvitationRow[]>(`/business/events/${eventId}/businesses/${businessId}/helper-invitations`), enabled: !!eventId && !!businessId });
export function useInviteHelper(eventId: string, businessId: string) { const q = useQueryClient(); return useMutation({ mutationFn: (data: { firstName: string; lastName: string; email: string; storeId: string }) => api<InviteResult>(`/business/events/${eventId}/businesses/${businessId}/helper-invitations`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => q.invalidateQueries({ queryKey: ['invitations'] }) }); }
export function useResendInvitation() { const q = useQueryClient(); return useMutation({ mutationFn: (id: string) => api<{ emailSent: boolean }>(`/invitations/${id}/resend`, { method: 'POST' }), onSuccess: () => q.invalidateQueries({ queryKey: ['invitations'] }) }); }
export function useRevokeInvitation() { const q = useQueryClient(); return useMutation({ mutationFn: (id: string) => api<{ message: string }>(`/invitations/${id}`, { method: 'DELETE' }), onSuccess: () => q.invalidateQueries({ queryKey: ['invitations'] }) }); }

/* ---------- Administración ---------- */
export const useOverview = () => useQuery({ queryKey: ['management', 'overview'], queryFn: () => api<Overview>('/management/overview'), refetchInterval: 60_000 });
export const useEventReport = (eventId: string, enabled = true) => useQuery({ queryKey: ['management', 'report', eventId], queryFn: () => api<EventReport>(`/management/events/${eventId}/report`), enabled: !!eventId && enabled });
export const useMailStatus = () => useQuery({ queryKey: ['management', 'mail'], queryFn: () => api<MailStatus>('/management/mail-status'), staleTime: 300_000 });

/* ---------- Formatos ---------- */
export const bob = (value: string | number) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB', maximumFractionDigits: 2 }).format(Number(value || 0));
export const pts = (value: string | number) => `${new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 }).format(Number(value || 0))} pts`;
export const shortDate = (value: string | Date) => new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: APP_TZ }).format(new Date(value));
export const longDate = (value: string | Date) => new Intl.DateTimeFormat('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: APP_TZ }).format(new Date(value));
export const dateTimeShort = (value: string | Date) => new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: APP_TZ }).format(new Date(value));
export const dateTimeLong = (value: string | Date) => new Intl.DateTimeFormat('es-BO', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: APP_TZ }).format(new Date(value));
export const time = (value: string | Date) => new Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: APP_TZ }).format(new Date(value));
/** Rango «02-nov 07:00 – 00:30 (+1)»: muestra la fecha final solo si cambia de día. */
const ymd = (value: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: APP_TZ }).format(new Date(value));
/** «hasta las 23:30» si es hoy; «hasta el 06-nov, 20:00» si termina otro día. */
export const untilLabel = (until: string | Date) => ymd(until) === ymd(new Date()) ? `hasta las ${time(until)}` : `hasta el ${dateTimeShort(until)}`;
export const timeRange = (from: string | Date, until: string | Date) => {
  const days = Math.round((Date.parse(ymd(until)) - Date.parse(ymd(from))) / 86_400_000);
  return `${dateTimeShort(from)} – ${days === 0 ? time(until) : days === 1 ? `${time(until)} (+1)` : dateTimeShort(until)}`;
};
/** Fecha de jornada (AAAA-MM-DD) sin desplazamiento de zona horaria. */
export const dayLabel = (date: string) => new Intl.DateTimeFormat('es-BO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date.slice(0, 10)}T12:00:00Z`));

export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pendiente', APPROVED: 'Aprobada', PAID: 'Pagada', REJECTED: 'Observada',
  OPEN: 'Abierta', SUBMITTED: 'Declarada', REVIEWED: 'Observada', CLOSED: 'Cerrada',
  PENDIENTE: 'Pendiente', ACEPTADA: 'Aceptada', EXPIRADA: 'Vencida', REVOCADA: 'Revocada',
  PROGRAMADO: 'Programado', ACTIVO: 'En curso', FINALIZADO: 'Finalizado', CANCELADO: 'Cancelado',
  DISPONIBLE: 'Disponible', STOCK_BAJO: 'Stock bajo', AGOTADO: 'Agotado', SIN_CONTROL: 'Sin control',
  ESPERANDO_PAGO: 'Esperando pago', PENDIENTE_APROBACION: 'En revisión', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada', CANCELADA: 'Cancelada',
};
export const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'violet'> = {
  PENDING: 'warning', APPROVED: 'info', PAID: 'success', REJECTED: 'danger', OPEN: 'info', SUBMITTED: 'warning', REVIEWED: 'danger', CLOSED: 'success',
  PENDIENTE: 'warning', ACEPTADA: 'success', EXPIRADA: 'neutral', REVOCADA: 'danger', PROGRAMADO: 'info', ACTIVO: 'success', FINALIZADO: 'neutral', CANCELADO: 'danger',
  DISPONIBLE: 'success', STOCK_BAJO: 'warning', AGOTADO: 'danger', SIN_CONTROL: 'neutral', ESPERANDO_PAGO: 'warning', PENDIENTE_APROBACION: 'info', APROBADA: 'success', RECHAZADA: 'danger', CANCELADA: 'neutral',
};
/** Nombre legible de cada acción de auditoría (panel, auditoría global y del evento). */
export const AUDIT_LABEL: Record<string, string> = {
  EVENTO_CREADO: 'Evento creado', EVENTO_ESTADO: 'Cambio de estado del evento', JORNADA_CREADA: 'Jornada creada', JORNADA_ACTUALIZADA: 'Jornada actualizada',
  VENCIMIENTO_PUNTOS_CAMBIADO: 'Vencimiento de puntos cambiado', PUNTOS_VENCIDOS: 'Puntos vencidos', NEGOCIO_ASOCIADO: 'Negocio asociado al evento',
  PERSONAL_ASIGNADO: 'Personal asignado', PERSONAL_FINALIZADO: 'Asignación finalizada', HORARIO_PERSONAL_ACTUALIZADO: 'Horario de personal actualizado',
  PAGADOR_AUTORIZADO: 'Autorizado a pagar liquidaciones', PAGADOR_REVOCADO: 'Autorización de pago revocada',
  PAGO_APROBADO: 'Pago de entradas aprobado', ORDER_APPROVED: 'Compra aprobada', ORDER_REJECTED: 'Compra rechazada',
  ENTRADA_CONFIRMADA: 'Entrada a la puerta', SALIDA_CONFIRMADA: 'Salida por la puerta', ENTRADA_RECHAZADA: 'Entrada rechazada', SALIDA_RECHAZADA: 'Salida rechazada',
  QR_INVALIDO: 'QR no reconocido', QR_EVENTO_INCORRECTO: 'QR de otro evento', QR_ASIGNADO: 'Manilla asignada', QR_REASIGNADO: 'Manilla repuesta', QR_INVALIDADO: 'Manilla invalidada',
  RECARGA: 'Recarga', RECARGA_REVERTIDA: 'Recarga revertida', VENTA: 'Venta', DEVOLUCION: 'Devolución', DEVOLUCION_REVERTIDA: 'Devolución revertida', WALLET_ADJUSTMENT: 'Ajuste de billetera',
  CAJA_CERRADA: 'Caja declarada', CAJA_APROBADA: 'Caja aprobada', CAJA_OBSERVADA: 'Caja observada', CAJA_FONDO_INICIAL: 'Fondo inicial de caja',
  LIQUIDACION_SOLICITADA: 'Liquidación solicitada', LIQUIDACION_AJUSTADA: 'Liquidación ajustada', LIQUIDACION_APROBADA: 'Liquidación aprobada', LIQUIDACION_RECHAZADA: 'Liquidación observada', LIQUIDACION_PAGADA: 'Liquidación pagada',
  STOCK_INITIAL: 'Stock inicial', STOCK_RESTOCK: 'Reposición de stock', STOCK_ADJUSTMENT: 'Ajuste de stock', STOCK_CORRECTION: 'Corrección por conteo físico',
  FOTO_CAMBIO_AUTORIZADO: 'Cambio de foto autorizado', EVENTO_DEMO_CREADO: 'Evento de demostración creado',
};
export const auditLabel = (action: string) => AUDIT_LABEL[action] ?? action.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase());

export const ROLE_LABEL: Record<string, string> = { ADMIN: 'Administración', ORGANIZER: 'Organización', SUPERVISOR: 'Supervisión', SUPERVISOR_ACCESOS: 'Supervisor de accesos', SUPERVISOR_MANILLAS: 'Supervisor de manillas', RECARGADOR: 'Recargador', BUSINESS_USER: 'Representante de negocio', HELPER: 'Ayudante', REFUND_OPERATOR: 'Devoluciones', USER: 'Asistente' };
export const roleLabel = (role?: string | null, scope?: string | null) => role === 'SUPERVISOR' && scope ? `Supervisor de ${scope === 'ACCESOS' ? 'accesos' : scope === 'MANILLAS' ? 'manillas' : 'accesos y manillas'}` : ROLE_LABEL[role || ''] || role || '';
