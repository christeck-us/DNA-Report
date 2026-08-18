/**
 * DNA-Report | MiADNdice — App Orchestrator
 * Version 1.0.0
 *
 * Controls the full pipeline from file read → engine execution → report render.
 * Runs exclusively on report.html.
 */

'use strict';

class App {

  constructor() {
    this.parser = new DNAParser();
    this.results = {
      parsed: [],       // Array of parsed results (1 or 2 files)
      ydna: null,
      mtdna: null,
      health: null,
      neanderthal: null,
      narrative: null,
      crossValidation: null,
      userInfo: {}
    };
    this.lang = 'es';
    this.dataCache = {};
  }

  // ═══════════════════════════════════════════════
  // INITIALIZATION
  // ═══════════════════════════════════════════════

  async init() {
    // Recover user info from sessionStorage
    try {
      const userJson = sessionStorage.getItem('dna-user');
      if (userJson) {
        this.results.userInfo = JSON.parse(userJson);
        this.lang = this.results.userInfo.lang || 'es';
      }
    } catch (e) { /* noop */ }

    // Setup language
    document.documentElement.setAttribute('lang', this.lang);
    document.documentElement.setAttribute('data-lang', this.lang);

    this._updateLangUI(this.lang);

    // Recover files from IndexedDB
    const files = await this._recoverFiles();
    if (!files || files.length === 0) {
      this._showError(
        this.lang === 'es'
          ? 'No se encontraron archivos. Vuelve a la página principal y sube tu archivo raw.'
          : 'No files found. Go back to the main page and upload your raw file.'
      );
      return;
    }

    // Run the pipeline
    await this.runPipeline(files);
  }

  // ═══════════════════════════════════════════════
  // FILE RECOVERY (from IndexedDB)
  // ═══════════════════════════════════════════════

  async _recoverFiles() {
    try {
      const db = await this._openDB();
      const tx = db.transaction('files', 'readonly');
      const store = tx.objectStore('files');

      const file1Promise = new Promise((resolve) => {
        const req = store.get('file1');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });

      const file2Promise = new Promise((resolve) => {
        const req = store.get('file2');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });

      const results = await Promise.all([file1Promise, file2Promise]);
      db.close();
      return results.filter(Boolean);
    } catch (e) {
      console.warn('IndexedDB recovery failed, trying sessionStorage fallback:', e);
      return this._recoverFilesFromSession();
    }
  }

  _recoverFilesFromSession() {
    try {
      const data = sessionStorage.getItem('dna-file-content');
      if (data) {
        const parsed = JSON.parse(data);
        const files = [];
        if (parsed.file1) files.push(parsed.file1);
        if (parsed.file2) files.push(parsed.file2);
        return files;
      }
    } catch (e) { /* noop */ }
    return [];
  }

  _openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('DNAReportDB', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  static detectEncoding(buffer, fileName = '') {
    const bytes = new Uint8Array(buffer);
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return 'UTF-16LE';
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return 'UTF-16BE';
    if (fileName.toLowerCase().includes('myheritage')) return 'UTF-16LE';
    if (bytes.length >= 4 && bytes[1] === 0x00 && bytes[3] === 0x00) return 'UTF-16LE';
    return 'UTF-8';
  }

  // Static method called from index.html to store files before navigation
  static async storeFiles(fileObj1, fileObj2) {
    const readFile = (file) => {
      return new Promise((resolve) => {
        const headerReader = new FileReader();
        headerReader.onload = (he) => {
          const encoding = App.detectEncoding(he.target.result, file.name);
          const reader = new FileReader();
          reader.onload = (e) => {
            resolve({
              name: file.name,
              size: file.size,
              content: e.target.result,
              encoding: encoding
            });
          };
          reader.onerror = () => resolve(null);
          reader.readAsText(file, encoding);
        };
        headerReader.onerror = () => resolve(null);
        headerReader.readAsArrayBuffer(file.slice(0, 1024));
      });
    };

    const file1Data = fileObj1 ? await readFile(fileObj1.file) : null;
    const file2Data = fileObj2 ? await readFile(fileObj2.file) : null;

    // Store in IndexedDB (handles large files >5MB)
    try {
      const openReq = indexedDB.open('DNAReportDB', 1);
      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files');
        }
      };
      openReq.onsuccess = () => {
        const db = openReq.result;
        const tx = db.transaction('files', 'readwrite');
        const store = tx.objectStore('files');
        if (file1Data) store.put(file1Data, 'file1');
        if (file2Data) store.put(file2Data, 'file2');
        tx.oncomplete = () => db.close();
      };
    } catch (e) {
      console.warn('IndexedDB failed:', e);
      alert('Error: No se pudo guardar el archivo en el almacenamiento local (IndexedDB falló). Por favor, asegúrate de no estar en modo incógnito estricto y de tener espacio disponible.');
    }
  }

  // ═══════════════════════════════════════════════
  // PIPELINE
  // ═══════════════════════════════════════════════

  // ═══════════════════════════════════════════════
  // PIPELINE (Web Worker with Main Thread Fallback)
  // ═══════════════════════════════════════════════

  async runPipeline(files) {
    if (window.Worker && window.location.protocol !== 'file:') {
      try {
        await this._runPipelineWorker(files);
        return;
      } catch (err) {
        console.warn('Web Worker execution failed or blocked, falling back to main thread:', err);
      }
    }
    await this._runPipelineMainThread(files);
  }

  _runPipelineWorker(files) {
    return new Promise((resolve, reject) => {
      const progressEl = document.getElementById('report-progress');
      const reportEl = document.getElementById('report-container');
      const workerUrl = `${this._getBasePath()}js/workers/dna-worker.js`;

      let worker;
      try {
        worker = new Worker(workerUrl);
      } catch (err) {
        return reject(err);
      }

      worker.onmessage = (e) => {
        const { type, step, stepKey, results, error } = e.data;

        if (type === 'progress') {
          this._setProgress(step, stepKey);
        } else if (type === 'complete') {
          worker.terminate();
          this.results = results;

          // Render
          this._setProgress(8, 'render');
          if (progressEl) progressEl.style.display = 'none';
          if (reportEl) reportEl.style.display = '';

          const renderer = new ReportRenderer(this.results, this.lang);
          renderer.render(reportEl);
          resolve();
        } else if (type === 'error') {
          worker.terminate();
          reject(new Error(error || 'Worker error'));
        }
      };

      worker.onerror = (err) => {
        worker.terminate();
        reject(err);
      };

      worker.postMessage({
        type: 'run_pipeline',
        files: files,
        lang: this.lang,
        basePath: this._getBasePath(),
        userInfo: this.results.userInfo
      });
    });
  }

  async _runPipelineMainThread(files) {
    const progressEl = document.getElementById('report-progress');
    const reportEl = document.getElementById('report-container');

    try {
      // ── Step 1: Parse ──
      this._setProgress(1, 'parse');
      for (const fileData of files) {
        const parsed = this.parser.parse(fileData.content, fileData.name);
        this.results.parsed.push({ ...parsed, fileName: fileData.name, fileSize: fileData.size });
      }
      await this._delay(200);

      // ── Step 2: Load data files ──
      this._setProgress(2, 'data');
      await this._loadDataFiles();
      await this._delay(100);

      // ── Step 3: Y-DNA Classification ──
      this._setProgress(3, 'ydna');
      const primaryParsed = this.results.parsed[0];
      const ySnpMap = this._buildLookupMap(primaryParsed, 'Y');
      const yEngine = new YDNAEngine(this.dataCache.ytree);
      this.results.ydna = yEngine.classify(ySnpMap);
      await this._delay(200);

      // ── Step 4: mtDNA Classification ──
      this._setProgress(4, 'mtdna');
      const mtSnpMap = this._buildLookupMap(primaryParsed, 'MT');
      const mtEngine = new MtDNAEngine(this.dataCache.mtree);
      this.results.mtdna = mtEngine.classify(mtSnpMap);
      await this._delay(200);

      // ── Step 5: Health Analysis ──
      this._setProgress(5, 'health');
      const allSnpMap = this._buildFullLookupMap(primaryParsed);
      const healthEngine = new HealthEngine(this.dataCache.healthPanel);
      this.results.health = healthEngine.analyze(allSnpMap);

      // Cross-validation / One-to-One Comparison if 2 files
      if (this.results.parsed.length >= 2) {
        if (typeof ComparisonEngine !== 'undefined') {
          const compEngine = new ComparisonEngine();
          this.results.comparison = compEngine.compare(this.results.parsed[0], this.results.parsed[1]);
        }
      }
      await this._delay(200);

      // ── Step 6: Neanderthal ──
      this._setProgress(6, 'neanderthal');
      const neanEngine = new NeanderthalEngine(this.dataCache.neanderthalSnps);
      this.results.neanderthal = neanEngine.analyze(allSnpMap);
      await this._delay(200);

      // ── Step 6.5: Endogamy (ROH) ──
      if (typeof ROHEngine !== 'undefined') {
        const rohEngine = new ROHEngine(this.dataCache.geneticMap);
        this.results.roh = rohEngine.run(primaryParsed);
      }

      // ── Step 6.7: Admixture ──
      if (typeof AdmixtureEngine !== 'undefined' && this.dataCache.admixtureK36) {
        const admixtureEngine = new AdmixtureEngine(this.dataCache.admixtureK36);
        this.results.admixture = admixtureEngine.analyze(allSnpMap);
      }

      // ── Step 7: Narrative ──
      this._setProgress(7, 'narrative');
      const narrativeEngine = new NarrativeEngine(this.dataCache.haplogroupHistory);
      this.results.narrative = narrativeEngine.generateTimeline(
        this.results.ydna,
        this.results.mtdna,
        this.results.health,
        this.results.neanderthal,
        this.results.userInfo
      );
      this.results.summary = {
        es: narrativeEngine.generateSummary(this.results, 'es'),
        en: narrativeEngine.generateSummary(this.results, 'en')
      };
      await this._delay(200);

      // ── Step 8: Render ──
      this._setProgress(8, 'render');
      if (progressEl) progressEl.style.display = 'none';
      if (reportEl) reportEl.style.display = '';

      const renderer = new ReportRenderer(this.results, this.lang);
      renderer.render(reportEl);

    } catch (error) {
      console.error('Pipeline error:', error);
      this._showError(
        this.lang === 'es'
          ? `Error durante el análisis: ${error.message}`
          : `Error during analysis: ${error.message}`,
        error
      );
    }
  }

  // ═══════════════════════════════════════════════
  // DATA LOADING
  // ═══════════════════════════════════════════════

  async _loadDataFiles() {
    const base = this._getBasePath();
    const loads = [
      this._fetchJSON(`${base}data/ytree.json`).then(d => this.dataCache.ytree = d),
      this._fetchJSON(`${base}data/mtree.json`).then(d => this.dataCache.mtree = d),
      this._fetchJSON(`${base}data/health-panel.json`).then(d => this.dataCache.healthPanel = d),
      this._fetchJSON(`${base}data/neanderthal-snps.json`).then(d => this.dataCache.neanderthalSnps = d),
      this._fetchJSON(`${base}data/haplogroup-history.json`).then(d => this.dataCache.haplogroupHistory = d),
      this._fetchJSON(`${base}data/admixture-k36.json`).then(d => this.dataCache.admixtureK36 = d).catch(() => console.warn('Admixture base data missing')),
      this._fetchJSON(`${base}data/genetic-map-lite.json`).then(d => this.dataCache.geneticMap = d).catch(() => console.warn('Genetic map data missing')),
    ];
    await Promise.all(loads);
  }

  async _fetchJSON(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Failed to load ${url}: ${resp.status}`);
    return resp.json();
  }

  _getBasePath() {
    // Determine relative path from current page location
    const path = window.location.pathname;
    if (path.endsWith('/report.html') || path.endsWith('\\report.html')) {
      return './';
    }
    return './';
  }

  // ═══════════════════════════════════════════════
  // HELPERS
  // ═══════════════════════════════════════════════

  /**
   * Build lookup Map for a specific chromosome.
   * Keys: rsid (lowercase) and "CHR:POS" position key.
   */
  _buildLookupMap(parsedData, chromosome) {
    const map = new Map();
    const chrSNPs = parsedData.chromosomes.get(chromosome) || [];
    for (const snp of chrSNPs) {
      if (snp.rsid) map.set(snp.rsid.toLowerCase(), snp);
      map.set(`${chromosome}:${snp.position}`, snp);
    }
    return map;
  }

  /**
   * Build a full lookup Map across ALL chromosomes (for health/neanderthal).
   */
  _buildFullLookupMap(parsedData) {
    const map = new Map();
    if (parsedData.snpMap instanceof Map) {
      // Use the parser's built-in map
      for (const [key, snp] of parsedData.snpMap) {
        map.set(key, snp);
      }
    } else {
      // Fallback: iterate all snps
      for (const snp of (parsedData.snps || [])) {
        if (snp.rsid) map.set(snp.rsid.toLowerCase(), snp);
      }
    }
    return map;
  }

  _delay(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  _setProgress(step, label) {
    const totalSteps = 8;
    const pct = Math.round((step / totalSteps) * 100);
    const bar = document.getElementById('pipeline-progress-fill');
    const pctEl = document.getElementById('pipeline-progress-pct');
    const labelEl = document.getElementById('pipeline-step-label');

    if (bar) bar.style.width = pct + '%';
    if (pctEl) pctEl.textContent = pct + '%';

    const labels = {
      es: {
        parse: 'Parseando archivos…',
        data: 'Cargando bases de datos…',
        ydna: 'Clasificando haplogrupo Y-DNA…',
        mtdna: 'Clasificando haplogrupo mtDNA…',
        health: 'Analizando marcadores de salud…',
        neanderthal: 'Calculando ADN neandertal…',
        narrative: 'Generando narrativa histórica…',
        render: 'Renderizando reporte…'
      },
      en: {
        parse: 'Parsing files…',
        data: 'Loading databases…',
        ydna: 'Classifying Y-DNA haplogroup…',
        mtdna: 'Classifying mtDNA haplogroup…',
        health: 'Analyzing health markers…',
        neanderthal: 'Calculating Neanderthal DNA…',
        narrative: 'Generating historical narrative…',
        render: 'Rendering report…'
      }
    };

    if (labelEl) {
      labelEl.textContent = (labels[this.lang] || labels.es)[label] || label;
    }
  }

  _showError(msg, errorObj = null) {
    const reportEl = document.getElementById('report-container');
    const progressEl = document.getElementById('report-progress');
    if (progressEl) progressEl.style.display = 'none';

    if (reportEl) {
      reportEl.style.display = '';
      reportEl.innerHTML = `
        <div style="text-align:center; padding:var(--space-2xl) var(--space-md); max-width:800px; margin:0 auto;">
          <div style="font-size:3rem; margin-bottom:var(--space-md);">⚠️</div>
          <h2 style="color:var(--accent-red); margin-bottom:var(--space-md);">${msg}</h2>
          ${errorObj && errorObj.stack ? `<pre style="text-align:left; background:#1a1a1a; padding:15px; overflow-x:auto; font-size:12px; color:#ff8888; border-radius:8px; margin-bottom:var(--space-lg);">${errorObj.stack}</pre>` : ''}
          <a href="index.html" class="btn btn--primary">
            ${this.lang === 'es' ? '← Volver al inicio' : '← Back to home'}
          </a>
        </div>
      `;
    } else {
      alert(msg);
    }
  }

  _updateLangUI(lang) {
    document.querySelectorAll('[data-lang-es]').forEach(el => {
      el.style.display = lang === 'es' ? '' : 'none';
    });
    document.querySelectorAll('[data-lang-en]').forEach(el => {
      el.style.display = lang === 'en' ? '' : 'none';
    });
  }
}

// ═══════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════
if (typeof window !== 'undefined') {
  window.App = App;
}
