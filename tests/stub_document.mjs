import { StubElement } from "./stub_element.mjs";

/**
 * A stand-in for the document, built from index.html so it knows the page's real
 * ids: getElementById returns an element for an id the page has, and null for
 * one it does not, so a mistyped id fails instead of passing silently.
 */
export class StubDocument {
  constructor(html, url) {
    this.URL = url;
    this.knownIds = new Set();
    this.tagsById = new Map();
    for (const match of html.matchAll(/<([a-z][a-z0-9-]*)\b[^>]*?\sid="([^"]+)"/gi)) {
      this.tagsById.set(match[2], match[1]);
      this.knownIds.add(match[2]);
    }
    this.elements = new Map();
    this.provided = new Map();
    this.body = new StubElement("body");
    this.activeElement = this.body;
  }

  static fromHtml(html, url) {
    return new StubDocument(html, url);
  }

  getElementById(id) {
    if (!this.knownIds.has(id)) {
      return null;
    }
    if (!this.elements.has(id)) {
      const element = new StubElement(this.tagsById.get(id) ?? "div");
      element.id = id;
      this.elements.set(id, element);
    }
    return this.elements.get(id);
  }

  createElement(tagName) {
    return new StubElement(tagName);
  }

  querySelector(selector) {
    const provided = this.provided.get(selector);
    return provided && provided.length ? provided[0] : null;
  }

  querySelectorAll(selector) {
    return this.provided.get(selector) ?? [];
  }

  /** Give querySelector(All) something to return for one selector. */
  provide(selector, elements) {
    this.provided.set(selector, elements);
  }
}
