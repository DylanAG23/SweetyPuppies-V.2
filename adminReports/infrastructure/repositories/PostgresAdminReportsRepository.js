const client = require('../../../baseDatos');
const { AdminReportError } = require('../../domain/errors/AdminReportError');

class PostgresAdminReportsRepository {
  async resolveAdminContext(sessionUser) {
    const userId = sessionUser?.sub || sessionUser?.id || sessionUser?.userId;
    const preferredAdminId = sessionUser?.administradorId || sessionUser?.administrador_id || null;

    if (!userId) {
      throw new AdminReportError('No se encontro una sesion valida para consultar reportes', 401, 'AUTH_REQUIRED');
    }

    const result = await client.query(
      `
        SELECT id
        FROM administradores
        WHERE usuario_id = $1::uuid
          AND activo = true
        ORDER BY
          CASE
            WHEN $2::uuid IS NOT NULL AND id = $2::uuid THEN 0
            ELSE 1
          END,
          created_at ASC,
          id ASC
        LIMIT 1
      `,
      [userId, preferredAdminId]
    );

    if (!result.rowCount) {
      throw new AdminReportError(
        'No encontramos un perfil administrativo activo para esta sesion',
        404,
        'ADMIN_NOT_FOUND'
      );
    }

    return result.rows[0];
  }

  async getRevenueSummary(filters) {
    const [serviceTotalsResult, servicesResult, articleTotalsResult, topArticlesResult, categorySalesResult] = await Promise.all([
      client.query(
        `
          SELECT
            COUNT(*)::int AS total_citas_realizadas,
            COALESCE(SUM(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::int AS total_ingresado,
            COALESCE(AVG(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::numeric(12,2) AS promedio_por_cita
          FROM historial_citas
          WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
        `,
        [filters.fechaInicio, filters.fechaFin]
      ),
      client.query(
        `
          SELECT
            servicio_principal_nombre,
            COUNT(*)::int AS total_citas,
            COALESCE(SUM(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::int AS total_ingresado
          FROM historial_citas
          WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
          GROUP BY servicio_principal_nombre
          ORDER BY total_citas DESC, total_ingresado DESC, servicio_principal_nombre ASC
        `,
        [filters.fechaInicio, filters.fechaFin]
      ),
      client.query(
        `
          WITH approved_payments AS (
            SELECT
              pedido_id,
              MAX(COALESCE(fecha_pago, created_at)) AS paid_at
            FROM pagos
            WHERE estado = 'aprobado'
            GROUP BY pedido_id
          ),
          paid_orders AS (
            SELECT DISTINCT
              p.id,
              p.subtotal_articulos
            FROM pedidos p
            INNER JOIN approved_payments ap ON ap.pedido_id = p.id
            WHERE p.estado = 'pagado'
              AND ap.paid_at::date BETWEEN $1::date AND $2::date
          )
          SELECT
            COUNT(*)::int AS cantidad_pedidos_pagados,
            COALESCE(SUM(COALESCE(subtotal_articulos, 0)), 0)::int AS total_ingresado_articulos,
            COALESCE((
              SELECT SUM(pi.cantidad)
              FROM pedidos p2
              INNER JOIN approved_payments ap2 ON ap2.pedido_id = p2.id
              INNER JOIN pedido_items pi ON pi.pedido_id = p2.id
              WHERE p2.estado = 'pagado'
                AND ap2.paid_at::date BETWEEN $1::date AND $2::date
            ), 0)::int AS total_unidades_vendidas
          FROM paid_orders
        `,
        [filters.fechaInicio, filters.fechaFin]
      ),
      client.query(
        `
          WITH approved_payments AS (
            SELECT
              pedido_id,
              MAX(COALESCE(fecha_pago, created_at)) AS paid_at
            FROM pagos
            WHERE estado = 'aprobado'
            GROUP BY pedido_id
          )
          SELECT
            pi.articulo_id,
            COALESCE(pi.nombre_articulo, a.nombre, 'Articulo sin nombre') AS nombre_articulo,
            ca.id AS categoria_id,
            COALESCE(ca.nombre, 'Sin categoria') AS categoria_nombre,
            COALESCE(SUM(pi.cantidad), 0)::int AS cantidad_vendida,
            COALESCE(SUM(pi.subtotal), 0)::int AS total_ingresado
          FROM pedidos p
          INNER JOIN approved_payments ap ON ap.pedido_id = p.id
          INNER JOIN pedido_items pi ON pi.pedido_id = p.id
          LEFT JOIN articulos a ON a.id = pi.articulo_id
          LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
          WHERE p.estado = 'pagado'
            AND ap.paid_at::date BETWEEN $1::date AND $2::date
          GROUP BY pi.articulo_id, COALESCE(pi.nombre_articulo, a.nombre, 'Articulo sin nombre'), ca.id, COALESCE(ca.nombre, 'Sin categoria')
          ORDER BY cantidad_vendida DESC, total_ingresado DESC, nombre_articulo ASC
          LIMIT 10
        `,
        [filters.fechaInicio, filters.fechaFin]
      ),
      client.query(
        `
          WITH approved_payments AS (
            SELECT
              pedido_id,
              MAX(COALESCE(fecha_pago, created_at)) AS paid_at
            FROM pagos
            WHERE estado = 'aprobado'
            GROUP BY pedido_id
          )
          SELECT
            ca.id AS categoria_id,
            COALESCE(ca.nombre, 'Sin categoria') AS categoria_nombre,
            COALESCE(SUM(pi.cantidad), 0)::int AS total_cantidad,
            COALESCE(SUM(pi.subtotal), 0)::int AS total_ingresado
          FROM pedidos p
          INNER JOIN approved_payments ap ON ap.pedido_id = p.id
          INNER JOIN pedido_items pi ON pi.pedido_id = p.id
          LEFT JOIN articulos a ON a.id = pi.articulo_id
          LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
          WHERE p.estado = 'pagado'
            AND ap.paid_at::date BETWEEN $1::date AND $2::date
          GROUP BY ca.id, COALESCE(ca.nombre, 'Sin categoria')
          ORDER BY total_ingresado DESC, total_cantidad DESC, categoria_nombre ASC
        `,
        [filters.fechaInicio, filters.fechaFin]
      )
    ]);

    const serviceTotals = serviceTotalsResult.rows[0] || {};
    const articleTotals = articleTotalsResult.rows[0] || {};
    const totalIngresadoServicios = Number(serviceTotals.total_ingresado) || 0;
    const totalIngresadoArticulos = Number(articleTotals.total_ingresado_articulos) || 0;
    const articulosMasVendidos = topArticlesResult.rows.map((row) => ({
      articuloId: row.articulo_id,
      nombre: row.nombre_articulo,
      categoriaId: row.categoria_id,
      categoriaNombre: row.categoria_nombre,
      cantidadVendida: Number(row.cantidad_vendida) || 0,
      totalIngresado: Number(row.total_ingresado) || 0
    }));

    return {
      totalIngresado: totalIngresadoServicios + totalIngresadoArticulos,
      totalIngresadoServicios,
      totalIngresadoArticulos,
      totalCitasRealizadas: Number(serviceTotals.total_citas_realizadas) || 0,
      promedioPorCita: Number(serviceTotals.promedio_por_cita) || 0,
      cantidadPedidosPagados: Number(articleTotals.cantidad_pedidos_pagados) || 0,
      totalUnidadesVendidas: Number(articleTotals.total_unidades_vendidas) || 0,
      serviciosPrincipales: servicesResult.rows.map((row) => ({
        nombre: row.servicio_principal_nombre || 'Sin servicio principal',
        totalCitas: Number(row.total_citas) || 0,
        totalIngresado: Number(row.total_ingresado) || 0
      })),
      articulosMasVendidos,
      ventasPorCategoria: categorySalesResult.rows.map((row) => ({
        categoriaId: row.categoria_id,
        nombre: row.categoria_nombre,
        totalCantidad: Number(row.total_cantidad) || 0,
        totalIngresado: Number(row.total_ingresado) || 0
      }))
    };
  }

  async getAdditionalRevenueSummary(filters) {
    const result = await client.query(
      `
        SELECT
          sa.id,
          sa.nombre,
          COUNT(*)::int AS total_aplicaciones,
          COALESCE(SUM(COALESCE(csa.precio_aplicado, 0)), 0)::int AS total_ingresado
        FROM historial_citas hs
        INNER JOIN cita_servicios_adicionales csa ON csa.cita_id = hs.cita_id
        INNER JOIN servicios_adicionales sa ON sa.id = csa.servicio_adicional_id
        WHERE hs.fecha_servicio::date BETWEEN $1::date AND $2::date
        GROUP BY sa.id, sa.nombre
        ORDER BY total_ingresado DESC, total_aplicaciones DESC, sa.nombre ASC
      `,
      [filters.fechaInicio, filters.fechaFin]
    );

    const adicionales = result.rows.map((row) => ({
      id: row.id,
      nombre: row.nombre,
      totalAplicaciones: Number(row.total_aplicaciones) || 0,
      totalIngresado: Number(row.total_ingresado) || 0
    }));

    return {
      totalIngresado: adicionales.reduce((sum, item) => sum + item.totalIngresado, 0),
      totalAplicaciones: adicionales.reduce((sum, item) => sum + item.totalAplicaciones, 0),
      adicionales
    };
  }

  async getCompletedServicesSummary(filters) {
    const [totalsResult, servicesResult, additionalsCountResult] = await Promise.all([
      client.query(
        `
          SELECT COUNT(*)::int AS total_citas_realizadas
          FROM historial_citas
          WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
        `,
        [filters.fechaInicio, filters.fechaFin]
      ),
      client.query(
        `
          SELECT
            servicio_principal_nombre,
            COUNT(*)::int AS total_citas,
            COALESCE(SUM(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::int AS total_ingresado
          FROM historial_citas
          WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
          GROUP BY servicio_principal_nombre
          ORDER BY total_citas DESC, total_ingresado DESC, servicio_principal_nombre ASC
        `,
        [filters.fechaInicio, filters.fechaFin]
      ),
      client.query(
        `
          SELECT COUNT(*)::int AS total_adicionales_aplicados
          FROM historial_citas hs
          INNER JOIN cita_servicios_adicionales csa ON csa.cita_id = hs.cita_id
          WHERE hs.fecha_servicio::date BETWEEN $1::date AND $2::date
        `,
        [filters.fechaInicio, filters.fechaFin]
      )
    ]);

    const totals = totalsResult.rows[0] || {};
    const additionals = additionalsCountResult.rows[0] || {};

    return {
      totalCitasRealizadas: Number(totals.total_citas_realizadas) || 0,
      totalServiciosPrincipales: servicesResult.rows.reduce((sum, row) => sum + (Number(row.total_citas) || 0), 0),
      totalAdicionalesAplicados: Number(additionals.total_adicionales_aplicados) || 0,
      serviciosPrincipales: servicesResult.rows.map((row) => ({
        nombre: row.servicio_principal_nombre || 'Sin servicio principal',
        totalCitas: Number(row.total_citas) || 0,
        totalIngresado: Number(row.total_ingresado) || 0
      }))
    };
  }

  resolveTrendGranularity(filters) {
    if (filters.periodo === 'day') {
      return 'hour';
    }

    if (filters.periodo === 'range') {
      const start = new Date(filters.fechaInicio);
      const end = new Date(filters.fechaFin);
      const totalDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
      return totalDays > 62 ? 'month' : 'day';
    }

    return 'day';
  }

  normalizeDateKey(value) {
    if (!value) {
      return '';
    }

    if (value instanceof Date) {
      return value.toISOString().slice(0, 10);
    }

    const normalized = String(value);
    if (/^\d{4}-\d{2}-\d{2}/.test(normalized)) {
      return normalized.slice(0, 10);
    }

    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }

    return normalized.slice(0, 10);
  }

  getBucketConfig(granularity, fieldName) {
    if (granularity === 'hour') {
      return {
        select: `EXTRACT(HOUR FROM ${fieldName})::int AS bucket_key`,
        keyAlias: 'bucket_key',
        groupBy: 'bucket_key',
        orderBy: 'bucket_key ASC',
        toKey: (row) => String(Number(row.bucket_key) || 0)
      };
    }

    if (granularity === 'month') {
      return {
        select: `DATE_TRUNC('month', ${fieldName})::date AS bucket_date`,
        keyAlias: 'bucket_date',
        groupBy: 'bucket_date',
        orderBy: 'bucket_date ASC',
        toKey: (row) => this.normalizeDateKey(row.bucket_date)
      };
    }

    return {
      select: `${fieldName}::date AS bucket_date`,
      keyAlias: 'bucket_date',
      groupBy: 'bucket_date',
      orderBy: 'bucket_date ASC',
      toKey: (row) => this.normalizeDateKey(row.bucket_date)
    };
  }

  buildTrendQuery(metric, granularity) {
    const serviceBucket = this.getBucketConfig(granularity, 'fecha_servicio');
    const articleBucket = this.getBucketConfig(granularity, 'ap.paid_at');

    if (metric === 'ingresos_combinados') {
      return `
        WITH approved_payments AS (
          SELECT
            pedido_id,
            MAX(COALESCE(fecha_pago, created_at)) AS paid_at
          FROM pagos
          WHERE estado = 'aprobado'
          GROUP BY pedido_id
        ),
        service_rows AS (
          SELECT
            ${serviceBucket.select},
            COALESCE(SUM(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::int AS value
          FROM historial_citas
          WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
          GROUP BY ${serviceBucket.groupBy}
        ),
        article_rows AS (
          SELECT
            ${articleBucket.select},
            COALESCE(SUM(COALESCE(pi.subtotal, 0)), 0)::int AS value
          FROM pedidos p
          INNER JOIN approved_payments ap ON ap.pedido_id = p.id
          INNER JOIN pedido_items pi ON pi.pedido_id = p.id
          WHERE p.estado = 'pagado'
            AND ap.paid_at::date BETWEEN $1::date AND $2::date
          GROUP BY ${articleBucket.groupBy}
        )
        SELECT
          ${serviceBucket.keyAlias},
          SUM(value)::int AS value
        FROM (
          SELECT * FROM service_rows
          UNION ALL
          SELECT * FROM article_rows
        ) rows
        GROUP BY ${serviceBucket.keyAlias}
        ORDER BY ${serviceBucket.orderBy}
      `;
    }

    if (metric === 'ingresos_peluqueria') {
      return `
        SELECT
          ${serviceBucket.select},
          COALESCE(SUM(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::int AS value
        FROM historial_citas
        WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
        GROUP BY ${serviceBucket.groupBy}
        ORDER BY ${serviceBucket.orderBy}
      `;
    }

    if (metric === 'servicios_adicionales') {
      return `
        SELECT
          ${serviceBucket.select},
          COUNT(*)::int AS value
        FROM historial_citas hs
        INNER JOIN cita_servicios_adicionales csa ON csa.cita_id = hs.cita_id
        WHERE hs.fecha_servicio::date BETWEEN $1::date AND $2::date
        GROUP BY ${serviceBucket.groupBy}
        ORDER BY ${serviceBucket.orderBy}
      `;
    }

    if (metric === 'articulos_vendidos') {
      return `
        WITH approved_payments AS (
          SELECT
            pedido_id,
            MAX(COALESCE(fecha_pago, created_at)) AS paid_at
          FROM pagos
          WHERE estado = 'aprobado'
          GROUP BY pedido_id
        )
        SELECT
          ${articleBucket.select},
          COALESCE(SUM(pi.cantidad), 0)::int AS value
        FROM pedidos p
        INNER JOIN approved_payments ap ON ap.pedido_id = p.id
        INNER JOIN pedido_items pi ON pi.pedido_id = p.id
        WHERE p.estado = 'pagado'
          AND ap.paid_at::date BETWEEN $1::date AND $2::date
        GROUP BY ${articleBucket.groupBy}
        ORDER BY ${articleBucket.orderBy}
      `;
    }

    if (metric === 'ingresos_tienda') {
      return `
        WITH approved_payments AS (
          SELECT
            pedido_id,
            MAX(COALESCE(fecha_pago, created_at)) AS paid_at
          FROM pagos
          WHERE estado = 'aprobado'
          GROUP BY pedido_id
        )
        SELECT
          ${articleBucket.select},
          COALESCE(SUM(COALESCE(pi.subtotal, 0)), 0)::int AS value
        FROM pedidos p
        INNER JOIN approved_payments ap ON ap.pedido_id = p.id
        INNER JOIN pedido_items pi ON pi.pedido_id = p.id
        WHERE p.estado = 'pagado'
          AND ap.paid_at::date BETWEEN $1::date AND $2::date
        GROUP BY ${articleBucket.groupBy}
        ORDER BY ${articleBucket.orderBy}
      `;
    }

    return `
      SELECT
        ${serviceBucket.select},
        COUNT(*)::int AS value
      FROM historial_citas
      WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
      GROUP BY ${serviceBucket.groupBy}
      ORDER BY ${serviceBucket.orderBy}
    `;
  }

  async getTrendSeries(filters, metric) {
    const granularity = this.resolveTrendGranularity(filters);
    const bucketConfig = this.getBucketConfig(granularity, metric === 'articulos_vendidos' || metric === 'ingresos_tienda' ? 'ap.paid_at' : 'fecha_servicio');
    const result = await client.query(this.buildTrendQuery(metric, granularity), [filters.fechaInicio, filters.fechaFin]);

    return result.rows.map((row) => ({
      key: bucketConfig.toKey(row),
      value: Number(row.value) || 0
    }));
  }

  formatTrendTableLabel(granularity, value) {
    if (granularity === 'hour') {
      return `${String(Number(value) || 0).padStart(2, '0')}:00`;
    }

    const normalized = this.normalizeDateKey(value);
    const [year, month, day] = normalized.split('-').map(Number);
    const monthLabels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    if (granularity === 'month') {
      return `${monthLabels[(month || 1) - 1]} ${year}`;
    }

    return `${String(day || 0).padStart(2, '0')} ${monthLabels[(month || 1) - 1]} ${year}`;
  }

  async getTrendTable(filters, metric) {
    const granularity = this.resolveTrendGranularity(filters);

    if (metric === 'ingresos_combinados') {
      const serviceBucket = this.getBucketConfig(granularity, 'fecha_servicio');
      const articleBucket = this.getBucketConfig(granularity, 'ap.paid_at');
      const result = await client.query(
        `
          WITH approved_payments AS (
            SELECT
              pedido_id,
              MAX(COALESCE(fecha_pago, created_at)) AS paid_at
            FROM pagos
            WHERE estado = 'aprobado'
            GROUP BY pedido_id
          ),
          service_rows AS (
            SELECT
              ${serviceBucket.select},
              COALESCE(SUM(COALESCE(precio_final, precio_calculado, precio_base, 0)), 0)::int AS total_servicios
            FROM historial_citas
            WHERE fecha_servicio::date BETWEEN $1::date AND $2::date
            GROUP BY ${serviceBucket.groupBy}
          ),
          article_rows AS (
            SELECT
              ${articleBucket.select},
              COALESCE(SUM(COALESCE(pi.subtotal, 0)), 0)::int AS total_articulos
            FROM pedidos p
            INNER JOIN approved_payments ap ON ap.pedido_id = p.id
            INNER JOIN pedido_items pi ON pi.pedido_id = p.id
            WHERE p.estado = 'pagado'
              AND ap.paid_at::date BETWEEN $1::date AND $2::date
            GROUP BY ${articleBucket.groupBy}
          )
          SELECT
            COALESCE(s.${serviceBucket.keyAlias}, a.${articleBucket.keyAlias}) AS bucket_value,
            COALESCE(s.total_servicios, 0)::int AS total_servicios,
            COALESCE(a.total_articulos, 0)::int AS total_articulos
          FROM service_rows s
          FULL OUTER JOIN article_rows a
            ON s.${serviceBucket.keyAlias} = a.${articleBucket.keyAlias}
          ORDER BY bucket_value ASC
        `,
        [filters.fechaInicio, filters.fechaFin]
      );

      return {
        title: 'Detalle combinado del flujo de caja',
        description: 'Cada fila muestra cuanto ingreso llego por peluqueria y cuanto por tienda en el mismo tramo.',
        emptyMessage: 'No hubo movimientos de ingresos combinados en el periodo consultado.',
        columns: [
          { key: 'tramo', label: granularity === 'hour' ? 'Hora' : 'Tramo' },
          { key: 'servicios', label: 'Servicios', align: 'right', format: 'currency' },
          { key: 'articulos', label: 'Tienda', align: 'right', format: 'currency' },
          { key: 'total', label: 'Total', align: 'right', format: 'currency' }
        ],
        rows: result.rows.map((row) => {
          const servicios = Number(row.total_servicios) || 0;
          const articulos = Number(row.total_articulos) || 0;
          return {
            tramo: this.formatTrendTableLabel(granularity, row.bucket_value),
            servicios,
            articulos,
            total: servicios + articulos
          };
        })
      };
    }

    if (metric === 'servicios_adicionales') {
      const result = await client.query(
        `
          SELECT
            hs.fecha_servicio::date AS fecha,
            hs.cliente_nombre_completo,
            hs.mascota_nombre,
            sa.nombre AS concepto,
            COALESCE(csa.precio_aplicado, 0)::int AS monto
          FROM historial_citas hs
          INNER JOIN cita_servicios_adicionales csa ON csa.cita_id = hs.cita_id
          INNER JOIN servicios_adicionales sa ON sa.id = csa.servicio_adicional_id
          WHERE hs.fecha_servicio::date BETWEEN $1::date AND $2::date
          ORDER BY hs.fecha_servicio DESC, sa.nombre ASC, hs.mascota_nombre ASC
          LIMIT 200
        `,
        [filters.fechaInicio, filters.fechaFin]
      );

      return {
        title: 'Detalle de servicios adicionales cobrados',
        description: 'Cada registro corresponde a un adicional realmente aplicado en una cita finalizada.',
        emptyMessage: 'No hubo servicios adicionales cobrados en el periodo consultado.',
        columns: [
          { key: 'fecha', label: 'Fecha' },
          { key: 'cliente', label: 'Cliente' },
          { key: 'mascota', label: 'Mascota' },
          { key: 'concepto', label: 'Servicio adicional' },
          { key: 'monto', label: 'Ingreso', align: 'right', format: 'currency' }
        ],
        rows: result.rows.map((row) => ({
          fecha: this.normalizeDateKey(row.fecha),
          cliente: row.cliente_nombre_completo,
          mascota: row.mascota_nombre,
          concepto: row.concepto,
          monto: Number(row.monto) || 0
        }))
      };
    }

    if (metric === 'articulos_vendidos' || metric === 'ingresos_tienda') {
      const result = await client.query(
        `
          WITH approved_payments AS (
            SELECT
              pedido_id,
              MAX(COALESCE(fecha_pago, created_at)) AS paid_at
            FROM pagos
            WHERE estado = 'aprobado'
            GROUP BY pedido_id
          )
          SELECT
            ap.paid_at::date AS fecha,
            p.numero_pedido,
            COALESCE(pi.nombre_articulo, a.nombre, 'Articulo sin nombre') AS articulo,
            COALESCE(ca.nombre, 'Sin categoria') AS categoria,
            COALESCE(pi.cantidad, 0)::int AS cantidad,
            COALESCE(pi.precio_unitario, 0)::int AS precio_unitario,
            COALESCE(pi.subtotal, 0)::int AS subtotal
          FROM pedidos p
          INNER JOIN approved_payments ap ON ap.pedido_id = p.id
          INNER JOIN pedido_items pi ON pi.pedido_id = p.id
          LEFT JOIN articulos a ON a.id = pi.articulo_id
          LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
          WHERE p.estado = 'pagado'
            AND ap.paid_at::date BETWEEN $1::date AND $2::date
          ORDER BY ap.paid_at DESC, p.numero_pedido DESC, articulo ASC
          LIMIT 200
        `,
        [filters.fechaInicio, filters.fechaFin]
      );

      return {
        title: metric === 'articulos_vendidos' ? 'Detalle de articulos vendidos' : 'Detalle de ingresos de tienda',
        description: 'Cada fila muestra un articulo pagado, su cantidad y el valor realmente cobrado.',
        emptyMessage: 'No hubo ventas de articulos pagadas en el periodo consultado.',
        columns: [
          { key: 'fecha', label: 'Fecha pago' },
          { key: 'pedido', label: 'Pedido' },
          { key: 'articulo', label: 'Articulo' },
          { key: 'categoria', label: 'Categoria' },
          { key: 'cantidad', label: 'Cantidad', align: 'right', format: 'number' },
          { key: 'precioUnitario', label: 'Precio unitario', align: 'right', format: 'currency' },
          { key: 'subtotal', label: 'Subtotal', align: 'right', format: 'currency' }
        ],
        rows: result.rows.map((row) => ({
          fecha: this.normalizeDateKey(row.fecha),
          pedido: row.numero_pedido,
          articulo: row.articulo,
          categoria: row.categoria,
          cantidad: Number(row.cantidad) || 0,
          precioUnitario: Number(row.precio_unitario) || 0,
          subtotal: Number(row.subtotal) || 0
        }))
      };
    }

    const result = await client.query(
      `
        SELECT
          hs.fecha_servicio::date AS fecha,
          hs.cliente_nombre_completo,
          hs.mascota_nombre,
          hs.servicio_principal_nombre,
          COALESCE(hs.precio_base, 0)::int AS precio_base,
          COALESCE(hs.precio_final, hs.precio_calculado, hs.precio_base, 0)::int AS precio_total
        FROM historial_citas hs
        WHERE hs.fecha_servicio::date BETWEEN $1::date AND $2::date
        ORDER BY hs.fecha_servicio DESC, hs.mascota_nombre ASC
        LIMIT 200
      `,
      [filters.fechaInicio, filters.fechaFin]
    );

    return {
      title: metric === 'citas_completadas' ? 'Detalle de citas finalizadas' : 'Detalle de servicios principales',
      description:
        metric === 'citas_completadas'
          ? 'Cada fila corresponde a una cita ya finalizada con su ingreso final.'
          : 'Cada fila muestra el servicio principal de una cita finalizada y su valor base.',
      emptyMessage: 'No hubo citas finalizadas en el periodo consultado.',
      columns: [
        { key: 'fecha', label: 'Fecha' },
        { key: 'cliente', label: 'Cliente' },
        { key: 'mascota', label: 'Mascota' },
        { key: 'concepto', label: metric === 'citas_completadas' ? 'Servicio principal' : 'Servicio principal' },
        { key: 'precioBase', label: 'Base', align: 'right', format: 'currency' },
        { key: 'precioTotal', label: metric === 'servicios_principales' ? 'Total cita' : 'Ingreso final', align: 'right', format: 'currency' }
      ],
      rows: result.rows.map((row) => ({
        fecha: this.normalizeDateKey(row.fecha),
        cliente: row.cliente_nombre_completo,
        mascota: row.mascota_nombre,
        concepto: row.servicio_principal_nombre,
        precioBase: Number(row.precio_base) || 0,
        precioTotal: metric === 'servicios_principales'
          ? Number(row.precio_base) || 0
          : Number(row.precio_total) || 0
      }))
    };
  }
}

module.exports = { PostgresAdminReportsRepository };
