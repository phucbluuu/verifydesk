// Shared setup and helpers for VerifyDesk's tests. Each test file imports this
// module. node --test runs each file in its own process, so each file gets its
// own page. These tests use the real runtime and the real page code, with a
// scripted model. They do not call an LLM provider.
//
// One adaptation from the skill's example harness: VerifyDesk has no separate
// get-state action among its six, so state() reads the page object directly
// (App.page.state()) instead of going through a read action. Action behaviour
// is still exercised through the runtime's own tool dispatch.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { StubElement } from "./stub_element.mjs";
import { StubOption } from "./stub_option.mjs";

// The page's address in these tests: the site is opened as http://localhost:8081/.
// site.js gives its own dialog only to actions from the page's origin.
const BASE = "http://localhost:8081";
const PAGE_HTML = await readFile(new URL("../index.html", import.meta.url), "utf8");

// Page scripts touch the DOM when they load, so give them a stand-in first.
// It knows the ids in index.html, so a mistyped id fails instead of passing silently.
globalThis.document = StubDocument.fromHtml(PAGE_HTML, `${BASE}/`);
// The page builds no select options, but install the stand-in so a use fails loudly.
globalThis.Option = StubOption;
const { registerActions } = await import("../site-actions.js");
// site.js boots the runtime only in a browser. Here it gives the dialog's words.
const { AssistantMount } = await import("../site.js");
const { App } = await import("../js/app.js");

/**
 * Builds the runtime objects the browser would build, for every test file of
 * this site. All tests in one file share one page and run in order, as in one
 * browser tab.
 */
export class SiteHarness {
  /** The network name, which is also the .hocon file name. */
  static NETWORK_NAME = "verifydesk";

  /** The page's address in the tests. */
  static BASE = BASE;

  /** The text of index.html. */
  static PAGE_HTML = PAGE_HTML;

  /** The site's registerActions export. */
  static registerActions = registerActions;

  /** The AssistantMount class from site.js. */
  static AssistantMount = AssistantMount;

  /** The App class from js/app.js, which keeps the running page. */
  static App = App;

  /** The actions the runtime's own dialog was asked about, newest last. */
  static runtimeReviews = [];

  /**
   * Read the published network and manifest.
   *
   * :return: An object with config, manifest and network.
   */
  static async load() {
    const config = JSON.parse(await readFile(new URL(`../${SiteHarness.NETWORK_NAME}.network.json`, import.meta.url), "utf8"));
    const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
    return {
      config: config,
      manifest: manifest,
      network: new AgentNetwork(config, SiteHarness.NETWORK_NAME),
    };
  }

  /**
   * Return the scope the site's actions are registered under.
   *
   * :return: The base and network name.
   */
  static scope() {
    return {
      base: BASE,
      network: SiteHarness.NETWORK_NAME,
    };
  }

  /**
   * Create a registry with the site's actions registered.
   *
   * :return: The action registry, once every action is registered.
   */
  static async registry() {
    const registry = new ActionRegistry();
    await registerActions({
      register: registry.register.bind(registry, SiteHarness.scope()),
    });
    return registry;
  }

  /**
   * Build the runner context the engine would pass to runAgent.
   *
   * :param loaded: The result of load().
   * :param registry: The action registry.
   * :param model: The scripted model.
   * :param confirm: The confirmation callback, or undefined to leave it out.
   * :return: The runner context.
   */
  static context(loaded, registry, model, confirm) {
    return {
      network: loaded.network,
      manifest: loaded.manifest,
      actions: registry,
      baseOrigin: BASE,
      displayOrigin: new URL(BASE).host,
      trace: new TraceBus(),
      isTop: true,
      frontMan: loaded.network.findFrontMan(),
      history: [],
      llm: model,
      confirmWebsiteActions: confirm,
    };
  }

  /**
   * Find the front agent's tool for a website action.
   *
   * :param loaded: The result of load().
   * :param ctx: The runner context from context().
   * :param name: The action name, without "website_".
   * :return: The tool entry, or undefined when the front agent is not offered it.
   */
  static async tool(loaded, ctx, name) {
    const spec = loaded.network.getAgentSpec(loaded.network.findFrontMan());
    const table = await buildToolTable(ctx, spec, [], null);
    return table.toolByName.get(`website_${name}`);
  }

  /**
   * Find one named agent's tool for a website action.
   *
   * :param loaded: The result of load().
   * :param ctx: The runner context from context().
   * :param agentName: The agent's name in the network.
   * :param name: The action name, without "website_".
   * :return: The tool entry, or undefined when the agent is not offered it.
   */
  static async agentTool(loaded, ctx, agentName, name) {
    const spec = loaded.network.getAgentSpec(agentName);
    const table = await buildToolTable(ctx, spec, [], null);
    return table.toolByName.get(`website_${name}`);
  }

  /**
   * Call a website tool the way the model does, through the front agent's tool table.
   *
   * :param name: The action name, without "website_".
   * :param args: The arguments the model sends.
   * :param confirm: The confirmation callback; approve() when left out.
   * :return: The receipt, or a rejected promise for arguments the runtime refuses.
   */
  static async call(name, args, confirm = SiteHarness.approve) {
    const loaded = await SiteHarness.load();
    const registry = await SiteHarness.registry();
    const ctx = SiteHarness.context(loaded, registry, null, confirm);
    const entry = await SiteHarness.tool(loaded, ctx, name);
    assert.ok(entry, `The front agent is not offered website_${name}.`);
    return dispatchToolCall(ctx, entry, args, null, []);
  }

  /**
   * Call a website tool and return its result, failing unless the call succeeded.
   *
   * :param name: The action name, without "website_".
   * :param args: The arguments the model sends.
   * :return: What the action returned.
   */
  static async result(name, args) {
    const receipt = await SiteHarness.call(name, args);
    assert.equal(receipt.status, "succeeded", JSON.stringify(receipt));
    return receipt.result;
  }

  /**
   * Read the page state from the page object.
   *
   * :return: The page state.
   */
  static state() {
    return App.page.state();
  }

  /**
   * Find an action's reference by name.
   *
   * :param registry: The action registry.
   * :param name: The action name.
   * :return: The action reference.
   * :raises Error: When no action with that name is registered.
   */
  static ref(registry, name) {
    for (const entry of registry.catalog(SiteHarness.scope())) {
      if (entry.name === name) {
        return entry.ref;
      }
    }
    throw new Error(`Action ${name} is not registered.`);
  }

  /**
   * Approve every confirmation.
   *
   * :return: True.
   */
  static async approve() {
    return true;
  }

  /**
   * Decline every confirmation, as a visitor pressing the decline button would.
   *
   * :return: False.
   */
  static async decline() {
    return false;
  }

  /**
   * Stand in for the runtime's own dialog: note the actions and decline them.
   *
   * :param items: The actions waiting for confirmation.
   * :return: False.
   */
  static async recordRuntimeReview(items) {
    SiteHarness.runtimeReviews.push(items);
    return false;
  }

  /**
   * Open the dialog through review() and press the button with this label, or Escape
   * when the label is null. First check that focus starts on the title, which Enter
   * cannot activate.
   *
   * :param item: The action waiting for confirmation.
   * :param label: The button's label, or null for Escape.
   * :return: A promise of the answer review() gives.
   * :raises Error: When the dialog has no button with that label.
   */
  static answerDialog(item, label) {
    const answer = AssistantMount.review([item]);
    const dialog = document.body.children.at(-1);
    assert.equal(dialog?.open, true, "review() did not open the dialog in site.js.");
    const title = dialog.children[0];
    assert.equal(title.textContent, AssistantMount.DIALOGS[item.action].title);
    assert.equal(title.autofocus, true);
    assert.equal(title.tabIndex, -1);
    if (label === null) {
      // Escape fires "cancel", then closes the dialog with no return value.
      dialog.pressEscape();
      return answer;
    }
    for (const button of dialog.querySelectorAll("button")) {
      if (button.textContent === label) {
        button.dispatch("click");
        return answer;
      }
    }
    throw new Error(`The dialog has no "${label}" button.`);
  }

  /**
   * Give a stand-in for the chat input, which only the runtime adds. review() and
   * consent() put focus back there.
   *
   * :return: The stand-in.
   */
  static chatInput() {
    const input = new StubElement("textarea");
    document.provide("#ns-input", [input]);
    return input;
  }

  /**
   * Forget which page elements were focused, so a test can see what one call focuses.
   */
  static clearFocus() {
    for (const element of document.elements.values()) {
      element.focused = false;
    }
  }

  /**
   * List the page elements that page code focused since clearFocus().
   *
   * :return: Their ids.
   */
  static focusedIds() {
    const ids = [];
    for (const [id, element] of document.elements) {
      if (element.focused) {
        ids.push(id);
      }
    }
    return ids;
  }
}
