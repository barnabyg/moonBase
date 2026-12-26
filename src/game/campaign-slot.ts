import type { Campaign } from "../simulation";

/**
 * The Campaign being played, which a Campaign loaded from a save can take
 * the place of. It passes every call on to whichever Campaign is in it now,
 * so the game loop and the interface can keep holding the slot.
 */
export interface CampaignSlot extends Campaign {
  /** Puts the given Campaign in place of the one in the slot. */
  replace(campaign: Campaign): void;
}

export function createCampaignSlot(first: Campaign): CampaignSlot {
  let current = first;
  return {
    advance: (gameMinutes) => current.advance(gameMinutes),
    advanceToNextEvent: () => current.advanceToNextEvent(),
    checkPlacement: (plan) => current.checkPlacement(plan),
    planConstruction: (plan) => current.planConstruction(plan),
    cancelConstruction: (constructionId) =>
      current.cancelConstruction(constructionId),
    orderDustScreen: (id) => current.orderDustScreen(id),
    prioritiseRepair: (id) => current.prioritiseRepair(id),
    setHalfRations: (enabled) => current.setHalfRations(enabled),
    refillVault: (id) => current.refillVault(id),
    connectVault: (id) => current.connectVault(id),
    testVault: (id, berths) => current.testVault(id, berths),
    dismantleStructure: (structureId) =>
      current.dismantleStructure(structureId),
    moveMissionDirectorIn: (habitatId) =>
      current.moveMissionDirectorIn(habitatId),
    sendLander: (allowPartial) => current.sendLander(allowPartial),
    startCourse: (role, mentor, learner) =>
      current.startCourse(role, mentor, learner),
    pauseCourse: () => current.pauseCourse(),
    reserveCrew: (personId, id) => current.reserveCrew(personId, id),
    upgradePurification: (id) => current.upgradePurification(id),
    previewContract: (id, labId) => current.previewContract(id, labId),
    startProject: (id, labId) => current.startProject(id, labId),
    fitCropKit: (id) => current.fitCropKit(id),
    chooseCrop: (id, mode, timing) => current.chooseCrop(id, mode, timing),
    installStage: (id) => current.installStage(id),
    setCrewJob: (id, target, priority) =>
      current.setCrewJob(id, target, priority),
    acceptCrewRisk: () => current.acceptCrewRisk(),
    resilience: () => current.resilience(),
    suggestCrew: (vaultId, accept) => current.suggestCrew(vaultId, accept),
    previewVisitor: (vaultId) => current.previewVisitor(vaultId),
    hostVisitor: (vaultId) => current.hostVisitor(vaultId),
    bookCrew: (id, vaultId, accept) => current.bookCrew(id, vaultId, accept),
    setCrewReturn: (id, selected) => current.setCrewReturn(id, selected),
    relocateCrew: (id, vaultId) => current.relocateCrew(id, vaultId),
    cancelCrew: (id) => current.cancelCrew(id),
    setLaunchManifest: (manifest, accept) =>
      current.setLaunchManifest(manifest, accept),
    installMassDriverSection: (id) => current.installMassDriverSection(id),
    orderMassDriverShipment: (id) => current.orderMassDriverShipment(id),
    refuelTanker: () => current.refuelTanker(),
    loadExports: (exports) => current.loadExports(exports),
    setPlantRecipe: (structureId, recipeId, quantity) =>
      current.setPlantRecipe(structureId, recipeId, quantity),
    switchPlant: (structureId, setting) =>
      current.switchPlant(structureId, setting),
    recallFieldwork: (id) => current.recallFieldwork(id),
    startFieldwork: (...args) => current.startFieldwork(...args),
    startExpedition: (typeId) => current.startExpedition(typeId),
    queueResearchTask: (researchTaskId) =>
      current.queueResearchTask(researchTaskId),
    removeQueuedResearchTask: (researchTaskId) =>
      current.removeQueuedResearchTask(researchTaskId),
    unlockDesign: (designId) => current.unlockDesign(designId),
    forecasts: () => current.forecasts(),
    snapshot: () => current.snapshot(),
    save: () => current.save(),
    replace(campaign) {
      current = campaign;
    },
  };
}
