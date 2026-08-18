/**
 * DNA-Report | MiADNdice — Archaic Introgression Analysis Engine (Neanderthal & Denisovan)
 * Version 2.0.0
 *
 * Evaluates archaic hominin introgression across Neanderthal and Denisovan genomes.
 */

'use strict';

class NeanderthalEngine {
  /**
   * @param {Object} neanderthalData - Parsed contents of neanderthal-snps.json
   */
  constructor(neanderthalData) {
    this.snps = neanderthalData.snps || [];
  }

  /**
   * Evaluates user's genome for Neanderthal and Denisovan variants
   * @param {Map<string, Object>} userSNPs - Map of rsid_lowercase -> {genotype, allele1, allele2}
   * @returns {Object} Archaic introgression report with Neanderthal and Denisovan breakdown
   */
  analyze(userSNPs) {
    let neanderthalChecked = 0;
    let neanderthalFound = 0;
    let neanderthalHomozygous = 0;
    let neanderthalHeterozygous = 0;
    let neanderthalModern = 0;
    const neanderthalVariants = [];

    let denisovanChecked = 0;
    let denisovanFound = 0;
    let denisovanHomozygous = 0;
    let denisovanHeterozygous = 0;
    let denisovanModern = 0;
    const denisovanVariants = [];

    for (const snp of this.snps) {
      const isDenisovan = (snp.archaic_type === 'denisovan');
      if (isDenisovan) {
        denisovanChecked++;
      } else {
        neanderthalChecked++;
      }

      const userSNP = userSNPs.get(snp.rsid.toLowerCase());
      if (!userSNP || userSNP.genotype === '--' || userSNP.genotype === '00') {
        continue;
      }

      const genotype = userSNP.genotype;
      const alleles = genotype.split('');
      const neanAllele = snp.neanderthal_allele.toUpperCase();

      let copies = 0;
      for (const a of alleles) {
        if (a === neanAllele) {
          copies++;
        }
      }

      let status = 'modern';
      if (isDenisovan) {
        denisovanFound++;
        if (copies === 2) {
          status = 'homozygous_denisovan';
          denisovanHomozygous++;
        } else if (copies === 1) {
          status = 'heterozygous_denisovan';
          denisovanHeterozygous++;
        } else {
          denisovanModern++;
        }

        if (copies > 0) {
          denisovanVariants.push({
            rsid: snp.rsid,
            gene: snp.gene,
            trait_es: snp.trait_es,
            trait_en: snp.trait_en,
            userGenotype: genotype,
            copies: copies,
            status: status,
            archaic_type: 'denisovan'
          });
        }
      } else {
        neanderthalFound++;
        if (copies === 2) {
          status = 'homozygous_neanderthal';
          neanderthalHomozygous++;
        } else if (copies === 1) {
          status = 'heterozygous_neanderthal';
          neanderthalHeterozygous++;
        } else {
          neanderthalModern++;
        }

        if (copies > 0) {
          neanderthalVariants.push({
            rsid: snp.rsid,
            gene: snp.gene,
            trait_es: snp.trait_es,
            trait_en: snp.trait_en,
            userGenotype: genotype,
            copies: copies,
            status: status,
            archaic_type: 'neanderthal'
          });
        }
      }
    }

    // ── Neanderthal Percentage Calculation ──
    const neanPositives = (neanderthalHomozygous * 2) + neanderthalHeterozygous;
    const neanMaxPositives = neanderthalFound * 2;
    let estimatedPercentage = 1.0;
    if (neanderthalFound > 0) {
      const ratio = neanPositives / neanMaxPositives;
      estimatedPercentage = 1.0 + (ratio * 2.5);
    }
    estimatedPercentage = parseFloat(estimatedPercentage.toFixed(1));

    let percentileEuropean = "Promedio (2% - 3%)";
    if (estimatedPercentage > 2.8) {
      percentileEuropean = "Alto (>90% percentil)";
    } else if (estimatedPercentage < 1.5) {
      percentileEuropean = "Bajo (<10% percentil)";
    }

    // ── Denisovan Percentage Calculation ──
    const denisovanPositives = (denisovanHomozygous * 2) + denisovanHeterozygous;
    const denisovanMaxPositives = denisovanFound * 2;
    let estimatedDenisovanPercentage = 0.1;
    if (denisovanFound > 0) {
      const ratio = denisovanPositives / denisovanMaxPositives;
      estimatedDenisovanPercentage = 0.1 + (ratio * 1.5);
    }
    estimatedDenisovanPercentage = parseFloat(estimatedDenisovanPercentage.toFixed(1));

    // ── Total Archaic Combined ──
    const totalArchaicPercentage = parseFloat((estimatedPercentage + estimatedDenisovanPercentage).toFixed(1));

    return {
      // General / Combined
      totalChecked: neanderthalChecked + denisovanChecked,
      found: neanderthalFound + denisovanFound,
      totalArchaicPercentage,
      neanderthalVariants,
      denisovanVariants,

      // Neanderthal Specific
      neanderthal: {
        totalChecked: neanderthalChecked,
        found: neanderthalFound,
        estimatedPercentage,
        percentileEuropean,
        variantsCount: neanderthalVariants.length,
        summary: {
          homozygous: neanderthalHomozygous,
          heterozygous: neanderthalHeterozygous,
          modern: neanderthalModern
        }
      },

      // Denisovan Specific
      denisovan: {
        totalChecked: denisovanChecked,
        found: denisovanFound,
        estimatedPercentage: estimatedDenisovanPercentage,
        variantsCount: denisovanVariants.length,
        summary: {
          homozygous: denisovanHomozygous,
          heterozygous: denisovanHeterozygous,
          modern: denisovanModern
        }
      },

      // Legacy fields for backward compatibility with existing render templates
      estimatedPercentage,
      percentileEuropean,
      summary: {
        homozygous: neanderthalHomozygous + denisovanHomozygous,
        heterozygous: neanderthalHeterozygous + denisovanHeterozygous,
        modern: neanderthalModern + denisovanModern
      }
    };
  }
}

// Export
if (typeof window !== 'undefined') {
  window.NeanderthalEngine = NeanderthalEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NeanderthalEngine };
}
