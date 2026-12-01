import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { State } from '../components/ui';

const message = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';
type Batch = { id: string; quantity: number; reserve_quantity: number; size_mm: string; created_at: string };

export function PhysicalBatches({ eventId }: { eventId: string }) {
  const [reserveQuantity, setReserveQuantity] = useState(0);
  const [sizeMm, setSizeMm] = useState(25);
  const [customSize, setCustomSize] = useState(false);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['qr-batches', eventId], queryFn: () => api<Batch[]>(`/management/events/${eventId}/qr-batches`) });

  async function create() {
    setBusy(true);
    try {
      const batch = await api<Batch>(`/management/events/${eventId}/qr-batches`, {
        method: 'POST', body: JSON.stringify({ reserveQuantity, sizeMm }),
      });
      await client.invalidateQueries({ queryKey: ['qr-batches', eventId] });
      toast.success(`Lote de ${batch.quantity} QR físicos generado. Los QR de reserva no consumen aforo.`);
      await download(batch.id);
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }

  async function download(batchId: string) {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/management/events/${eventId}/qr-batches/${batchId}/pdf`, { credentials: 'include' });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `uma-lote-${batchId}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { toast.error('No se pudo descargar el PDF. Puedes reintentarlo desde el listado.'); }
  }

  return <section className="s2-card">
    <h2>Lotes QR físicos</h2>
    <p>Genera un PDF imprimible para las entradas físicas confirmadas y una reserva adicional. La reserva no ocupa aforo del evento.</p>
    <form className="s2-toolbar" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <label className="s2-field"><span>QR adicionales de reserva</span><input type="number" min="0" max="500" value={reserveQuantity} onChange={(event) => setReserveQuantity(Number(event.target.value))} /></label>
      <label className="s2-field"><span>Tamaño del QR</span><select value={customSize ? 'custom' : String(sizeMm)} onChange={(event) => { if (event.target.value === 'custom') { setCustomSize(true); setSizeMm(40); } else { setCustomSize(false); setSizeMm(Number(event.target.value)); } }}><option value="20">20 × 20 mm</option><option value="25">25 × 25 mm</option><option value="30">30 × 30 mm</option><option value="custom">Personalizado</option></select></label>
      {customSize && <label className="s2-field"><span>Medida personalizada (20–50 mm)</span><input type="number" min="20" max="50" value={sizeMm} onChange={(event) => setSizeMm(Number(event.target.value))} /></label>}
      <button className="button" type="submit" disabled={busy}>{busy ? 'Generando…' : 'Generar lote y PDF'}</button>
    </form>
    {query.isLoading ? <State /> : query.isError ? <State type="error">No se pudieron cargar los lotes QR.</State> : !query.data?.length ? <State type="empty">Aún no hay lotes generados.</State> : <div className="s2-table">{query.data.map((batch) => <div key={batch.id}><span>Lote #{batch.id}<small>{batch.quantity} QR · reserva {batch.reserve_quantity} · {batch.size_mm} mm · {new Date(batch.created_at).toLocaleString('es-BO')}</small></span><button type="button" className="s2-outline" onClick={() => void download(batch.id)}>Descargar PDF</button></div>)}</div>}
  </section>;
}
