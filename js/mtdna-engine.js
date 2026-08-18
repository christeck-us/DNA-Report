/**
 * DNA-Report | MiADNdice — mtDNA Classification Engine
 * Version 1.0.0
 *
 * Same Greedy Tree Traversal as YDNAEngine but for the mitochondrial tree.
 * mtDNA is maternally inherited and homoplasmic (single copy).
 *
 * Key differences from Y-DNA:
 *   - mtDNA is haploid (no heterozygosity expected)
 *   - SNP positions are on chrMT (mitochondrial genome, ~16,569 bp)
 *   - Tree is shallower but denser in some branches (e.g., H has many sub-branches)
 *   - Consumer chips have far fewer mtDNA SNPs than Y-DNA SNPs
 */

'use strict';

class MtDNAEngine {

  /**
   * @param {Object} treeData - Parsed contents of mtree.json
   */
  constructor(treeData) {
    /** @type {Map<string, Object>} haplogroup ID → node data */
    this.tree = new Map();

    /** @type {Map<string, string>} rsid (lowercase) → haplogroup ID */
    this.snpToHaplogroup = new Map();

    /** @type {Map<string, string>} position key "MT:pos" → haplogroup ID */
    this.posToHaplogroup = new Map();

    /** @type {string|null} */
    this.rootId = null;

    this._buildTree(treeData);
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Build internal indexes
  // ─────────────────────────────────────────────

  _buildTree(data) {
    for (const [id, node] of Object.entries(data)) {
      this.tree.set(id, { ...node, id });

      if (node.snps && Array.isArray(node.snps)) {
        for (const snp of node.snps) {
          if (snp.rsid) {
            this.snpToHaplogroup.set(snp.rsid.toLowerCase(), id);
          }
          if (snp.pos) {
            this.posToHaplogroup.set(`MT:${snp.pos}`, id);
          }
        }
      }
    }

    // Find root
    for (const [id, node] of this.tree.entries()) {
      if (node.parent === null || node.parent === undefined) {
        this.rootId = id;
        break;
      }
    }

    // Validate children references
    for (const [id, node] of this.tree.entries()) {
      if (node.children) {
        node.children = node.children.filter(childId => this.tree.has(childId));
      }
    }
  }

  // ─────────────────────────────────────────────
  // PUBLIC: Main classification
  // ─────────────────────────────────────────────

  /**
   * Classify user's mtDNA SNPs.
   *
   * @param {Map<string, Object>} userMtSNPs - Map of rsid → {genotype, allele1, allele2}
   *        Filtered to chrMT SNPs from the parser.
   * @returns {Object} Classification result (same structure as YDNAEngine)
   */
  classify(userMtSNPs) {
    if (!this.rootId) {
      return this._emptyResult('No root node in mtDNA tree');
    }

    let snpMap;
    if (userMtSNPs instanceof Map) {
      snpMap = userMtSNPs;
    } else if (typeof userMtSNPs === 'object') {
      snpMap = new Map(Object.entries(userMtSNPs));
    } else {
      return this._emptyResult('Invalid input');
    }

    // Check if there are any MT SNPs at all
    if (snpMap.size === 0) {
      return this._emptyResult('No mtDNA SNPs found in your file. A dedicated mtDNA test is required for maternal haplogroup classification.');
    }

    // ── Path-Based Scoring Traversal ──
    const scores = new Map();
    for (const [nodeId, node] of this.tree.entries()) {
      scores.set(nodeId, this._scoreNode(node, snpMap));
    }

    const candidates = [];
    for (const nodeId of this.tree.keys()) {
      const nodePath = this.getFullPath(nodeId);
      let pathPositives = [];
      let pathNegatives = [];
      let pathNocalls = 0;

      for (const p of nodePath) {
        const nodeScore = scores.get(p);
        if (nodeScore) {
          pathPositives.push(...nodeScore.details.pos);
          pathNegatives.push(...nodeScore.details.neg);
          pathNocalls += nodeScore.nocall;
        }
      }

      candidates.push({
        id: nodeId,
        posCount: pathPositives.length,
        negCount: pathNegatives.length,
        net: pathPositives.length - pathNegatives.length,
        path: nodePath,
        posList: pathPositives,
        negList: pathNegatives,
        nocallsCount: pathNocalls
      });
    }

    // Filter candidates: must have at least some positive path evidence
    const validCandidates = candidates.filter(c => c.posCount > 0);

    let winnerCandidate = null;
    let path = [];
    let bestRunnerUp = null;

    if (validCandidates.length > 0) {
      // Sort to find the winner
      validCandidates.sort((a, b) => {
        if (b.net !== a.net) return b.net - a.net;
        if (b.posCount !== a.posCount) return b.posCount - a.posCount;
        return b.path.length - a.path.length;
      });

      winnerCandidate = validCandidates[0];
      path = winnerCandidate.path;

      // Find runner-up
      const winnerAncestors = new Set(path);
      const runnerUpCandidates = candidates.filter(c => {
        if (winnerAncestors.has(c.id)) return false;
        let curr = this.tree.get(c.id);
        while (curr) {
          if (curr.id === winnerCandidate.id) return false;
          curr = curr.parent ? this.tree.get(curr.parent) : null;
        }
        return true;
      });

      runnerUpCandidates.sort((a, b) => {
        if (b.net !== a.net) return b.net - a.net;
        return b.posCount - a.posCount;
      });

      bestRunnerUp = runnerUpCandidates[0];
    } else {
      // No positive SNPs found in the file, return Unknown
      return this._emptyResult('No matching positive mtDNA SNPs found. A dedicated mtDNA test is required for maternal haplogroup classification.');
    }

    // ── Build result ──
    const terminalId = path[path.length - 1];
    const terminalNode = this.tree.get(terminalId);
    const evidence = this.getSNPEvidence(terminalId, snpMap);
    const fullPathEvidence = this._getFullPathEvidence(path, snpMap);

    let confidence = 'LOW';
    if (winnerCandidate.net >= 1) {
      if (winnerCandidate.negCount === 0 && (!bestRunnerUp || winnerCandidate.net - bestRunnerUp.net >= 1)) {
        confidence = 'HIGH';
      } else {
        confidence = 'MEDIUM';
      }
    }

    let runnerUp = null;
    if (bestRunnerUp && bestRunnerUp.net >= 0) {
      runnerUp = {
        haplogroup: bestRunnerUp.id,
        score: bestRunnerUp.net,
        difference: winnerCandidate.net - bestRunnerUp.net,
        positive: bestRunnerUp.posList,
        negative: bestRunnerUp.negList
      };
    }

    const childScores = [];
    if (terminalNode && terminalNode.children) {
      for (const childId of terminalNode.children) {
        const childScore = scores.get(childId);
        if (childScore) {
          childScores.push({
            id: childId,
            positive: childScore.positive,
            negative: childScore.negative,
            net: childScore.net
          });
        }
      }
    }

    return {
      haplogroup: terminalId,
      path: path,
      score: {
        positive: fullPathEvidence.positive,
        negative: fullPathEvidence.negative,
        nocalls: fullPathEvidence.nocalls,
        net: fullPathEvidence.positive.length - fullPathEvidence.negative.length,
        totalSNPsEvaluated: fullPathEvidence.positive.length + fullPathEvidence.negative.length + fullPathEvidence.nocalls
      },
      confidence: confidence,
      runnerUp: runnerUp,
      treeNode: terminalNode ? {
        id: terminalId,
        tmrca: terminalNode.tmrca,
        formed: terminalNode.formed,
        region_es: terminalNode.region_es,
        region_en: terminalNode.region_en,
        children: terminalNode.children || []
      } : null,
      evidence: evidence,
      allChildScores: childScores,
      note: this._getNote(terminalId, snpMap)
    };
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Score a single node
  // ─────────────────────────────────────────────

  _scoreNode(node, snpMap) {
    let positive = 0;
    let negative = 0;
    let nocall = 0;
    const details = { pos: [], neg: [], miss: [] };

    if (!node.snps || !Array.isArray(node.snps)) {
      return { positive: 0, negative: 0, nocall: 0, net: 0, details };
    }

    for (const snp of node.snps) {
      let userSNP = null;

      if (snp.rsid) {
        userSNP = snpMap.get(snp.rsid.toLowerCase());
      }
      if (!userSNP && snp.pos) {
        userSNP = snpMap.get(`MT:${snp.pos}`);
      }

      if (!userSNP || userSNP.genotype === '--' || userSNP.genotype === '00') {
        nocall++;
        details.miss.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          expected_derived: snp.derived
        });
        continue;
      }

      // mtDNA is haploid, so we check allele1 (or the full genotype for single-char)
      const userAllele = userSNP.allele1 || userSNP.genotype[0];

      if (userAllele === snp.derived) {
        positive++;
        details.pos.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          userAllele: userAllele,
          derived: snp.derived,
          ancestral: snp.ancestral
        });
      } else if (userAllele === snp.ancestral) {
        negative++;
        details.neg.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          userAllele: userAllele,
          derived: snp.derived,
          ancestral: snp.ancestral
        });
      } else {
        // Allele doesn't match either known state — treat as nocall
        nocall++;
        details.miss.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          expected_derived: snp.derived,
          userAllele: userAllele,
          note: 'unknown_allele'
        });
      }
    }

    return { positive, negative, nocall, net: positive - negative, details };
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Confidence
  // ─────────────────────────────────────────────

  _calculateConfidence(lastScoredResult, fullPathEvidence) {
    const totalPositive = fullPathEvidence.positive.length;
    const totalNegative = fullPathEvidence.negative.length;
    const net = totalPositive - totalNegative;

    let runnerUpGap = Infinity;
    if (lastScoredResult && lastScoredResult.best && lastScoredResult.runnerUp) {
      runnerUpGap = lastScoredResult.best.net - lastScoredResult.runnerUp.net;
    }

    // mtDNA chips are very sparse, so we're more lenient
    if (net >= 2 && runnerUpGap >= 1) return 'HIGH';
    if (net >= 1 && totalNegative === 0) return 'MEDIUM';
    return 'LOW';
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Full path evidence
  // ─────────────────────────────────────────────

  _getFullPathEvidence(path, snpMap) {
    const positive = [];
    const negative = [];
    let nocalls = 0;

    for (const nodeId of path) {
      const node = this.tree.get(nodeId);
      if (!node) continue;
      const score = this._scoreNode(node, snpMap);
      positive.push(...score.details.pos);
      negative.push(...score.details.neg);
      nocalls += score.nocall;
    }

    return { positive, negative, nocalls };
  }

  // ─────────────────────────────────────────────
  // PUBLIC helpers
  // ─────────────────────────────────────────────

  getFullPath(haplogroupId) {
    const path = [];
    let current = haplogroupId;
    while (current) {
      path.unshift(current);
      const node = this.tree.get(current);
      if (!node || !node.parent) break;
      current = node.parent;
    }
    return path;
  }

  getSNPEvidence(haplogroupId, snpMap) {
    const node = this.tree.get(haplogroupId);
    if (!node) return { positive: [], negative: [], missing: [] };
    const result = this._scoreNode(node, snpMap);
    return {
      positive: result.details.pos,
      negative: result.details.neg,
      missing: result.details.miss
    };
  }

  getHaplogroupForSNP(rsid) {
    return this.snpToHaplogroup.get(String(rsid).toLowerCase()) || null;
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Generate contextual notes
  // ─────────────────────────────────────────────

  _getNote(terminalId, snpMap) {
    // Consumer chips have very few mtDNA markers
    // Add a helpful note about resolution limits
    const mtSNPCount = snpMap.size;

    if (mtSNPCount < 20) {
      return {
        es: `Solo se encontraron ${mtSNPCount} SNPs mitocondriales en tu archivo. Los chips de consumo (AncestryDNA, MyHeritage) tienen muy pocos marcadores mtDNA. Para una clasificación materna precisa, se recomienda un test de secuenciación mtFull (ej: 23andMe, FTDNA mtFull).`,
        en: `Only ${mtSNPCount} mitochondrial SNPs were found in your file. Consumer chips (AncestryDNA, MyHeritage) have very few mtDNA markers. For precise maternal classification, a full mitochondrial sequencing test is recommended (e.g., 23andMe, FTDNA mtFull).`
      };
    }

    return null;
  }

  _emptyResult(error) {
    return {
      haplogroup: 'Unknown',
      path: [],
      score: { positive: [], negative: [], nocalls: 0, net: 0, totalSNPsEvaluated: 0 },
      confidence: 'LOW',
      runnerUp: null,
      treeNode: null,
      evidence: { positive: [], negative: [], missing: [] },
      allChildScores: [],
      note: {
        es: typeof error === 'string' ? error : 'No se encontraron datos de mtDNA.',
        en: typeof error === 'string' ? error : 'No mtDNA data found.'
      },
      error: error
    };
  }
}

// ═══════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════
if (typeof window !== 'undefined') {
  window.MtDNAEngine = MtDNAEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MtDNAEngine };
}
