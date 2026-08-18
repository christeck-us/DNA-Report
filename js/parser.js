/**
 * DNA-Report | MiADNdice — Universal Raw DNA Parser
 * Version 1.0.0
 * 
 * Supports:
 * - AncestryDNA (V1/V2)
 * - MyHeritage (GSA UTF-16/UTF-8)
 * - 23andMe (V3/V4/V5)
 * - FamilyTreeDNA (FTDNA)
 * - Generic VCF
 */

class DNAParser {
  constructor() {
    this.snps = [];
    this.snpMap = new Map();         // rsid -> snp, position -> snp
    this.chromosomes = new Map();    // chr -> array of snps
    this.metadata = {
      format: 'UNKNOWN',
      totalSnps: 0,
      ySnps: 0,
      xSnps: 0,
      mtSnps: 0,
      autosomalSnps: 0,
      build: 'GRCh37'
    };
  }

  /**
   * Main entry point to parse raw file content
   * @param {string} fileText - Text content of raw file
   * @param {string} fileName - File name for hint
   * @returns {Object} { metadata, snps, snpMap, chromosomes }
   */
  parse(fileText, fileName = '') {
    // Reset state
    this.snps = [];
    this.snpMap = new Map();
    this.chromosomes = new Map();
    this.metadata = {
      format: 'UNKNOWN',
      totalSnps: 0,
      ySnps: 0,
      xSnps: 0,
      mtSnps: 0,
      autosomalSnps: 0,
      build: 'GRCh37'
    };

    const format = this.detectFormat(fileText, fileName);
    this.metadata.format = format;

    // Clean BOM if present (UTF-8 / UTF-16 BOM)
    let cleanText = fileText.replace(/^\uFEFF/, '');

    const lines = cleanText.split(/\r?\n/);

    // Detect reference genome build (GRCh37 vs GRCh38 vs NCBI36)
    const buildInfo = this.detectBuild(lines);
    this.metadata.build = buildInfo.build;
    this.metadata.buildDetectedBy = buildInfo.method;

    switch (format) {
      case 'ANCESTRY_V1':
      case 'ANCESTRY_V2':
        this._parseAncestry(lines);
        break;
      case 'MYHERITAGE':
        this._parseMyHeritage(lines);
        break;
      case '23ANDME':
        this._parse23andMe(lines);
        break;
      case 'FTDNA':
        this._parseFTDNA(lines);
        break;
      case 'VCF':
        this._parseVCF(lines);
        break;
      default:
        // Try auto-detect line format if header was missing
        this._parseGeneric(lines);
        break;
    }

    this._finalizeMetadata();

    return {
      metadata: this.metadata,
      snps: this.snps,
      snpMap: this.snpMap,
      chromosomes: this.chromosomes,
      getChromosomeSNPs: (chr) => this.getChromosomeSNPs(chr),
      getSNPByRsid: (rsid) => this.getSNPByRsid(rsid),
      getSNPByPosition: (chr, pos) => this.getSNPByPosition(chr, pos)
    };
  }

  /**
   * Detects vendor format based on header or filename
   */
  detectFormat(text, fileName = '') {
    const head = text.slice(0, 4096);
    const lowerName = fileName.toLowerCase();

    if (head.includes('AncestryDNA')) return 'ANCESTRY_V1';
    if (head.includes('MyHeritage') || lowerName.includes('myheritage')) return 'MYHERITAGE';
    if (head.includes('23andMe') || head.includes('# rsid\tchromosome')) return '23ANDME';
    if (head.includes('FTDNA') || lowerName.includes('ftdna') || head.includes('RSID,CHROMOSOME,POSITION,RESULT')) return 'FTDNA';
    if (head.startsWith('##fileformat=VCF') || head.includes('##fileformat=VCF')) return 'VCF';

    // Heuristics for headerless or custom text
    if (head.includes('rsid') && head.includes('allele1')) return 'ANCESTRY_V1';
    if (head.includes('RSID') && head.includes('RESULT')) return 'MYHERITAGE';

    return 'UNKNOWN';
  }

  /**
   * Detects genome reference assembly build (GRCh37 / hg19 vs GRCh38 / hg38 vs NCBI36 / hg18)
   */
  detectBuild(lines) {
    // 1. Scan header comments
    const maxHeaderLines = Math.min(lines.length, 100);
    for (let i = 0; i < maxHeaderLines; i++) {
      const line = lines[i];
      if (!line.startsWith('#') && !line.startsWith('##')) continue;
      const lower = line.toLowerCase();
      if (lower.includes('grch38') || lower.includes('build 38') || lower.includes('assembly=38') || lower.includes('hg38')) {
        return { build: 'GRCh38', method: 'header' };
      }
      if (lower.includes('grch37') || lower.includes('build 37') || lower.includes('assembly=37') || lower.includes('hg19') || lower.includes('b37')) {
        return { build: 'GRCh37', method: 'header' };
      }
      if (lower.includes('ncbi36') || lower.includes('build 36') || lower.includes('hg18') || lower.includes('b36')) {
        return { build: 'NCBI36', method: 'header' };
      }
    }

    // 2. Empirical coordinate verification using hallmark SNPs
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      const lower = line.toLowerCase();

      // Check MTHFR rs1801133
      if (lower.includes('rs1801133')) {
        const parts = line.split(/[\t,]/);
        if (parts.length >= 3) {
          const pos = parseInt(parts[2], 10);
          if (!isNaN(pos)) {
            if (Math.abs(pos - 11856378) < 1000) return { build: 'GRCh37', method: 'empirical' };
            if (Math.abs(pos - 11785723) < 1000) return { build: 'GRCh38', method: 'empirical' };
            if (Math.abs(pos - 11765270) < 1000) return { build: 'NCBI36', method: 'empirical' };
          }
        }
      }

      // Check CCR5 rs333
      if (lower.includes('rs333')) {
        const parts = line.split(/[\t,]/);
        if (parts.length >= 3) {
          const pos = parseInt(parts[2], 10);
          if (!isNaN(pos)) {
            if (Math.abs(pos - 46414947) < 1000) return { build: 'GRCh37', method: 'empirical' };
            if (Math.abs(pos - 46373452) < 1000) return { build: 'GRCh38', method: 'empirical' };
          }
        }
      }
    }

    // Default for consumer arrays (AncestryDNA, 23andMe, MyHeritage)
    return { build: 'GRCh37', method: 'default_consumer_array' };
  }

  /**
   * Normalize chromosome names to: "1"-"22", "X", "Y", "MT"
   */
  normalizeChromosome(chr) {
    if (!chr) return '';
    let c = String(chr).trim().toUpperCase();
    if (c.startsWith('CHR')) c = c.slice(3);
    if (c === '23') return 'X';
    if (c === '24') return 'Y';
    if (c === '25' || c === 'M' || c === 'MT' || c === '26') return 'MT';
    if (c === 'XY') return 'X';
    return c;
  }

  /**
   * Normalize genotype to 1-2 characters uppercase (e.g. "A", "AG", "C", "T", "--" for no-call)
   */
  normalizeGenotype(g1, g2 = '') {
    let raw = (g1 + (g2 || '')).replace(/[\s\/,\t]/g, '').toUpperCase();
    if (!raw || raw.includes('-') || raw.includes('0') || raw.includes('.')) {
      return '--'; // No-call
    }
    return raw;
  }

  /**
   * Helper to store SNP in data structures
   */
  _addSNP(rsid, chr, pos, allele1, allele2 = '') {
    const normalizedChr = this.normalizeChromosome(chr);
    if (!normalizedChr) return;

    const parsedPos = parseInt(pos, 10);
    if (isNaN(parsedPos)) return;

    const cleanRsid = String(rsid).trim();
    const genotype = this.normalizeGenotype(allele1, allele2);

    const a1 = genotype.length >= 1 && genotype !== '--' ? genotype[0] : '-';
    const a2 = genotype.length >= 2 && genotype !== '--' ? genotype[1] : a1;

    const snpObj = {
      rsid: cleanRsid,
      chromosome: normalizedChr,
      position: parsedPos,
      genotype: genotype,
      allele1: a1,
      allele2: a2
    };

    this.snps.push(snpObj);

    // Map by rsid
    if (cleanRsid && cleanRsid !== '.') {
      this.snpMap.set(cleanRsid.toLowerCase(), snpObj);
    }
    // Map by position key "CHR:POS"
    this.snpMap.set(`${normalizedChr}:${parsedPos}`, snpObj);

    // Group by chromosome
    if (!this.chromosomes.has(normalizedChr)) {
      this.chromosomes.set(normalizedChr, []);
    }
    this.chromosomes.get(normalizedChr).push(snpObj);
  }

  /**
   * AncestryDNA Parser (rsid \t chromosome \t position \t allele1 \t allele2)
   */
  _parseAncestry(lines) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#') || line.startsWith('rsid')) continue;
      const parts = line.split(/\t/);
      if (parts.length >= 5) {
        this._addSNP(parts[0], parts[1], parts[2], parts[3], parts[4]);
      }
    }
  }

  /**
   * MyHeritage Parser ("RSID","CHROMOSOME","POSITION","RESULT") or TSV
   */
  _parseMyHeritage(lines) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#') || line.startsWith('RSID') || line.startsWith('"RSID"')) continue;
      
      // Clean quotes
      const cleanLine = line.replace(/"/g, '');
      const parts = cleanLine.split(/[\t,]/);
      if (parts.length >= 4) {
        const result = parts[3];
        const a1 = result.length >= 1 ? result[0] : '-';
        const a2 = result.length >= 2 ? result[1] : a1;
        this._addSNP(parts[0], parts[1], parts[2], a1, a2);
      }
    }
  }

  /**
   * 23andMe Parser (rsid \t chromosome \t position \t genotype)
   */
  _parse23andMe(lines) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#') || line.startsWith('rsid')) continue;
      const parts = line.split(/\t/);
      if (parts.length >= 4) {
        const gt = parts[3];
        const a1 = gt.length >= 1 ? gt[0] : '-';
        const a2 = gt.length >= 2 ? gt[1] : a1;
        this._addSNP(parts[0], parts[1], parts[2], a1, a2);
      }
    }
  }

  /**
   * FTDNA Parser ("RSID","CHROMOSOME","POSITION","RESULT")
   */
  _parseFTDNA(lines) {
    this._parseMyHeritage(lines); // Same format structure
  }

  /**
   * VCF Parser
   */
  _parseVCF(lines) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/\t/);
      if (parts.length >= 5) {
        const chr = parts[0];
        const pos = parts[1];
        const rsid = parts[2];
        const ref = parts[3];
        const alt = parts[4];
        
        let gt = ref;
        if (parts.length >= 10 && parts[9]) {
          const sampleCol = parts[9].split(':')[0];
          if (sampleCol === '0/0' || sampleCol === '0|0') gt = ref + ref;
          else if (sampleCol === '0/1' || sampleCol === '0|1' || sampleCol === '1/0' || sampleCol === '1|0') gt = ref + alt;
          else if (sampleCol === '1/1' || sampleCol === '1|1') gt = alt + alt;
        } else {
          gt = ref + alt;
        }

        const a1 = gt.length >= 1 ? gt[0] : '-';
        const a2 = gt.length >= 2 ? gt[1] : a1;
        this._addSNP(rsid, chr, pos, a1, a2);
      }
    }
  }

  /**
   * Generic fallback parser
   */
  _parseGeneric(lines) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim().replace(/"/g, '');
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/[\t,]/);
      if (parts.length >= 4) {
        if (parts[0].toLowerCase().includes('rsid')) continue;
        if (parts.length >= 5) {
          this._addSNP(parts[0], parts[1], parts[2], parts[3], parts[4]);
        } else {
          const gt = parts[3];
          const a1 = gt.length >= 1 ? gt[0] : '-';
          const a2 = gt.length >= 2 ? gt[1] : a1;
          this._addSNP(parts[0], parts[1], parts[2], a1, a2);
        }
      }
    }
  }

  /**
   * Finalize counts in metadata
   */
  _finalizeMetadata() {
    this.metadata.totalSnps = this.snps.length;
    this.metadata.ySnps = (this.chromosomes.get('Y') || []).length;
    this.metadata.xSnps = (this.chromosomes.get('X') || []).length;
    this.metadata.mtSnps = (this.chromosomes.get('MT') || []).length;

    let autosomal = 0;
    for (let i = 1; i <= 22; i++) {
      autosomal += (this.chromosomes.get(String(i)) || []).length;
    }
    this.metadata.autosomalSnps = autosomal;
  }

  /**
   * Public lookup helpers
   */
  getChromosomeSNPs(chr) {
    const normChr = this.normalizeChromosome(chr);
    return this.chromosomes.get(normChr) || [];
  }

  getSNPByRsid(rsid) {
    if (!rsid) return null;
    return this.snpMap.get(String(rsid).trim().toLowerCase()) || null;
  }

  getSNPByPosition(chr, pos) {
    const normChr = this.normalizeChromosome(chr);
    return this.snpMap.get(`${normChr}:${pos}`) || null;
  }
}

// Export for browser global scope
if (typeof window !== 'undefined') {
  window.DNAParser = DNAParser;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DNAParser;
}
