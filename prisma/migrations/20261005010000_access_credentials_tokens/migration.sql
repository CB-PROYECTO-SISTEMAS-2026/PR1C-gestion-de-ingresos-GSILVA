-- El token se cifra para poder reimprimir lotes y mostrar el QR virtual al beneficiario.
-- El hash sigue siendo la única clave usada para buscar una credencial escaneada.
ALTER TABLE access_credentials ADD COLUMN token_ciphertext TEXT;

-- Una entrada no puede tener dos credenciales operativas simultáneas.
CREATE UNIQUE INDEX uq_access_credentials_one_active_ticket
  ON access_credentials(ticket_id)
  WHERE ticket_id IS NOT NULL AND status IN ('ASIGNADO', 'ACTIVO');
