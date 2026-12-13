const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

test("background worker analyzes through API and caches results", async () => {
  const { listener, storage } = loadBackground({
    fetch: async () => ({
      ok: true,
      json: async () => ({
        owner: "openai",
        repo: "openai-python",
        overall_score: 0.72,
        label: "AI-coded",
        files_analyzed: 2,
        file_scores: [
          { path: "src/index.ts", score: 0.81 },
          { path: "app/main.py", score: 0.63 }
        ],
        scanned_at: "2026-05-28T10:00:00Z",
        model_version: "test-model"
      })
    })
  });

  const repo = { owner: "openai", repo: "openai-python", branch: "main" };
  const analyzed = await send(listener, {
    type: "SYNTHCODE_ANALYZE_REPO",
    repo,
    forceRescan: true
  });

  assert.equal(analyzed.ok, true);
  assert.equal(analyzed.result.source, "backend");
  assert.equal(analyzed.result.label, "AI-coded");
  assert.equal(analyzed.result.file_scores.length, 2);

  const cached = await send(listener, { type: "SYNTHCODE_GET_CACHED", repo });
  assert.equal(cached.ok, true);
  assert.equal(cached.result.overall_score, 0.72);
  assert.ok(storage["synthcode:openai/openai-python:main"]);
});

test("background worker reports an error instead of inventing a score when the API is down", async () => {
  const { listener, storage } = loadBackground({
    fetch: async () => {
      throw new Error("offline");
    }
  });

  const repo = { owner: "octocat", repo: "hello-world", branch: "" };
  const response = await send(listener, { type: "SYNTHCODE_ANALYZE_REPO", repo, forceRescan: true });

  assert.equal(response.ok, false);
  assert.equal(response.error, "offline");
  assert.equal(response.result, undefined);
  assert.deepEqual(storage, {});
});

test("content script scans a route once, however often the page mutates", async () => {
  let mutate;
  let scans = 0;
  const nodes = new Map();
  const makeNode = () => ({ innerHTML: "", appendChild: add, prepend: add, setAttribute() {}, addEventListener() {}, querySelector: () => null, remove() { nodes.delete(this.id); } });
  function add(node) { nodes.set(node.id, node); }
  const host = makeNode();

  vm.runInNewContext(readExtensionFile("content.js"), {
    console,
    location: { pathname: "/octocat/hello-world", search: "" },
    window: { setTimeout: (fn) => fn(), clearTimeout() {} },
    chrome: {
      runtime: {
        sendMessage: async (message) => {
          if (message.type !== "SYNTHCODE_ANALYZE_REPO") return { ok: true, result: null };
          scans += 1;
          return { ok: false, error: "offline" };
        }
      }
    },
    document: {
      documentElement: {},
      createElement: makeNode,
      getElementById: (id) => nodes.get(id) || null,
      querySelector: () => host
    },
    MutationObserver: class {
      constructor(callback) { mutate = callback; }
      observe() {}
    }
  });

  for (let i = 0; i < 20; i += 1) {
    mutate();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(scans, 1);
});

test("content script parses GitHub repository and file routes", () => {
  const context = loadContentScript("/openai/openai-python/blob/main/src/index.ts");

  assert.deepEqual(plain(context.parseGitHubRepo("/openai/openai-python")), {
    owner: "openai",
    repo: "openai-python",
    branch: ""
  });
  assert.deepEqual(plain(context.parseGitHubRepo("/owner/repo.with.dots")), {
    owner: "owner",
    repo: "repo.with.dots",
    branch: ""
  });
  assert.deepEqual(plain(context.parseGitHubRepo("/owner/repo/tree/develop")), {
    owner: "owner",
    repo: "repo",
    branch: "develop"
  });
  assert.deepEqual(plain(context.parseGitHubRepo("/owner/repo/blob/feature-x/src/app.ts")), {
    owner: "owner",
    repo: "repo",
    branch: "feature-x"
  });
  assert.equal(
    context.parseGitHubFilePath("/openai/openai-python/blob/main/src/index.ts"),
    "src/index.ts"
  );
  assert.equal(context.parseGitHubRepo("/settings/profile"), null);
});

function loadBackground(overrides = {}) {
  const storage = {};
  let listener = null;
  const context = {
    console,
    fetch: overrides.fetch,
    setTimeout,
    clearTimeout,
    chrome: {
      runtime: {
        onMessage: {
          addListener(callback) {
            listener = callback;
          }
        }
      },
      storage: {
        local: {
          async get(keys) {
            return keys.reduce((values, key) => {
              if (Object.prototype.hasOwnProperty.call(storage, key)) {
                values[key] = storage[key];
              }
              return values;
            }, {});
          },
          async set(values) {
            Object.assign(storage, values);
          }
        }
      }
    }
  };

  vm.runInNewContext(readExtensionFile("background.js"), context);
  assert.equal(typeof listener, "function");
  return { listener, storage };
}

function loadContentScript(pathname) {
  const context = {
    console,
    setTimeout,
    clearTimeout,
    location: { pathname, search: "" },
    window: { setTimeout, clearTimeout },
    chrome: {
      runtime: {
        sendMessage: async () => ({ ok: true, result: null })
      }
    },
    document: {
      documentElement: {},
      getElementById: () => null,
      querySelector: () => null
    },
    MutationObserver: class {
      observe() {}
    }
  };

  vm.runInNewContext(readExtensionFile("content.js"), context);
  return context;
}

function send(listener, message) {
  return new Promise((resolve) => {
    listener(message, {}, resolve);
  });
}

function readExtensionFile(file) {
  return fs.readFileSync(path.join(root, "extension", file), "utf8");
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}
