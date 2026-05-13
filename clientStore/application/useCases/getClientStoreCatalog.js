async function getClientStoreCatalog(dependencies, sessionUser, query) {
  const clientContext = await dependencies.storeRepository.resolveClientContext(sessionUser);
  const filters = dependencies.rules.normalizeStoreFilters(query);
  const [categorias, articulos, carrito] = await Promise.all([
    dependencies.storeRepository.listActiveCategories(),
    dependencies.storeRepository.listStoreArticles(filters),
    dependencies.storeRepository.getActiveCartForClient(clientContext.primaryClientId)
  ]);

  return {
    categorias,
    articulos,
    carrito,
    filtros: filters,
    resumen: dependencies.rules.buildStoreSummary(articulos, carrito)
  };
}

module.exports = { getClientStoreCatalog };
