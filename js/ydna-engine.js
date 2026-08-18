/**
 * DNA-Report | MiADNdice — Y-DNA Classification Engine
 * Version 1.0.0
 *
 * Deterministic Greedy Tree Traversal with Scoring
 * Equivalent to YSEQ CladeFinder / MorleyDNA predictor logic.
 *
 * Algorithm:
 *   1. Start at root of phylogenetic tree (A0-T)
 *   2. For each node, evaluate ALL children
 *   3. For each child, compute:
 *      - positive: user has the derived allele
 *      - negative: user has the ancestral allele (contradicts)
 *      - nocall:   SNP absent from user file
 *      - score_net = positive - negative
 *   4. Pick the child with the highest score_net (if > 0)
 *   5. Repeat until no child scores > 0
 *   6. The terminal node is the predicted haplogroup
 */

'use strict';

class YDNAEngine {

  /**
   * @param {Object} treeData - Parsed contents of ytree.json
   */
  constructor(treeData) {
    /** @type {Map<string, Object>} haplogroup ID → node data */
    this.tree = new Map();

    /** @type {Map<string, string>} rsid (lowercase) → haplogroup ID */
    this.snpToHaplogroup = new Map();

    /** @type {Map<string, string>} position key "Y:pos" → haplogroup ID */
    this.posToHaplogroup = new Map();

    /** @type {string|null} Root node ID */
    this.rootId = null;

    this._buildTree(treeData);
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Build internal indexes
  // ─────────────────────────────────────────────

  _buildTree(data) {
    // Index every node
    for (const [id, node] of Object.entries(data)) {
      this.tree.set(id, { ...node, id });

      // Build inverse SNP → haplogroup maps
      if (node.snps && Array.isArray(node.snps)) {
        for (const snp of node.snps) {
          if (snp.rsid) {
            this.snpToHaplogroup.set(snp.rsid.toLowerCase(), id);
          }
          if (snp.pos) {
            this.posToHaplogroup.set(`Y:${snp.pos}`, id);
          }
        }
      }
    }

    // Find root (node with parent === null)
    for (const [id, node] of this.tree.entries()) {
      if (node.parent === null || node.parent === undefined) {
        this.rootId = id;
        break;
      }
    }

    // Validate: Ensure all children references exist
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
   * Classify a user's Y-chromosome SNPs against the phylogenetic tree.
   *
   * @param {Map<string, Object>} userYSNPs - Map<rsid_lowercase, {genotype, allele1, allele2}>
   *        Can also accept the snpMap from DNAParser filtered to chrY.
   * @returns {Object} Classification result
   */
  classify(userYSNPs) {
    if (!this.rootId) {
      return this._emptyResult('No root node found in tree');
    }

    // Normalize input: accept either Map or plain object
    let snpMap;
    if (userYSNPs instanceof Map) {
      snpMap = userYSNPs;
    } else if (typeof userYSNPs === 'object') {
      snpMap = new Map(Object.entries(userYSNPs));
    } else {
      return this._emptyResult('Invalid input');
    }

    // ── Path-Based Scoring Traversal ──
    // Score all nodes in the tree individually
    const scores = new Map();
    for (const [nodeId, node] of this.tree.entries()) {
      scores.set(nodeId, this._scoreNode(node, snpMap));
    }

    // Compute path scores for all nodes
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
    // (except root A0-T which is our fallback)
    const validCandidates = candidates.filter(c => c.id === this.rootId || c.posCount > 0);

    // Sort valid candidates to find the winner:
    // 1. Highest net path score (pos - neg)
    // 2. Highest positive count (tiebreaker)
    // 3. SHORTEST path / shallowest branch (tiebreaker) -> avoids hallucinating deep branches with no evidence
    validCandidates.sort((a, b) => {
      if (b.net !== a.net) return b.net - a.net;
      if (b.posCount !== a.posCount) return b.posCount - a.posCount;
      return a.path.length - b.path.length;
    });

    const winnerCandidate = validCandidates[0] || candidates.find(c => c.id === this.rootId);
    const path = winnerCandidate.path;

    // Find runner-up (highest scored candidate that is not an ancestor or descendant of the winner)
    const winnerAncestors = new Set(path);
    const runnerUpCandidates = candidates.filter(c => {
      if (winnerAncestors.has(c.id)) return false;
      // Also exclude descendants of winner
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

    const bestRunnerUp = runnerUpCandidates[0];


    // ── Build result ──
    const terminalId = path[path.length - 1];
    const terminalNode = this.tree.get(terminalId);
    const evidence = this.getSNPEvidence(terminalId, snpMap);
    const fullPathEvidence = this._getFullPathEvidence(path, snpMap);

    // Confidence calculation
    let confidence = 'LOW';
    if (winnerCandidate.net >= 1) {
      if (winnerCandidate.negCount === 0 && (!bestRunnerUp || winnerCandidate.net - bestRunnerUp.net >= 1)) {
        confidence = 'HIGH';
      } else {
        confidence = 'MEDIUM';
      }
    }

    // Runner-up info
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

    // Child scores for transparency (children of the winner node)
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
      allChildScores: childScores
    };
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Score a single node
  // ─────────────────────────────────────────────

  /**
   * Evaluate how well a user's SNPs match a node's defining SNPs.
   */
  _scoreNode(node, snpMap) {
    let positive = 0;
    let negative = 0;
    let nocall = 0;
    const details = { pos: [], neg: [], miss: [] };

    if (!node.snps || !Array.isArray(node.snps)) {
      return { positive: 0, negative: 0, nocall: 0, net: 0, details };
    }

    for (const snp of node.snps) {
      // Try lookup by rsid first, then by position
      let userSNP = null;
      if (snp.rsid) {
        userSNP = snpMap.get(snp.rsid.toLowerCase());
      }
      if (!userSNP && snp.pos) {
        userSNP = snpMap.get(`Y:${snp.pos}`);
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

      // Y chromosome is haploid — typically single allele, but chips may report two
      const userAlleles = [userSNP.allele1];
      if (userSNP.allele2 && userSNP.allele2 !== userSNP.allele1) {
        userAlleles.push(userSNP.allele2);
      }

      const hasDerived = userAlleles.includes(snp.derived);
      const hasAncestral = userAlleles.includes(snp.ancestral);

      if (hasDerived && !hasAncestral) {
        // Clear derived — strong positive
        positive++;
        details.pos.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          userAllele: userSNP.genotype,
          derived: snp.derived,
          ancestral: snp.ancestral
        });
      } else if (hasAncestral && !hasDerived) {
        // Clear ancestral — contradicts this branch
        negative++;
        details.neg.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          userAllele: userSNP.genotype,
          derived: snp.derived,
          ancestral: snp.ancestral
        });
      } else if (hasDerived && hasAncestral) {
        // Heterozygous on Y? Unusual — could be chip noise. Count as weak positive.
        positive += 0.5;
        details.pos.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          userAllele: userSNP.genotype,
          derived: snp.derived,
          ancestral: snp.ancestral,
          note: 'heterozygous_on_Y'
        });
      } else {
        // Neither allele matches known ancestral/derived — treat as nocall
        nocall++;
        details.miss.push({
          name: snp.name || snp.rsid,
          rsid: snp.rsid,
          pos: snp.pos,
          expected_derived: snp.derived,
          userAllele: userSNP.genotype,
          note: 'allele_mismatch'
        });
      }
    }

    return {
      positive,
      negative,
      nocall,
      net: positive - negative,
      details
    };
  }

  // ─────────────────────────────────────────────
  // PUBLIC: Confidence calculation
  // ─────────────────────────────────────────────

  /**
   * @returns {"HIGH"|"MEDIUM"|"LOW"}
   */
  _calculateConfidence(lastScoredResult, fullPathEvidence) {
    const totalPositive = fullPathEvidence.positive.length;
    const totalNegative = fullPathEvidence.negative.length;
    const net = totalPositive - totalNegative;

    // Compute runner-up gap from the scored result
    let runnerUpGap = Infinity;
    if (lastScoredResult && lastScoredResult.best && lastScoredResult.runnerUp) {
      runnerUpGap = lastScoredResult.best.net - lastScoredResult.runnerUp.net;
    }

    // Confidence calculation based on net score and gap
    // Reduced strictness to allow "HIGH" (Extra Alta) on consumer chips that lack density
    if (net >= 2 && runnerUpGap >= 1) {
      return 'HIGH';
    }
    if (net >= 1) {
      return 'MEDIUM';
    }
    return 'LOW';
  }

  // ─────────────────────────────────────────────
  // PUBLIC: Get full path from root to haplogroup
  // ─────────────────────────────────────────────

  /**
   * @param {string} haplogroupId
   * @returns {string[]} Path from root to the given haplogroup
   */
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

  // ─────────────────────────────────────────────
  // PUBLIC: Get SNP evidence for a haplogroup
  // ─────────────────────────────────────────────

  /**
   * @param {string} haplogroupId
   * @param {Map} snpMap - User's SNP map
   * @returns {Object} { positive, negative, missing }
   */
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

  // ─────────────────────────────────────────────
  // PRIVATE: Get combined evidence across full path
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
  // PUBLIC: Get runner-up (secondary prediction)
  // ─────────────────────────────────────────────

  /**
   * Find the runner-up at the deepest divergence point.
   * This is already returned by classify(), but available standalone.
   *
   * @param {Object[]} childScores - Array from classify result
   * @param {string} winnerId - The winning haplogroup ID
   * @returns {Object|null}
   */
  getRunnerUp(childScores, winnerId) {
    if (!childScores || childScores.length < 2) return null;

    const sorted = [...childScores]
      .filter(s => s.id !== winnerId)
      .sort((a, b) => b.net - a.net);

    if (sorted.length === 0) return null;

    const winner = childScores.find(s => s.id === winnerId);
    return {
      haplogroup: sorted[0].id,
      score: sorted[0].net,
      difference: (winner ? winner.net : 0) - sorted[0].net
    };
  }

  // ─────────────────────────────────────────────
  // PUBLIC: Quick lookup — which haplogroup owns an rsid?
  // ─────────────────────────────────────────────

  getHaplogroupForSNP(rsid) {
    return this.snpToHaplogroup.get(String(rsid).toLowerCase()) || null;
  }

  // ─────────────────────────────────────────────
  // PRIVATE: Empty result helper
  // ─────────────────────────────────────────────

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
      error: error
    };
  }
}

// ═══════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════
if (typeof window !== 'undefined') {
  window.YDNAEngine = YDNAEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { YDNAEngine };
}
