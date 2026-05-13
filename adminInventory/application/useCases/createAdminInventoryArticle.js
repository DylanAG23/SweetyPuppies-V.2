async function uploadOptionalAsset(assetStorageService, file) {
  if (!file) {
    return null;
  }

  const asset = await assetStorageService.uploadArticleImage(file);
  return asset.publicUrl;
}

async function createAdminInventoryArticle(dependencies, sessionUser, payload, files = {}) {
  const admin = await dependencies.inventoryRepository.resolveAdminContext(sessionUser);
  const article = dependencies.catalog.normalizeArticlePayload(payload, { requireStock: true });
  article.imagen_url = (await uploadOptionalAsset(dependencies.assetStorageService, files.imagen)) || article.imagen_url;

  const category = await dependencies.inventoryRepository.categoryExists(article.categoria_id);
  if (!category) {
    throw new dependencies.AdminInventoryError('La categoria seleccionada no existe', 404, 'CATEGORY_NOT_FOUND');
  }

  await dependencies.inventoryRepository.ensureSkuAvailable(article.sku);
  const articleId = await dependencies.inventoryRepository.createArticle(article, admin.id);
  const created = await dependencies.inventoryRepository.findArticleById(articleId);

  return { articulo: created };
}

module.exports = { createAdminInventoryArticle };
