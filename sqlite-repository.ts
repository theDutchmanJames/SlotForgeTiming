'use strict';
// Opt-in async adapter for working copies. Callers retain commandId across uncertain retries.
class SqliteRepository {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare client: any;
  constructor(client: any) {
    this.client = client;
  }
  execute(commandId: unknown, type: string, values: any) {
    if (typeof commandId !== 'string' || !commandId) throw Error('Retain a stable commandId before submitting a write.');
    return this.client.command({ ...values, id: commandId, type });
  }
  get(entity: string, id: string, includeMedia = false) {
    return this.client.snapshot(entity, id, includeMedia);
  }
  homeStatistics(options: any) {
    return this.client.homeStatistics(options);
  }
  homeSessions(options: any) {
    return this.client.homeSessions(options);
  }
  raceSeason(options: any) {
    return this.client.raceSeason(options);
  }
  raceCharts(ids: any) {
    return this.client.raceCharts(ids);
  }
  raceInputs(options: any) {
    return this.client.raceInputs(options);
  }
  referencePage(entity: any, options: any) {
    return this.client.referencePage(entity, options);
  }
  referenceDetails(entity: any, ids: any, revision: any) {
    return this.client.referenceDetails(entity, ids, revision);
  }
  historyKnown(ids: any) {
    return this.client.historyKnown(ids);
  }
  historyPage(pool: string, options: any) {
    return this.client.historyPage(pool, options);
  }
  historySession(pool: string, id: string, options: any) {
    return this.client.historySession(pool, id, options);
  }
  carStatistics(id: string) {
    return this.client.carStatistics(id);
  }
  driverProgress(id: any) {
    return this.client.driverProgress(id);
  }
  catalogue(entity: string, options: any) {
    return this.client.catalogue(entity, options);
  }
  cataloguePicture(entity: any, id: any, revision: any) {
    return this.client.cataloguePicture(entity, id, revision);
  }
  add(entity: string, item: any, { commandId }: any) {
    return this.execute(commandId, 'addRecord', { entity, item });
  }
  update(entity: string, recordId: string, patch: any, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'updateRecord', { entity, recordId, patch, expectedRevision });
  }
  remove(entity: string, recordId: string, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'removeRecord', { entity, recordId, expectedRevision });
  }
  mergeDrivers(fromId: string, intoId: string, { commandId, expectedFromRevision, expectedIntoRevision }: any) {
    return this.execute(commandId, 'mergeDrivers', { fromId, intoId, expectedFromRevision, expectedIntoRevision });
  }
  resetService(carId: any, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'resetService', { carId, expectedRevision });
  }
  settings(patch: any, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'setSettings', { patch, expectedRevision });
  }
  addCustomField(entity: string, field: SF.CustomFieldDef, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'addCustomDefinition', { entity, field, expectedRevision });
  }
  removeCustomField(entity: string, fieldId: string, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'removeCustomDefinition', { entity, fieldId, expectedRevision });
  }
  setCustomFieldGroup(entity: string, fieldId: string, group: string, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'setCustomGroup', { entity, fieldId, group, expectedRevision });
  }
  awards(edits: any, { commandId }: any) {
    return this.execute(commandId, 'setChampionshipAwards', { edits });
  }
  saveSession(session: any, laps: any, { commandId, ...resourceOptions }: any) {
    return this.execute(commandId, 'finalizeSession', { session, laps, ...resourceOptions });
  }
  beginResources(profileId: string, context: any) {
    return this.client.resourceBegin(profileId, context);
  }
  resources() {
    return this.client.resourceState();
  }
  checkpoint(snapshot: any, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'resourceCheckpoint', { snapshot, expectedRevision });
  }
  clearResources(runId: string, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'resourceClear', { runId, expectedRevision });
  }
  paddockConnection(connection: any, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'setPaddockConnection', { connection, expectedRevision });
  }
  linkPaddock(profile: any, { commandId, localId, expectedRevision }: any) {
    return this.execute(commandId, 'linkPaddockCar', { profile, ...(localId ? { localId, expectedRevision } : {}) });
  }
  applyPaddockCatalogue(databaseId: string, cache: any, updates: any, { commandId, expectedRevision }: any) {
    return this.execute(commandId, 'applyPaddockCatalogue', { databaseId, cache, updates, expectedRevision });
  }
  cacheConfigurations(updates: any, { commandId }: any) {
    return this.execute(commandId, 'cachePaddockConfigurations', { updates });
  }
}
module.exports = SqliteRepository;
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
