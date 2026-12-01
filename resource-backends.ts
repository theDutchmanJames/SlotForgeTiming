'use strict';
const { randomUUID, createHash } = require('node:crypto'),
  Resources = require('./renderer/resources');
const copy = (x: any) => structuredClone(x);
class JsonResources {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare db: any;
  constructor(db: any) {
    this.db = db;
  }
  ledger() {
    return this.db.data.resourceLedger || { v: 1, accounts: {}, runs: {}, history: [], checkpoint: null };
  }
  revision() {
    return createHash('sha256').update(JSON.stringify(this.ledger())).digest('hex');
  }
  async read() {
    return { ledger: copy(this.ledger()), revision: this.revision() };
  }
  async begin(id: string, context: any) {
    const { ledger, revision } = await this.read();
    if (ledger.checkpoint) throw Error('Resume or discard the unfinished resource race first.');
    return {
      state: Resources.prepare(
        this.db.list('resourcesystems').find((p: any) => p.id === id),
        context,
        ledger
      ),
      revision
    };
  }
  async write(next: any, expectedRevision: string) {
    if (expectedRevision !== this.revision()) throw Error('Resource ledger changed. Reload the saved race before continuing.');
    const old = this.db.data.resourceLedger;
    this.db.data.resourceLedger = next;
    try {
      await this.db.commit();
    } catch (e) {
      this.db.data.resourceLedger = old;
      throw e;
    }
  }
  async checkpoint(snapshot: any, { expectedRevision }: any) {
    await this.write(require('./resource-checkpoint').applyCheckpoint(this.ledger(), snapshot), expectedRevision);
  }
  async clear(runId: string, { expectedRevision }: any) {
    const next = copy(this.ledger());
    if (next.checkpoint?.race?.resources?.runId !== runId) throw Error('Resource checkpoint belongs to another run or is already closed.');
    const run = Object.hasOwn(next.runs, runId) && next.runs[runId];
    if (next.v !== 1 || !run || typeof run !== 'object' || !Number.isSafeInteger(run.count) || run.count < 0)
      throw Error('Invalid resource run state.');
    run.closed = true;
    next.checkpoint = null;
    await this.write(next, expectedRevision);
  }
  async finalize(session: any, laps: any) {
    const old = this.db.list('sessions').find((s: any) => s.resourceRunId === session.resourceRunId);
    if (old) {
      await this.db.saved();
      return old.id;
    }
    return this.db.saveSessionAsync(session, laps);
  }
}
class SqliteResources {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare repo: any;
  constructor(repository: any) {
    this.repo = repository;
  }
  read() {
    return this.repo.resources();
  }
  begin(id: string, context: any) {
    return this.repo.beginResources(id, context);
  }
  checkpoint(snapshot: any, options: any) {
    return this.repo.checkpoint(snapshot, options);
  }
  clear(id: string, options: any) {
    return this.repo.clearResources(id, options);
  }
  async finalize(session: any, laps: any, { expectedRevision, commandId }: any) {
    return (await this.repo.saveSession(session, laps, { commandId, expectedResourceRevision: expectedRevision })).sessionId;
  }
}
module.exports = { JsonResources, SqliteResources, commandId: randomUUID };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
