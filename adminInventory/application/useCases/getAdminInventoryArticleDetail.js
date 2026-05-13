async function getAdminInventoryArticleDetail(dependencies, sessionUser, identifier, query) {
  await dependencies.inventoryRepository.resolveAdminContext(sessionUser);

  const limit = dependencies.catalog.normalizeLimit(query?.limit, 20, 50);
  const [articulo, categorias] = await Promise.all([
    dependencies.inventoryRepository.findArticleById(identifier),
    dependencies.inventoryRepository.listCategories()
  ]);

  if (!articulo) {
    throw new dependencies.AdminInventoryError('No encontramos el articulo solicitado', 404, 'ARTICLE_NOT_FOUND');
  }

  const movimientos = await dependencies.inventoryRepository.listArticleMovements(articulo.id, limit);

  return {
    articulo: {
      ...articulo,
      movimientos
    },
    categorias
  };
}

module.exports = { getAdminInventoryArticleDetail };
