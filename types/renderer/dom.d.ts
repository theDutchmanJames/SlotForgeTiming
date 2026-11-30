// How the screens find their elements (docs/typescript-plan.md, phase 4): by a selector or an id, then they read .value, .dataset, .checked, .open,
// ... of an input, a dialog or a <details> they know it is. Every lookup gives `any` here (these overloads come first, a tag name too), so a screen
// needs no cast at every element. Phase 6 may narrow these, a screen at a time.
interface ParentNode {
  querySelector(selectors: string): any;
  querySelectorAll(selectors: string): NodeListOf<any>;
}
interface Document {
  getElementById(elementId: string): any;
}
interface Element {
  closest(selectors: string): any;
}
