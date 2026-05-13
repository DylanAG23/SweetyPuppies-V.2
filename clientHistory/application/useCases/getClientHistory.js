async function getClientHistory(dependencies, sessionUser) {
  const clientContext = await dependencies.historyRepository.resolveClientContext(sessionUser);
  const [currentAppointments, completedServices, storePurchases] = await Promise.all([
    dependencies.historyRepository.listCurrentAppointments(clientContext.clientIds),
    dependencies.historyRepository.listCompletedServices(clientContext.clientIds),
    dependencies.historyRepository.listStorePurchases(clientContext.clientIds)
  ]);

  return {
    citasActuales: currentAppointments,
    serviciosRealizados: completedServices,
    comprasTienda: storePurchases,
    mascotas: dependencies.presentation.buildPetOptions(currentAppointments, completedServices)
  };
}

module.exports = { getClientHistory };
