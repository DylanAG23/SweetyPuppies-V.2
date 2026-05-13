const client = require('../../../baseDatos');
const { OrderError } = require('../../domain/errors/OrderError');
const { appointmentSubtotal } = require('../../domain/services/orderRules');

const CURRENT_APPOINTMENT_STATES = ['pendiente', 'confirmada', 'en_atencion'];
const OPEN_ORDER_STATES = ['pendiente_pago', 'pagado', 'entregado'];
const LOW_STOCK_THRESHOLD = 3;

function buildOrderNumber() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SP-${stamp}-${random}`;
}

class PostgresClientOrdersRepository {
  async resolveClientContext(sessionUser) {
    const userId = sessionUser?.sub || sessionUser?.id || sessionUser?.userId;
    const preferredClientId = sessionUser?.clienteId || sessionUser?.cliente_id || null;

    if (!userId) {
      throw new OrderError('No se encontro una sesion valida para preparar el pedido', 401, 'AUTH_REQUIRED');
    }

    const result = await client.query(
      `
        SELECT id
        FROM clientes
        WHERE usuario_id = $1::uuid
          AND activo = true
        ORDER BY
          CASE
            WHEN $2::uuid IS NOT NULL AND id = $2::uuid THEN 0
            ELSE 1
          END,
          created_at ASC,
          id ASC
      `,
      [userId, preferredClientId]
    );

    if (!result.rowCount) {
      throw new OrderError('No se encontro un perfil de cliente activo para esta sesion', 404, 'CLIENT_NOT_FOUND');
    }

    return {
      primaryClientId: result.rows[0].id,
      clientIds: result.rows.map((row) => row.id)
    };
  }

  async runInTransaction(work) {
    await client.query('BEGIN');
    try {
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
  }

  async ensureActiveCartRecord(db, clientId) {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [String(clientId)]);

    const existing = await db.query(
      `
        SELECT id, cliente_id, estado::text AS estado, created_at, updated_at
        FROM carritos
        WHERE cliente_id = $1::uuid
          AND estado = 'activo'
        ORDER BY updated_at DESC, created_at DESC, id DESC
        LIMIT 1
      `,
      [clientId]
    );

    if (existing.rowCount) {
      return existing.rows[0];
    }

    const created = await db.query(
      `
        INSERT INTO carritos (cliente_id, estado)
        VALUES ($1::uuid, 'activo')
        RETURNING id, cliente_id, estado::text AS estado, created_at, updated_at
      `,
      [clientId]
    );

    return created.rows[0];
  }

  async ensureActiveCart(clientId) {
    return this.runInTransaction((db) => this.ensureActiveCartRecord(db, clientId));
  }

  async hydrateCart(cartId) {
    const cartResult = await client.query(
      `
        SELECT id, cliente_id, estado::text AS estado, created_at, updated_at
        FROM carritos
        WHERE id = $1::uuid
        LIMIT 1
      `,
      [cartId]
    );

    if (!cartResult.rowCount) {
      return {
        id: cartId,
        cliente_id: null,
        estado: 'activo',
        items: [],
        totalItems: 0,
        total: 0
      };
    }

    const itemsResult = await client.query(
      `
        SELECT
          ci.id,
          ci.carrito_id,
          ci.articulo_id,
          ci.cantidad,
          ci.precio_unitario,
          ci.subtotal,
          ci.created_at,
          ci.updated_at,
          a.nombre,
          a.descripcion,
          a.imagen_url,
          a.stock AS stock_actual,
          a.activo AS articulo_activo,
          ca.nombre AS categoria_nombre,
          (a.stock = 0) AS agotado,
          (a.stock > 0 AND a.stock <= $2::int) AS stock_bajo,
          (a.stock > 0 AND ci.cantidad > a.stock) AS supera_stock
        FROM carrito_items ci
        INNER JOIN articulos a ON a.id = ci.articulo_id
        LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
        WHERE ci.carrito_id = $1::uuid
        ORDER BY ci.created_at ASC, ci.id ASC
      `,
      [cartId, LOW_STOCK_THRESHOLD]
    );

    const items = itemsResult.rows.map((row) => ({
      ...row,
      disponible: Boolean(row.articulo_activo) && Number(row.stock_actual) > 0 && !row.supera_stock
    }));

    return {
      ...cartResult.rows[0],
      items,
      totalItems: items.reduce((acc, item) => acc + Number(item.cantidad || 0), 0),
      total: items.reduce((acc, item) => acc + Number(item.subtotal || 0), 0)
    };
  }

  async getActiveCartForClient(clientId) {
    const cart = await this.ensureActiveCart(clientId);
    return this.hydrateCart(cart.id);
  }

  async listCurrentAppointments(clientIds) {
    const result = await client.query(
      `
        SELECT
          c.id,
          c.mascota_id,
          c.fecha,
          c.hora_inicio,
          c.hora_fin_estimada,
          c.estado::text AS estado,
          c.precio_base,
          c.precio_calculado,
          c.precio_final,
          m.nombre AS mascota_nombre,
          m.raza AS mascota_raza,
          m.tamano::text AS mascota_tamano,
          m.tipo_pelaje::text AS mascota_tipo_pelaje,
          m.foto_mascota_url AS mascota_foto_url,
          s.nombre AS servicio_nombre
        FROM citas c
        INNER JOIN mascotas m ON m.id = c.mascota_id
        INNER JOIN servicios s ON s.id = c.servicio_id
        WHERE c.cliente_id = ANY($1::uuid[])
          AND c.activo = true
          AND c.estado::text = ANY($2::text[])
          AND NOT EXISTS (
            SELECT 1
            FROM pedidos p
            WHERE p.cliente_id = c.cliente_id
              AND p.cita_id = c.id
              AND p.estado::text = ANY($3::text[])
          )
        ORDER BY c.fecha ASC, c.hora_inicio ASC, c.created_at DESC
      `,
      [clientIds, CURRENT_APPOINTMENT_STATES, OPEN_ORDER_STATES]
    );

    return result.rows.map((row) => ({
      id: row.id,
      mascotaId: row.mascota_id,
      mascotaNombre: row.mascota_nombre,
      mascotaRaza: row.mascota_raza,
      mascotaTamano: row.mascota_tamano,
      mascotaTipoPelaje: row.mascota_tipo_pelaje,
      mascotaFotoUrl: row.mascota_foto_url,
      servicioNombre: row.servicio_nombre,
      fecha: row.fecha,
      horaInicio: row.hora_inicio,
      horaFinEstimada: row.hora_fin_estimada,
      estado: row.estado,
      precioBase: row.precio_base,
      precioCalculado: row.precio_calculado,
      precioFinal: row.precio_final,
      precioMostrado: row.precio_final || row.precio_calculado || row.precio_base || 0
    }));
  }

  async findCurrentAppointmentDetail(appointmentId, clientIds) {
    const appointmentResult = await client.query(
      `
        SELECT
          c.id,
          c.servicio_id,
          c.fecha,
          c.hora_inicio,
          c.hora_fin_estimada,
          c.estado::text AS estado,
          c.estado_pelaje_reportado::text AS estado_pelaje_reportado,
          c.comportamiento_reportado::text AS comportamiento_reportado,
          c.foto_estado_actual_url,
          c.observaciones_cliente,
          c.precio_base,
          c.precio_calculado,
          c.precio_final,
          m.id AS mascota_id,
          m.nombre AS mascota_nombre,
          m.raza AS mascota_raza,
          m.tamano::text AS mascota_tamano,
          m.tipo_pelaje::text AS mascota_tipo_pelaje,
          m.foto_mascota_url AS mascota_foto_url,
          s.nombre AS servicio_nombre
        FROM citas c
        INNER JOIN mascotas m ON m.id = c.mascota_id
        INNER JOIN servicios s ON s.id = c.servicio_id
        WHERE c.id = $1::uuid
          AND c.cliente_id = ANY($2::uuid[])
          AND c.activo = true
          AND c.estado::text = ANY($3::text[])
          AND NOT EXISTS (
            SELECT 1
            FROM pedidos p
            WHERE p.cliente_id = c.cliente_id
              AND p.cita_id = c.id
              AND p.estado::text = ANY($4::text[])
          )
        LIMIT 1
      `,
      [appointmentId, clientIds, CURRENT_APPOINTMENT_STATES, OPEN_ORDER_STATES]
    );

    if (!appointmentResult.rowCount) {
      return null;
    }

    const appointment = appointmentResult.rows[0];
    const additionalResult = await client.query(
      `
        SELECT sa.id, sa.nombre, csa.precio_aplicado
        FROM cita_servicios_adicionales csa
        INNER JOIN servicios_adicionales sa ON sa.id = csa.servicio_adicional_id
        WHERE csa.cita_id = $1::uuid
        ORDER BY sa.nombre ASC
      `,
      [appointmentId]
    );

    return {
      id: appointment.id,
      fecha: appointment.fecha,
      horaInicio: appointment.hora_inicio,
      horaFinEstimada: appointment.hora_fin_estimada,
      estado: appointment.estado,
      estadoPelajeReportado: appointment.estado_pelaje_reportado,
      comportamientoReportado: appointment.comportamiento_reportado,
      fotoEstadoActualUrl: appointment.foto_estado_actual_url,
      observacionesCliente: appointment.observaciones_cliente,
      precioBase: appointment.precio_base,
      precioCalculado: appointment.precio_calculado,
      precioFinal: appointment.precio_final,
      mascota: {
        id: appointment.mascota_id,
        nombre: appointment.mascota_nombre,
        raza: appointment.mascota_raza,
        tamano: appointment.mascota_tamano,
        tipoPelaje: appointment.mascota_tipo_pelaje,
        fotoUrl: appointment.mascota_foto_url
      },
      servicioPrincipal: {
        id: appointment.servicio_id,
        nombre: appointment.servicio_nombre
      },
      serviciosAdicionales: additionalResult.rows.map((row) => ({
        id: row.id,
        nombre: row.nombre,
        precio: row.precio_aplicado
      }))
    };
  }

  async findOpenOrderByAppointment(clientId, appointmentId, db = client) {
    if (!appointmentId) {
      return null;
    }

    const result = await db.query(
      `
        SELECT id, numero_pedido, estado::text AS estado
        FROM pedidos
        WHERE cliente_id = $1::uuid
          AND cita_id = $2::uuid
          AND estado::text = ANY($3::text[])
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [clientId, appointmentId, OPEN_ORDER_STATES]
    );

    return result.rows[0] || null;
  }

  async createOrderFromSummary(clientContext, payload) {
    return this.runInTransaction(async (db) => {
      const activeCart = await this.ensureActiveCartRecord(db, clientContext.primaryClientId);

      const cartResult = await db.query(
        `
          SELECT id, cliente_id, estado::text AS estado
          FROM carritos
          WHERE id = $1::uuid
          LIMIT 1
          FOR UPDATE
        `,
        [activeCart.id]
      );

      if (!cartResult.rowCount) {
        throw new OrderError('No se pudo bloquear el carrito activo del cliente', 409, 'CART_NOT_FOUND');
      }

      let appointment = null;
      if (payload.cita_id) {
        appointment = await this.findCurrentAppointmentDetail(payload.cita_id, clientContext.clientIds);

        if (!appointment) {
          throw new OrderError('La cita seleccionada ya no esta disponible para este pedido', 404, 'APPOINTMENT_NOT_FOUND');
        }

        const duplicatedOrder = await this.findOpenOrderByAppointment(
          clientContext.primaryClientId,
          payload.cita_id,
          db
        );

        if (duplicatedOrder) {
          throw new OrderError(
            `La cita ya esta asociada al pedido ${duplicatedOrder.numero_pedido}`,
            409,
            'APPOINTMENT_ALREADY_LINKED'
          );
        }
      }

      const cartItemsResult = await db.query(
        `
          SELECT
            ci.id,
            ci.articulo_id,
            ci.cantidad,
            ci.precio_unitario,
            a.nombre,
            a.stock,
            a.activo
          FROM carrito_items ci
          INNER JOIN articulos a ON a.id = ci.articulo_id
          WHERE ci.carrito_id = $1::uuid
          ORDER BY ci.created_at ASC, ci.id ASC
          FOR UPDATE OF ci, a
        `,
        [activeCart.id]
      );

      const cartItems = cartItemsResult.rows.map((row) => ({
        id: row.id,
        articulo_id: row.articulo_id,
        cantidad: Number(row.cantidad),
        precio_unitario: Number(row.precio_unitario),
        nombre_articulo: row.nombre,
        stock_actual: Number(row.stock),
        articulo_activo: Boolean(row.activo)
      }));

      if (!appointment && !cartItems.length) {
        throw new OrderError(
          'Debes tener una cita activa o articulos en el carrito para crear un pedido',
          400,
          'ORDER_EMPTY'
        );
      }

      for (const item of cartItems) {
        if (!item.articulo_activo) {
          throw new OrderError(`El articulo "${item.nombre_articulo}" ya no esta activo en la tienda`, 400, 'ARTICLE_INACTIVE');
        }

        if (item.cantidad > item.stock_actual) {
          throw new OrderError(
            `No hay stock suficiente para "${item.nombre_articulo}". Solo quedan ${item.stock_actual} unidades`,
            409,
            'INSUFFICIENT_STOCK'
          );
        }
      }

      const subtotalCita = appointmentSubtotal(appointment);
      const subtotalArticulos = cartItems.reduce((acc, item) => acc + item.cantidad * item.precio_unitario, 0);
      const total = subtotalCita + subtotalArticulos;

      let orderResult = null;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          orderResult = await db.query(
            `
              INSERT INTO pedidos (
                cliente_id,
                cita_id,
                numero_pedido,
                estado,
                subtotal_cita,
                subtotal_articulos,
                total
              )
              VALUES ($1::uuid, $2::uuid, $3, 'pendiente_pago', $4::int, $5::int, $6::int)
              RETURNING id, cliente_id, cita_id, numero_pedido, estado::text AS estado, subtotal_cita, subtotal_articulos, total, created_at
            `,
            [
              clientContext.primaryClientId,
              appointment?.id || null,
              buildOrderNumber(),
              subtotalCita,
              subtotalArticulos,
              total
            ]
          );
          break;
        } catch (error) {
          if (error?.code === '23505' && attempt < 4) {
            continue;
          }

          throw error;
        }
      }

      if (!orderResult?.rowCount) {
        throw new OrderError('No fue posible generar el numero del pedido', 500, 'ORDER_NUMBER_GENERATION_FAILED');
      }

      const order = orderResult.rows[0];

      for (const item of cartItems) {
        await db.query(
          `
            INSERT INTO pedido_items (
              pedido_id,
              articulo_id,
              nombre_articulo,
              precio_unitario,
              cantidad
            )
            VALUES ($1::uuid, $2::uuid, $3, $4::int, $5::int)
          `,
          [order.id, item.articulo_id, item.nombre_articulo, item.precio_unitario, item.cantidad]
        );
      }

      await db.query(
        `
          UPDATE carritos
          SET
            estado = 'convertido',
            updated_at = NOW()
          WHERE id = $1::uuid
        `,
        [activeCart.id]
      );

      return {
        id: order.id,
        clienteId: order.cliente_id,
        citaId: order.cita_id,
        numeroPedido: order.numero_pedido,
        estado: order.estado,
        subtotalCita: Number(order.subtotal_cita || 0),
        subtotalArticulos: Number(order.subtotal_articulos || 0),
        total: Number(order.total || 0),
        createdAt: order.created_at,
        itemsCount: cartItems.length,
        citaIncluida: Boolean(order.cita_id)
      };
    });
  }
}

module.exports = { PostgresClientOrdersRepository };
