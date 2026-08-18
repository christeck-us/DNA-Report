/**
 * DNA-Report | MiADNdice — Health Analysis & Polygenic Risk Score (PRS) Engine
 * Version 2.0.0
 */

'use strict';

class HealthEngine {
  /**
   * @param {Object} healthPanelData - Parsed contents of health-panel.json
   */
  constructor(healthPanelData) {
    this.categories = healthPanelData.categories || [];
    this.markerMap = new Map(); // rsid -> marker definition
    this._buildIndex();
  }

  _buildIndex() {
    for (const cat of this.categories) {
      for (const marker of cat.markers) {
        if (marker.rsid) {
          // Store mapping by rsid (lowercase)
          this.markerMap.set(marker.rsid.toLowerCase(), {
            ...marker,
            categoryId: cat.id,
            categoryNameEs: cat.name_es,
            categoryNameEn: cat.name_en
          });
        }
      }
    }
  }

  /**
   * Analyzes user genome SNPs against the clinical markers panel with Polygenic Risk Scores (PRS)
   * @param {Map<string, Object>} userSNPs - Map of rsid_lowercase -> {genotype, allele1, allele2}
   * @returns {Object} Analysis results with category PRS percentiles
   */
  analyze(userSNPs) {
    const results = this.categories.map(cat => ({
      id: cat.id,
      name_es: cat.name_es,
      name_en: cat.name_en,
      icon: cat.icon,
      overallRisk: 'normal', // high | moderate | low | info | normal
      prs: {
        rawScore: 0,
        maxScore: 0,
        percentile: 50,
        riskLevel: 'normal', // low | normal | elevated | high
        label_es: 'Riesgo Poblacional Promedio',
        label_en: 'Average Population Risk'
      },
      markers: []
    }));

    const categoryMap = new Map(results.map(r => [r.id, r]));

    let totalMarkers = 0;
    let found = 0;
    let notFound = 0;
    let highRisk = 0;
    let moderateRisk = 0;
    let normal = 0;

    for (const [rsid, marker] of this.markerMap.entries()) {
      totalMarkers++;
      const userSNP = userSNPs.get(rsid);
      const targetCategory = categoryMap.get(marker.categoryId);

      if (!userSNP || userSNP.genotype === '--' || userSNP.genotype === '00') {
        notFound++;
        targetCategory.markers.push({
          rsid: marker.rsid,
          gene: marker.gene,
          name_es: marker.name_es,
          name_en: marker.name_en,
          userGenotype: '--',
          riskLevel: 'not_found',
          description_es: 'Marcador no encontrado en el archivo de datos.',
          description_en: 'Marker not found in the data file.',
          found: false
        });
        continue;
      }

      found++;
      const genotype = userSNP.genotype;
      const reversedGenotype = genotype.split('').reverse().join('');
      
      let riskLevel = 'normal'; // default
      let description_es = '';
      let description_en = '';
      let markerWeight = marker.weight || 1.0;
      let markerScore = 0;

      // Check risk genotypes (both forward and reverse strand alignment)
      let matchedRule = marker.risk_genotypes.find(r => r.genotype === genotype || r.genotype === reversedGenotype);

      if (matchedRule) {
        riskLevel = matchedRule.risk;
        description_es = matchedRule.description_es;
        description_en = matchedRule.description_en;
        
        if (riskLevel === 'high') {
          highRisk++;
          markerScore = 2.0 * markerWeight;
        } else if (riskLevel === 'moderate') {
          moderateRisk++;
          markerScore = 1.0 * markerWeight;
        } else {
          normal++;
          markerScore = 0.5 * markerWeight;
        }
      } else {
        // Check protective genotypes
        const isProtective = marker.protective_genotypes && marker.protective_genotypes.some(g => g === genotype || g === reversedGenotype);
        
        if (isProtective) {
          riskLevel = 'low';
          description_es = `Genotipo protector (${genotype}). Riesgo disminuido.`;
          description_en = `Protective genotype (${genotype}). Decreased risk.`;
          markerScore = -1.0 * markerWeight;
        } else {
          riskLevel = 'normal';
          description_es = `Genotipo común o de bajo riesgo (${genotype}).`;
          description_en = `Common or low risk genotype (${genotype}).`;
          markerScore = 0.0;
        }
        normal++;
      }

      // Add to Category PRS accumulator
      targetCategory.prs.rawScore += markerScore;
      targetCategory.prs.maxScore += (2.0 * markerWeight);

      targetCategory.markers.push({
        rsid: marker.rsid,
        gene: marker.gene,
        name_es: marker.name_es,
        name_en: marker.name_en,
        userGenotype: genotype,
        riskLevel: riskLevel,
        description_es: description_es,
        description_en: description_en,
        found: true
      });

      // Update category overall risk if higher
      const riskSeverity = { 'high': 4, 'moderate': 3, 'info': 2, 'low': 1, 'normal': 0, 'not_found': -1 };
      if (riskSeverity[riskLevel] > riskSeverity[targetCategory.overallRisk]) {
        targetCategory.overallRisk = riskLevel;
      }
    }

    // ── Calculate Final PRS Percentiles for Each Category ──
    for (const cat of results) {
      if (cat.prs.maxScore > 0) {
        const normalizedRatio = cat.prs.rawScore / cat.prs.maxScore;
        // Sigmoid mapping to 0-100 percentile
        let pct = Math.round(100 / (1 + Math.exp(-3.5 * normalizedRatio)));
        pct = Math.max(5, Math.min(95, pct));
        cat.prs.percentile = pct;

        if (pct >= 80) {
          cat.prs.riskLevel = 'high';
          cat.prs.label_es = 'Riesgo Poligénico Elevado (>80% Percentil)';
          cat.prs.label_en = 'Elevated Polygenic Risk (>80th Percentile)';
        } else if (pct >= 65) {
          cat.prs.riskLevel = 'moderate';
          cat.prs.label_es = 'Riesgo Moderadamente Elevado (65-79% Percentil)';
          cat.prs.label_en = 'Moderately Elevated Risk (65-79th Percentile)';
        } else if (pct <= 25) {
          cat.prs.riskLevel = 'low';
          cat.prs.label_es = 'Riesgo Disminuido / Protector (<25% Percentil)';
          cat.prs.label_en = 'Decreased / Protective Risk (<25th Percentile)';
        } else {
          cat.prs.riskLevel = 'normal';
          cat.prs.label_es = 'Riesgo Poblacional Promedio (25-64% Percentil)';
          cat.prs.label_en = 'Average Population Risk (25-64th Percentile)';
        }
      }

      // Sort markers within categories: high -> moderate -> info -> low -> normal -> not_found
      const severityMap = { 'high': 0, 'moderate': 1, 'info': 2, 'low': 3, 'normal': 4, 'not_found': 5 };
      cat.markers.sort((a, b) => severityMap[a.riskLevel] - severityMap[b.riskLevel]);
    }

    return {
      categories: results,
      summary: {
        totalMarkers,
        found,
        notFound,
        highRisk,
        moderateRisk,
        normal
      }
    };
  }

  /**
   * Cross validates SNPs from two different raw data files to find genotype concordance/discrepancies.
   */
  crossValidate(snpsFile1, snpsFile2) {
    let matches = 0;
    let mismatches = 0;
    let missingInOne = 0;
    const discrepancies = [];

    for (const rsid of this.markerMap.keys()) {
      const snp1 = snpsFile1.get(rsid);
      const snp2 = snpsFile2.get(rsid);

      if (!snp1 || !snp2 || snp1.genotype === '--' || snp2.genotype === '--') {
        missingInOne++;
        continue;
      }

      const g1 = snp1.genotype;
      const g2 = snp2.genotype;
      const revG2 = g2.split('').reverse().join('');

      if (g1 === g2 || g1 === revG2) {
        matches++;
      } else {
        mismatches++;
        discrepancies.push({
          rsid: snp1.rsid,
          gene: this.markerMap.get(rsid).gene,
          file1Genotype: g1,
          file2Genotype: g2
        });
      }
    }

    const concordanceRate = matches + mismatches > 0 
      ? ((matches / (matches + mismatches)) * 100).toFixed(2)
      : '0.00';

    return {
      concordanceRate: parseFloat(concordanceRate),
      matches,
      mismatches,
      missingInOne,
      discrepancies
    };
  }
}

// Export
if (typeof window !== 'undefined') {
  window.HealthEngine = HealthEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { HealthEngine };
}
