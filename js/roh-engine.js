/**
 * DNA-Report | MiADNdice — Runs of Homozygosity (ROH) Engine
 * Version 2.0.0
 * 
 * Herramienta de detección de segmentos continuos de homocigosis (ROH)
 * y cálculo del Coeficiente de Endogamia Genómica (F_ROH / "Are Your Parents Related?").
 * Utiliza interpolación sobre el mapa genético humano (cM) de recombinación.
 */

class ROHEngine {
  /**
   * @param {Object} [geneticMap] - Contenido de data/genetic-map-lite.json
   */
  constructor(geneticMap = null) {
    this.geneticMap = geneticMap;
    this.TOTAL_GENOME_CM = geneticMap?.genomeLengthCm || 3589.8;

    this.results = {
      segments: [],
      totalLengthCm: 0,
      largestSegmentCm: 0,
      totalSnps: 0,
      froh: 0, // Inbreeding coefficient (0.0 to 1.0)
      frohPercent: 0, // e.g. 6.25%
      isRelated: false,
      relationshipPrediction: {
        degree: 'unrelated',
        label_es: 'Sin evidencia de consanguinidad reciente',
        label_en: 'No evidence of recent inbreeding',
        expectedF: '0%'
      }
    };

    // Umbrales estándar bioinformáticos (similares a PLINK / GEDmatch / bcftools roh)
    this.MIN_SNPS = 100;
    this.MIN_CM = 5.0; // Segmentos ≥ 5.0 cM
    this.BP_PER_CM_FALLBACK = 1000000; 
  }

  /**
   * Asigna o actualiza el mapa genético
   */
  setGeneticMap(map) {
    this.geneticMap = map;
    if (map?.genomeLengthCm) {
      this.TOTAL_GENOME_CM = map.genomeLengthCm;
    }
  }

  /**
   * Convierte una posición en pares de bases (bp) a centimorgans (cM) usando interpolación lineal
   */
  bpToCm(chr, bp) {
    if (!this.geneticMap || !this.geneticMap.chromosomes) {
      return bp / this.BP_PER_CM_FALLBACK;
    }

    const chrMap = this.geneticMap.chromosomes[String(chr)];
    if (!chrMap || !chrMap.checkpoints || chrMap.checkpoints.length === 0) {
      return bp / this.BP_PER_CM_FALLBACK;
    }

    const pts = chrMap.checkpoints;
    if (bp <= pts[0][0]) return pts[0][1];
    if (bp >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];

    // Búsqueda binaria para encontrar el intervalo [p1, p2]
    let low = 0;
    let high = pts.length - 1;

    while (low <= high) {
      const mid = (low + high) >> 1;
      if (pts[mid][0] === bp) {
        return pts[mid][1];
      }
      if (pts[mid][0] < bp) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    const p1 = pts[high];
    const p2 = pts[low];
    const t = (bp - p1[0]) / (p2[0] - p1[0]);
    return p1[1] + t * (p2[1] - p1[1]);
  }

  /**
   * Ejecuta el análisis de endogamia (ROH)
   * @param {Object} parsedData - Resultado de DNAParser.parse()
   * @returns {Object} Resultados del análisis
   */
  run(parsedData) {
    if (!parsedData || !parsedData.chromosomes) return null;
    
    this.results.segments = [];
    let totalLength = 0;
    let largest = 0;

    // Solo cromosomas autosómicos (1-22)
    for (let chr = 1; chr <= 22; chr++) {
      const snps = parsedData.chromosomes.get(String(chr));
      if (!snps || snps.length === 0) continue;

      // Asegurar ordenamiento por posición genómica
      snps.sort((a, b) => a.position - b.position);

      let currentSegment = null;

      for (let i = 0; i < snps.length; i++) {
        const snp = snps[i];
        
        // Ignorar No-Calls o genotipos inválidos
        if (snp.genotype.length !== 2 || snp.genotype.includes('-') || snp.genotype.includes('0')) {
          continue; 
        }

        const isHomozygous = (snp.allele1 === snp.allele2);

        if (isHomozygous) {
          if (!currentSegment) {
            currentSegment = {
              chr: chr,
              startPos: snp.position,
              endPos: snp.position,
              snpCount: 1,
              startIdx: i
            };
          } else {
            currentSegment.endPos = snp.position;
            currentSegment.snpCount++;
          }
        } else {
          // Heterocigoto rompe el bloque de homocigosis
          if (currentSegment) {
            this._evaluateSegment(currentSegment);
            currentSegment = null;
          }
        }
      }

      // Evaluar si el segmento se extendió hasta el final del cromosoma
      if (currentSegment) {
        this._evaluateSegment(currentSegment);
      }
    }

    // Consolidar métricas
    this.results.totalLengthCm = Number(this.results.segments.reduce((acc, seg) => acc + seg.lengthCm, 0).toFixed(2));
    this.results.totalSnps = this.results.segments.reduce((acc, seg) => acc + seg.snpCount, 0);
    
    if (this.results.segments.length > 0) {
      this.results.largestSegmentCm = Number(Math.max(...this.results.segments.map(seg => seg.lengthCm)).toFixed(2));
    } else {
      this.results.largestSegmentCm = 0;
    }

    // Coeficiente F_ROH = suma(cM) / totalGenomeCm
    const froh = this.results.totalLengthCm / this.TOTAL_GENOME_CM;
    this.results.froh = Number(froh.toFixed(4));
    this.results.frohPercent = Number((froh * 100).toFixed(2));

    // Determinar parentesco probable
    this.results.relationshipPrediction = this._classifyRelationship(this.results.totalLengthCm, this.results.frohPercent);
    this.results.isRelated = this.results.totalLengthCm >= 15.0;

    return this.results;
  }

  _evaluateSegment(segment) {
    const lengthBp = segment.endPos - segment.startPos;
    let lengthCm;

    if (this.geneticMap) {
      const startCm = this.bpToCm(segment.chr, segment.startPos);
      const endCm = this.bpToCm(segment.chr, segment.endPos);
      lengthCm = Math.max(0, endCm - startCm);
    } else {
      lengthCm = lengthBp / this.BP_PER_CM_FALLBACK;
    }

    if (segment.snpCount >= this.MIN_SNPS && lengthCm >= this.MIN_CM) {
      segment.lengthCm = Number(lengthCm.toFixed(2));
      segment.lengthBp = lengthBp;
      this.results.segments.push(segment);
    }
  }

  _classifyRelationship(totalCm, frohPct) {
    if (frohPct >= 20.0 || totalCm >= 700) {
      return {
        degree: '1st_degree',
        label_es: 'Padres de 1er Grado (Hermanos o Padre-Hija/Madre-Hijo)',
        label_en: '1st Degree Relatives (Full Siblings or Parent-Child)',
        expectedF: '~25%'
      };
    }
    if (frohPct >= 9.0 || totalCm >= 320) {
      return {
        degree: '2nd_degree',
        label_es: 'Padres de 2do Grado (Tío-Sobrina / Medios Hermanos / Abuelo-Nieto)',
        label_en: '2nd Degree Relatives (Avuncular / Half-Siblings)',
        expectedF: '~12.5%'
      };
    }
    if (frohPct >= 4.0 || totalCm >= 140) {
      return {
        degree: '3rd_degree',
        label_es: 'Primos Hermanos (1st Cousins)',
        label_en: 'First Cousins',
        expectedF: '~6.25%'
      };
    }
    if (frohPct >= 1.2 || totalCm >= 45) {
      return {
        degree: '4th_degree',
        label_es: 'Primos Segundos (2nd Cousins)',
        label_en: 'Second Cousins',
        expectedF: '~1.56%'
      };
    }
    if (frohPct >= 0.4 || totalCm >= 15) {
      return {
        degree: 'distant',
        label_es: 'Consanguinidad Leve o Endogamia Poblacional Histórica',
        label_en: 'Distant Inbreeding / Population Endogamy',
        expectedF: '<1%'
      };
    }
    return {
      degree: 'unrelated',
      label_es: 'Sin evidencia de consanguinidad reciente (Padres no emparentados)',
      label_en: 'No evidence of recent inbreeding (Unrelated parents)',
      expectedF: '0%'
    };
  }
}

// Export for module systems and browsers
if (typeof window !== 'undefined') {
  window.ROHEngine = ROHEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ROHEngine;
}

