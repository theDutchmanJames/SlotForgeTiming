// The app's settings (db.ts getSettings: name.settings.json beside the database; main.ts lifecycle.settings(); the page's state.settings).
// docs/typescript-plan.md, phase 8: written from the code that reads and writes them and what the full test suite saw at run time. A setting
// is there only once it was changed (the app falls back to its own default), so every field is optional.
declare namespace SF {
  interface Settings {
    theme?: string;
    appName?: string;
    welcome?: string;
    clubLogo?: string;
    uiScale?: number;
    depth?: number;
    titleSize?: number;
    pictureQuality?: string;
    distanceUnit?: string;
    speedUnit?: string;
    rules?: string;
    // the Home page
    homeHeader?: string;
    homeHeaderHeight?: number | string;
    homeHeaderPos?: { x: number; y: number };
    homeLogoPos?: { x: number; y: number };
    homeLogoShare?: number | string;
    homeLogoSide?: string;
    homeGrid?: Record<string, any> | null; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    driverGrid?: Record<string, any> | null; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    liveGrid?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    // the last race and its plans
    lastSetupId?: string;
    champId?: string | null;
    champTag?: ChampHomeTag | null;
    /** per race setup: which driver drives in which lane */
    assignments?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    heatEdits?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    heatSeeds?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    qualCleared?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    /** Solo: the lane per race setup */
    soloLane?: Record<string, number>;
    laneCars?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    tokenSessions?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    tokenWarnSeconds?: number;
    tokenWarnColor?: string;
    tokenOutColor?: string;
    // Balance of Power on the adjust pad
    bopLanes?: boolean;
    bopMode?: string;
    bopPercent?: number;
    bopTank?: boolean;
    padLayout?: string;
    padChamp?: number[];
    padDamage?: number[];
    padLaps?: number[];
    padPoints?: number[];
    padSeconds?: number[];
    // the timing hardware
    timingHw?: string;
    tmAuto?: boolean;
    tmDeb?: number;
    tmLanes?: number;
    tmLaneMap?: number[];
    tmNC?: boolean;
    tmRelayNC?: boolean;
    abAuto?: boolean;
    abVirtual?: boolean;
    abLaneMap?: number[];
    abPitMap?: number[];
    dsType?: string;
    dsDevice?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    dsSerial?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    dsPause?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    parallelPort?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    hwIgnored?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    hwDiagnostics?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    pluginTiming?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    // the network and the phones
    netOn?: boolean;
    netPort?: number;
    netPassword?: string;
    // views and screens
    dbView?: string;
    directorView?: string;
    resultsView?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    viewSettings?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    setupGuide?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    setupHidden?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    raceMonitor?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    raceEstimates?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    perfLine?: boolean;
    pdfMode?: string;
    pdfPages?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    widgetLayers?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    garage?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    tyreStints?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    tyreWornRed?: any; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    // saving
    autoBackup?: Record<string, any>; // untyped: its screen keeps its own shape here (typed with that screen, phase 8)
    backgroundSave?: boolean;
    [setting: string]: any; // untyped: the settings pages save their fields by name (each is typed with its page, phase 8)
  }
  /** the championship session chosen on Home (settings.champTag: renderer/landing.ts sets it, championship.ts active reads it) */
  interface ChampHomeTag {
    champId: string;
    roundId: string;
    sessionId: string;
    setupId: string;
    /** a session that was picked by hand, to drive it again */
    again?: boolean;
  }
}
