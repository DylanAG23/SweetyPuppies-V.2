-- Seed idempotente para el administrador principal de Sweety Puppies.
-- Credenciales de acceso:
--   email: sweetypuppies01@gmail.com
--   password: sweetyadmin
--
-- Nota:
-- - El sistema almacena la clave con bcrypt(10).
-- - Como la tabla `administradores` exige `username` y `telefono`, se siembran
--   valores operativos iniciales que luego pueden actualizarse desde el panel.

WITH upsert_usuario AS (
  INSERT INTO public.usuarios (email, password_hash, rol, activo)
  VALUES (
    'sweetypuppies01@gmail.com',
    '$2b$10$uvuK932QisLTq4Liu5ghie2a5G5UP90C5TsCNcq0ZgMJlxdc9rWwC',
    'administrador',
    true
  )
  ON CONFLICT (email)
  DO UPDATE SET
    password_hash = EXCLUDED.password_hash,
    rol = EXCLUDED.rol,
    activo = true,
    updated_at = NOW()
  RETURNING id
)
INSERT INTO public.administradores (
  usuario_id,
  username,
  nombre,
  apellido,
  telefono,
  activo
)
SELECT
  id,
  'sara',
  'Sara',
  'Propietaria',
  '3000000000',
  true
FROM upsert_usuario
ON CONFLICT (usuario_id)
DO UPDATE SET
  username = EXCLUDED.username,
  nombre = EXCLUDED.nombre,
  apellido = EXCLUDED.apellido,
  telefono = EXCLUDED.telefono,
  activo = true,
  updated_at = NOW();
