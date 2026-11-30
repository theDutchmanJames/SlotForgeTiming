// window.api, the bridge between the page and the main process (preload.js), typed by hand where it matters most; every other method comes loosely
// typed from api-generated.d.ts (made from preload.js). docs/typescript-plan.md, phase 1. A phone or a second screen gets a smaller api from
// renderer/webapi.js (api.web is true there): it can read the live race, never write.
declare namespace SF {
  /** the methods typed here; the rest of ApiGenerated stays as it is */
  type ApiTyped =
    | 'list'
    | 'getRecord'
    | 'add'
    | 'update'
    | 'remove'
    | 'saveSession'
    | 'removeSession'
    | 'cataloguePicture'
    | 'shareSave'
    | 'writeEpoch'
    | 'getSettings'
    | 'setSettings'
    | 'paddockLink';

  interface Api extends Omit<ApiGenerated, ApiTyped> {
    /** links a Paddock car to Timing (paddock:link, paddock.ts link): localId, when given, is the Timing car it is linked to */
    paddockLink(id: string, localId?: string): Promise<any>;
    /** true on a phone or a second screen (renderer/webapi.js): only the live race can be read there */
    web?: boolean;
    /** every record of a kind ('slotcars', 'drivers', 'sessions', ...) */
    list<E extends Entity>(entity: E): Promise<Records[E][]>;
    /** one record, or null when there is none with that id (a phone has no getRecord: check for it) */
    getRecord?<E extends Entity>(entity: E, id: string): Promise<Records[E] | null>;
    /** adds a record; the database gives it its id */
    add<E extends Entity>(entity: E, item: Partial<Records[E]>): Promise<Records[E]>;
    /** changes some fields of a record (the id stays) */
    update<E extends Entity>(entity: E, id: string, patch: Partial<Records[E]>): Promise<unknown>;
    /** removes a record (and what depends on it, record-cascades.js) */
    remove(entity: Entity, id: string): Promise<unknown>;
    /** saves the results of a session with its laps; gives the id of the session */
    saveSession(session: NewSession, laps: NewLap[]): Promise<string>;
    removeSession(id: string): Promise<unknown>;
    /** the picture of a record of the catalogue (a slotcar's photo), as a data: URL, read with the revision of its list; null when it has none (not on a phone) */
    cataloguePicture?(entity: Entity, id: string, revision: unknown): Promise<string | null>;
    /** saves a text where the user chooses (a web page, a CSV file, a text or a calendar) */
    shareSave(text: string, name: string, kind: 'html' | 'csv' | 'txt' | 'ics'): Promise<{ saved: boolean; path?: string }>;
    /** counts the writes of this window: a page that read data keeps it while this number is the same (not on a phone) */
    writeEpoch?(): number;
    /** the settings of the app (a later phase gives them their own type) */
    getSettings(): Promise<Record<string, unknown>>;
    /** changes some settings; gives all of them */
    setSettings(patch: Record<string, unknown>): Promise<Record<string, unknown>>;
  }
}
/** window.api (preload.js), or on a phone the one of renderer/webapi.js */
declare var api: SF.Api;
