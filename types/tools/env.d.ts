// What a test finds besides Node (docs/typescript-plan.md, phase 5): the page globals a renderer file sets on globalThis when the test requires it
// (root.RaceEngine = api, ...), read by name afterwards. `any`: the tests check their behaviour, the renderer project checks their types.
declare var RaceEngine: any;
declare var Stats: any;
declare var Frame: any;
declare var Distance: any;
// Uint8Array.fromBase64 (newer than ES2023's types): the picture tests switch it off and on
interface Uint8ArrayConstructor {
  fromBase64?: any;
}
