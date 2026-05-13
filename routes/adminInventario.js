const express = require('express');
const multer = require('multer');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { createAdminInventoryModule } = require('../adminInventory');

const router = express.Router();
const { controller } = createAdminInventoryModule();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 6 * 1024 * 1024
  },
  fileFilter: (req, file, callback) => {
    if (!file.mimetype.startsWith('image/')) {
      callback(new Error('Solo se permiten imagenes'), false);
      return;
    }

    callback(null, true);
  }
});

function runInventoryUpload(req, res, next) {
  upload.fields([{ name: 'imagen', maxCount: 1 }])(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message || 'No se pudo procesar la imagen del articulo'
      });
    }

    next();
  });
}

/**
 * @openapi
 * tags:
 *   - name: Admin Inventario
 *     description: Gestion de articulos, stock y movimientos de inventario.
 *
 * /admin/inventario:
 *   get:
 *     summary: Lista articulos del inventario
 *     tags: [Admin Inventario]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *       - in: query
 *         name: categoriaId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: estado
 *         schema:
 *           type: string
 *           enum: [todos, activos, inactivos]
 *     responses:
 *       200:
 *         description: Inventario obtenido correctamente
 *   post:
 *     summary: Crea un nuevo articulo
 *     tags: [Admin Inventario]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: true
 *     responses:
 *       201:
 *         description: Articulo creado correctamente
 *
 * /admin/inventario/{id}:
 *   get:
 *     summary: Obtiene el detalle de un articulo y sus movimientos
 *     tags: [Admin Inventario]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/PathId'
 *     responses:
 *       200:
 *         description: Detalle obtenido correctamente
 *   patch:
 *     summary: Actualiza la informacion base de un articulo
 *     tags: [Admin Inventario]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/PathId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: true
 *     responses:
 *       200:
 *         description: Articulo actualizado correctamente
 *
 * /admin/inventario/{id}/status:
 *   patch:
 *     summary: Activa o desactiva un articulo
 *     tags: [Admin Inventario]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/PathId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               activo:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Estado actualizado correctamente
 *
 * /admin/inventario/{id}/stock:
 *   post:
 *     summary: Registra una entrada, salida o ajuste de inventario
 *     tags: [Admin Inventario]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/PathId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: true
 *     responses:
 *       200:
 *         description: Stock actualizado correctamente
 */

router.use(authenticateToken, authorizeRoles('administrador'));

router.get('/', controller.listArticles);
router.post('/', runInventoryUpload, controller.createArticle);
router.get('/:id', controller.getArticleDetail);
router.patch('/:id', runInventoryUpload, controller.updateArticle);
router.patch('/:id/status', controller.changeArticleStatus);
router.post('/:id/stock', controller.updateStock);

module.exports = router;
