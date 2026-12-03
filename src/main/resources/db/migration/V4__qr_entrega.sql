-- V4: reemplaza el PIN numérico de entrega por un token opaco apto para QR.
ALTER TABLE ttpedido DROP CONSTRAINT IF EXISTS ttpedido_codigo_entrega_check;
ALTER TABLE ttpedido ALTER COLUMN codigo_entrega TYPE varchar(64);
UPDATE ttpedido
   SET codigo_entrega = md5(random()::text || clock_timestamp()::text || pkcodpedido::text);
