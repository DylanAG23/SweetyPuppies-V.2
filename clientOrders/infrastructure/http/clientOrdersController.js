const { OrderError } = require('../../domain/errors/OrderError');

function handleHttpError(res, error, defaultMessage) {
  if (error instanceof OrderError) {
    return res.status(error.status).json({
      success: false,
      message: error.message
    });
  }

  if (error?.code === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Uno de los identificadores enviados no es valido para el pedido'
    });
  }

  console.error(defaultMessage, error);
  return res.status(500).json({
    success: false,
    message: error.message || defaultMessage
  });
}

function createClientOrdersController(useCases) {
  return {
    getSummary: async (req, res) => {
      try {
        const result = await useCases.getClientOrderSummary(req.user, req.query);
        res.json({
          success: true,
          citasDisponibles: result.citasDisponibles,
          citaSeleccionada: result.citaSeleccionada,
          carrito: result.carrito,
          resumen: result.resumen
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cargar el resumen del pedido');
      }
    },

    createOrder: async (req, res) => {
      try {
        const result = await useCases.createClientOrder(req.user, req.body);
        res.status(201).json({
          success: true,
          message: 'Pedido creado correctamente y pendiente de pago',
          pedido: result.pedido
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al crear el pedido');
      }
    }
  };
}

module.exports = { createClientOrdersController };
