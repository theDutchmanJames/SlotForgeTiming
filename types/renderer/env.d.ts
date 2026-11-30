// What a renderer file can find besides the page (docs/typescript-plan.md, phase 1). Many renderer files also run in Node for the tests and end with
// `if (typeof module !== 'undefined') module.exports = api`, and some require() a sibling there: in the page both are missing, so they may be undefined.
declare var module: { exports: any } | undefined;
declare var require: ((id: string) => any) | undefined;
// Node's Buffer, which a file reaches for only when the page has no TextEncoder (the tests in Node)
declare var Buffer: any;
