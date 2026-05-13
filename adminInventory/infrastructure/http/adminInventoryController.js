const { AdminInventoryError } = require('../../domain/errors/AdminInventoryError');

function handleHttpError(res, error, defaultMessage) {
  if (error instanceof AdminInventoryError) {
    return res.status(error.status).json({
      success: false,
      message: error.message
    });
  }

  if (error?.code === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Uno de los identificadores enviados no es valido para inventario'
    });
  }

  console.error(defaultMessage, error);
  return res.status(500).json({
    success: false,
    message: error.message || defaultMessage
  });
}

function createAdminInventoryController(useCases) {
  return {
    listArticles: async (req, res) => {
      try {
        const result = await useCases.listAdminInventoryArticles(req.user, req.query);
        res.json({
          success: true,
          articulos: result.articulos,
          categorias: result.categorias,
          filtros: result.filtros,
          resumen: result.resumen
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cargar el inventario');
      }
    },

    getArticleDetail: async (req, res) => {
      try {
        const result = await useCases.getAdminInventoryArticleDetail(req.user, req.params.id, req.query);
        res.json({
          success: true,
          articulo: result.articulo,
          categorias: result.categorias
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cargar el detalle del articulo');
      }
    },

    createArticle: async (req, res) => {
      try {
        const result = await useCases.createAdminInventoryArticle(req.user, req.body, {
          imagen: Array.isArray(req.files?.imagen) ? req.files.imagen[0] : null
        });
        res.status(201).json({
          success: true,
          message: 'Articulo creado correctamente',
          articulo: result.articulo
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al crear el articulo');
      }
    },

    updateArticle: async (req, res) => {
      try {
        const result = await useCases.updateAdminInventoryArticle(req.user, req.params.id, req.body, {
          imagen: Array.isArray(req.files?.imagen) ? req.files.imagen[0] : null
        });
        res.json({
          success: true,
          message: 'Articulo actualizado correctamente',
          articulo: result.articulo
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al actualizar el articulo');
      }
    },

    changeArticleStatus: async (req, res) => {
      try {
        const result = await useCases.changeAdminInventoryArticleStatus(req.user, req.params.id, req.body);
        res.json({
          success: true,
          message: result.articulo.activo ? 'Articulo activado correctamente' : 'Articulo desactivado correctamente',
          articulo: result.articulo
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cambiar el estado del articulo');
      }
    },

    updateStock: async (req, res) => {
      try {
        const result = await useCases.updateAdminInventoryStock(req.user, req.params.id, req.body);
        res.json({
          success: true,
          message: 'Stock actualizado correctamente',
          articulo: result.articulo
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al actualizar el stock');
      }
    }
  };
}

module.exports = { createAdminInventoryController };
