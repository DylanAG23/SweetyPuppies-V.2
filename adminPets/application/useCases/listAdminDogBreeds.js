async function listAdminDogBreeds(dependencies, sessionUser) {
  await dependencies.petsRepository.resolveAdminContext(sessionUser);

  return {
    razas: dependencies.breedCatalog.listDogBreeds()
  };
}

module.exports = { listAdminDogBreeds };
