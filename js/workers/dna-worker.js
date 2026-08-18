/**
 * DNA-Report | MiADNdice — Web Worker Background Engine
 * Version 1.0.0
 *
 * Runs heavy parsing and haplogroup/health/neanderthal calculations in a background thread
 * to keep the UI completely smooth and responsive during processing of large DNA raw files.
 */

'use strict';

self.onmessage = async function (e) {
  const { type, files, lang, basePath } = e.data;

  if (type !== 'run_pipeline') return;

  try {
    // 1. Import necessary calculation engines
    const base = basePath || '../../';
    try {
      importScripts(
        `${base}js/parser.js`,
        `${base}js/ydna-engine.js`,
        `${base}js/mtdna-engine.js`,
        `${base}js/health-engine.js`,
        `${base}js/neanderthal-engine.js`,
        `${base}js/narrative-engine.js`
      );
      // Optional engines
      try { importScripts(`${base}js/comparison-engine.js`); } catch (err) { /* noop */ }
      try { importScripts(`${base}js/roh-engine.js`); } catch (err) { /* noop */ }
      try { importScripts(`${base}js/admixture-engine.js`); } catch (err) { /* noop */ }
    } catch (err) {
      throw new Error(`Worker importScripts failed: ${err.message}`);
    }

    const results = {
      parsed: [],
      ydna: null,
      mtdna: null,
      health: null,
      neanderthal: null,
      narrative: null,
      summary: null,
      comparison: null,
      roh: null,
      admixture: null,
      userInfo: e.data.userInfo || {}
    };

    // Helper to send progress back
    const reportProgress = (step, stepKey) => {
      self.postMessage({ type: 'progress', step, stepKey });
    };

    // ── Step 1: Parse Files ──
    reportProgress(1, 'parse');
    const parser = new DNAParser();
    for (const fileData of files) {
      const parsed = parser.parse(fileData.content, fileData.name);
      results.parsed.push({ ...parsed, fileName: fileData.name, fileSize: fileData.size });
    }

    // ── Step 2: Load Data Files ──
    reportProgress(2, 'data');
    const fetchJSON = async (url) => {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`Failed to load ${url}: ${resp.status}`);
      return resp.json();
    };

    const dataCache = {};
    const loads = [
      fetchJSON(`${base}data/ytree.json`).then(d => dataCache.ytree = d),
      fetchJSON(`${base}data/mtree.json`).then(d => dataCache.mtree = d),
      fetchJSON(`${base}data/health-panel.json`).then(d => dataCache.healthPanel = d),
      fetchJSON(`${base}data/neanderthal-snps.json`).then(d => dataCache.neanderthalSnps = d),
      fetchJSON(`${base}data/haplogroup-history.json`).then(d => dataCache.haplogroupHistory = d),
      fetchJSON(`${base}data/admixture-k36.json`).then(d => dataCache.admixtureK36 = d).catch(() => console.warn('Admixture base data missing')),
      fetchJSON(`${base}data/genetic-map-lite.json`).then(d => dataCache.geneticMap = d).catch(() => console.warn('Genetic map missing'))
    ];
    await Promise.all(loads);

    // Helpers to build SNP maps
    const buildLookupMap = (parsedData, chromosome) => {
      const map = new Map();
      const snpList = parsedData.chromosomes.get(chromosome) || [];
      for (const snp of snpList) {
        if (snp.rsid) map.set(snp.rsid.toLowerCase(), snp);
        map.set(`${chromosome}:${snp.position}`, snp);
      }
      return map;
    };

    const buildFullLookupMap = (parsedData) => {
      const map = new Map();
      for (const [chr, snpList] of parsedData.chromosomes.entries()) {
        for (const snp of snpList) {
          if (snp.rsid) map.set(snp.rsid.toLowerCase(), snp);
          map.set(`${chr}:${snp.position}`, snp);
        }
      }
      return map;
    };

    const primaryParsed = results.parsed[0];

    // ── Step 3: Y-DNA Classification ──
    reportProgress(3, 'ydna');
    const ySnpMap = buildLookupMap(primaryParsed, 'Y');
    const yEngine = new YDNAEngine(dataCache.ytree);
    results.ydna = yEngine.classify(ySnpMap);

    // ── Step 4: mtDNA Classification ──
    reportProgress(4, 'mtdna');
    const mtSnpMap = buildLookupMap(primaryParsed, 'MT');
    const mtEngine = new MtDNAEngine(dataCache.mtree);
    results.mtdna = mtEngine.classify(mtSnpMap);

    // ── Step 5: Health Analysis & Comparison ──
    reportProgress(5, 'health');
    const allSnpMap = buildFullLookupMap(primaryParsed);
    const healthEngine = new HealthEngine(dataCache.healthPanel);
    results.health = healthEngine.analyze(allSnpMap);

    if (results.parsed.length >= 2 && typeof ComparisonEngine !== 'undefined') {
      const compEngine = new ComparisonEngine();
      results.comparison = compEngine.compare(results.parsed[0], results.parsed[1]);
    }

    // ── Step 6: Neanderthal & Optional Engines ──
    reportProgress(6, 'neanderthal');
    const neanEngine = new NeanderthalEngine(dataCache.neanderthalSnps);
    results.neanderthal = neanEngine.analyze(allSnpMap);

    if (typeof ROHEngine !== 'undefined') {
      const rohEngine = new ROHEngine(dataCache.geneticMap);
      results.roh = rohEngine.run(primaryParsed);
    }

    if (typeof AdmixtureEngine !== 'undefined' && dataCache.admixtureK36) {
      const admixtureEngine = new AdmixtureEngine(dataCache.admixtureK36);
      results.admixture = admixtureEngine.analyze(allSnpMap);
    }

    // ── Step 7: Narrative ──
    reportProgress(7, 'narrative');
    const narrativeEngine = new NarrativeEngine(dataCache.haplogroupHistory);
    results.narrative = narrativeEngine.generateTimeline(
      results.ydna,
      results.mtdna,
      results.health,
      results.neanderthal,
      results.userInfo
    );
    results.summary = {
      es: narrativeEngine.generateSummary(results, 'es'),
      en: narrativeEngine.generateSummary(results, 'en')
    };

    // ── Send final results back ──
    self.postMessage({ type: 'complete', results });

  } catch (error) {
    self.postMessage({ type: 'error', error: error.message, stack: error.stack });
  }
};
