// The types of test set x2 (the screen and engine tests typed by hand in phase 8): what several of its tests build alike, the stand-ins for the
// page they run the renderer files against.

declare namespace SF {
  /** A stand-in page element of the screen tests (mk() in tests/live.test.ts and its copies): a Proxy that keeps what is set on it and gives another stand-in for anything else. */
  interface ScreenTestElement {
    innerHTML: string;
    [field: string]: any; // any: test fake (any other field is what the page set on it, or a function that gives another stand-in)
  }
  interface Race {
    /** damage without a reason (engine.ts R.addDamage: why is optional there; the tests call it so) */
    addDamage(i: number, n: number, t: number): boolean;
  }
  /** A place of a heat plan as engine/heats.ts makes it (buildSchedule, H.plan): a participant in a lane, both always there. */
  interface HeatPlanTestPlace extends HeatPlace {
    p: number;
    lane: number;
  }
  /** A call the announcer gives back from observe (renderer/announcer.ts): its name, the words it fills in, and the facts of the car. */
  interface ObservedCall {
    call: string;
    vars: Record<string, unknown>;
    facts?: Record<string, unknown>;
  }
  /** A listener the page gives the live share stand-in of the screen tests (api.onLive, onLiveStatic, onCommand): it is handed a message. */
  type ScreenTestListener = (m: unknown) => void;
}
