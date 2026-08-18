/**
 * DNA-Report | MiADNdice — Historical Narrative & Geographic Migration Engine
 * Version 2.0.0
 *
 * Generates personalized timelines, geographic migration routes, and ancestral narratives.
 */

'use strict';

class NarrativeEngine {
  /**
   * @param {Object} historyData - Parsed contents of haplogroup-history.json
   */
  constructor(historyData) {
    this.history = historyData || {};
  }

  /**
   * Generates a personalized timeline, geographic migration routes, and narrative context.
   * @param {Object} ydnaResult - Result from YDNAEngine
   * @param {Object} mtdnaResult - Result from MtDNAEngine
   * @param {Object} healthResult - Result from HealthEngine
   * @param {Object} neanderthalResult - Result from NeanderthalEngine
   * @param {Object} userInfo - Optional user data (name, surname, etc.)
   * @returns {Object} Narrative & Geographic payload
   */
  generateTimeline(ydnaResult, mtdnaResult, healthResult, neanderthalResult, userInfo = {}) {
    const yHaplo = ydnaResult?.haplogroup || 'Unknown';
    const yPath = ydnaResult?.path || [yHaplo];
    
    // Look up historical data for Y-DNA
    let historicalData = this._findBestHistoricalMatch(yHaplo);
    if (!historicalData) {
      historicalData = {
        name: yHaplo,
        origin_es: "Región desconocida",
        origin_en: "Unknown region",
        timeline: [],
        cultural_associations_es: [],
        cultural_associations_en: [],
        modern_distribution_es: "Datos insuficientes para este linaje específico.",
        modern_distribution_en: "Insufficient data for this specific lineage.",
        hypotheses: [],
        coordinates: [45.0, 10.0]
      };
    }

    // Look up historical data for mtDNA
    const mtHaplo = mtdnaResult?.haplogroup || 'Unknown';
    const mtPath = mtdnaResult?.path || [mtHaplo];
    let mtHistoricalData = null;
    if (mtHaplo !== 'Unknown' && mtHaplo !== 'Desconocido') {
      mtHistoricalData = this._findBestHistoricalMatch(mtHaplo, true);
    }

    // ── Build Chronological Events Timeline ──
    let timeline = [...(historicalData.timeline || [])];
    
    // Merge mtDNA timeline
    if (mtHistoricalData && mtHistoricalData.timeline) {
      timeline = timeline.concat(mtHistoricalData.timeline);
    }
    
    // Merge Archaic Introgression (Neanderthal & Denisovan)
    if (neanderthalResult && neanderthalResult.found > 0) {
      const neanPct = neanderthalResult.neanderthal ? neanderthalResult.neanderthal.estimatedPercentage : neanderthalResult.estimatedPercentage;
      const denPct = neanderthalResult.denisovan ? neanderthalResult.denisovan.estimatedPercentage : 0.1;
      
      timeline.push({
        year: -45000,
        title_es: "Introgresión Arcaica (Neandertal & Denisovano)",
        title_en: "Archaic Introgression (Neanderthal & Denisovan)",
        description_es: `Tus ancestros se cruzaron con homínidos arcaicos en Eurasia. Llevas un estimado de ${neanPct}% de ADN neandertal y ${denPct}% de ADN denisovano, reteniendo rasgos adaptativos como ${this._extractNeanderthalTraits(neanderthalResult, 'es')}.`,
        description_en: `Your ancestors interbred with archaic hominins in Eurasia. You carry an estimated ${neanPct}% Neanderthal DNA and ${denPct}% Denisovan DNA, retaining adaptive traits such as ${this._extractNeanderthalTraits(neanderthalResult, 'en')}.`,
        icon: "🦴",
        era_es: "Paleolítico Medio",
        era_en: "Middle Paleolithic",
        coordinates: [43.0, 42.0],
        lat: 43.0,
        lng: 42.0
      });
    }

    // Sort timeline chronologically (earliest to latest year)
    timeline.sort((a, b) => a.year - b.year);

    // ── Build Geographic Migration Routes ──
    const yMigrationRoute = this._buildMigrationRoute(yPath, 'paternal');
    const mtMigrationRoute = this._buildMigrationRoute(mtPath, 'maternal');

    return {
      events: timeline,
      paternalRoute: yMigrationRoute,
      maternalRoute: mtMigrationRoute,
      hypotheses: historicalData.hypotheses || [],
      culturalInsights_es: historicalData.cultural_associations_es || [],
      culturalInsights_en: historicalData.cultural_associations_en || [],
      modernDistribution_es: historicalData.modern_distribution_es || "",
      modernDistribution_en: historicalData.modern_distribution_en || "",
      origin_es: historicalData.origin_es || "",
      origin_en: historicalData.origin_en || "",
      coordinates: historicalData.coordinates || [45.0, 10.0]
    };
  }

  /**
   * Constructs a geographic migration path from an array of lineage steps
   */
  _buildMigrationRoute(haploPath, lineageType = 'paternal') {
    const route = [];
    if (!haploPath || !Array.isArray(haploPath) || haploPath.length === 0) {
      return route;
    }

    let stepIndex = 1;
    for (const hId of haploPath) {
      if (!hId || hId === 'Unknown' || hId === 'Desconocido') continue;
      const isMt = (lineageType === 'maternal');
      const hData = this._findBestHistoricalMatch(hId, isMt);
      
      let lat = 45.0;
      let lng = 10.0;
      let name_es = hId;
      let name_en = hId;
      let origin_es = "Eurasia";
      let origin_en = "Eurasia";
      let year = -20000;

      if (hData) {
        name_es = hData.name || hId;
        name_en = hData.name || hId;
        origin_es = hData.origin_es || "Eurasia";
        origin_en = hData.origin_en || "Eurasia";
        if (hData.coordinates && Array.isArray(hData.coordinates)) {
          lat = hData.coordinates[0];
          lng = hData.coordinates[1];
        }
        if (hData.timeline && hData.timeline.length > 0) {
          year = hData.timeline[0].year || -20000;
        }
      }

      // Avoid consecutive duplicate coordinates
      const lastPoint = route[route.length - 1];
      if (lastPoint && lastPoint.lat === lat && lastPoint.lng === lng) {
        // slight jitter for visual clarity if same region
        lat += 0.4;
        lng += 0.4;
      }

      route.push({
        step: stepIndex++,
        haplogroup: hId,
        name_es,
        name_en,
        origin_es,
        origin_en,
        year,
        lat,
        lng,
        type: lineageType
      });
    }

    return route;
  }

  /**
   * Retrieves historical hypotheses for a specific haplogroup
   */
  generateHypotheses(haplogroup, region = null) {
    const historicalData = this._findBestHistoricalMatch(haplogroup);
    return historicalData ? (historicalData.hypotheses || []) : [];
  }

  /**
   * Generates a 3-5 sentence bilingual executive summary
   */
  generateSummary(allResults, language = 'es') {
    const yHaplo = allResults.ydna?.haplogroup || 'Desconocido';
    const mtHaplo = allResults.mtdna?.haplogroup || 'Desconocido';
    const neanPct = allResults.neanderthal?.estimatedPercentage || 0;
    const denPct = allResults.neanderthal?.denisovan?.estimatedPercentage || 0.1;
    
    // Find the worst health risk
    let worstHealthCategory = null;
    let worstRisk = -1;
    const severityMap = { 'high': 3, 'moderate': 2, 'info': 1, 'low': 0, 'normal': 0, 'not_found': -1 };
    
    if (allResults.health && allResults.health.categories) {
      for (const cat of allResults.health.categories) {
        if (severityMap[cat.overallRisk] > worstRisk) {
          worstRisk = severityMap[cat.overallRisk];
          worstHealthCategory = cat;
        }
      }
    }

    if (language === 'es') {
      let summary = `Tu línea paterna directa pertenece al haplogrupo **${yHaplo}**, un antiguo linaje que trazó su camino a través de la historia humana. `;
      if (mtHaplo !== 'Desconocido' && mtHaplo !== 'Unknown') {
        summary += `Tu línea materna corresponde a **${mtHaplo}**. `;
      }
      summary += `Posees aproximadamente un **${neanPct}%** de ADN neandertal y **${denPct}%** de ADN denisovano, influyendo sutilmente en tus rasgos biológicos. `;
      
      if (worstHealthCategory && worstRisk >= 2) {
        summary += `Clínicamente, se identificaron marcadores de interés en el área de **${worstHealthCategory.name_es}**, sugiriendo la importancia de una dieta y estilo de vida preventivos.`;
      } else {
        summary += `Clínicamente, tu perfil genético es balanceado, sin marcadores de alto riesgo severos detectados en el panel actual.`;
      }
      return summary;
    } else {
      let summary = `Your direct paternal line belongs to haplogroup **${yHaplo}**, an ancient lineage that traced its path through human history. `;
      if (mtHaplo !== 'Desconocido' && mtHaplo !== 'Unknown') {
        summary += `Your maternal line corresponds to **${mtHaplo}**. `;
      }
      summary += `You carry approximately **${neanPct}%** Neanderthal DNA and **${denPct}%** Denisovan DNA, subtly influencing your biological traits. `;
      
      if (worstHealthCategory && worstRisk >= 2) {
        summary += `Clinically, markers of interest were identified in the area of **${worstHealthCategory.name_en}**, suggesting the importance of a preventive diet and lifestyle.`;
      } else {
        summary += `Clinically, your genetic profile is balanced, with no severe high-risk markers detected in the current panel.`;
      }
      return summary;
    }
  }

  // ─────────────────────────────────────────────
  // PRIVATE HELPERS
  // ─────────────────────────────────────────────

  _findBestHistoricalMatch(haplogroupId, isMtDNA = false) {
    if (!haplogroupId) return null;
    let lookupId = String(haplogroupId).trim();

    if (isMtDNA) {
      if (this.history[lookupId + '_mt']) return this.history[lookupId + '_mt'];
      if (this.history[lookupId]) return this.history[lookupId];
      
      // Fallback to prefix
      for (let len = lookupId.length - 1; len > 0; len--) {
        const prefix = lookupId.substring(0, len);
        if (this.history[prefix + '_mt']) return this.history[prefix + '_mt'];
        if (this.history[prefix]) return this.history[prefix];
      }
      const majorBranch = lookupId.charAt(0);
      if (this.history[majorBranch + '_mt']) return this.history[majorBranch + '_mt'];
      if (this.history[majorBranch]) return this.history[majorBranch];
      return null;
    }

    if (this.history[lookupId]) {
      return this.history[lookupId];
    }
    
    // Walk up tree name (e.g. R1b-DF27 -> R1b-Z195 -> R1b)
    let fallback = lookupId;
    while (fallback.includes('-')) {
      fallback = fallback.substring(0, fallback.lastIndexOf('-'));
      if (this.history[fallback]) {
        return this.history[fallback];
      }
    }
    
    // Check prefix
    for (let i = Math.min(lookupId.length, 5); i > 0; i--) {
      const prefix = lookupId.substring(0, i);
      if (this.history[prefix]) return this.history[prefix];
    }
    
    const majorBranch = lookupId.charAt(0);
    if (this.history[majorBranch]) return this.history[majorBranch];
    
    return null;
  }

  _extractNeanderthalTraits(neanderthalResult, lang) {
    const variants = [
      ...(neanderthalResult.neanderthalVariants || []),
      ...(neanderthalResult.denisovanVariants || [])
    ];
    if (variants.length === 0) {
      return lang === 'es' ? 'rasgos ancestrales' : 'ancestral traits';
    }
    
    const traits = variants.slice(0, 2).map(v => 
      lang === 'es' ? (v.trait_es || v.gene) : (v.trait_en || v.gene)
    );
    
    return traits.join(lang === 'es' ? ' y ' : ' and ').toLowerCase();
  }
}

// Export
if (typeof window !== 'undefined') {
  window.NarrativeEngine = NarrativeEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NarrativeEngine };
}
