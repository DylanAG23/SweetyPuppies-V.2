const client = require('../../../baseDatos');
const { StoreError } = require('../../domain/errors/StoreError');
const { LOW_STOCK_THRESHOLD } = require('../../domain/services/storeRules');

class PostgresClientStoreRepository {
  async resolveClientContext(sessionUser) {
    const userId = sessionUser?.sub || sessionUser?.id || sessionUser?.userId;
    const preferredClientId = sessionUser?.clienteId || sessionUser?.cliente_id || null;

    if (!userId) {
      throw new StoreError('No se encontro una sesion valida para consultar la tienda', 401, 'AUTH_REQUIRED');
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
        LIMIT 1
      `,
      [userId, preferredClientId]
    );

    if (!result.rowCount) {
      throw new StoreError('No encontramos un perfil de cliente activo para esta sesion', 404, 'CLIENT_NOT_FOUND');
    }

    return {
      primaryClientId: result.rows[0].id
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

  async listActiveCategories() {
    const result = await client.query(
      `
        SELECT
          ca.id,
          ca.nombre,
          ca.descripcion,
          ca.activo,
          COUNT(a.id)::int AS articulos_activos
        FROM categorias_articulos ca
        LEFT JOIN articulos a
          ON a.categoria_id = ca.id
         AND a.activo = true
        WHERE ca.activo = true
        GROUP BY ca.id, ca.nombre, ca.descripcion, ca.activo
        ORDER BY ca.nombre ASC
      `
    );

    return result.rows;
  }

  async listStoreArticles(filters) {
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
          (a.stock > 0 AND a.stock <= $3::int) AS stock_bajo
        FROM articulos a
        LEFT JOIN categorias_articulos ca ON ca.id = a.categoria_id
        WHERE a.activo = true
          AND (a.categoria_id IS NULL OR COALESCE(ca.activo, true) = true)
          AND (
            $1::text = ''
            OR a.nombre ILIKE '%' || $1 || '%'
            OR COALESCE(a.descripcion, '') ILIKE '%' || $1 || '%'
            OR COALESCE(a.sku, '') ILIKE '%' || $1 || '%'
          )
          AND ($2::uuid IS NULL OR a.categoria_id = $2::uuid)
        ORDER BY
          (a.stock = 0) ASC,
          (a.stock > 0 AND a.stock <= $3::int) DESC,
          a.nombre ASC,
          a.created_at DESC
      `,
      [filters.search, filters.categoryId, LOW_STOCK_THRESHOLD]
    );

    return result.rows;
  }

  async ensureActiveCart(clientId) {
    return this.runInTransaction(async (db) => {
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
    });
  }

  async getActiveCartForClient(clientId) {
    const cart = await this.ensureActiveCart(clientId);
    return this.hydrateCart(cart.id);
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

  async addItemToCart(cartId, articleId, quantity) {
    return this.runInTransaction(async (db) => {
      await db.query(`SELECT id FROM carritos WHERE id = $1::uuid LIMIT 1 FOR UPDATE`, [cartId]);

      const articleResult = await db.query(
        `
          SELECT id, nombre, precio, stock, activo
          FROM articulos
          WHERE id = $1::uuid
          LIMIT 1
          FOR UPDATE
        `,
        [articleId]
      );

      if (!articleResult.rowCount) {
        throw new StoreError('No encontramos el articulo seleccionado', 404, 'ARTICLE_NOT_FOUND');
      }

      const article = articleResult.rows[0];
      if (!article.activo) {
        throw new StoreError('Este articulo ya no esta disponible para la tienda', 400, 'ARTICLE_INACTIVE');
      }

      if (Number(article.stock) <= 0) {
        throw new StoreError('Este articulo esta agotado por ahora', 400, 'ARTICLE_OUT_OF_STOCK');
      }

      const existingResult = await db.query(
        `
          SELECT id, cantidad
          FROM carrito_items
          WHERE carrito_id = $1::uuid
            AND articulo_id = $2::uuid
          LIMIT 1
          FOR UPDATE
        `,
        [cartId, articleId]
      );

      const currentQuantity = existingResult.rowCount ? Number(existingResult.rows[0].cantidad) : 0;
      const nextQuantity = currentQuantity + quantity;

      if (nextQuantity > Number(article.stock)) {
        throw new StoreError(
          `Solo hay ${article.stock} unidades disponibles de ${article.nombre}`,
          400,
          'STOCK_LIMIT_EXCEEDED'
        );
      }

      if (existingResult.rowCount) {
        await db.query(
          `
            UPDATE carrito_items
            SET
              cantidad = $2::int,
              precio_unitario = $3::int,
              updated_at = NOW()
            WHERE id = $1::uuid
          `,
          [existingResult.rows[0].id, nextQuantity, article.precio]
        );
      } else {
        await db.query(
          `
            INSERT INTO carrito_items (
              carrito_id,
              articulo_id,
              cantidad,
              precio_unitario
            )
            VALUES ($1::uuid, $2::uuid, $3::int, $4::int)
          `,
          [cartId, articleId, quantity, article.precio]
        );
      }

      await db.query(
        `
          UPDATE carritos
          SET updated_at = NOW()
          WHERE id = $1::uuid
        `,
        [cartId]
      );
    });
  }

  async updateCartItemQuantity(cartId, itemId, quantity) {
    return this.runInTransaction(async (db) => {
      const itemResult = await db.query(
        `
          SELECT id, articulo_id
          FROM carrito_items
          WHERE id = $1::uuid
            AND carrito_id = $2::uuid
          LIMIT 1
          FOR UPDATE
        `,
        [itemId, cartId]
      );

      if (!itemResult.rowCount) {
        throw new StoreError('No encontramos ese articulo dentro de tu carrito', 404, 'CART_ITEM_NOT_FOUND');
      }

      const articleResult = await db.query(
        `
          SELECT id, nombre, precio, stock, activo
          FROM articulos
          WHERE id = $1::uuid
          LIMIT 1
          FOR UPDATE
        `,
        [itemResult.rows[0].articulo_id]
      );

      if (!articleResult.rowCount) {
        throw new StoreError('El articulo asociado ya no existe', 404, 'ARTICLE_NOT_FOUND');
      }

      const article = articleResult.rows[0];
      if (!article.activo) {
        throw new StoreError('Este articulo ya no esta activo en la tienda', 400, 'ARTICLE_INACTIVE');
      }

      if (quantity > Number(article.stock)) {
        throw new StoreError(
          `Solo hay ${article.stock} unidades disponibles de ${article.nombre}`,
          400,
          'STOCK_LIMIT_EXCEEDED'
        );
      }

      await db.query(
        `
          UPDATE carrito_items
          SET
            cantidad = $2::int,
            precio_unitario = $3::int,
            updated_at = NOW()
          WHERE id = $1::uuid
        `,
        [itemId, quantity, article.precio]
      );

      await db.query(
        `
          UPDATE carritos
          SET updated_at = NOW()
          WHERE id = $1::uuid
        `,
        [cartId]
      );
    });
  }

  async removeCartItem(cartId, itemId) {
    return this.runInTransaction(async (db) => {
      const deleteResult = await db.query(
        `
          DELETE FROM carrito_items
          WHERE id = $1::uuid
            AND carrito_id = $2::uuid
          RETURNING id
        `,
        [itemId, cartId]
      );

      if (!deleteResult.rowCount) {
        throw new StoreError('No encontramos ese articulo dentro de tu carrito', 404, 'CART_ITEM_NOT_FOUND');
      }

      await db.query(
        `
          UPDATE carritos
          SET updated_at = NOW()
          WHERE id = $1::uuid
        `,
        [cartId]
      );
    });
  }
}

module.exports = { PostgresClientStoreRepository };
