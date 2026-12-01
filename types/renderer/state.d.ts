// The page's state (renderer/app.ts `state`): read and filled by every screen. docs/typescript-plan.md, phase 8: written from the code that sets
// each field. A screen keeps its own bits here too, under its own names: those not listed are read with a check (the index signature).
declare namespace SF {
  interface AppState {
    /** the main tab: home, database, setup, custom, settings, rules, live, race ... */
    tab: string;
    /** the sub-tab of each main tab */
    sub: string;
    setupSub: string;
    customSub: string;
    settingsSub: string;
    hwSub: string;
    resultsSub?: string;
    schema: Record<string, any>; // untyped: schema.ts's field lists as main sends them (typed with the records, phase 8)
    settings: Settings;
    custom: Record<string, any>; // untyped: the Customization screens' working state (typed with those screens, phase 8)
    /** the records the screens choose from, per kind, as loaded (app.ts readReferenceSet). For the catalogue kinds (tracks, drivers, slotcars,
     * teams, layouts, audiosets, imagesets) a record is a projection: the fields a choice needs (reference-read.ts project), not the whole record */
    refs: { [E in Entity]?: Records[E][] } & { [kind: string]: RecordBase[] };
    /** the layout or row design being edited (editor.ts) */
    editing: LayoutEditing | null;
    /** the race that is set up to run, or running (landing.ts) */
    race?: RacePageState | null;
    focusSession?: string | null;
    focusCar?: string | null;
    focusDriver?: string | null;
    query?: string;
    topic?: string;
    page?: string;
    heatSel?: { setupId: string; heat: number; lane: number } | null;
    champMsg?: string;
    heatMsg?: string;
    /** a message about one race setup's rotation (landing.ts) */
    rotMsg?: { setupId: string; text: string } | null;
    homeMsg?: string;
    homeMsgAt?: number;
    mobile?: boolean;
    drawer?: boolean;
    /** the open groups of the side panel */
    sideOpen?: Set<string>;
    articleOpened?: boolean;
    locked?: any; // untyped: typed with its screen (phase 8)
    homeCustom?: { open: boolean; sel: number; latest?: unknown; timer?: ReturnType<typeof setTimeout>; typing?: boolean };
    palOpen?: Set<string>;
    raceCheckInput?: Record<string, any>; // untyped: typed with its screen (phase 8)
    raceCheckChips?: any; // untyped: typed with its screen (phase 8)
    champHomeWhich?: string;
    [field: string]: any; // untyped: a screen's own state, kept under its own name (each is typed with its screen, phase 8)
  }

  /** a layout or row design open in the editor (editor.ts open) */
  interface LayoutEditing {
    /** the record's id (null: not saved yet) */
    id: string | null;
    kind?: 'row';
    /** (open() always gives the draft its guides) */
    draft: WidgetLayout & { guides: { v: number[]; h: number[] } };
    /** widgets of kinds this version does not know (kept as they are) */
    unknown: Widget[];
    /** the selected widgets */
    sel: Widget[];
    snap: boolean;
    dirty: boolean;
    dupStep: any; // untyped: typed with its screen (phase 8)
    lastDup: any; // untyped: typed with its screen (phase 8)
    history?: any; // untyped: typed with its screen (phase 8)
    /** the records the editor offers (loaded when it opens: projections, as in refs) */
    chartDesigns?: ChartDesign[];
    rowDesigns?: RowDesign[];
    imageSets?: ImageSet[];
    teams?: Team[];
    drivers?: Driver[];
    cars?: Slotcar[];
    previewTracks?: Track[];
    previewTrackId?: string;
    [field: string]: any; // untyped: the editor's other working state (typed with the editor, phase 8)
  }

  /** the race the race page runs (landing.ts: state.race) */
  interface RacePageState {
    /** the race setup as stored, and its track */
    setup: RaceSetup;
    track: Track;
    /** who drives in each lane */
    rows: RaceEntry[];
    multiclass?: any; // untyped: the Multi-Class setup of the race (typed with the systems, phase 8)
    resources?: any; // untyped: the Resources of the race (typed with the systems, phase 8)
    virtualRivals?: any[]; // untyped: Virtual Rivals entries (typed with the systems, phase 8)
    laneCars?: any; // untyped: the cars per lane of a shared-seat race (typed with the race page, phase 8)
    soloLane?: number;
    byTeam?: boolean;
    schedule?: HeatPlace[][];
    labels?: any; // untyped: the heats' labels (typed with the heats, phase 8)
    champ?: any; // untyped: the championship round the race belongs to (typed with the championships, phase 8)
    resume?: any; // untyped: a saved race being resumed (race.ts's save; typed with the race page, phase 8)
    carRevision?: string | null;
    catalogueRevision?: string | null;
    [field: string]: any; // untyped: the rest of a race being set up (typed with the race page, phase 8)
  }
}
