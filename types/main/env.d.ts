// The main process requires some files of renderer/ (statistics, car stats, home stats, ...): they also run in the page and check `typeof window`.
// In the main process there is no window (docs/typescript-plan.md, phase 2).
declare var window: undefined;
