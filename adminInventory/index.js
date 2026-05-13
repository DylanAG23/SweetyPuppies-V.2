const { listAdminInventoryArticles } = require('./application/useCases/listAdminInventoryArticles');
const { getAdminInventoryArticleDetail } = require('./application/useCases/getAdminInventoryArticleDetail');
const { createAdminInventoryArticle } = require('./application/useCases/createAdminInventoryArticle');
const { updateAdminInventoryArticle } = require('./application/useCases/updateAdminInventoryArticle');
const { changeAdminInventoryArticleStatus } = require('./application/useCases/changeAdminInventoryArticleStatus');
const { updateAdminInventoryStock } = require('./application/useCases/updateAdminInventoryStock');
const { createAdminInventoryController } = require('./infrastructure/http/adminInventoryController');
const { PostgresAdminInventoryRepository } = require('./infrastructure/repositories/PostgresAdminInventoryRepository');
const { SupabaseInventoryAssetStorageService } = require('./infrastructure/services/SupabaseInventoryAssetStorageService');
const catalog = require('./domain/services/inventoryCatalog');
const { AdminInventoryError } = require('./domain/errors/AdminInventoryError');

function createAdminInventoryModule() {
  const dependencies = {
    inventoryRepository: new PostgresAdminInventoryRepository(),
    assetStorageService: new SupabaseInventoryAssetStorageService(),
    catalog,
    AdminInventoryError
  };

  const useCases = {
    listAdminInventoryArticles: (sessionUser, query) => listAdminInventoryArticles(dependencies, sessionUser, query),
    getAdminInventoryArticleDetail: (sessionUser, identifier, query) =>
      getAdminInventoryArticleDetail(dependencies, sessionUser, identifier, query),
    createAdminInventoryArticle: (sessionUser, payload, files) =>
      createAdminInventoryArticle(dependencies, sessionUser, payload, files),
    updateAdminInventoryArticle: (sessionUser, identifier, payload, files) =>
      updateAdminInventoryArticle(dependencies, sessionUser, identifier, payload, files),
    changeAdminInventoryArticleStatus: (sessionUser, identifier, payload) =>
      changeAdminInventoryArticleStatus(dependencies, sessionUser, identifier, payload),
    updateAdminInventoryStock: (sessionUser, identifier, payload) =>
      updateAdminInventoryStock(dependencies, sessionUser, identifier, payload)
  };

  return {
    useCases,
    controller: createAdminInventoryController(useCases)
  };
}

module.exports = { createAdminInventoryModule };
