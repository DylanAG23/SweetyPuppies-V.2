const client = require('../../../baseDatos');
const { AdminInventoryError } = require('../../domain/errors/AdminInventoryError');
const { LOW_STOCK_THRESHOLD } = require('../../domain/services/inventoryCatalog');

class PostgresAdminInventoryRepository {
  async resolveAdminContext(sessionUser) {
    const userId = sessionUser?.sub || sessionUser?.id || sessionUser?.userId;
    const preferredAdminId = sessionUser?.administradorId || sessionUser?.administrador_id || null;

    if (!userId) {
      throw new AdminInventoryError('No se encontro una sesion valida para consultar inventario', 401, 'AUTH_REQUIRED');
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
      throw new AdminInventoryError(
        'No encontramos un perfil administrativo activo para esta sesion',
        404,
        'ADMIN_NOT_FOUND'
      );
    }

    return result.rows[0];
  }

  async listCategories() {
    const result = await client.query(
      `
        SELECT id, nombre, descripcion, activo
        FROM categorias_articulos
        ORDER BY activo DESC, nombre ASC
      `
    );

    return result.rows;
  }

  async categoryExists(categoryId) {
    const result = await client.query(
      `
        SELECT id, nombre, activo
        FROM categorias_articulos
        WHERE id = $1::uuid
        LIMIT 1
      `,
      [categoryId]
    );

    return result.rows[0] || null;
  }

  async ensureSkuAvailable(sku, excludeId = null) {
    if (!sku) {
      return;
    }

    const result = await client.query(
      `
        SELECT id
        FROM articulos
        WHERE lower(sku) = lower($1)
          AND ($2::uuid IS NULL OR id <> $2::uuid)
        LIMIT 1
      `,
      [sku, excludeId]
    );

    if (result.rowCount) {
      throw new AdminInventoryError('Ya existe un articulo con ese SKU', 409, 'SKU_ALREADY_USED');
    }
  }

  async listArticles(filters) {
    const result = await client.query(
      `
        SELECT
          a.id,
          a.categoria_id,
          ca.nombre AS categoria_nombre,
          a.nombre,
          a.descripcion,
          a.precio,
          a.stock,
          a.sku,
          a.imagen_url,
          a.activo,
          a.created_at,
          a.updated_at,
          (a.stock = 0) AS agotado,
          (a.stock > 0 AND a.stock <= $4::int) AS stock_bajo
        FROM articulos a
        LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
        WHERE (
          $1::text = ''
          OR a.nombre ILIKE '%' || $1 || '%'
          OR COALESCE(a.descripcion, '') ILIKE '%' || $1 || '%'
          OR COALESCE(a.sku, '') ILIKE '%' || $1 || '%'
        )
          AND ($2::uuid IS NULL OR a.categoria_id = $2::uuid)
          AND (
            $3::text = 'todos'
            OR ($3::text = 'activos' AND a.activo = true)
            OR ($3::text = 'inactivos' AND a.activo = false)
          )
        ORDER BY
          a.activo DESC,
          (a.stock = 0) DESC,
          (a.stock > 0 AND a.stock <= $4::int) DESC,
          a.nombre ASC,
          a.created_at DESC
      `,
      [filters.search, filters.categoryId, filters.status, LOW_STOCK_THRESHOLD]
    );

    return result.rows;
  }

  async findArticleById(articleId) {
    const result = await client.query(
      `
        SELECT
          a.id,
          a.categoria_id,
          ca.nombre AS categoria_nombre,
          ca.descripcion AS categoria_descripcion,
          a.nombre,
          a.descripcion,
          a.precio,
          a.stock,
          a.sku,
          a.imagen_url,
          a.activo,
          a.created_at,
          a.updated_at,
          (a.stock = 0) AS agotado,
          (a.stock > 0 AND a.stock <= $2::int) AS stock_bajo
        FROM articulos a
        LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
        WHERE a.id::text = $1::text
        LIMIT 1
      `,
      [String(articleId), LOW_STOCK_THRESHOLD]
    );

    return result.rows[0] || null;
  }

  async listArticleMovements(articleId, limit = 20) {
    const result = await client.query(
      `
        SELECT
          m.id,
          m.tipo::text AS tipo,
          m.cantidad,
          m.stock_anterior,
          m.stock_nuevo,
          m.motivo,
          m.pedido_id,
          m.administrador_id,
          m.created_at,
          COALESCE(a.nombre, 'Administrador') AS administrador_nombre,
          COALESCE(a.apellido, '') AS administrador_apellido
        FROM movimientos_inventario m
        LEFT JOIN administradores a ON a.id = m.administrador_id
        WHERE m.articulo_id = $1::uuid
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT $2::int
      `,
      [articleId, limit]
    );

    return result.rows;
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

  async createArticle(payload, adminId) {
    return this.runInTransaction(async (db) => {
      const articleResult = await db.query(
        `
          INSERT INTO articulos (
            categoria_id,
            nombre,
            descripcion,
            precio,
            stock,
            sku,
            imagen_url,
            activo
          )
          VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id
        `,
        [
          payload.categoria_id,
          payload.nombre,
          payload.descripcion,
          payload.precio,
          payload.stock,
          payload.sku,
          payload.imagen_url,
          payload.activo
        ]
      );

      const articleId = articleResult.rows[0].id;

      if (payload.stock > 0) {
        await db.query(
          `
            INSERT INTO movimientos_inventario (
              articulo_id,
              tipo,
              cantidad,
              stock_anterior,
              stock_nuevo,
              motivo,
              administrador_id
            )
            VALUES ($1::uuid, 'entrada', $2, 0, $2, $3, $4::uuid)
          `,
          [articleId, payload.stock, 'Stock inicial del articulo', adminId]
        );
      }

      return articleId;
    });
  }

  async updateArticle(articleId, payload) {
    await client.query(
      `
        UPDATE articulos
        SET
          categoria_id = $2::uuid,
          nombre = $3,
          descripcion = $4,
          precio = $5,
          sku = $6,
          imagen_url = $7,
          activo = $8,
          updated_at = NOW()
        WHERE id = $1::uuid
      `,
      [
        articleId,
        payload.categoria_id,
        payload.nombre,
        payload.descripcion,
        payload.precio,
        payload.sku,
        payload.imagen_url,
        payload.activo
      ]
    );
  }

  async changeArticleStatus(articleId, active) {
    await client.query(
      `
        UPDATE articulos
        SET
          activo = $2,
          updated_at = NOW()
        WHERE id = $1::uuid
      `,
      [articleId, active]
    );
  }

  async applyStockMovement(articleId, adminId, payload) {
    return this.runInTransaction(async (db) => {
      const articleResult = await db.query(
        `
          SELECT id, stock
          FROM articulos
          WHERE id = $1::uuid
          LIMIT 1
          FOR UPDATE
        `,
        [articleId]
      );

      if (!articleResult.rowCount) {
        throw new AdminInventoryError('No encontramos el articulo solicitado', 404, 'ARTICLE_NOT_FOUND');
      }

      const currentStock = Number(articleResult.rows[0].stock) || 0;
      let movementQuantity = 0;
      let nextStock = currentStock;

      if (payload.tipo === 'entrada') {
        movementQuantity = payload.cantidad;
        nextStock = currentStock + payload.cantidad;
      } else if (payload.tipo === 'salida') {
        movementQuantity = payload.cantidad;
        nextStock = currentStock - payload.cantidad;

        if (nextStock < 0) {
          throw new AdminInventoryError(
            'No puedes registrar una salida que deje el stock en negativo',
            400,
            'NEGATIVE_STOCK_NOT_ALLOWED'
          );
        }
      } else {
        movementQuantity = Math.abs(payload.stock_objetivo - currentStock);
        nextStock = payload.stock_objetivo;

        if (movementQuantity === 0) {
          throw new AdminInventoryError(
            'El ajuste no genera cambios porque el stock objetivo es igual al actual',
            400,
            'NO_STOCK_CHANGE'
          );
        }
      }

      await db.query(
        `
          UPDATE articulos
          SET
            stock = $2,
            updated_at = NOW()
          WHERE id = $1::uuid
        `,
        [articleId, nextStock]
      );

      const movementResult = await db.query(
        `
          INSERT INTO movimientos_inventario (
            articulo_id,
            tipo,
            cantidad,
            stock_anterior,
            stock_nuevo,
            motivo,
            administrador_id
          )
          VALUES ($1::uuid, $2::tipo_movimiento_inventario_enum, $3, $4, $5, $6, $7::uuid)
          RETURNING id
        `,
        [articleId, payload.tipo, movementQuantity, currentStock, nextStock, payload.motivo, adminId]
      );

      return {
        movementId: movementResult.rows[0].id,
        stockAnterior: currentStock,
        stockNuevo: nextStock
      };
    });
  }
}

module.exports = { PostgresAdminInventoryRepository };
