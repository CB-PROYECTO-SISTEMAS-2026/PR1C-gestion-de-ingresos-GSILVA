export function calculateBatchQuantity(confirmedPhysicalTickets: number, reserveQuantity: number, printedQuantity: number) {
  return confirmedPhysicalTickets + reserveQuantity - printedQuantity;
}

export function validateBatchQuantity(quantity: number) {
  if (quantity < 1) throw new Error('No hay QR nuevos que generar.');
  if (quantity > 500) throw new Error('Genera lotes de hasta 500 QR.');
}
