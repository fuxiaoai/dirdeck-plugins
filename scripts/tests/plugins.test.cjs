// Local functional tests for reviewed source only. Never load pull request code with secrets.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

function loadPlugin(slug, options = {}) {
  const dir = join(__dirname, '../../plugins/com.dirdeck.community.' + slug);
  const locale = options.locale || 'en';
  const localePath = join(dir, 'locales', locale + '.json');
  const enPath = join(dir, 'locales', 'en.json');
  const locMap = existsSync(localePath) ? JSON.parse(readFileSync(localePath, 'utf8')) : {};
  const enMap = existsSync(enPath) ? JSON.parse(readFileSync(enPath, 'utf8')) : {};
  const storage = Object.assign({}, options.storage || {});
  const staged = {};
  const files = options.files || {};
  const dirs = options.dirs || {};
  const docs = options.docs || {};
  const images = options.images || {};

  const dirdeck = {
    t: (key, fallback) => (locMap[key] ?? enMap[key] ?? fallback ?? key),
    checkCancelled() {},
    progress() {},
    log() {},
    files: {
      readText: path => {
        if (!(path in files)) throw new Error('Missing file ' + path);
        return files[path];
      },
      listDirectory: (path, opts) => {
        const list = dirs[path] || [];
        return list.filter(e => {
          if (opts && opts.includeHidden === false && e.name.startsWith('.')) return false;
          if (opts && opts.recursive === false && String(e.relativePath || e.name).includes('/')) return false;
          return true;
        });
      },
      writeStagedText: (rel, text) => {
        staged[rel] = text;
        return {stagedPath: '/staging/' + rel, byteSize: Buffer.byteLength(text)};
      }
    },
    doc: {
      extractLayout: path => {
        if (!(path in docs)) throw new Error('Missing doc ' + path);
        const text = String(docs[path] ?? '');
        return {sourceKind: 'pdf-text', pageCount: 1, hasTextLayer: Boolean(text), text, pages: []};
      }
    },
    hash: {
      digest: (algorithm, text) => crypto.createHash(String(algorithm || 'sha256').toLowerCase()).update(text).digest('hex'),
      digestFile: (algorithm, path) => crypto.createHash(String(algorithm || 'sha256').toLowerCase()).update(files[path] ?? '').digest('hex')
    },
    image: {
      info: path => images[path] || {width: 800, height: 600, format: 'png', hasAlpha: false, byteSize: 1024}
    },
    storage: {
      get: k => storage[k],
      set: (k, v) => { storage[k] = v; },
      remove: k => { delete storage[k]; }
    }
  };

  const context = vm.createContext({dirdeck}, {codeGeneration: {strings: false, wasm: false}});
  const source = readFileSync(join(dir, 'main.js'), 'utf8');
  vm.runInContext(source, context, {timeout: 1500});
  return {plugin: context.dirdeckPlugin, staged, storage};
}

test('folder-diff spots only-A, only-B, size changes, and exact SHA-256 silent edits', () => {
  const {plugin, staged} = loadPlugin('folder-diff', {
    dirs: {
      '/A': [
        {path: '/A/same.txt', relativePath: 'same.txt', name: 'same.txt', isDirectory: false, size: 4},
        {path: '/A/silent.txt', relativePath: 'silent.txt', name: 'silent.txt', isDirectory: false, size: 4},
        {path: '/A/onlyA.txt', relativePath: 'onlyA.txt', name: 'onlyA.txt', isDirectory: false, size: 10}
      ],
      '/B': [
        {path: '/B/same.txt', relativePath: 'same.txt', name: 'same.txt', isDirectory: false, size: 4},
        {path: '/B/silent.txt', relativePath: 'silent.txt', name: 'silent.txt', isDirectory: false, size: 4},
        {path: '/B/onlyB.txt', relativePath: 'onlyB.txt', name: 'onlyB.txt', isDirectory: false, size: 20}
      ]
    },
    files: {
      '/A/same.txt': 'aaaa', '/B/same.txt': 'aaaa',
      '/A/silent.txt': '1111', '/B/silent.txt': '2222'
    }
  });
  const items = [
    {path: '/A', name: 'BackupA', isDirectory: true},
    {path: '/B', name: 'BackupB', isDirectory: true}
  ];
  const fast = plugin.prepare({items, locale: 'en'});
  assert.match(fast.preview.text, /onlyA\.txt/);
  assert.match(fast.preview.text, /onlyB\.txt/);
  assert.doesNotMatch(fast.preview.text, /silent\.txt/);

  const exact = plugin.renderPreview({items, locale: 'en', values: {mode: 'exact', filter: 'diff'}});
  assert.match(exact.preview.text, /silent\.txt/);

  const csvOut = plugin.handleAction({items, locale: 'en', actionId: 'save', values: {mode: 'exact', reportFormat: 'csv'}});
  assert.equal(csvOut.ok, true);
  assert(staged['folder-diff.csv'].startsWith('\uFEFF'));
  assert.match(staged['folder-diff.csv'], /silent\.txt/);
});

test('search-inside-files searches text, PDF, and DOCX and supports paths-only output', () => {
  const {plugin} = loadPlugin('search-inside-files', {
    dirs: {
      '/Docs': [
        {path: '/Docs/Note.md', relativePath: 'Note.md', name: 'Note.md', isDirectory: false, size: 40},
        {path: '/Docs/Contract.pdf', relativePath: 'Contract.pdf', name: 'Contract.pdf', isDirectory: false, size: 200},
        {path: '/Docs/Photo.png', relativePath: 'Photo.png', name: 'Photo.png', isDirectory: false, size: 500}
      ]
    },
    files: {'/Docs/Note.md': 'Renewal clause confirmed.\nSecond line.'},
    docs: {'/Docs/Contract.pdf': 'Section 1\nAutomatic renewal clause applies.\nEnd'}
  });
  const items = [{path: '/Docs', name: 'Docs', isDirectory: true}];
  const prep = plugin.prepare({items, locale: 'en'});
  assert.equal(prep.preview.kind, 'banner');

  const res = plugin.handleAction({items, locale: 'en', actionId: 'search', values: {query: 'renewal clause', includeOffice: true}});
  assert.equal(res.ok, true);
  assert.equal(res.keepOpen, true);
  assert.match(res.updatedPreview.text, /Contract\.pdf/);
  assert.match(res.updatedPreview.text, /Note\.md/);

  const pathsOnly = plugin.renderPreview({items, locale: 'en', values: {query: 'renewal clause', includeOffice: true, outputMode: 'paths'}});
  assert.equal(pathsOnly.preview.text, '/Docs/Contract.pdf\n/Docs/Note.md\n');
});

test('batch-folders handles multi-column CSV, templates, numbering, sanitization, and saved templates', () => {
  const {plugin, storage} = loadPlugin('batch-folders', {
    files: {'/list.csv': '\uFEFFDept,Owner\r\n"Design, Brand",Ava\r\nOps/Admin,Ben\r\nDesign, Brand\r\n'}
  });
  const csvItems = [{path: '/list.csv', name: 'list.csv', extension: 'csv', size: 80}];
  const prep = plugin.prepare({items: csvItems, locale: 'en'});
  assert.equal(prep.initialValues.sourceMode, 'csv');
  const created = plugin.handleAction({
    items: csvItems, locale: 'en', actionId: 'create',
    values: {sourceMode: 'csv', csvColumn: '0', skipHeader: true, numbering: 'zero', sanitizeInvalid: true}
  });
  assert.equal(created.ok, true);
  assert.deepEqual(Array.from(created.createFolders), ['01_Design, Brand', '02_Ops-Admin', '03_Design']);

  const saved = plugin.handleAction({
    items: csvItems, locale: 'en', actionId: 'saveTemplate',
    values: {sourceMode: 'csv', csvColumn: '0', skipHeader: true, numbering: 'none', sanitizeInvalid: true}
  });
  assert.equal(saved.ok, true);

  // Save template and verify built-in project template + saved personal template on folder background
  const bg = loadPlugin('batch-folders', {storage});
  const bgPrep = bg.plugin.prepare({items: [], locale: 'zh-Hans'});
  assert(bgPrep.schema.sections[0].fields[0].options.some(o => o.value === 'saved'));
  const proj = bg.plugin.handleAction({items: [], locale: 'zh-Hans', actionId: 'create', values: {template: 'project'}});
  assert.equal(proj.createFolders.length, 5);
  assert.equal(proj.createFolders[0], '01_需求文档');
  const fromSaved = bg.plugin.handleAction({items: [], locale: 'en', actionId: 'create', values: {template: 'saved'}});
  assert.deepEqual(Array.from(fromSaved.createFolders), ['Design, Brand', 'Ops-Admin', 'Design']);

  // Strict rejection when sanitizeInvalid is false
  assert.throws(() => bg.plugin.handleAction({
    items: [], locale: 'en', actionId: 'create',
    values: {template: 'custom', names: 'bad/name', sanitizeInvalid: false}
  }));
});

test('folder-tree renders tree, Excel CSV manifest, and clean paths list', () => {
  const {plugin, staged} = loadPlugin('folder-tree', {
    dirs: {
      '/Work': [
        {path: '/Work/Sub', relativePath: 'Sub', name: 'Sub', isDirectory: true, size: 0},
        {path: '/Work/Sub/Spec.pdf', relativePath: 'Sub/Spec.pdf', name: 'Spec.pdf', isDirectory: false, size: 2048},
        {path: '/Work/Readme.md', relativePath: 'Readme.md', name: 'Readme.md', isDirectory: false, size: 512}
      ]
    }
  });
  const items = [{path: '/Work', name: 'Work', stem: 'Work', isDirectory: true}];
  const prep = plugin.prepare({items, locale: 'en'});
  assert.match(prep.preview.text, /├── Sub\//);
  assert.match(prep.preview.text, /Spec\.pdf/);

  const paths = plugin.renderPreview({items, locale: 'en', values: {mode: 'paths', pathStyle: 'full'}});
  assert.equal(paths.preview.text, '/Work/Readme.md\n/Work/Sub/Spec.pdf\n');

  const csv = plugin.handleAction({items, locale: 'en', actionId: 'save', values: {mode: 'manifest', manifestFormat: 'csv'}});
  assert.equal(csv.ok, true);
  assert(staged['output-manifest.csv'].startsWith('\uFEFF'));
  assert.match(staged['output-manifest.csv'], /Spec\.pdf/);
});

test('file-diff diffs both plain text and Word/PDF documents and supports swap', () => {
  const {plugin} = loadPlugin('file-diff', {
    docs: {
      '/v1.docx': 'Section 1\nNet 45 days\nFooter',
      '/v2.docx': 'Section 1\nNet 15 days\nLate fee 1.5%\nFooter'
    }
  });
  const items = [
    {path: '/v1.docx', name: 'v1.docx', stem: 'v1', extension: 'docx'},
    {path: '/v2.docx', name: 'v2.docx', stem: 'v2', extension: 'docx'}
  ];
  const prep = plugin.prepare({items, locale: 'en'});
  assert.match(prep.preview.text, /- Net 45 days/);
  assert.match(prep.preview.text, /\+ Net 15 days/);
  assert.match(prep.preview.text, /\+ Late fee 1\.5%/);

  const swapped = plugin.renderPreview({items, locale: 'en', values: {swapOrder: true}});
  assert.match(swapped.preview.text, /\+ Net 45 days/);
});

test('image-compare exposes size delta, swapOrder, and copyable summary', () => {
  const {plugin} = loadPlugin('image-compare', {
    images: {
      '/orig.png': {width: 1920, height: 1080, format: 'png', hasAlpha: true, byteSize: 4000000},
      '/opt.webp': {width: 1920, height: 1080, format: 'webp', hasAlpha: true, byteSize: 800000}
    }
  });
  const items = [
    {path: '/orig.png', name: 'orig.png', extension: 'png', size: 4000000},
    {path: '/opt.webp', name: 'opt.webp', extension: 'webp', size: 800000}
  ];
  const prep = plugin.prepare({items, locale: 'en'});
  assert.equal(prep.preview.kind, 'imageCompare');
  assert.equal(prep.preview.beforePath, '/orig.png');
  assert.match(prep.footerSummary, /-80%/);

  const swapped = plugin.renderPreview({items, locale: 'en', values: {swapOrder: true}});
  assert.equal(swapped.preview.beforePath, '/opt.webp');
  assert.match(swapped.footerSummary, /\+400%/);
});

test('hash-list verifies single official SHA-256 and batch .sha256 manifests', () => {
  const expectedA = crypto.createHash('sha256').update('hello').digest('hex');
  const expectedB = crypto.createHash('sha256').update('wrong').digest('hex');
  const {plugin} = loadPlugin('hash-list', {
    files: {
      '/a.dmg': 'hello',
      '/b.dmg': 'actual-b',
      '/release.sha256': expectedA + '  a.dmg\n' + expectedB + '  b.dmg\n'
    }
  });
  // Single file match & mismatch
  const single = [{path: '/a.dmg', name: 'a.dmg', stem: 'a', extension: 'dmg'}];
  const match = plugin.renderPreview({items: single, locale: 'en', values: {expectedHash: expectedA.toUpperCase()}});
  assert.equal(match.statusBadges[0].tone, 'success');
  const mismatch = plugin.renderPreview({items: single, locale: 'en', values: {expectedHash: '0'.repeat(64)}});
  assert.equal(mismatch.statusBadges[0].tone, 'error');

  // Batch verify mode
  const batch = [
    {path: '/release.sha256', name: 'release.sha256', stem: 'release', extension: 'sha256'},
    {path: '/a.dmg', name: 'a.dmg', stem: 'a', extension: 'dmg'},
    {path: '/b.dmg', name: 'b.dmg', stem: 'b', extension: 'dmg'}
  ];
  const batchRes = plugin.prepare({items: batch, locale: 'en'});
  assert.match(batchRes.preview.text, /\[PASS\]  a\.dmg/);
  assert.match(batchRes.preview.text, /\[FAIL\]  b\.dmg/);
});

test('image-inventory exports rich specs & EXIF CSV, supports folder recursion, hides GPS by default, and neutralizes CSV formulas', () => {
  const {plugin, staged} = loadPlugin('image-inventory', {
    dirs: {
      '/Shoot': [
        {path: '/Shoot/=Hero.jpg', relativePath: '=Hero.jpg', name: '=Hero.jpg', extension: 'jpg', isDirectory: false, size: 2048000},
        {path: '/Shoot/Sub/Banner.png', relativePath: 'Sub/Banner.png', name: 'Banner.png', extension: 'png', isDirectory: false, size: 512000},
        {path: '/Shoot/Notes.txt', relativePath: 'Notes.txt', name: 'Notes.txt', extension: 'txt', isDirectory: false, size: 120}
      ]
    },
    images: {
      '/Shoot/=Hero.jpg': {
        width: 4032, height: 3024, format: 'jpeg', hasAlpha: false, byteSize: 2048000,
        dpiWidth: 300, dpiHeight: 300, colorModel: 'RGB', colorProfile: 'Display P3', depth: 8, frameCount: 1,
        cameraMake: 'Apple', cameraModel: 'iPhone 16 Pro', lensModel: '24mm f/1.78',
        dateTimeOriginal: '2026:12:20 14:30:00', focalLength: 24, fNumber: 1.8, exposureTime: 0.008, iso: 64,
        hasGPS: true, gpsLatitude: 37.3349, gpsLongitude: -122.009
      },
      '/Shoot/Sub/Banner.png': {
        width: 1920, height: 1080, format: 'png', hasAlpha: true, byteSize: 512000,
        dpiWidth: 144, dpiHeight: 144, colorModel: 'RGB', colorProfile: 'sRGB', depth: 16, frameCount: 1
      }
    }
  });

  const folderItems = [{path: '/Shoot', name: 'Shoot', stem: 'Shoot', isDirectory: true}];
  const prep = plugin.prepare({items: folderItems, locale: 'en'});
  assert.equal(prep.mode, 'studio');
  // Both root and subfolder images included when includeSubfolders is true
  assert.match(prep.preview.text, /'=Hero\.jpg/);
  assert.match(prep.preview.text, /Sub\/Banner\.png/);
  assert.match(prep.preview.text, /Display P3/);
  assert.match(prep.preview.text, /iPhone 16 Pro/);
  assert.match(prep.preview.text, /1\/125s/);
  assert.doesNotMatch(prep.preview.text, /Notes\.txt/);
  // Privacy default: GPS columns omitted unless explicitly enabled
  assert.doesNotMatch(prep.preview.text, /37\.334900/);

  // Disabling includeSubfolders excludes Sub/Banner.png
  const topOnly = plugin.renderPreview({items: folderItems, locale: 'en', values: {includeSubfolders: false}});
  assert.match(topOnly.preview.text, /'=Hero\.jpg/);
  assert.doesNotMatch(topOnly.preview.text, /Sub\/Banner\.png/);

  // Enabling GPS includes uncorrupted numeric negative longitude (no leading apostrophe!)
  const withGPS = plugin.renderPreview({items: folderItems, locale: 'en', values: {includeGPS: true}});
  assert.match(withGPS.preview.text, /,37\.334900,-122\.009000\r?\n/);
  assert.doesNotMatch(withGPS.preview.text, /'-122\.009000/);

  // Export CSV has UTF-8 BOM and formula neutralization
  const exported = plugin.handleAction({items: folderItems, locale: 'en', actionId: 'save', values: {excelBom: true}});
  assert.equal(exported.ok, true);
  assert.equal(exported.outputs[0].targetName, 'Shoot-specs.csv');
  assert(staged['image-specs.csv'].startsWith('\uFEFF'));
  assert.match(staged['image-specs.csv'], /'=Hero\.jpg/);

  // Copy Markdown table (including GPS when opted in)
  const md = plugin.handleAction({items: folderItems, locale: 'en', actionId: 'copyMd', values: {includeGPS: true}});
  assert.equal(md.ok, true);
  assert.match(md.copiedText, /\| File \| Format \|/);
  assert.match(md.copiedText, /4032x3024/);
  assert.match(md.copiedText, /-122\.009000/);
});
