"use strict";

(function () {
  var hashCache = Object.create(null);

  function t(key, fallback) {
    if (typeof dirdeck !== "undefined" && typeof dirdeck.t === "function") {
      return dirdeck.t(key, fallback);
    }
    return fallback !== undefined ? fallback : key;
  }

  function fmt(template, vars) {
    var out = String(template);
    if (!vars) return out;
    var keys = Object.keys(vars);
    for (var i = 0; i < keys.length; i++) {
      out = out.split("{" + keys[i] + "}").join(String(vars[keys[i]]));
    }
    return out;
  }

  function isChecksumManifestFile(item) {
    var ext = String(item.extension || "").toLowerCase();
    var lower = String(item.name || "").toLowerCase();
    return ext === "sha256" || ext === "sha256sum" || lower === "sha256sums" || lower === "checksums.txt";
  }

  function hashCached(item) {
    if (Object.prototype.hasOwnProperty.call(hashCache, item.path)) return hashCache[item.path];
    dirdeck.checkCancelled();
    if (/[\\\r\n]/.test(item.name)) {
      throw new Error(t("error.badFileName", "Unsupported characters in file name."));
    }
    var digest = dirdeck.hash.digestFile("sha256", item.path).toLowerCase();
    hashCache[item.path] = digest;
    return digest;
  }

  function extractHexDigest(raw) {
    var cleaned = String(raw || "").trim();
    if (!cleaned) return "";
    var match = cleaned.match(/\b([0-9a-fA-F]{64})\b/);
    if (match) return match[1].toLowerCase();
    var compact = cleaned.replace(/[\s:-]+/g, "");
    if (/^[0-9a-fA-F]{64}$/.test(compact)) return compact.toLowerCase();
    return null; // non-empty but malformed
  }

  function parseChecksumFile(text) {
    var lines = String(text || "").replace(/^\uFEFF/, "").split(/\r\n?|\n/);
    var entries = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === "#") continue;
      var m = line.match(/^([0-9a-fA-F]{64})\s+[* ]?(.+)$/);
      if (m) entries.push({ expected: m[1].toLowerCase(), name: m[2].trim() });
    }
    return entries;
  }

  function defaultValues() {
    return {
      expectedHash: "",
      uppercase: false
    };
  }

  function normalizeValues(raw) {
    var s = raw && typeof raw === "object" ? raw : {};
    return {
      expectedHash: typeof s.expectedHash === "string" ? s.expectedHash.slice(0, 256) : "",
      uppercase: Boolean(s.uppercase)
    };
  }

  function buildSchema(isSingle, isBatchVerify) {
    var fields = [];
    if (isSingle && !isBatchVerify) {
      fields.push({
        id: "expectedHash",
        kind: "text",
        label: t("field.expected", "Official SHA-256 to Verify"),
        placeholder: t("field.expected.placeholder", "Paste 64-char SHA-256 (or full shasum line)"),
        help: t("field.expected.help", "Optional. Instantly checks whether the file matches."),
        defaultValue: ""
      });
    }
    fields.push({
      id: "uppercase",
      kind: "toggle",
      label: t("field.uppercase", "Uppercase Hex"),
      defaultValue: false
    });
    return {
      sections: [
        {
          id: "verify",
          title: t("section.verify", "Checksum & Verification"),
          fields: fields
        }
      ]
    };
  }

  function buildBundle(items, values) {
    var manifestItems = [];
    var dataItems = [];
    for (var i = 0; i < items.length; i++) {
      if (isChecksumManifestFile(items[i])) manifestItems.push(items[i]);
      else dataItems.push(items[i]);
    }

    var formatHex = function (h) { return values.uppercase ? h.toUpperCase() : h.toLowerCase(); };

    // Mode 1: Batch verification (.sha256 + data files selected together)
    if (manifestItems.length === 1 && dataItems.length >= 1) {
      var parsed = parseChecksumFile(dirdeck.files.readText(manifestItems[0].path, 1024 * 1024));
      var byName = Object.create(null);
      for (var d = 0; d < dataItems.length; d++) byName[dataItems[d].name] = dataItems[d];

      var passed = 0, failed = 0, missing = 0;
      var lines = [];
      for (var p = 0; p < parsed.length; p++) {
        dirdeck.checkCancelled();
        var rec = parsed[p];
        var target = byName[rec.name];
        if (!target) {
          missing++;
          lines.push("[SKIP]  " + rec.name + "  (" + t("batch.notSelected", "not selected") + ")");
          continue;
        }
        var actual = hashCached(target);
        if (actual === rec.expected) {
          passed++;
          lines.push("[PASS]  " + rec.name + "  " + formatHex(actual));
        } else {
          failed++;
          lines.push("[FAIL]  " + rec.name + "\n        expected: " + formatHex(rec.expected) + "\n        actual:   " + formatHex(actual));
        }
      }
      var report = lines.join("\n") + "\n";
      var badges = [
        { label: t("badge.pass", "Verified"), value: String(passed), tone: passed > 0 ? "success" : "neutral" },
        { label: t("badge.fail", "Mismatch"), value: String(failed), tone: failed > 0 ? "error" : "neutral" }
      ];
      if (missing > 0) badges.push({ label: t("badge.skipped", "Not Selected"), value: String(missing), tone: "neutral" });
      return {
        isBatchVerify: true,
        outputText: report,
        preview: { kind: "textPreview", text: report, language: "text", copyable: true },
        statusBadges: badges,
        footerSummary: failed > 0
          ? fmt(t("footer.batchFail", "{failed} mismatch(es) · {passed} verified"), { failed: failed, passed: passed })
          : fmt(t("footer.batchPass", "All {passed} selected file(s) verified"), { passed: passed })
      };
    }

    // Mode 2 & 3: Compute SHA-256 for selected file(s) + single-file live verification
    var computed = [];
    for (var k = 0; k < items.length; k++) {
      var item = items[k];
      computed.push({ name: item.name, hash: hashCached(item) });
    }
    var listText = computed.map(function (c) { return formatHex(c.hash) + "  " + c.name; }).join("\n") + "\n";

    if (items.length === 1) {
      var single = computed[0];
      var expected = extractHexDigest(values.expectedHash);
      var rows = [
        { key: t("kv.file", "File"), value: single.name, copyable: true },
        { key: "SHA-256", value: formatHex(single.hash), copyable: true }
      ];
      var statusBadges = [{ label: "SHA-256", value: t("badge.computed", "Ready"), tone: "info" }];
      var footerSummary = t("footer.singleReady", "Paste an official SHA-256 on the right to verify integrity.");

      if (expected === null) {
        rows.push({ key: t("kv.verify", "Verification"), value: t("verify.invalidFormat", "Expected checksum must be 64 hex characters."), copyable: false });
        statusBadges = [{ label: t("badge.verify", "Verify"), value: t("badge.invalid", "Invalid Format"), tone: "warning" }];
        footerSummary = t("verify.invalidFormat", "Expected checksum must be 64 hex characters.");
      } else if (expected) {
        var matched = expected === single.hash;
        rows.push({
          key: t("kv.verify", "Verification"),
          value: matched
            ? t("verify.match", "✓ Verified Match — file is intact and unmodified.")
            : t("verify.mismatch", "✗ Checksum Mismatch — file may be corrupted or altered."),
          copyable: false
        });
        statusBadges = [{
          label: t("badge.verify", "Verify"),
          value: matched ? t("badge.match", "Match") : t("badge.mismatch", "Mismatch"),
          tone: matched ? "success" : "error"
        }];
        footerSummary = matched
          ? t("footer.match", "Checksum matches exactly.")
          : t("footer.mismatch", "Checksum does NOT match!");
      }

      return {
        isBatchVerify: false,
        outputText: listText,
        copySingleHash: formatHex(single.hash),
        preview: { kind: "kvList", rows: rows, copyAllText: listText },
        statusBadges: statusBadges,
        footerSummary: footerSummary
      };
    }

    return {
      isBatchVerify: false,
      outputText: listText,
      preview: { kind: "textPreview", text: listText, language: "text", copyable: true },
      statusBadges: [{ label: t("badge.files", "Files"), value: String(computed.length), tone: "success" }],
      footerSummary: fmt(t("footer.list", "Computed SHA-256 for {count} files"), { count: computed.length })
    };
  }

  var plugin = {
    prepare: function (ctx) {
      var items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
      var values = defaultValues();
      var bundle = buildBundle(items, values);
      return {
        mode: "studio",
        title: t("title", "Checksum Verify"),
        subtitle: items.length === 1 ? items[0].name : fmt(t("subtitle.multi", "{count} files"), { count: items.length }),
        size: { width: 920, height: 560 },
        initialValues: values,
        schema: buildSchema(items.length === 1, bundle.isBatchVerify),
        studioLayout: "split",
        preview: bundle.preview,
        statusBadges: bundle.statusBadges,
        footerSummary: bundle.footerSummary,
        actions: [
          { id: "copy", title: t("action.copy", "Copy"), systemImage: "doc.on.doc", role: "secondary", closesOnSuccess: false },
          { id: "save", title: t("action.save", "Save .sha256"), systemImage: "square.and.arrow.down", role: "primary", closesOnSuccess: true }
        ]
      };
    },
    renderPreview: function (ctx) {
      dirdeck.checkCancelled();
      var bundle = buildBundle(ctx.items || [], normalizeValues(ctx.values));
      return { preview: bundle.preview, statusBadges: bundle.statusBadges, footerSummary: bundle.footerSummary };
    },
    handleAction: function (ctx) {
      dirdeck.checkCancelled();
      var items = ctx.items || [];
      var bundle = buildBundle(items, normalizeValues(ctx.values));
      if (ctx.actionId === "copy") {
        return {
          ok: true,
          message: t("status.copied", "Copied checksum to clipboard."),
          copiedText: bundle.copySingleHash || bundle.outputText,
          keepOpen: true
        };
      }
      var ext = bundle.isBatchVerify ? "-verify.txt" : ".sha256";
      var fileName = (items[0].stem || "checksums") + ext;
      var staged = dirdeck.files.writeStagedText("output" + ext, bundle.outputText);
      return {
        ok: true,
        message: fmt(t("status.saved", "Saved {name}."), { name: fileName }),
        outputs: [{ stagedPath: staged.stagedPath, targetName: fileName }],
        keepOpen: false
      };
    }
  };

  globalThis.dirdeckPlugin = plugin;
  if (typeof module !== "undefined" && module.exports) module.exports = plugin;
})();
