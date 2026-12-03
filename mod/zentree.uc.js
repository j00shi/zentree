// ==UserScript==
// @name           Zentree
// @description    Sidebery-style per-tab hierarchy built on Zen's native folders
// @ignorecache
// ==/UserScript==

// Strategy A1: each parent tab stays a real (pinned) tab; its children live in a
// native zen-folder inserted right after it, with the folder's own label row
// hidden via CSS. All collapse/indent/persist machinery is Zen's.
(() => {
  "use strict";

  const TAG = "[zentree]";
  // Zero-width-space prefix marks folders we own so we can re-decorate after
  // session restore without persisting anything custom.
  const SENTINEL = "​zentree";

  function log(...args) {
    try { console.log(TAG, ...args); } catch (e) {}
    try { dump(`${TAG} ${args.map(String).join(" ")}\n`); } catch (e) {}
  }

  class Zentree {
    constructor() {
      this.version = "0.2.0";
      this._handlers = [];
      // Tear down a previous instance (re-injection during dev stacks listeners).
      try { window.zentree?.destroy?.(); } catch (e) {}
      this.init();
    }

    async ready() {
      for (let i = 0; i < 200; i++) {
        if (window.gBrowser && window.gZenFolders && window.gZenWorkspaces) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      try { await SessionStore.promiseInitialized; } catch (e) {}
    }

    async init() {
      await this.ready();
      window.zentree = this;
      this.enabled = Services.prefs.getBoolPref("zentree.autonest.enabled", true);

      // We route open-from-link nesting ourselves; disable Zen's own owned-tab
      // folder behaviour so the two don't fight.
      this._prevOwnedPref = Services.prefs.getBoolPref("zen.folders.owned-tabs-in-folder", false);
      Services.prefs.setBoolPref("zen.folders.owned-tabs-in-folder", false);

      this._on(window, "TabOpen", (e) => this.onTabOpen(e));

      this.redecorate();
      log("init v" + this.version, "enabled=", this.enabled);
    }

    destroy() {
      for (const [t, type, fn] of this._handlers) {
        try { t.removeEventListener(type, fn); } catch (e) {}
      }
      this._handlers = [];
      try {
        Services.prefs.setBoolPref("zen.folders.owned-tabs-in-folder", !!this._prevOwnedPref);
      } catch (e) {}
    }

    _on(target, type, fn) {
      target.addEventListener(type, fn);
      this._handlers.push([target, type, fn]);
    }

    // --- tree helpers -------------------------------------------------------

    isOurFolder(el) {
      return el && el.isZenFolder && typeof el.label === "string" && el.label.startsWith(SENTINEL);
    }

    // The child-folder owned by a parent tab is its immediate next sibling.
    childFolderOf(tab) {
      const next = tab?.nextElementSibling;
      return this.isOurFolder(next) ? next : null;
    }

    markFolder(folder) {
      folder.setAttribute("zentree-folder", "true");
    }

    markParent(tab) {
      tab.setAttribute("zentree-parent", "true");
    }

    // Nest `child` under `parent`, creating the parent's child-folder if needed.
    nest(parent, child) {
      if (!parent || !child || parent === child) return null;
      if (parent.hasAttribute?.("zen-empty-tab") || child.hasAttribute?.("zen-empty-tab")) return null;

      let folder = this.childFolderOf(parent);
      if (folder) {
        folder.addTabs([child]);
      } else {
        if (!parent.pinned) gBrowser.pinTab(parent);
        folder = gZenFolders.createFolder([child], {
          insertAfter: parent,
          collapsed: false,
          renameFolder: false,
          label: SENTINEL,
        });
      }
      this.markParent(parent);
      this.markFolder(folder);
      try { gZenFolders.setFolderIndentation(folder.tabs, folder, true); } catch (e) {}
      return folder;
    }

    // --- events -------------------------------------------------------------

    onTabOpen(event) {
      if (!this.enabled) return;
      const tab = event.target;
      if (!tab || tab.hasAttribute("zen-empty-tab")) return;
      // Resolve the opener (set by openLinkIn/addTab with relatedToCurrent).
      const opener = tab.owner || tab.openerTab || null;
      if (!opener || opener === tab || !opener.isConnected) return;
      if (opener.hasAttribute?.("zen-empty-tab")) return;
      // Let the new tab settle into the DOM before moving it.
      setTimeout(() => {
        try { this.nest(opener, tab); } catch (e) { log("nest error", e); }
      }, 0);
    }

    // Re-apply our attributes to folders restored by Zen's session restore.
    redecorate() {
      const groups = gBrowser.tabGroups || [];
      for (const g of groups) {
        if (this.isOurFolder(g)) {
          this.markFolder(g);
          const prev = g.previousElementSibling;
          if (prev && prev.tagName === "tab") this.markParent(prev);
        }
      }
    }

    // --- dev probe ----------------------------------------------------------

    probe() {
      const folders = (gBrowser.tabGroups || []).filter((g) => this.isOurFolder(g));
      return {
        version: this.version,
        enabled: this.enabled,
        ourFolders: folders.length,
        parents: document.querySelectorAll("tab[zentree-parent]").length,
      };
    }
  }

  new Zentree();
})();
