const { StoreError } = require('../../domain/errors/StoreError');

function handleHttpError(res, error, defaultMessage) {
  if (error instanceof StoreError) {
    return res.status(error.status).json({
      success: false,
      message: error.message
    });
  }

  if (error?.code === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Uno de los identificadores enviados no es valido para la tienda'
    });
  }

  console.error(defaultMessage, error);
  return res.status(500).json({
    success: false,
    message: error.message || defaultMessage
  });
}

function createClientStoreController(useCases) {
  return {
    getCatalog: async (req, res) => {
      try {
        const result = await useCases.getClientStoreCatalog(req.user, req.query);
        res.json({
          success: true,
          articulos: result.articulos,
          categorias: result.categorias,
          carrito: result.carrito,
          filtros: result.filtros,
          resumen: result.resumen
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cargar la tienda del cliente');
      }
    },

    getCart: async (req, res) => {
      try {
        const result = await useCases.getClientCart(req.user);
        res.json({
          success: true,
          carrito: result.carrito
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cargar el carrito del cliente');
      }
    },

    addCartItem: async (req, res) => {
      try {
        const result = await useCases.addClientCartItem(req.user, req.body);
        res.status(201).json({
          success: true,
          message: 'Articulo agregado al carrito',
          carrito: result.carrito
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al agregar el articulo al carrito');
      }
    },

    updateCartItem: async (req, res) => {
      try {
        const result = await useCases.updateClientCartItem(req.user, req.params.itemId, req.body);
        res.json({
          success: true,
          message: 'Cantidad actualizada correctamente',
          carrito: result.carrito
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al actualizar el carrito');
      }
    },

    removeCartItem: async (req, res) => {
      try {
        const result = await useCases.removeClientCartItem(req.user, req.params.itemId);
        res.json({
          success: true,
          message: 'Articulo eliminado del carrito',
          carrito: result.carrito
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al eliminar el articulo del carrito');
      }
    }
  };
}

module.exports = { createClientStoreController };
