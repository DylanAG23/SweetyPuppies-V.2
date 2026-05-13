const { getClientOrderSummary } = require('./application/useCases/getClientOrderSummary');
const { createClientOrder } = require('./application/useCases/createClientOrder');
const { createClientOrdersController } = require('./infrastructure/http/clientOrdersController');
const { PostgresClientOrdersRepository } = require('./infrastructure/repositories/PostgresClientOrdersRepository');
const { OrderError } = require('./domain/errors/OrderError');
const rules = require('./domain/services/orderRules');

function createClientOrdersModule() {
  const dependencies = {
    ordersRepository: new PostgresClientOrdersRepository(),
    OrderError,
    rules
  };

  const useCases = {
    getClientOrderSummary: (sessionUser, query) => getClientOrderSummary(dependencies, sessionUser, query),
    createClientOrder: (sessionUser, payload) => createClientOrder(dependencies, sessionUser, payload)
  };

  return {
    useCases,
    controller: createClientOrdersController(useCases)
  };
}

module.exports = { createClientOrdersModule };
