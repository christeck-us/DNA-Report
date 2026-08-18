/**
 * DNA-Report | MiADNdice — One-to-One Comparison Engine
 * Version 1.0.0
 * 
 * Equivalente a la herramienta "One-to-One Autosomal DNA Comparison" de GEDmatch.
 * Compara dos archivos (kits) y busca segmentos idénticos (IBD - Identity by Descent).
 */

class ComparisonEngine {
  constructor() {
    this.MIN_SNPS = 200;
    this.MIN_CM = 7.0;
    this.BP_PER_CM = 1000000;
  }

  /**
   * Compara dos kits parseados
   * @param {Object} parsed1 - DNAParser result 1
   * @param {Object} parsed2 - DNAParser result 2
   */
  compare(parsed1, parsed2) {
    if (!parsed1 || !parsed2) return null;

    const results = {
      segments: [],
      totalSharedCm: 0,
      largestSegmentCm: 0,
      totalSharedSnps: 0
    };

    // Autosómicos 1-22 y X
    const chromosomes = Array.from({length: 22}, (_, i) => String(i + 1)).concat(['X']);

    for (const chr of chromosomes) {
      const snps1 = parsed1.chromosomes.get(chr);
      const snps2 = parsed2.chromosomes.get(chr);

      if (!snps1 || !snps2) continue;

      // Map para alinear rápido por posición
      const map2 = new Map();
      for (const s of snps2) {
        map2.set(s.position, s);
      }

      // Ordenar snps1
      snps1.sort((a, b) => a.position - b.position);

      let currentSegment = null;

      for (let i = 0; i < snps1.length; i++) {
        const s1 = snps1[i];
        const s2 = map2.get(s1.position);

        if (!s2) continue; // No hay intersección en este SNP

        // Ignorar no-calls
        if (s1.genotype.includes('-') || s2.genotype.includes('-')) continue;

        const matchType = this._getMatchType(s1, s2);

        if (matchType === 'FULL' || matchType === 'HALF') {
          if (!currentSegment) {
            currentSegment = {
              chr: chr,
              startPos: s1.position,
              endPos: s1.position,
              snpCount: 1,
              matchType: matchType // Puede evolucionar si hay full y half mixtos
            };
          } else {
            currentSegment.endPos = s1.position;
            currentSegment.snpCount++;
            if (matchType === 'HALF' && currentSegment.matchType === 'FULL') {
               currentSegment.matchType = 'MIXED'; // Segmento con half y full matches
            }
          }
        } else {
          // NO MATCH -> Rompe segmento
          if (currentSegment) {
            this._evaluateSegment(currentSegment, results);
            currentSegment = null;
          }
        }
      }

      if (currentSegment) {
        this._evaluateSegment(currentSegment, results);
      }
    }

    results.totalSharedCm = results.segments.reduce((acc, seg) => acc + seg.lengthCm, 0);
    results.totalSharedSnps = results.segments.reduce((acc, seg) => acc + seg.snpCount, 0);
    
    if (results.segments.length > 0) {
      results.largestSegmentCm = Math.max(...results.segments.map(seg => seg.lengthCm));
    }

    return results;
  }

  _getMatchType(s1, s2) {
    const a1 = s1.allele1;
    const a2 = s1.allele2;
    const b1 = s2.allele1;
    const b2 = s2.allele2;

    const fullMatch = (a1 === b1 && a2 === b2) || (a1 === b2 && a2 === b1);
    if (fullMatch) return 'FULL';

    const halfMatch = (a1 === b1 || a1 === b2 || a2 === b1 || a2 === b2);
    if (halfMatch) return 'HALF';

    return 'NONE';
  }

  _evaluateSegment(segment, results) {
    const lengthBp = segment.endPos - segment.startPos;
    const lengthCm = lengthBp / this.BP_PER_CM;

    if (segment.snpCount >= this.MIN_SNPS && lengthCm >= this.MIN_CM) {
      segment.lengthCm = Number(lengthCm.toFixed(2));
      segment.lengthBp = lengthBp;
      results.segments.push(segment);
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ComparisonEngine;
}
