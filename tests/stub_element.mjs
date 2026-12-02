/**
 * A stand-in for a DOM element, covering only what VerifyDesk's page code and
 * site.js use: children, text, attributes, events, focus, and the dialog
 * behaviour of showModal/close/Escape. Written for these tests; it is not a
 * general DOM.
 */
export class StubElement {
  constructor(tagName) {
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.ownText = "";
    this.attributes = new Map();
    this.listeners = new Map();
    this.value = "";
    this.open = false;
    this.returnValue = "";
    this.hidden = false;
    this.disabled = false;
    this.focused = false;
    this.removed = false;
    this.className = "";
    this.id = "";
    this.tabIndex = 0;
    this.autofocus = false;
    this.files = [];
    this.style = {};
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join("");
  }

  set textContent(value) {
    this.ownText = String(value ?? "");
    this.children = [];
  }

  append(...nodes) {
    for (const node of nodes) {
      this.appendChild(node);
    }
  }

  appendChild(node) {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.ownText = "";
    for (const node of nodes) {
      this.appendChild(node);
    }
  }

  remove() {
    this.removed = true;
    if (this.parentNode) {
      const index = this.parentNode.children.indexOf(this);
      if (index >= 0) {
        this.parentNode.children.splice(index, 1);
      }
      this.parentNode = null;
    }
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "id") {
      this.id = String(value);
    }
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type).push(listener);
  }

  dispatch(type, event = {}) {
    const full = { type, target: this, preventDefault() {}, ...event };
    for (const listener of this.listeners.get(type) ?? []) {
      listener(full);
    }
    return full;
  }

  querySelectorAll(selector) {
    if (selector !== "button") {
      return [];
    }
    const found = [];
    const walk = (element) => {
      for (const child of element.children) {
        if (child.tagName === "BUTTON") {
          found.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  querySelector() {
    return null;
  }

  closest() {
    return null;
  }

  focus() {
    this.focused = true;
  }

  click() {
    this.dispatch("click");
  }

  showModal() {
    this.open = true;
  }

  close(value) {
    if (value !== undefined) {
      this.returnValue = value;
    }
    this.open = false;
    this.dispatch("close");
  }

  /** Escape on a dialog: "cancel" fires, then it closes with no return value. */
  pressEscape() {
    this.dispatch("cancel");
    if (this.open) {
      this.close();
    }
  }
}
