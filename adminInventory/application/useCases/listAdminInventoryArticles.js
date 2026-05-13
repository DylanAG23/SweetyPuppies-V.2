async function listAdminInventoryArticles(dependencies, sessionUser, query) {
  await dependencies.inventoryRepository.resolveAdminContext(sessionUser);

  const filters = {
    search: dependencies.catalog.normalizeSearchTerm(query),
    categoryId: dependencies.catalog.normalizeCategoryFilter(query),
    status: dependencies.catalog.normalizeStatusFilter(query)
  };

  const [articulos, categorias] = await Promise.all([
    dependencies.inventoryRepository.listArticles(filters),
    dependencies.inventoryRepository.listCategories()
  ]);

  return {
    articulos,
    categorias,
    filtros: filters,
    resumen: dependencies.catalog.buildInventorySummary(articulos)
  };
}

module.exports = { listAdminInventoryArticles };
