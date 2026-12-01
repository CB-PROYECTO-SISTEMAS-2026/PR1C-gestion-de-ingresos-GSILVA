import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { State } from '../components/ui';

const message = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';
type Batch = { id: string; quantity: number; reserve_quantity: number; created_at: string };

export function PhysicalBatches({ eventId }: { eventId: string }) {
  const [reserveQuantity, setReserveQuantity] = useState(0);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['qr-batches', eventId], queryFn: () => api<Batch[]>(`/management/events/${eventId}/qr-batches`) });

  async function create() {
    setBusy(true);
    try {
      const batch = await api<Batch>(`/management/events/${eventId}/qr-batches`, {
        method: 'POST', body: JSON.stringify({ reserveQuantity }),
      });
      await client.invalidateQueries({ queryKey: ['qr-batches', eventId] });
      toast.success(`Lote de ${batch.quantity} QR físicos generado. Los QR de reserva no consumen aforo.`);
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }

  return <section className="s2-card">
    <h2>Lotes QR físicos</h2>
    <p>Genera credenciales para las entradas físicas confirmadas y una reserva adicional. La reserva no ocupa aforo del evento.</p>
    <form className="s2-toolbar" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <label className="s2-field"><span>QR adicionales de reserva</span><input type="number" min="0" max="500" value={reserveQuantity} onChange={(event) => setReserveQuantity(Number(event.target.value))} /></label>
      <button className="button" type="submit" disabled={busy}>{busy ? 'Generando…' : 'Generar lote'}</button>
    </form>
    {query.isLoading ? <State /> : query.isError ? <State type="error">No se pudieron cargar los lotes QR.</State> : !query.data?.length ? <State type="empty">Aún no hay lotes generados.</State> : <div className="s2-facts">{query.data.map((batch) => <span key={batch.id}>Lote #{batch.id} · {batch.quantity} QR · reserva {batch.reserve_quantity} · {new Date(batch.created_at).toLocaleString('es-BO')}</span>)}</div>}
  </section>;
}
