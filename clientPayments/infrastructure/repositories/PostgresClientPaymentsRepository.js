const client = require('../../../baseDatos');
const { PaymentError } = require('../../domain/errors/PaymentError');

function buildPaymentReference(method) {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const random = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `SIM-${method.toUpperCase()}-${stamp}-${random}`;
}

class PostgresClientPaymentsRepository {
  async resolveClientContext(sessionUser) {
    const userId = sessionUser?.sub || sessionUser?.id || sessionUser?.userId;
    const preferredClientId = sessionUser?.clienteId || sessionUser?.cliente_id || null;

    if (!userId) {
      throw new PaymentError('No se encontro una sesion valida para consultar pagos', 401, 'AUTH_REQUIRED');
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
      throw new PaymentError('No se encontro un perfil de cliente activo para esta sesion', 404, 'CLIENT_NOT_FOUND');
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

  async findOrderPaymentDetail(clientIds, orderId = null) {
      const orderResult = await client.query(
      `
        SELECT
          p.id,
          p.cliente_id,
          p.cita_id,
          p.numero_pedido,
          p.estado::text AS estado,
          p.subtotal_cita,
          p.subtotal_articulos,
          p.total,
          p.metodo_pago::text AS metodo_pago,
          p.observaciones,
          p.created_at,
          p.updated_at,
          c.nombre AS cliente_nombre,
          c.apellido AS cliente_apellido,
          u.email AS cliente_email
        FROM pedidos p
        INNER JOIN clientes c ON c.id = p.cliente_id
        INNER JOIN usuarios u ON u.id = c.usuario_id
        WHERE p.cliente_id = ANY($1::uuid[])
          AND (
            ($2::uuid IS NOT NULL AND p.id = $2::uuid)
            OR (
              $2::uuid IS NULL
              AND p.estado::text IN ('pendiente_pago', 'pagado')
            )
          )
        ORDER BY
          CASE WHEN p.estado::text = 'pendiente_pago' THEN 0 ELSE 1 END,
          p.created_at DESC,
          p.id DESC
        LIMIT 1
      `,
      [clientIds, orderId]
    );

    if (!orderResult.rowCount) {
      return null;
    }

    const order = orderResult.rows[0];

    const itemsResult = await client.query(
      `
        SELECT
          pi.id,
          pi.pedido_id,
          pi.articulo_id,
          pi.nombre_articulo,
          pi.precio_unitario,
          pi.cantidad,
          pi.subtotal,
          pi.created_at,
          a.imagen_url,
          a.stock AS stock_actual,
          a.activo AS articulo_activo
        FROM pedido_items pi
        LEFT JOIN articulos a ON a.id = pi.articulo_id
        WHERE pi.pedido_id = $1::uuid
        ORDER BY pi.created_at ASC, pi.id ASC
      `,
      [order.id]
    );

    let cita = null;
    if (order.cita_id) {
      const citaResult = await client.query(
        `
          SELECT
            c.id,
            c.fecha,
            c.hora_inicio,
            c.hora_fin_estimada,
            c.estado::text AS estado,
            c.precio_base,
            c.precio_calculado,
            c.precio_final,
            m.id AS mascota_id,
            m.nombre AS mascota_nombre,
            m.raza AS mascota_raza,
            m.tamano::text AS mascota_tamano,
            m.tipo_pelaje::text AS mascota_tipo_pelaje,
            m.foto_mascota_url AS mascota_foto_url,
            s.id AS servicio_id,
            s.nombre AS servicio_nombre
          FROM citas c
          INNER JOIN mascotas m ON m.id = c.mascota_id
          INNER JOIN servicios s ON s.id = c.servicio_id
          WHERE c.id = $1::uuid
            AND c.cliente_id = ANY($2::uuid[])
          LIMIT 1
        `,
        [order.cita_id, clientIds]
      );

      if (citaResult.rowCount) {
        const citaRow = citaResult.rows[0];
        const additionalResult = await client.query(
          `
            SELECT sa.id, sa.nombre, csa.precio_aplicado
            FROM cita_servicios_adicionales csa
            INNER JOIN servicios_adicionales sa ON sa.id = csa.servicio_adicional_id
            WHERE csa.cita_id = $1::uuid
            ORDER BY sa.nombre ASC
          `,
          [order.cita_id]
        );

        cita = {
          id: citaRow.id,
          fecha: citaRow.fecha,
          horaInicio: citaRow.hora_inicio,
          horaFinEstimada: citaRow.hora_fin_estimada,
          estado: citaRow.estado,
          precioBase: citaRow.precio_base,
          precioCalculado: citaRow.precio_calculado,
          precioFinal: citaRow.precio_final,
          mascota: {
            id: citaRow.mascota_id,
            nombre: citaRow.mascota_nombre,
            raza: citaRow.mascota_raza,
            tamano: citaRow.mascota_tamano,
            tipoPelaje: citaRow.mascota_tipo_pelaje,
            fotoUrl: citaRow.mascota_foto_url
          },
          servicioPrincipal: {
            id: citaRow.servicio_id,
            nombre: citaRow.servicio_nombre
          },
          serviciosAdicionales: additionalResult.rows.map((row) => ({
            id: row.id,
            nombre: row.nombre,
            precio: row.precio_aplicado
          }))
        };
      }
    }

    const lastPaymentResult = await client.query(
      `
        SELECT
          id,
          estado::text AS estado,
          metodo_pago::text AS metodo_pago,
          monto,
          referencia_pago,
          respuesta_simulada,
          fecha_pago,
          created_at
        FROM pagos
        WHERE pedido_id = $1::uuid
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `,
      [order.id]
    );

    return {
      id: order.id,
      clienteId: order.cliente_id,
      cliente: {
        nombre: [order.cliente_nombre, order.cliente_apellido].filter(Boolean).join(' ').trim() || 'Cliente Sweety Puppies',
        email: order.cliente_email || null
      },
      citaId: order.cita_id,
      numeroPedido: order.numero_pedido,
      estado: order.estado,
      subtotalCita: Number(order.subtotal_cita || 0),
      subtotalArticulos: Number(order.subtotal_articulos || 0),
      total: Number(order.total || 0),
      metodoPago: order.metodo_pago,
      observaciones: order.observaciones,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      cita,
      items: itemsResult.rows.map((row) => ({
        id: row.id,
        pedidoId: row.pedido_id,
        articuloId: row.articulo_id,
        nombreArticulo: row.nombre_articulo,
        precioUnitario: Number(row.precio_unitario || 0),
        cantidad: Number(row.cantidad || 0),
        subtotal: Number(row.subtotal || 0),
        imagenUrl: row.imagen_url,
        stockActual: row.stock_actual === null ? null : Number(row.stock_actual),
        articuloActivo: row.articulo_activo === null ? null : Boolean(row.articulo_activo),
        createdAt: row.created_at
      })),
      ultimoPago: lastPaymentResult.rowCount
        ? {
            id: lastPaymentResult.rows[0].id,
            estado: lastPaymentResult.rows[0].estado,
            metodoPago: lastPaymentResult.rows[0].metodo_pago,
            monto: Number(lastPaymentResult.rows[0].monto || 0),
            referenciaPago: lastPaymentResult.rows[0].referencia_pago,
            respuestaSimulada: lastPaymentResult.rows[0].respuesta_simulada,
            fechaPago: lastPaymentResult.rows[0].fecha_pago,
            createdAt: lastPaymentResult.rows[0].created_at
          }
        : null
    };
  }

  async confirmSimulatedPayment(clientContext, payload, evaluation) {
    return this.runInTransaction(async (db) => {
      const orderResult = await db.query(
        `
          SELECT
            p.id,
            p.cliente_id,
            p.numero_pedido,
            p.estado::text AS estado,
            p.total,
            p.metodo_pago::text AS metodo_pago
          FROM pedidos p
          WHERE p.id = $1::uuid
            AND p.cliente_id = ANY($2::uuid[])
          LIMIT 1
          FOR UPDATE
        `,
        [payload.pedido_id, clientContext.clientIds]
      );

      if (!orderResult.rowCount) {
        throw new PaymentError('No encontramos el pedido seleccionado para este pago', 404, 'ORDER_NOT_FOUND');
      }

      const order = orderResult.rows[0];

      if (order.estado === 'pagado') {
        throw new PaymentError('Este pedido ya fue pagado', 409, 'ORDER_ALREADY_PAID');
      }

      if (order.estado !== 'pendiente_pago') {
        throw new PaymentError(
          `El pedido no se puede pagar porque esta en estado ${order.estado}`,
          409,
          'ORDER_NOT_PAYABLE'
        );
      }

      const itemsResult = await db.query(
        `
          SELECT
            pi.id,
            pi.articulo_id,
            pi.nombre_articulo,
            pi.precio_unitario,
            pi.cantidad,
            a.stock,
            a.activo
          FROM pedido_items pi
          INNER JOIN articulos a ON a.id = pi.articulo_id
          WHERE pi.pedido_id = $1::uuid
          ORDER BY pi.created_at ASC, pi.id ASC
          FOR UPDATE OF pi, a
        `,
        [order.id]
      );

      const orderItems = itemsResult.rows.map((row) => ({
        id: row.id,
        articulo_id: row.articulo_id,
        nombre_articulo: row.nombre_articulo,
        precio_unitario: Number(row.precio_unitario || 0),
        cantidad: Number(row.cantidad || 0),
        stock_actual: row.stock === null ? null : Number(row.stock),
        articulo_activo: row.activo === null ? null : Boolean(row.activo)
      }));

      let approved = evaluation.aprobado;
      let rejectionReason = approved ? null : evaluation.mensaje;

      if (approved) {
        for (const item of orderItems) {
          if (!item.articulo_id) {
            continue;
          }

          if (!item.articulo_activo) {
            approved = false;
            rejectionReason = `El articulo "${item.nombre_articulo}" ya no esta activo en inventario.`;
            break;
          }

          if (item.stock_actual === null || item.cantidad > item.stock_actual) {
            approved = false;
            rejectionReason = `No hay stock suficiente para "${item.nombre_articulo}". Solo quedan ${item.stock_actual ?? 0} unidades.`;
            break;
          }
        }
      }

      const paymentState = approved ? 'aprobado' : 'rechazado';
      const paymentReference = buildPaymentReference(payload.metodo_pago);
      const paymentResponse = {
        simulado: true,
        metodo: payload.metodo_pago,
        aprobado: approved,
        razon: approved ? null : rejectionReason,
        detalle: evaluation.detalleSeguro
      };

      const paymentInsert = await db.query(
        `
          INSERT INTO pagos (
            pedido_id,
            estado,
            metodo_pago,
            monto,
            referencia_pago,
            respuesta_simulada,
            fecha_pago
          )
          VALUES ($1::uuid, $2, $3, $4::int, $5, $6::jsonb, $7)
          RETURNING
            id,
            pedido_id,
            estado::text AS estado,
            metodo_pago::text AS metodo_pago,
            monto,
            referencia_pago,
            respuesta_simulada,
            fecha_pago,
            created_at,
            updated_at
        `,
        [
          order.id,
          paymentState,
          payload.metodo_pago,
          Number(order.total || 0),
          paymentReference,
          JSON.stringify(paymentResponse),
          approved ? new Date().toISOString() : null
        ]
      );

      if (approved) {
        await db.query(
          `
            UPDATE pedidos
            SET
              estado = 'pagado',
              metodo_pago = $2,
              updated_at = NOW()
            WHERE id = $1::uuid
          `,
          [order.id, payload.metodo_pago]
        );

        for (const item of orderItems) {
          if (!item.articulo_id) {
            continue;
          }

          const stockBefore = Number(item.stock_actual || 0);
          const stockAfter = stockBefore - item.cantidad;

          await db.query(
            `
              UPDATE articulos
              SET
                stock = $2::int,
                updated_at = NOW()
              WHERE id = $1::uuid
            `,
            [item.articulo_id, stockAfter]
          );

          await db.query(
            `
              INSERT INTO movimientos_inventario (
                articulo_id,
                tipo,
                cantidad,
                stock_anterior,
                stock_nuevo,
                motivo,
                pedido_id
              )
              VALUES ($1::uuid, 'salida', $2::int, $3::int, $4::int, $5, $6::uuid)
            `,
            [
              item.articulo_id,
              item.cantidad,
              stockBefore,
              stockAfter,
              `Salida por pago aprobado del pedido ${order.numero_pedido}`,
              order.id
            ]
          );
        }
      }

      const pedido = await this.findOrderPaymentDetail(clientContext.clientIds, order.id);
      const pago = paymentInsert.rows[0];

      return {
        aprobado: approved,
        message: approved
          ? 'Pago simulado aprobado correctamente'
          : rejectionReason || evaluation.mensaje || 'Pago simulado rechazado',
        pedido,
        pago: {
          id: pago.id,
          pedidoId: pago.pedido_id,
          estado: pago.estado,
          metodoPago: pago.metodo_pago,
          monto: Number(pago.monto || 0),
          referenciaPago: pago.referencia_pago,
          respuestaSimulada: pago.respuesta_simulada,
          fechaPago: pago.fecha_pago,
          createdAt: pago.created_at,
          updatedAt: pago.updated_at
        }
      };
    });
  }
}

module.exports = { PostgresClientPaymentsRepository };
