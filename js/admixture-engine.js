/**
 * DNA-Report | MiADNdice — Admixture Engine with NNLS Optimization
 * Version 2.0.0
 * 
 * Equivalent to GEDmatch admixture calculators (e.g. Eurogenes K36, MDLP K23b).
 * Uses Non-Negative Least Squares (NNLS) via Projected Coordinate Descent to estimate
 * biogeographical population proportions from reference allele frequencies.
 */

'use strict';

class AdmixtureEngine {
  /**
   * Initializes the Admixture Engine
   * @param {Object} referenceData - Reference population allele frequency dataset
   */
  constructor(referenceData) {
    this.referenceData = referenceData;
  }

  /**
   * Executes admixture analysis using Non-Negative Least Squares (NNLS)
   * @param {Map} fullSnpMap - Map of user SNPs (key: 'chr:pos' or lowercase rsid)
   * @returns {Object|null} Population admixture proportions
   */
  analyze(fullSnpMap) {
    if (!this.referenceData || !this.referenceData.populations || !this.referenceData.snps) {
      return null;
    }

    const populations = this.referenceData.populations;
    const numPops = populations.length;
    
    const yDoses = []; // User dosage vector y (length M)
    const FMatrix = []; // Matrix F (M x N) where F[k][j] = 2 * pop_freq_j

    // 1. Gather valid SNPs and build observation matrices
    for (const [rsid, refSnp] of Object.entries(this.referenceData.snps)) {
      const userSnp = fullSnpMap.get(rsid) || this._findByPosition(fullSnpMap, refSnp.chr, refSnp.pos);
      if (!userSnp || userSnp.genotype.includes('-')) continue;

      // Count dose of reference allele (0, 1, or 2)
      let dose = 0;
      if (userSnp.allele1 === refSnp.ref) dose++;
      if (userSnp.allele2 === refSnp.ref) dose++;

      yDoses.push(dose);

      // Expected dosage for each population (2 * p)
      const popRow = refSnp.freqs.map(p => 2 * p);
      FMatrix.push(popRow);
    }

    const validSnpsCount = yDoses.length;
    if (validSnpsCount === 0) return null;

    // 2. Compute A = F^T * F (N x N) and b = F^T * y (N x 1) for NNLS
    const A = Array.from({ length: numPops }, () => new Float64Array(numPops));
    const b = new Float64Array(numPops);

    for (let k = 0; k < validSnpsCount; k++) {
      const y_k = yDoses[k];
      const f_row = FMatrix[k];

      for (let i = 0; i < numPops; i++) {
        const f_ki = f_row[i];
        b[i] += f_ki * y_k;
        for (let j = 0; j < numPops; j++) {
          A[i][j] += f_ki * f_row[j];
        }
      }
    }

    // 3. Solve Non-Negative Least Squares (NNLS) using Coordinate Descent
    const x = new Float64Array(numPops);
    // Initial uniform guess
    for (let i = 0; i < numPops; i++) x[i] = 1.0 / numPops;

    const maxIter = 200;
    const tol = 1e-6;

    for (let iter = 0; iter < maxIter; iter++) {
      let maxChange = 0;

      for (let i = 0; i < numPops; i++) {
        const A_ii = A[i][i];
        if (A_ii <= 1e-12) continue;

        // Calculate residual r_i = b_i - sum_{j != i} A_ij * x_j
        let r_i = b[i];
        for (let j = 0; j < numPops; j++) {
          if (i !== j) {
            r_i -= A[i][j] * x[j];
          }
        }

        // Project onto non-negative orthant
        const new_xi = Math.max(0, r_i / A_ii);
        const change = Math.abs(new_xi - x[i]);
        if (change > maxChange) maxChange = change;

        x[i] = new_xi;
      }

      if (maxChange < tol) break; // Converged
    }

    // 4. Normalize x vector into 100% percentages
    let sumX = 0;
    for (let i = 0; i < numPops; i++) sumX += x[i];

    const proportions = {};
    const thresholdPct = 0.1; // Filter out noise (<0.1%)

    if (sumX > 0) {
      let filteredSum = 0;
      const rawPcts = [];

      for (let i = 0; i < numPops; i++) {
        const pct = (x[i] / sumX) * 100;
        if (pct >= thresholdPct) {
          filteredSum += pct;
          rawPcts.push({ pop: populations[i], pct });
        }
      }

      // Re-normalize remaining components to sum to 100.0%
      for (const item of rawPcts) {
        const finalPct = Number(((item.pct / filteredSum) * 100).toFixed(2));
        if (finalPct > 0) {
          proportions[item.pop] = finalPct;
        }
      }
    }

    // Sort proportions from highest to lowest
    const sortedProportions = Object.entries(proportions)
      .sort((a, b) => b[1] - a[1])
      .reduce((obj, [key, value]) => {
        obj[key] = value;
        return obj;
      }, {});

    return {
      calculator: this.referenceData.calculator,
      algorithm: "NNLS Coordinate Descent",
      validSnps: validSnpsCount,
      proportions: sortedProportions
    };
  }

  _findByPosition(fullSnpMap, chr, pos) {
    if (!chr || !pos) return null;
    return fullSnpMap.get(`${chr}:${pos}`);
  }
}

// Export for browser and Node.js environments
if (typeof window !== 'undefined') {
  window.AdmixtureEngine = AdmixtureEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AdmixtureEngine;
}
