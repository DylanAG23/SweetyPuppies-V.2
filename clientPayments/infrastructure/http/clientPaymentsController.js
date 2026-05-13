const { PaymentError } = require('../../domain/errors/PaymentError');

function handleHttpError(res, error, defaultMessage) {
  if (error instanceof PaymentError) {
    return res.status(error.status).json({
      success: false,
      message: error.message
    });
  }

  if (error?.code === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Uno de los identificadores enviados no es valido para el pago'
    });
  }

  console.error(defaultMessage, error);
  return res.status(500).json({
    success: false,
    message: error.message || defaultMessage
  });
}

function createClientPaymentsController(useCases) {
  return {
    getWidget: async (req, res) => {
      try {
        const result = await useCases.getClientPaymentWidget(req.user, req.query);
        res.json({
          success: true,
          pedido: result.pedido,
          metodosPago: result.metodosPago
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al cargar el widget de pago simulado');
      }
    },

    confirmPayment: async (req, res) => {
      try {
        const result = await useCases.confirmClientSimulatedPayment(req.user, req.body);
        res.status(result.aprobado ? 200 : 202).json({
          success: true,
          aprobado: result.aprobado,
          message: result.message,
          pedido: result.pedido,
          pago: result.pago
        });
      } catch (error) {
        handleHttpError(res, error, 'Error al confirmar el pago simulado');
      }
    }
  };
}

module.exports = { createClientPaymentsController };
