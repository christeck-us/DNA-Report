/**
 * DNA-Report | MiADNdice — Report Renderer
 * Version 1.0.0
 *
 * Dynamically builds the full report DOM from engine results.
 */

'use strict';

class ReportRenderer {

  /**
   * @param {Object} results - The complete results from App pipeline
   * @param {string} lang - 'es' or 'en'
   */
  constructor(results, lang = 'es') {
    this.r = results;
    this.lang = lang;
  }

  t(es, en) {
    return this.lang === 'es' ? es : en;
  }

  // ═══════════════════════════════════════════════
  // MAIN RENDER
  // ═══════════════════════════════════════════════

  render(container) {
    container.innerHTML = '';
    container.appendChild(this._renderHero());
    if (this.r.parsed.length >= 2) {
      container.appendChild(this._renderChipComparison());
    }
    container.appendChild(this._renderYDNA());
    container.appendChild(this._renderMtDNA());
    container.appendChild(this._renderTimeline());
    container.appendChild(this._renderHealth());
    container.appendChild(this._renderNeanderthal());
    if (this.r.admixture) container.appendChild(this._renderAdmixture());
    if (this.r.roh) container.appendChild(this._renderROH());
    container.appendChild(this._renderAnalystNote());
    container.appendChild(this._renderNextSteps());
    container.appendChild(this._renderFooter());

    // Trigger entrance animations
    requestAnimationFrame(() => {
      container.querySelectorAll('.animate-slideUp').forEach((el, i) => {
        el.style.animationDelay = `${i * 0.06}s`;
      });
      
      // Initialize Leaflet Map if container exists
      if (typeof window.L !== 'undefined' && document.getElementById('leaflet-map-container')) {
        this._initLeafletMap();
      }
    });
  }

  _initLeafletMap() {
    const mapEl = document.getElementById('leaflet-map-container');
    if (!mapEl) return;
    
    // Clear any existing map instance (for re-renders)
    if (mapEl._leaflet_id) {
      mapEl._leaflet_id = null;
      mapEl.innerHTML = '';
    }

    const map = L.map('leaflet-map-container', {
      zoomControl: true,
      minZoom: 2,
      maxZoom: 6,
      attributionControl: false
    }).setView([20, 40], 2);

    // Add a dark/minimalist CartoDB tile layer
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 19
    }).addTo(map);

    const n = this.r.narrative;
    if (!n) return;

    const pRoute = n.paternalRoute || [];
    const mRoute = n.maternalRoute || [];

    // Helper to draw geodesic-like bezier routes
    const drawRoute = (route, color) => {
      if (!route || route.length === 0) return;
      
      const latlngs = route.map(pt => [pt.lat, pt.lng]);
      
      // We'll just draw a curved polyline using bezier control points (simplified mapping here)
      // Standard Leaflet Polyline for now, but stylized with dashed arrays to look like migration
      const polyline = L.polyline(latlngs, {
        color: color,
        weight: 3,
        opacity: 0.8,
        dashArray: '8, 8',
        lineCap: 'round'
      }).addTo(map);

      // Add markers
      route.forEach((pt, idx) => {
        const isTerminal = (idx === route.length - 1);
        const marker = L.circleMarker([pt.lat, pt.lng], {
          radius: isTerminal ? 8 : 5,
          fillColor: color,
          color: '#ffffff',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.8
        }).addTo(map);
        
        marker.bindTooltip(`<strong>${pt.haplogroup}</strong><br/>${this.t(pt.origin_es, pt.origin_en)}`, {
          permanent: isTerminal,
          direction: 'top',
          className: 'map-tooltip',
          offset: [0, -10]
        });
      });
    };

    drawRoute(pRoute, '#00f2fe'); // Cyan for Y-DNA
    drawRoute(mRoute, '#ff5858'); // Red for mtDNA
  }

  // ═══════════════════════════════════════════════
  // HERO SECTION
  // ═══════════════════════════════════════════════

  _renderHero() {
    const primary = this.r.parsed[0];
    const name = this.r.userInfo?.name || '';
    const surname = this.r.userInfo?.surname || '';
    const fullName = [name, surname].filter(Boolean).join(' ') || this.t('Tu Genoma', 'Your Genome');

    const sec = this._el('section', 'report-hero');
    sec.innerHTML = `
      <div class="container">
        <div class="text-center animate-slideUp">
          <span class="section-label">${this.t('Reporte Genómico', 'Genomic Report')}</span>
          <h1 class="hero__title">
            <span class="gradient-text">${this._esc(fullName)}</span>
          </h1>
          <p style="color:var(--text-secondary); margin-bottom:var(--space-xl);">
            ${this.t(this.r.summary?.es || '', this.r.summary?.en || '')}
          </p>
        </div>
        <div class="stat-grid animate-slideUp">
          ${this._statCard('🧬', this._formatNum(primary?.metadata?.totalSnps || 0), this.t('SNPs Analizados', 'SNPs Analyzed'))}
          ${this._statCard('📍', this._formatNum(primary?.metadata?.ySnps || 0), this.t('Y-SNPs', 'Y-SNPs'))}
          ${this._statCard('🏥', String(this.r.health?.summary?.found || 0), this.t('Marcadores Salud', 'Health Markers'))}
          ${this._statCard('🦴', (this.r.neanderthal?.estimatedPercentage || 0) + '%', this.t('ADN Neandertal', 'Neanderthal DNA'))}
        </div>
        <div class="flex-center gap-md" style="margin-top:var(--space-lg);">
          <button class="btn btn--primary" onclick="window.ReportRenderer.exportPDF('${this.lang}')">
            📄 ${this.t('Exportar PDF', 'Export PDF')}
          </button>
          <a href="index.html" class="btn btn--secondary">
            ← ${this.t('Nuevo análisis', 'New analysis')}
          </a>
        </div>
      </div>
    `;
    return sec;
  }

  _statCard(icon, value, label) {
    return `
      <div class="card stat-card">
        <div style="font-size:1.8rem;">${icon}</div>
        <div class="stat-card__value gradient-text">${value}</div>
        <div class="stat-card__label">${label}</div>
      </div>
    `;
  }

  // ═══════════════════════════════════════════════
  // CHIP COMPARISON (if 2 files)
  // ═══════════════════════════════════════════════

  _renderChipComparison() {
    try {
      const f1 = this.r.parsed[0];
      const f2 = this.r.parsed[1];
      const xv = this.r.crossValidation;

      const sec = this._el('section', 'chip-comparison');
      sec.innerHTML = `
        <div class="container">
          <span class="section-label">${this.t('Validación Cruzada', 'Cross-Validation')}</span>
          <h2>${this.t('Comparativa de Chips', 'Chip Comparison')}</h2>
          <div class="card" style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${this.t('Métrica', 'Metric')}</th>
                  <th>${this._esc(f1.fileName || 'Archivo 1')}</th>
                  <th>${this._esc(f2.fileName || 'Archivo 2')}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>${this.t('Formato', 'Format')}</td><td>${f1.metadata?.format || ''}</td><td>${f2.metadata?.format || ''}</td></tr>
                <tr><td>Total SNPs</td><td>${this._formatNum(f1.metadata?.totalSnps)}</td><td>${this._formatNum(f2.metadata?.totalSnps)}</td></tr>
                <tr><td>Y-SNPs</td><td>${this._formatNum(f1.metadata?.ySnps)}</td><td>${this._formatNum(f2.metadata?.ySnps)}</td></tr>
                <tr><td>X-SNPs</td><td>${this._formatNum(f1.metadata?.xSnps)}</td><td>${this._formatNum(f2.metadata?.xSnps)}</td></tr>
                <tr><td>mtDNA SNPs</td><td>${this._formatNum(f1.metadata?.mtSnps)}</td><td>${this._formatNum(f2.metadata?.mtSnps)}</td></tr>
                <tr><td>${this.t('Autosomales', 'Autosomal')}</td><td>${this._formatNum(f1.metadata?.autosomalSnps)}</td><td>${this._formatNum(f2.metadata?.autosomalSnps)}</td></tr>
              </tbody>
            </table>
          </div>
          ${xv ? `
          <div class="card" style="margin-top:var(--space-md);">
            <h3>${this.t('Concordancia en Marcadores de Salud', 'Health Marker Concordance')}</h3>
            <div class="progress-bar progress-bar--thick" style="margin:var(--space-md) 0;">
              <div class="progress-bar__fill" style="width:${xv.concordanceRate || 0}%;"></div>
            </div>
            <p style="text-align:center; font-family:var(--font-mono); color:var(--accent-cyan);">
              ${xv.concordanceRate || 0}% ${this.t('concordancia', 'concordance')} (${xv.matches || 0} ${this.t('coincidencias', 'matches')}, ${xv.mismatches || 0} ${this.t('discrepancias', 'discrepancies')})
            </p>
            ${(xv.discrepancies && xv.discrepancies.length > 0) ? `
            <details style="margin-top:var(--space-sm);">
              <summary style="cursor:pointer; color:var(--accent-amber);">⚠️ ${xv.discrepancies.length} ${this.t('discrepancias encontradas', 'discrepancies found')}</summary>
              <ul style="margin-top:var(--space-xs); font-size:0.85rem;">
                ${xv.discrepancies.map(d => `<li><code>${d.rsid}</code> (${d.gene}): ${d.file1Genotype} vs ${d.file2Genotype}</li>`).join('')}
              </ul>
            </details>` : ''}
          </div>` : ''}
        </div>
      `;
      return sec;
    } catch (e) {
      console.error('Error rendering chip comparison:', e);
      const errSec = this._el('section', 'chip-comparison error');
      errSec.innerHTML = `<div class="container"><div class="card" style="border:1px solid red;"><h3 style="color:red;">Error Renderizando Comparativa</h3><pre style="color:#ff8888; overflow-x:auto;">${e.stack}</pre></div></div>`;
      return errSec;
    }
  }

  // ═══════════════════════════════════════════════
  // ADMIXTURE SECTION
  // ═══════════════════════════════════════════════

  _renderAdmixture() {
    const adm = this.r.admixture;
    if (!adm || !adm.proportions) return this._el('div');

    const sec = this._el('section', 'admixture-section');
    sec.id = 'admixture';

    // Colores para el pie chart
    const colors = ['var(--accent-green)', 'var(--accent-cyan)', 'var(--accent-amber)', 'var(--accent-indigo)', 'var(--accent-orange)', 'var(--accent-rose)'];
    let gradientStops = [];
    let currentPct = 0;
    
    const propKeys = Object.keys(adm.proportions);
    const legendHtml = propKeys.map((k, i) => {
      const val = adm.proportions[k];
      const color = colors[i % colors.length];
      const nextPct = currentPct + val;
      gradientStops.push(`${color} ${currentPct}% ${nextPct}%`);
      currentPct = nextPct;
      return `<div class="cchip-stat"><span style="color:${color};font-weight:bold;">●</span> <span>${this._esc(k.replace(/_/g, ' '))}</span><span>${val}%</span></div>`;
    }).join('');

    // Ajustar si la suma no es 100% exacta
    if (currentPct < 100 && gradientStops.length > 0) {
      gradientStops.push(`var(--bg-glass-strong) ${currentPct}% 100%`);
    }

    const conicStr = gradientStops.join(', ');

    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🌍 ${this.t('Análisis Autosomal', 'Autosomal Analysis')}</span>
        <h2>${this.t('Desglose de Ancestría', 'Ancestry Breakdown')} (${this._esc(adm.calculator)})</h2>
        <p style="color:var(--text-secondary); margin-bottom:var(--space-xl);">
          ${this.t('Basado en', 'Based on')} ${this._formatNum(adm.validSnps)} SNPs ${this.t('válidos analizados', 'valid analyzed SNPs')}.
        </p>

        <div class="chip-card animate-slideUp" style="max-width:400px; margin:0 auto; border-top:3px solid var(--accent-cyan);">
          <div class="chip-card__header">
            <div class="chip-card__logo">🧬</div>
            <div>
              <div class="chip-card__name">${this._esc(adm.calculator)}</div>
              <div class="chip-card__year">${this.t('Motor Zero-Backend', 'Zero-Backend Engine')}</div>
            </div>
          </div>
          <div class="chip-card__body">
            <div class="pie-chart" style="background: conic-gradient(${conicStr});"></div>
            ${legendHtml}
          </div>
        </div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // Y-DNA HAPLOGROUP
  // ═══════════════════════════════════════════════

  _renderYDNA() {
    const y = this.r.ydna;
    if (!y || y.haplogroup === 'Unknown') return this._el('div');

    const confColors = { HIGH: 'var(--accent-green)', MEDIUM: 'var(--accent-amber)', LOW: 'var(--accent-red)' };
    const confLabels = { HIGH: this.t('Alta', 'High'), MEDIUM: this.t('Media', 'Medium'), LOW: this.t('Baja', 'Low') };

    const pathHTML = y.path.map((p, i) => {
      const isLast = i === y.path.length - 1;
      return `<span class="phylo-node ${isLast ? 'phylo-node--active' : ''}">${p}</span>`;
    }).join('<span class="phylo-arrow">→</span>');

    // Build interactive visual tree nodes
    const phyloTreeVisualHTML = y.path.map((p, i) => {
      const isLast = i === y.path.length - 1;
      return `
        <div class="phylo-visual-step ${isLast ? 'phylo-visual-step--terminal' : ''}" style="display:inline-flex; flex-direction:column; align-items:center; position:relative; margin:6px 12px;">
          <div class="phylo-visual-node" style="width:38px; height:38px; border-radius:50%; background:${isLast ? 'linear-gradient(135deg, #00f2fe, #4facfe)' : 'var(--glass-bg)'}; border:2px solid ${isLast ? '#00f2fe' : 'var(--glass-border)'}; display:flex; align-items:center; justify-content:center; font-weight:bold; font-size:12px; color:var(--text-primary); box-shadow:${isLast ? '0 0 15px rgba(0,242,254,0.5)' : 'none'}; cursor:pointer;" title="Clado ${p}">
            ${i + 1}
          </div>
          <span style="font-size:12px; font-weight:bold; margin-top:6px; color:${isLast ? '#00f2fe' : 'var(--text-primary)'}; font-family:var(--font-mono);">${p}</span>
          ${isLast ? `<span class="badge" style="font-size:9px; margin-top:2px;">Terminal</span>` : ''}
        </div>
      `;
    }).join('<div style="display:inline-block; width:20px; height:2px; background:var(--accent-cyan); align-self:center; opacity:0.6;"></div>');

    const rootClade = (y.haplogroup && y.haplogroup.match(/^[A-Z]/)) ? y.haplogroup.match(/^[A-Z]/)[0] : 'E';
    const phyloGeoUrl = `https://phylogeographer.com/mygrations/?hg=${rootClade}&clade=${encodeURIComponent(y.haplogroup)}`;

    const sec = this._el('section', 'ydna-section');
    sec.id = 'ydna';
    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🧬 ${this.t('Haplogrupo Paterno', 'Paternal Haplogroup')}</span>
        <h2>${this.t('Línea Paterna (Y-DNA)', 'Paternal Line (Y-DNA)')}</h2>

        <div class="card haplo-card animate-slideUp">
          <div class="haplo-card__header">
            <div class="haplo-card__name gradient-text">${y.haplogroup}</div>
            <div class="haplo-card__badge" style="background:${confColors[y.confidence]}20; color:${confColors[y.confidence]}; border:1px solid ${confColors[y.confidence]}40;">
              ${confLabels[y.confidence]} ${this.t('Confianza', 'Confidence')}
            </div>
          </div>

          ${y.treeNode ? `
          <div class="haplo-card__meta">
            <span>📍 ${this.t(y.treeNode.region_es, y.treeNode.region_en)}</span>
            <span>📅 ${this.t('Formado', 'Formed')}: ~${this._formatNum(y.treeNode.formed)} ${this.t('años', 'years')}</span>
            <span>🕐 TMRCA: ~${this._formatNum(y.treeNode.tmrca)} ${this.t('años', 'years')}</span>
          </div>` : ''}

          <div class="haplo-card__score">
            <span style="color:var(--accent-green);">✅ ${y.score.positive?.length || y.score.net || 0} ${this.t('positivos', 'positive')}</span>
            <span style="color:var(--accent-red);">❌ ${y.score.negative?.length || 0} ${this.t('negativos', 'negative')}</span>
            <span style="color:var(--text-muted);">❓ ${y.score.nocalls || 0} no-calls</span>
          </div>

          ${y.runnerUp ? `
          <div class="haplo-card__runner-up">
            <span style="color:var(--text-secondary);">
              ${this.t('Segunda opción', 'Runner-up')}: <strong>${y.runnerUp.haplogroup}</strong>
              (${this.t('diferencia', 'difference')}: ${y.runnerUp.difference} ${y.runnerUp.difference <= 1 ? '⚠️' : ''})
            </span>
          </div>` : ''}
        </div>

        <div class="card animate-slideUp" style="margin-top:var(--space-md); overflow-x:auto;">
          <h3>🌳 ${this.t('Árbol Filogenético Paterno Interactivo', 'Interactive Paternal Phylogenetic Tree')}</h3>
          <p style="font-size:12px; color:var(--text-secondary); margin-bottom:var(--space-md);">
            ${this.t('Secuencia evolutiva determinista desde la raíz ancestral Y-MRCA hasta tu clado terminal específico.', 'Deterministic evolutionary sequence from the Y-MRCA ancestral root to your specific terminal clade.')}
          </p>
          
          <div style="display:flex; align-items:center; padding:12px 0; overflow-x:auto; white-space:nowrap;">
            ${phyloTreeVisualHTML}
          </div>

          <div style="background:rgba(0,242,254,0.05); border-radius:var(--radius-sm); padding:var(--space-sm); margin-top:var(--space-sm); font-size:12px; display:flex; gap:12px; align-items:center;">
            <span>ℹ️</span>
            <span>${this.t(`Recorrido filogenético de ${y.path.length} pasos de profundidad en el árbol de 515 nodos.`, `Phylogenetic traversal of depth ${y.path.length} steps in the 515-node tree.`)}</span>
          </div>
        </div>

        ${y.evidence && (y.evidence.positive.length > 0 || y.evidence.negative.length > 0) ? `
        <details class="card animate-slideUp" style="margin-top:var(--space-md);">
          <summary style="cursor:pointer; font-weight:600;">
            🔬 ${this.t('Evidencia SNP detallada', 'Detailed SNP Evidence')} (${(y.evidence.positive?.length || 0) + (y.evidence.negative?.length || 0)} markers)
          </summary>
          <div style="margin-top:var(--space-sm); max-height:300px; overflow-y:auto;">
            <table class="data-table" style="font-size:0.8rem;">
              <thead><tr><th>SNP</th><th>rsID</th><th>${this.t('Alelo', 'Allele')}</th><th>${this.t('Esperado', 'Expected')}</th><th>Status</th></tr></thead>
              <tbody>
                ${(y.evidence.positive || []).map(s => `
                  <tr><td>${s.name}</td><td><code>${s.rsid}</code></td><td>${s.userAllele}</td><td>${s.derived}</td><td style="color:var(--accent-green);">✅</td></tr>
                `).join('')}
                ${(y.evidence.negative || []).map(s => `
                  <tr><td>${s.name}</td><td><code>${s.rsid}</code></td><td>${s.userAllele}</td><td>${s.derived}</td><td style="color:var(--accent-red);">❌</td></tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </details>` : ''}

        <div style="margin-top:var(--space-md); text-align:center;">
          <a href="${phyloGeoUrl}" target="_blank" rel="noopener" class="btn btn--secondary btn--sm">
            🗺️ ${this.t('Ver en PhyloGeographer', 'View on PhyloGeographer')}
          </a>
        </div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // mtDNA HAPLOGROUP
  // ═══════════════════════════════════════════════

  _renderMtDNA() {
    const mt = this.r.mtdna;
    const sec = this._el('section', 'mtdna-section');
    sec.id = 'mtdna';

    if (!mt || mt.haplogroup === 'Unknown') {
      sec.innerHTML = `
        <div class="container">
          <span class="section-label">🧬 ${this.t('Haplogrupo Materno', 'Maternal Haplogroup')}</span>
          <h2>${this.t('Línea Materna (mtDNA)', 'Maternal Line (mtDNA)')}</h2>
          <div class="card" style="text-align:center; padding:var(--space-xl);">
            <div style="font-size:2.5rem; margin-bottom:var(--space-md);">🔒</div>
            <p style="color:var(--text-secondary);">
              ${mt?.note ? this.t(mt.note.es, mt.note.en) : this.t(
                'No se encontraron suficientes SNPs mitocondriales para clasificar tu haplogrupo materno. Se recomienda un test de secuenciación mtFull (23andMe, FTDNA mtFull).',
                'Not enough mitochondrial SNPs found to classify your maternal haplogroup. A full mtDNA sequencing test is recommended (23andMe, FTDNA mtFull).'
              )}
            </p>
          </div>
        </div>
      `;
      return sec;
    }

    const phyloTreeVisualHTML = (mt.path || []).map((p, i) => {
      const isLast = i === (mt.path.length - 1);
      return `
        <div class="phylo-visual-step ${isLast ? 'phylo-visual-step--terminal' : ''}" style="display:inline-flex; flex-direction:column; align-items:center; position:relative; margin:6px 12px;">
          <div class="phylo-visual-node" style="width:38px; height:38px; border-radius:50%; background:${isLast ? 'linear-gradient(135deg, #f857a6, #ff5858)' : 'var(--glass-bg)'}; border:2px solid ${isLast ? '#ff5858' : 'var(--glass-border)'}; display:flex; align-items:center; justify-content:center; font-weight:bold; font-size:12px; color:var(--text-primary); box-shadow:${isLast ? '0 0 15px rgba(255,88,88,0.5)' : 'none'}; cursor:pointer;" title="Clado ${p}">
            ${i + 1}
          </div>
          <span style="font-size:12px; font-weight:bold; margin-top:6px; color:${isLast ? '#ff5858' : 'var(--text-primary)'}; font-family:var(--font-mono);">${p}</span>
          ${isLast ? `<span class="badge badge--purple" style="font-size:9px; margin-top:2px;">Terminal</span>` : ''}
        </div>
      `;
    }).join('<div style="display:inline-block; width:20px; height:2px; background:var(--accent-purple); align-self:center; opacity:0.6;"></div>');

    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🧬 ${this.t('Haplogrupo Materno', 'Maternal Haplogroup')}</span>
        <h2>${this.t('Línea Materna (mtDNA)', 'Maternal Line (mtDNA)')}</h2>
        
        <div class="card haplo-card animate-slideUp">
          <div class="haplo-card__header">
            <div class="haplo-card__name gradient-text">${mt.haplogroup}</div>
            <div class="haplo-card__badge" style="opacity:0.8; border:1px solid var(--accent-purple); color:var(--accent-purple);">
              ${mt.confidence} ${this.t('Confianza', 'Confidence')}
            </div>
          </div>
          ${mt.treeNode ? `<p style="color:var(--text-secondary);">📍 ${this.t(mt.treeNode.region_es, mt.treeNode.region_en)}</p>` : ''}
          ${mt.note ? `<p style="color:var(--accent-amber); font-size:0.85rem; margin-top:var(--space-md);">⚠️ ${this.t(mt.note.es, mt.note.en)}</p>` : ''}
        </div>

        <div class="card animate-slideUp" style="margin-top:var(--space-md); overflow-x:auto;">
          <h3>🌸 ${this.t('Árbol Filogenético Materno Interactivo (PhyloTree B17)', 'Interactive Maternal Phylogenetic Tree (PhyloTree B17)')}</h3>
          <p style="font-size:12px; color:var(--text-secondary); margin-bottom:var(--space-md);">
            ${this.t('Secuencia evolutiva determinista desde la Eva Mitocondrial (L0) hasta tu clado materno terminal.', 'Deterministic evolutionary sequence from Mitochondrial Eve (L0) to your terminal maternal clade.')}
          </p>
          
          <div style="display:flex; align-items:center; padding:12px 0; overflow-x:auto; white-space:nowrap;">
            ${phyloTreeVisualHTML}
          </div>
        </div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // TIMELINE
  // ═══════════════════════════════════════════════

  // ═══════════════════════════════════════════════
  // TIMELINE & GEOGRAPHIC MIGRATION MAP
  // ═══════════════════════════════════════════════

  _renderTimeline() {
    const n = this.r.narrative;
    if (!n) return this._el('div');

    const sec = this._el('section', 'timeline-section');
    sec.id = 'timeline';

    const pRoute = n.paternalRoute || [];
    const mRoute = n.maternalRoute || [];



    // Events HTML
    const eventsHTML = (n.events || []).map(evt => `
      <div class="timeline__item animate-slideUp">
        <div class="timeline__marker">${evt.icon || '📍'}</div>
        <div class="timeline__content card">
          <div class="timeline__era">${this.t(evt.era_es || '', evt.era_en || '')}</div>
          <div class="timeline__year">${this._formatYear(evt.year)}</div>
          <h3 class="timeline__title">${this.t(evt.title_es, evt.title_en)}</h3>
          <p class="timeline__desc">${this.t(evt.description_es, evt.description_en)}</p>
          ${evt.lat ? `<div style="font-size:11px; color:var(--text-secondary); margin-top:6px; font-family:var(--font-mono);">🌐 [${evt.lat.toFixed(2)}°, ${evt.lng.toFixed(2)}°]</div>` : ''}
        </div>
      </div>
    `).join('');

    // Route summary cards
    const routeSummaryHTML = `
      <div class="grid grid-2" style="margin-top:var(--space-lg); margin-bottom:var(--space-xl);">
        ${pRoute.length > 0 ? `
        <div class="card animate-slideUp" style="border-top:3px solid #00f2fe;">
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
            <span style="font-size:18px;">🔵</span>
            <strong>${this.t('Ruta Migratoria Paterna (Y-DNA)', 'Paternal Migration Route (Y-DNA)')}</strong>
            <span class="badge" style="margin-left:auto; font-size:11px;">${pRoute.length} ${this.t('hitos', 'milestones')}</span>
          </div>
          <p style="font-size:13px; color:var(--text-secondary); margin-bottom:12px;">
            ${pRoute.map(p => `<strong>${p.haplogroup}</strong> (${this.t(p.origin_es, p.origin_en)})`).join(' ➔ ')}
          </p>
        </div>` : ''}

        ${mRoute.length > 0 ? `
        <div class="card animate-slideUp" style="border-top:3px solid #ff5858;">
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:12px;">
            <span style="font-size:18px;">🔴</span>
            <strong>${this.t('Ruta Migratoria Materna (mtDNA)', 'Maternal Migration Route (mtDNA)')}</strong>
            <span class="badge badge--purple" style="margin-left:auto; font-size:11px;">${mRoute.length} ${this.t('hitos', 'milestones')}</span>
          </div>
          <p style="font-size:13px; color:var(--text-secondary); margin-bottom:12px;">
            ${mRoute.map(p => `<strong>${p.haplogroup}</strong> (${this.t(p.origin_es, p.origin_en)})`).join(' ➔ ')}
          </p>
        </div>` : ''}
      </div>
    `;

    // Hypotheses
    const hypoHTML = (n.hypotheses || []).map(h => `
      <div class="hypothesis-bar animate-slideUp">
        <div class="hypothesis-bar__label">
          <span>${this.t(h.name_es, h.name_en)}</span>
          <span class="hypothesis-bar__pct">${h.probability}%</span>
        </div>
        <div class="progress-bar">
          <div class="progress-bar__fill" style="width:${h.probability}%; background:${h.color || 'var(--accent-cyan)'};"></div>
        </div>
        <p class="hypothesis-bar__reasoning">${this.t(h.reasoning_es, h.reasoning_en)}</p>
      </div>
    `).join('');

    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🗺️ ${this.t('Geografía y Migración Ancestral', 'Geography & Ancestral Migration')}</span>
        <h2>${this.t('Tu Viaje de 50,000 Años en el Mapa', 'Your 50,000-Year Journey on the Map')}</h2>

        <!-- Geographic Migration Leaflet Map -->
        <div class="card animate-slideUp" style="padding:var(--space-md); margin-bottom:var(--space-lg);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:var(--space-sm);">
            <div style="display:flex; gap:16px; font-size:12px;">
              <span style="display:flex; align-items:center; gap:6px;"><span style="width:10px; height:10px; border-radius:50%; background:#00f2fe; display:inline-block;"></span> ${this.t('Línea Paterna Y-DNA', 'Paternal Line Y-DNA')}</span>
              <span style="display:flex; align-items:center; gap:6px;"><span style="width:10px; height:10px; border-radius:50%; background:#ff5858; display:inline-block;"></span> ${this.t('Línea Materna mtDNA', 'Maternal Line mtDNA')}</span>
            </div>
            <span style="font-size:11px; color:var(--text-secondary); font-family:var(--font-mono);">Leaflet Mapbox Interactive</span>
          </div>

          <div id="leaflet-map-container" style="width:100%; height:450px; background:rgba(10, 15, 30, 0.7); border-radius:var(--radius-md); border:1px solid var(--glass-border); z-index: 1;"></div>
        </div>

        ${routeSummaryHTML}

        <h3 style="margin-top:var(--space-xl); margin-bottom:var(--space-md);">${this.t('Línea Temporal Cronológica', 'Chronological Timeline')}</h3>
        <div class="timeline">${eventsHTML}</div>

        ${hypoHTML ? `
        <div style="margin-top:var(--space-2xl);">
          <h3>${this.t('Hipótesis Históricas', 'Historical Hypotheses')}</h3>
          <p style="color:var(--text-secondary); margin-bottom:var(--space-lg);">
            ${this.t('Probabilidades estimadas basadas en la datación TMRCA y distribución geográfica del clado.',
                     'Estimated probabilities based on TMRCA dating and clade geographic distribution.')}
          </p>
          ${hypoHTML}
        </div>` : ''}
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // HEALTH
  // ═══════════════════════════════════════════════

  _renderHealth() {
    const h = this.r.health;
    if (!h) return this._el('div');

    const riskIcons = { high: '🔴', moderate: '🟠', low: '🟢', info: '🔵', normal: '✅', not_found: '⚪' };
    const riskLabels = {
      high: this.t('Alto', 'High'),
      moderate: this.t('Moderado', 'Moderate'),
      low: this.t('Bajo', 'Low'),
      info: this.t('Informativo', 'Informational'),
      normal: this.t('Normal', 'Normal'),
      not_found: this.t('No encontrado', 'Not found')
    };

    const categoriesHTML = h.categories.map(cat => {
      const prs = cat.prs || { percentile: 50, riskLevel: 'normal', label_es: 'Riesgo Promedio', label_en: 'Average Risk' };
      const pct = prs.percentile;
      const barColor = pct >= 80 ? 'var(--accent-red)' : pct >= 65 ? 'var(--accent-amber)' : pct <= 25 ? 'var(--accent-green)' : 'var(--accent-cyan)';

      const markersHTML = cat.markers.map(m => `
        <div class="health-marker ${m.found ? '' : 'health-marker--missing'}">
          <div class="health-marker__header">
            <span class="health-marker__icon">${riskIcons[m.riskLevel] || '⚪'}</span>
            <strong>${m.gene}</strong>
            <code class="health-marker__rsid">${m.rsid}</code>
            <span class="health-marker__genotype">${m.userGenotype}</span>
          </div>
          <div class="health-marker__name">${this.t(m.name_es, m.name_en)}</div>
          <div class="health-marker__desc">${this.t(m.description_es, m.description_en)}</div>
        </div>
      `).join('');

      return `
        <div class="card health-category animate-slideUp">
          <div class="health-category__header">
            <span style="font-size:1.5rem;">${cat.icon}</span>
            <h3>${this.t(cat.name_es, cat.name_en)}</h3>
            <span class="health-category__risk" style="color:${cat.overallRisk === 'high' ? 'var(--accent-red)' : cat.overallRisk === 'moderate' ? 'var(--accent-amber)' : 'var(--accent-green)'}; font-weight:bold;">
              ${riskIcons[cat.overallRisk]} ${riskLabels[cat.overallRisk]}
            </span>
          </div>

          <!-- Polygenic Risk Score (PRS) Distribution Bar -->
          <div style="background:rgba(255,255,255,0.03); border:1px solid var(--glass-border); border-radius:var(--radius-sm); padding:var(--space-md); margin-top:var(--space-sm); margin-bottom:var(--space-md);">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; margin-bottom:6px;">
              <span><strong>📊 ${this.t('Score Poligénico (PRS)', 'Polygenic Risk Score (PRS)')}</strong></span>
              <span style="color:${barColor}; font-weight:bold; font-family:var(--font-mono);">${pct}º ${this.t('Percentil', 'Percentile')}</span>
            </div>
            <div class="progress-bar" style="height:8px; background:rgba(255,255,255,0.1); border-radius:4px; overflow:hidden;">
              <div class="progress-bar__fill" style="width:${pct}%; background:${barColor}; height:100%; transition:width 1s ease;"></div>
            </div>
            <div style="font-size:11px; color:var(--text-secondary); margin-top:6px; display:flex; justify-content:space-between;">
              <span>${this.t('Protector (<25%)', 'Protective (<25%)')}</span>
              <span>${this.t(prs.label_es, prs.label_en)}</span>
              <span>${this.t('Alto Riesgo (>80%)', 'High Risk (>80%)')}</span>
            </div>
          </div>

          <div class="health-markers-list">${markersHTML}</div>
        </div>
      `;
    }).join('');

    const sec = this._el('section', 'health-section');
    sec.id = 'health';
    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🏥 ${this.t('Análisis de Salud', 'Health Analysis')}</span>
        <h2>${this.t('Panel de Salud Genética & Puntuación Poligénica (PRS)', 'Genetic Health Panel & Polygenic Risk Scores (PRS)')}</h2>
        <div class="stat-grid" style="margin-bottom:var(--space-xl);">
          ${this._statCard('🔬', String(h.summary.found), this.t('Marcadores evaluados', 'Markers evaluated'))}
          ${this._statCard('🔴', String(h.summary.highRisk), this.t('Riesgo alto', 'High risk'))}
          ${this._statCard('🟠', String(h.summary.moderateRisk), this.t('Riesgo moderado', 'Moderate risk'))}
          ${this._statCard('✅', String(h.summary.normal), this.t('Normal', 'Normal'))}
        </div>
        <div class="health-grid">${categoriesHTML}</div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // NEANDERTHAL
  // ═══════════════════════════════════════════════

  _renderNeanderthal() {
    const n = this.r.neanderthal;
    if (!n) return this._el('div');

    const pctNean = n.neanderthal ? n.neanderthal.estimatedPercentage : (n.estimatedPercentage || 0);
    const pctDen = n.denisovan ? n.denisovan.estimatedPercentage : 0.1;
    const totalPct = n.totalArchaicPercentage || parseFloat((pctNean + pctDen).toFixed(1));
    const gaugeAngle = Math.min(totalPct / 5, 1) * 180; // Map 0-5% to 0-180deg

    const allVariants = [
      ...(n.neanderthalVariants || []),
      ...(n.denisovanVariants || [])
    ];

    const variantsHTML = allVariants.map(v => {
      const isDen = (v.archaic_type === 'denisovan');
      const badgeIcon = isDen ? '⛰️' : '🦴';
      const badgeText = isDen ? 'Denisovano' : 'Neandertal';
      return `
        <div class="nean-variant card animate-slideUp">
          <div class="nean-variant__header">
            <span>${badgeIcon}</span>
            <strong>${v.gene}</strong>
            <code>${v.rsid}</code>
            <span class="badge ${isDen ? 'badge--purple' : 'badge--blue'}" style="margin-left:auto; font-size:10px;">${badgeText}</span>
            <span class="nean-variant__genotype" style="margin-left:var(--space-xs);">${v.userGenotype}</span>
          </div>
          <p class="nean-variant__trait">${this.t(v.trait_es, v.trait_en)}</p>
          <span class="nean-variant__copies">${v.copies} ${v.copies === 1 ? this.t('copia', 'copy') : this.t('copias', 'copies')}</span>
        </div>
      `;
    }).join('');

    const sec = this._el('section', 'neanderthal-section');
    sec.id = 'neanderthal';
    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🦴 ${this.t('Herencia Arcaica (Neandertal & Denisovano)', 'Archaic Heritage (Neanderthal & Denisovan)')}</span>
        <h2>${this.t('Introgresión Arcaica en tu Genoma', 'Archaic Introgression in Your Genome')}</h2>

        <div class="grid grid-2" style="margin-bottom:var(--space-lg);">
          <div class="card animate-slideUp" style="text-align:center; padding:var(--space-xl);">
            <div class="nean-gauge">
              <svg viewBox="0 0 200 120" width="220">
                <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="var(--glass-border)" stroke-width="12" stroke-linecap="round"/>
                <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="url(#neanGrad)" stroke-width="12" stroke-linecap="round"
                      stroke-dasharray="${gaugeAngle * 2.8} 999" style="transition: stroke-dasharray 1.5s ease;"/>
                <defs>
                  <linearGradient id="neanGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="var(--accent-cyan)"/>
                    <stop offset="100%" stop-color="var(--accent-purple)"/>
                  </linearGradient>
                </defs>
                <text x="100" y="85" text-anchor="middle" font-size="28" font-weight="700" fill="var(--text-primary)" font-family="var(--font-mono)">${totalPct}%</text>
                <text x="100" y="110" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${this.t('ADN Arcaico Combinado', 'Combined Archaic DNA')}</text>
              </svg>
            </div>
          </div>

          <div class="card animate-slideUp" style="display:flex; flex-direction:column; justify-content:center; gap:var(--space-md); padding:var(--space-xl);">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <strong style="font-size:16px;">🦴 ${this.t('ADN Neandertal', 'Neanderthal DNA')}</strong>
                <p style="font-size:12px; color:var(--text-secondary); margin:0;">${this.t('Promedio en Eurasia: 1.5% - 2.8%', 'Eurasian Average: 1.5% - 2.8%')}</p>
              </div>
              <span class="badge" style="font-size:16px; font-weight:bold; padding:6px 12px;">${pctNean}%</span>
            </div>
            <hr style="border:0; border-top:1px solid var(--glass-border); margin:4px 0;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <strong style="font-size:16px;">⛰️ ${this.t('ADN Denisovano', 'Denisovan DNA')}</strong>
                <p style="font-size:12px; color:var(--text-secondary); margin:0;">${this.t('Promedio Eurasia/Oceanía: 0.1% - 4.5%', 'Eurasian/Oceania Average: 0.1% - 4.5%')}</p>
              </div>
              <span class="badge badge--purple" style="font-size:16px; font-weight:bold; padding:6px 12px;">${pctDen}%</span>
            </div>
          </div>
        </div>

        ${variantsHTML ? `
        <div style="margin-top:var(--space-lg);">
          <h3>${this.t('Variantes Arcaicas Detectadas', 'Detected Archaic Variants')} (${allVariants.length})</h3>
          <div class="nean-variants-grid">${variantsHTML}</div>
        </div>` : ''}
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // ANALYST NOTE
  // ═══════════════════════════════════════════════

  _renderAnalystNote() {
    const primary = this.r.parsed[0];
    const sec = this._el('section', 'analyst-note');
    sec.innerHTML = `
      <div class="container">
        <div class="card analyst-card animate-slideUp">
          <h3>📋 ${this.t('Nota del Analista', "Analyst's Note")}</h3>
          <div class="analyst-card__content">
            <p>${this.t(
              `Este reporte fue generado procesando <strong>${this._formatNum(primary?.metadata?.totalSnps || 0)}</strong> SNPs del archivo <code>${this._esc(primary?.fileName || '')}</code> (formato ${primary?.metadata?.format || 'desconocido'}). La clasificación del haplogrupo Y-DNA utiliza un algoritmo determinístico de Traversal Greedy sobre un árbol filogenético curado.`,
              `This report was generated by processing <strong>${this._formatNum(primary?.metadata?.totalSnps || 0)}</strong> SNPs from the file <code>${this._esc(primary?.fileName || '')}</code> (${primary?.metadata?.format || 'unknown'} format). The Y-DNA haplogroup classification uses a deterministic Greedy Traversal algorithm over a curated phylogenetic tree.`
            )}</p>
            <p>${this.t(
              'Los chips de consumo de ADN (como Ancestry o MyHeritage) tienen una resolución limitada para el cromosoma Y. Para distinguir sub-ramas recientes con alta precisión, se recomienda un test de secuenciación completa (como BigY-700 o 30x WGS).',
              'Consumer DNA chips (like Ancestry or MyHeritage) have limited resolution for the Y-chromosome. To distinguish recent sub-branches with high precision, a complete sequencing test is recommended (like BigY-700 or 30x WGS).'
            )}</p>
            <p style="color:var(--accent-amber); font-weight:600;">${this.t(
              '⚠️ Este reporte NO es asesoramiento médico. Consulta a un profesional de la salud para interpretar los resultados clínicos.',
              '⚠️ This report is NOT medical advice. Consult a healthcare professional to interpret clinical results.'
            )}</p>
          </div>
        </div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // NEXT STEPS
  // ═══════════════════════════════════════════════

  _renderNextSteps() {
    const steps = [
      { icon: '🧬', name: '23andMe Health+', desc_es: 'Haplogrupo materno + APOE ε4 completo.', desc_en: 'Maternal haplogroup + complete APOE ε4.', url: 'https://www.23andme.com', price: '$199' },
      { icon: '🌐', name: 'GEDmatch Genesis', desc_es: 'Porcentajes étnicos con calculadoras avanzadas.', desc_en: 'Ethnic percentages with advanced calculators.', url: 'https://genesis.gedmatch.com', price: this.t('Gratis', 'Free') },
      { icon: '🔬', name: 'YSEQ Clade Panel', desc_es: 'Paneles específicos para confirmar sub-ramas terminales de tu haplogrupo.', desc_en: 'Specific panels to confirm terminal sub-branches of your haplogroup.', url: 'https://yseq.net', price: '~$90' },
      { icon: '🧪', name: 'FTDNA BigY-700', desc_es: 'Secuenciación completa del cromosoma Y.', desc_en: 'Complete Y-chromosome sequencing.', url: 'https://www.familytreedna.com', price: '~$449' },
      { icon: '💊', name: 'Promethease', desc_es: 'Análisis clínico ampliado con literatura médica.', desc_en: 'Expanded clinical analysis with medical literature.', url: 'https://promethease.com', price: '$12' },
      { icon: '🧬', name: '30x WGS', desc_es: 'Genoma completo — la prueba definitiva.', desc_en: 'Whole genome — the ultimate test.', url: 'https://sequencing.com', price: '~$299' },
    ];

    const stepsHTML = steps.map(s => `
      <a href="${s.url}" target="_blank" rel="noopener" class="card next-step-card animate-slideUp">
        <div style="font-size:1.8rem;">${s.icon}</div>
        <div>
          <strong>${s.name}</strong>
          <p style="color:var(--text-secondary); font-size:0.85rem; margin:4px 0;">${this.t(s.desc_es, s.desc_en)}</p>
          <span class="badge">${s.price}</span>
        </div>
      </a>
    `).join('');

    const sec = this._el('section', 'next-steps-section');
    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🚀 ${this.t('Próximos Pasos', 'Next Steps')}</span>
        <h2>${this.t('Profundiza tu Análisis', 'Deepen Your Analysis')}</h2>
        <div class="next-steps-grid">${stepsHTML}</div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // FOOTER
  // ═══════════════════════════════════════════════

  _renderFooter() {
    const footer = this._el('footer', 'site-footer');
    footer.setAttribute('role', 'contentinfo');
    footer.innerHTML = `
      <div class="container">
        <div class="site-footer__logo">
          ${this.t('MiADNdice', 'DNA-ReportSays')}
        </div>
        <ul class="site-footer__links">
          <li><a href="https://isogg.org" target="_blank" rel="noopener" class="site-footer__link">ISOGG</a></li>
          <li><a href="https://yfull.com" target="_blank" rel="noopener" class="site-footer__link">YFull</a></li>
          <li><a href="https://phylogeographer.com" target="_blank" rel="noopener" class="site-footer__link">PhyloGeographer</a></li>
          <li><a href="https://clinicalgenome.org" target="_blank" rel="noopener" class="site-footer__link">ClinVar</a></li>
          <li><a href="LICENSES.md" target="_blank" rel="noopener" class="site-footer__link">${this.t('Licencias y Fuentes', 'Licenses & Sources')}</a></li>
        </ul>
        <p class="site-footer__copy">
          ${this.t(
            '© 2025-2026 DNA-Report. Código abierto bajo Licencia MIT. Uso exclusivo informativo y de investigación (RUO). No es asesoramiento médico.',
            '© 2025-2026 DNA-Report. Open source under MIT License. For educational and research use only (RUO). Not medical advice.'
          )}
        </p>
        <p style="font-size:0.75rem; color:var(--text-muted); margin-top:var(--space-xs);">
          ${this.t('Bases de datos: YFull v14.04 · ClinVar 2024-Q4 · PhyloTree Build 17 · Eurogenes K36',
                   'Databases: YFull v14.04 · ClinVar 2024-Q4 · PhyloTree Build 17 · Eurogenes K36')}
        </p>
      </div>
    `;
    return footer;
  }

  // ═══════════════════════════════════════════════
  // PDF EXPORT (static — loaded via CDN in report.html)
  // ═══════════════════════════════════════════════

  static exportPDF(lang) {
    const filename = lang === 'es' ? 'Reporte-MiADNdice.pdf' : 'DNA-ReportSays.pdf';

    // Check if html2canvas and jsPDF are loaded
    if (typeof html2canvas === 'undefined' || typeof jspdf === 'undefined') {
      alert(lang === 'es'
        ? 'Las librerías de exportación aún se están cargando. Intenta de nuevo en unos segundos.'
        : 'Export libraries are still loading. Try again in a few seconds.');
      return;
    }

    const container = document.getElementById('report-container');
    if (!container) return;

    const statusEl = document.createElement('div');
    statusEl.style.cssText = 'position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); background:var(--glass-bg); padding:2rem 3rem; border-radius:16px; z-index:9999; color:var(--text-primary); font-size:1.1rem; backdrop-filter:blur(20px); border:1px solid var(--glass-border);';
    statusEl.textContent = lang === 'es' ? '📄 Generando PDF…' : '📄 Generating PDF…';
    document.body.appendChild(statusEl);

    html2canvas(container, {
      scale: 1.5,
      useCORS: true,
      backgroundColor: '#050a14',
      logging: false
    }).then(canvas => {
      const { jsPDF } = jspdf;
      const imgData = canvas.toDataURL('image/jpeg', 0.85);
      const pdfWidth = 210; // A4 mm
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      const pdf = new jsPDF('p', 'mm', 'a4');
      let position = 0;
      const pageHeight = 297;

      // Multi-page support
      while (position < pdfHeight) {
        if (position > 0) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, -position, pdfWidth, pdfHeight);
        position += pageHeight;
      }

      pdf.save(filename);
      statusEl.remove();
    }).catch(err => {
      console.error('PDF generation failed:', err);
      statusEl.textContent = lang === 'es' ? '❌ Error generando PDF' : '❌ PDF generation error';
      setTimeout(() => statusEl.remove(), 3000);
    });
  }

  // ═══════════════════════════════════════════════
  // RUNS OF HOMOZYGOSITY (ROH) / ENDOGAMY SECTION
  // ═══════════════════════════════════════════════

  _renderROH() {
    const roh = this.r.roh;
    if (!roh) return this._el('div');

    const sec = this._el('section', 'roh-section');
    sec.id = 'roh';

    const isRelated = roh.isRelated;
    const pred = roh.relationshipPrediction || {};
    const segments = roh.segments || [];

    const badgeColor = isRelated ? 'var(--accent-amber)' : 'var(--accent-cyan)';
    const badgeBg = isRelated ? 'rgba(255,170,0,0.1)' : 'rgba(0,242,254,0.1)';

    const segmentsHTML = segments.length > 0 ? `
      <div style="margin-top:var(--space-lg); overflow-x:auto;">
        <h4 style="font-size:14px; margin-bottom:8px; color:var(--text-secondary);">${this.t('Segmentos de Homocigosis Detectados (≥ 5 cM)', 'Detected Homozygosity Segments (≥ 5 cM)')}</h4>
        <table class="data-table" style="font-size:13px;">
          <thead>
            <tr>
              <th>${this.t('Cromosoma', 'Chromosome')}</th>
              <th>${this.t('Inicio (bp)', 'Start (bp)')}</th>
              <th>${this.t('Fin (bp)', 'End (bp)')}</th>
              <th>${this.t('Longitud (cM)', 'Length (cM)')}</th>
              <th>SNPs</th>
            </tr>
          </thead>
          <tbody>
            ${segments.map(s => `
              <tr>
                <td><strong>Chr ${s.chr}</strong></td>
                <td style="font-family:var(--font-mono);">${this._formatNum(s.startPos)}</td>
                <td style="font-family:var(--font-mono);">${this._formatNum(s.endPos)}</td>
                <td style="font-family:var(--font-mono); color:var(--accent-cyan);">${s.lengthCm} cM</td>
                <td style="font-family:var(--font-mono);">${this._formatNum(s.snpCount)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    ` : `
      <div style="margin-top:var(--space-md); padding:16px; background:rgba(0,255,136,0.04); border-radius:var(--radius-md); border:1px solid rgba(0,255,136,0.2); text-align:center;">
        <span style="font-size:24px;">🛡️</span>
        <p style="font-size:13px; color:var(--text-secondary); margin-top:6px;">
          ${this.t(
            'No se detectaron bloques autosómicos extensos de homocigosis. La variabilidad genética parental es normal y saludable.',
            'No extended autosomal runs of homozygosity detected. Parental genetic diversity is normal and healthy.'
          )}
        </p>
      </div>
    `;

    sec.innerHTML = `
      <div class="container">
        <span class="section-label">🧬 ${this.t('Consanguinidad & Homocigosis', 'Inbreeding & Homozygosity')}</span>
        <h2>${this.t('Análisis de Homocigosis Autosómica (ROH)', 'Autosomal Runs of Homozygosity (ROH)')}</h2>
        <p style="color:var(--text-secondary); margin-bottom:var(--space-lg);">
          ${this.t(
            'Evaluación basada en el mapa genético humano de recombinación (cM) para estimar el Coeficiente de Endogamia Genómica (F_ROH).',
            'Evaluation based on the human genetic recombination map (cM) to estimate the Genomic Inbreeding Coefficient (F_ROH).'
          )}
        </p>

        <div class="card animate-slideUp">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:var(--space-lg); border-bottom:1px solid var(--glass-border); padding-bottom:var(--space-md);">
            <div>
              <span style="font-size:12px; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.5px;">${this.t('Predicción de Parentesco Parental', 'Parental Relationship Prediction')}</span>
              <h3 style="margin:4px 0 0 0; font-size:1.3rem;">${this.t(pred.label_es || 'Sin evidencia de consanguinidad', pred.label_en || 'No evidence of inbreeding')}</h3>
            </div>
            <div style="padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; background:${badgeBg}; color:${badgeColor}; border:1px solid ${badgeColor};">
              F_ROH: ${roh.frohPercent || 0}% (${pred.expectedF || '0%'})
            </div>
          </div>

          <div class="stat-grid" style="margin-bottom:var(--space-lg);">
            <div class="stat-card card">
              <div class="stat-card__label">${this.t('Longitud Total ROH', 'Total ROH Length')}</div>
              <div class="stat-card__value gradient-text">${roh.totalLengthCm || 0} cM</div>
              <div style="font-size:11px; color:var(--text-secondary);">de ~3,589 cM autosomales</div>
            </div>

            <div class="stat-card card">
              <div class="stat-card__label">${this.t('Segmento Mayor', 'Longest Segment')}</div>
              <div class="stat-card__value" style="color:var(--accent-purple);">${roh.largestSegmentCm || 0} cM</div>
              <div style="font-size:11px; color:var(--text-secondary);">${this.t('Umbral mín.: 5.0 cM', 'Min threshold: 5.0 cM')}</div>
            </div>

            <div class="stat-card card">
              <div class="stat-card__label">${this.t('Coeficiente F_ROH', 'F_ROH Coefficient')}</div>
              <div class="stat-card__value" style="color:${isRelated ? 'var(--accent-amber)' : 'var(--accent-cyan)'};">${(roh.froh || 0).toFixed(4)}</div>
              <div style="font-size:11px; color:var(--text-secondary);">${this.t('Endogamia genómica', 'Genomic inbreeding')}</div>
            </div>

            <div class="stat-card card">
              <div class="stat-card__label">${this.t('Segmentos Detectados', 'Detected Segments')}</div>
              <div class="stat-card__value" style="color:var(--text-primary);">${segments.length}</div>
              <div style="font-size:11px; color:var(--text-secondary);">${this._formatNum(roh.totalSnps || 0)} SNPs</div>
            </div>
          </div>

          ${segmentsHTML}
        </div>
      </div>
    `;
    return sec;
  }

  // ═══════════════════════════════════════════════
  // UTILITIES
  // ═══════════════════════════════════════════════

  _el(tag, className) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    return el;
  }

  _esc(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  _formatNum(n) {
    return Number(n).toLocaleString();
  }

  _formatYear(year) {
    if (year < 0) {
      const abs = Math.abs(year);
      if (abs >= 1000) {
        return `~${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k ${this.t('años atrás', 'years ago')}`;
      }
      return `~${abs} ${this.t('a.C.', 'BC')}`;
    }
    return `${year} ${this.t('d.C.', 'AD')}`;
  }
}

// ═══════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════
if (typeof window !== 'undefined') {
  window.ReportRenderer = ReportRenderer;
}
