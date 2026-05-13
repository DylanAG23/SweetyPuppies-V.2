const { getClientStoreCatalog } = require('./application/useCases/getClientStoreCatalog');
const { getClientCart } = require('./application/useCases/getClientCart');
const { addClientCartItem } = require('./application/useCases/addClientCartItem');
const { updateClientCartItem } = require('./application/useCases/updateClientCartItem');
const { removeClientCartItem } = require('./application/useCases/removeClientCartItem');
const { createClientStoreController } = require('./infrastructure/http/clientStoreController');
const { PostgresClientStoreRepository } = require('./infrastructure/repositories/PostgresClientStoreRepository');
const { StoreError } = require('./domain/errors/StoreError');
const rules = require('./domain/services/storeRules');

function createClientStoreModule() {
  const dependencies = {
    storeRepository: new PostgresClientStoreRepository(),
    StoreError,
    rules
  };

  const useCases = {
    getClientStoreCatalog: (sessionUser, query) => getClientStoreCatalog(dependencies, sessionUser, query),
    getClientCart: (sessionUser) => getClientCart(dependencies, sessionUser),
    addClientCartItem: (sessionUser, payload) => addClientCartItem(dependencies, sessionUser, payload),
    updateClientCartItem: (sessionUser, itemId, payload) => updateClientCartItem(dependencies, sessionUser, itemId, payload),
    removeClientCartItem: (sessionUser, itemId) => removeClientCartItem(dependencies, sessionUser, itemId)
  };

  return {
    useCases,
    controller: createClientStoreController(useCases)
  };
}

module.exports = { createClientStoreModule };
