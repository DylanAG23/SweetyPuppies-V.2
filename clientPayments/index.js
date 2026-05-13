const { getClientPaymentWidget } = require('./application/useCases/getClientPaymentWidget');
const { confirmClientSimulatedPayment } = require('./application/useCases/confirmClientSimulatedPayment');
const { createClientPaymentsController } = require('./infrastructure/http/clientPaymentsController');
const { PostgresClientPaymentsRepository } = require('./infrastructure/repositories/PostgresClientPaymentsRepository');
const { ClientPaymentsNotificationService } = require('./infrastructure/services/ClientPaymentsNotificationService');
const { PaymentError } = require('./domain/errors/PaymentError');
const rules = require('./domain/services/paymentRules');

function createClientPaymentsModule() {
  const dependencies = {
    paymentsRepository: new PostgresClientPaymentsRepository(),
    notificationService: new ClientPaymentsNotificationService(),
    PaymentError,
    rules
  };

  const useCases = {
    getClientPaymentWidget: (sessionUser, query) => getClientPaymentWidget(dependencies, sessionUser, query),
    confirmClientSimulatedPayment: (sessionUser, payload) =>
      confirmClientSimulatedPayment(dependencies, sessionUser, payload)
  };

  return {
    useCases,
    controller: createClientPaymentsController(useCases)
  };
}

module.exports = { createClientPaymentsModule };
