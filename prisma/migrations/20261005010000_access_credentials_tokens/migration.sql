-- El token cifrado permite imprimir el lote en la tarjeta S2-20; el hash sirve para búsquedas seguras.
ALTER TABLE access_credentials ADD COLUMN token_ciphertext TEXT;
