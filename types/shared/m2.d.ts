// The types of set m2 (docs/typescript-plan.md, phase 8): the main-process and storage code of Paddock, transfers, the shared car library's records,
// plugins and the SQLite working store. Global names in the namespace SF, named after the file that makes or reads them.
declare namespace SF {
  /** a result sent, or to be sent, to Paddock, as it is stored on its session (session.paddockDelivery; paddock.ts makes it, paddock-storage.ts sums it up) */
  interface PaddockStoredDelivery {
    payload?: { format?: string; sessionId?: string; name?: string; revision?: unknown; databaseId?: string; [field: string]: unknown };
    sessionId?: string;
    name?: string;
    status?: string;
    error?: string;
    databaseId?: string;
    receipt?: { receivedAt?: string; [field: string]: unknown };
    receiptCheckedAt?: string;
    receiptCheckError?: string;
    transport?: string;
    [field: string]: unknown;
  }

  /** the JSON database (db.ts Database) as the Paddock storage uses it (paddock-storage.ts JsonPaddockStorage) */
  interface PaddockJsonDb {
    data: any; // any: db.ts's data, every table of the JSON file (untyped in db.ts)
    touch(row: unknown): void;
    commit(): Promise<unknown> | null;
    saved(): Promise<unknown>;
  }

  /** which linked cars to list (paddock-storage.ts cars, asked by paddock.ts) */
  interface PaddockCarsQuery {
    databaseId?: string;
    ids?: string[];
    carId?: string;
    details?: boolean;
  }

  /** a car of the JSON database changed by the Paddock storage, with its fields before and after the change (paddock-storage.ts mutate) */
  interface PaddockCarChange {
    row: Record<string, unknown>;
    before: Record<string, unknown>;
    /** set when the change has run */
    after?: Record<string, unknown>;
  }

  /** the items picked to export, by kind: their ids (transfer.ts collect and dependencies; App Settings > Import and Export, content packs) */
  type TransferPicks = Record<string, string[] | undefined>;
  /** a heat of a session's Paddock journal, as stored (session.paddockJournal.heats; record-cascades.ts follows its drivers and cars) */
  interface PaddockJournalHeat {
    entries?: PaddockJournalEntry[];
    [field: string]: unknown;
  }
  /** an entry of a heat of a session's Paddock journal: its driver and car, and the driver changes of a team */
  interface PaddockJournalEntry {
    driverId?: string;
    carId?: string;
    changes?: { driverId?: string; [field: string]: unknown }[];
    [field: string]: unknown;
  }
  /** the class links of a stored Multi-Class system: its classes and each driver's class (record-cascades.ts clears and merges them) */
  interface MultiClassLinks {
    classes?: { id?: string; [field: string]: unknown }[];
    driverClasses?: { driverId?: string; classId?: string }[];
  }
  /** the roster of a stored championship: its drivers and their teams (record-cascades.ts clears and merges them) */
  interface ChampionshipRosterLinks {
    roster?: { driver?: string; team?: string; [field: string]: unknown }[];
  }

  /** a local Paddock library found on this computer (paddock-local-discovery.ts scan: its descriptor file), as paddock-local.ts uses it */
  interface PaddockLocalDescriptor {
    key: string;
    address: string;
    token: string;
    databaseId: string;
    instanceId: string;
    name?: string;
  }
  /** the stored connection to a local Paddock library (paddock-local.ts connectLocal saves it; the Paddock storage keeps it) */
  interface PaddockLocalConnection {
    mode?: string;
    localKey?: string;
    databaseId?: string;
    /** false when the user must reconnect by hand */
    automatic?: boolean;
    [field: string]: unknown;
  }

  /** a car's photo on a Paddock host, after paddock-scalable.ts media() checked it: where to download it and what it must be */
  interface PaddockMediaRef {
    hash: string;
    mime: string;
    size: number;
    encoding: string;
    url: string;
  }

  /** a row of the SQLite working store's delivery_outbox table (sqlite-outbox.ts SCHEMA): a result to send to Paddock, and how its sending goes */
  interface DeliveryOutboxRow {
    sequence: number;
    key: string;
    owner: string;
    databaseId: string;
    sourceId: string;
    sessionId: string;
    revision: number;
    state: string;
    payloadHash: string;
    /** the payload, as JSON text */
    payload: string;
    /** 1 while it is the delivery of its owner, 0 once a newer one took its place */
    current: number;
    status: string;
    error: string;
    receipt: string | null;
    receiptCheckedAt: string | null;
    receiptCheckError: string;
    attempts: number;
    attemptToken: string | null;
    leaseUntil: number;
    nextAttemptAt: number;
  }

  /** a car of a result as it is sent to Paddock, while it is put together from the heats of the Paddock journal (paddockrecords.ts build) */
  interface PaddockParticipantDraft {
    id: string;
    kind: string;
    carId: string | null;
    configuration: unknown;
    displayName: string;
    drivers: { id: string; name: string }[];
    stints: { id: string; heatId: string; driverId: string; lane: number; startedAtMs: number; endedAtMs: number }[];
    laps: Record<string, unknown>[];
  }

  /** a plugin's manifest after pluginpackage.ts manifest() checked it: the fields the main process reads by name (the rest is passed on as it is) */
  interface PluginStoredManifest {
    id: string;
    name: string;
    version: string;
    minAppVersion?: string;
    maxAppVersion?: string;
    commands?: unknown;
    settings?: unknown;
    timing?: unknown;
    display?: unknown;
    rules?: unknown;
    [field: string]: unknown;
  }
  /** a version of a plugin as the plugin library keeps it (pluginstore.ts install): its manifest, fingerprint, folder and settings */
  interface PluginSnapshot {
    manifest: PluginStoredManifest;
    digest: string;
    slot: string;
    settings: Record<string, unknown>;
  }
  /** an installed plugin (pluginstore.ts library.json): the version in use, the one before it, and whether it may run */
  interface PluginStoreRecord {
    current: PluginSnapshot;
    previous?: PluginSnapshot;
    enabled: boolean;
  }
  /** the plugin library (pluginstore.ts library.json) */
  interface PluginLibrary {
    format: string;
    version: number;
    plugins: PluginStoreRecord[];
  }

  /** a question sent to a running plugin, waiting for its answer (pluginruntime.ts command, hardware, prepareRule and display) */
  interface PluginRequest {
    id: number;
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    /** the answer is kept as data (a command's is cut to a text) */
    json?: boolean;
  }
  /** a running plugin process as the plugin runtime supervises it (pluginruntime.ts start makes it) */
  interface PluginWorker {
    child: any; // any: the plugin's process (Electron's UtilityProcess, whose typings the shared types do not load)
    phase: string;
    message: string;
    logs: string[];
    /** when its last heartbeat came, and the second its message budget counts in */
    last: number;
    window: number;
    count: number;
    bytes: number;
    stopping: boolean;
    exited: Promise<unknown>;
    exitResolve: (value?: unknown) => void;
    readyResolve: (value?: unknown) => void;
    readyReject: (reason: Error) => void;
    send: (message: unknown) => void;
    startTimer: ReturnType<typeof setTimeout>;
    watch: ReturnType<typeof setInterval>;
    killTimer?: ReturnType<typeof setTimeout>;
    pending?: PluginRequest | null;
    displayPending?: PluginRequest | null;
    displayFailed?: boolean;
  }

  /** a driver or a team of a championship race, as the page asks for its season (season-read.ts options checks it) */
  interface ChampionshipRacePerson {
    driverId?: string;
    teamId?: string;
    asTeam?: boolean;
    virtualRival?: boolean;
  }
  /** where a championship's season is read from: the JSON database or the SQLite store (season-read.ts read; jsonSource makes the JSON one) */
  interface SeasonReadSource {
    championship(id: string): unknown;
    sessions(id: string): Iterable<unknown>;
    laps(id: string, p: ChampionshipRacePerson): Iterable<unknown>;
    track(id: string): unknown;
    /** reads ahead the laps of the counted races, for these drivers and teams */
    prepare?(sessions: SF.Session[], people: ChampionshipRacePerson[]): void;
  }

  /** runs a program and calls back with its output: child_process.execFile, or a test's stand-in (voicereport.ts collect, opts.exec) */
  type VoiceReportExec = (
    file: string,
    args: string[],
    options: object,
    callback: (err: (Error & { killed?: boolean }) | null, out: string) => void
  ) => unknown;

  /** what an export file says of the app that made it (transfer.ts collect) */
  interface TransferInfo {
    app?: string;
    version?: string;
    date?: string;
  }
}
