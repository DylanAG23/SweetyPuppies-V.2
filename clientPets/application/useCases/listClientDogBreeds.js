async function listClientDogBreeds(dependencies) {
  return {
    razas: dependencies.breedCatalog.listDogBreeds()
  };
}

module.exports = { listClientDogBreeds };
