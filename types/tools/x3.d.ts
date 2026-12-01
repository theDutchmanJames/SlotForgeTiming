// The types of test set x3 (phase 8 of docs/typescript-plan.md): what several of its tests read from the app's modules, which they require
// untyped. Only the parts the tests read are here; the renderer's own types (types/renderer) are not visible to the tools project.

declare namespace SF {
  /** A call the announcer makes, as the tests read it (renderer/announcer.ts observe): the call's id and the values of its sentences. */
  interface AnnouncerTestOut {
    call: string;
    /** the words of the sentence: a name, a time as spoken, a count */
    vars: Record<string, string | number>;
    /** what the sentence's conditions are checked against (passed on to the sound unchanged) */
    facts?: Record<string, unknown>;
  }
  /** A call of the announcer's list, as the tests read it (renderer/announcer.ts CALLS): every call of the list has its words and values. */
  interface AnnouncerTestCall {
    id: string;
    group: string;
    label: string;
    lines: string[];
    vars: string[];
    defaultOn?: boolean;
    added?: boolean;
  }
  /** (merged into SF.Race, types/shared/race.d.ts) engine.ts addDamage takes the reason as optional; tests/plugintimingrace.test.ts gives none. */
  interface Race {
    addDamage(i: number, n: number, t: number, why?: string): boolean;
  }
  /** The announcer a test made with renderer/announcer.ts create: it looks at the race and says what just happened. */
  interface AnnouncerTestHandle {
    observe(eng: Race, ctx: { phase: string; [field: string]: unknown }): AnnouncerTestOut[];
  }
}
