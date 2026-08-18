# 🧬 DNA-Report / MiADNdice

[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-100%25_Client_Side-orange.svg)](index.html)
[![Zero-Backend](https://img.shields.io/badge/backend-Zero--Backend-green.svg)](README.md)

*(English version below / Versión en español a continuación)*

---

## 🇪🇸 Español

**DNA-Report** (o **MiADNdice**) es una aplicación web open-source de bioinformática diseñada para analizar y visualizar archivos de ADN crudo (*raw DNA*) de forma **100% local en tu navegador**, garantizando la privacidad absoluta de tus datos genómicos.

Tus datos genéticos **NUNCA se envían a ningún servidor ni nube**. Todo el procesamiento, cálculo de haplogrupos, puntuación de salud y generación de reportes se ejecuta exclusivamente en el cliente mediante JavaScript y Web Workers.

---

### ✨ Características Principales

- 🔒 **Privacidad Absoluta (Zero-Backend):** Tus datos genéticos jamás salen de tu computadora o dispositivo móvil. Puedes desconectar internet y la aplicación seguirá funcionando.
- 🌳 **Multiformato:** Compatible con archivos raw de **AncestryDNA (V1/V2)**, **MyHeritage (GSA UTF-16/UTF-8)**, **23andMe (V3/V4/V5)**, **FamilyTreeDNA (FTDNA)** y **VCF**.
- 🧬 **Motor Filogenético Y-DNA & mtDNA:** Clasificación determinista de haplogrupos paternos y maternos sobre un grafo de más de 500 clados curados de ISOGG, YFull y PhyloTree Build 17.
- 🗺️ **Mapa Interactivo de Migración:** Visualización geográfica Leaflet de rutas migratorias a lo largo de 50,000 años.
- 🏥 **Panel de Salud & Puntuación Poligénica (PRS):** Evaluación de biomarcadores y percentiles poligénicos referenciados en NCBI ClinVar y literatura científica.
- 🦴 **Introgresión Arcaica:** Cálculo de variantes y porcentajes de ADN Neandertal y Denisovano.
- 🛡️ **Análisis de Consanguinidad (ROH):** Detección de *Runs of Homozygosity* y cálculo del coeficiente $F_{ROH}$ basado en el mapa genético humano de recombinación (cM).
- ⚖️ **Validación Cruzada One-to-One:** Comparación entre dos archivos de ADN distintos para medir concordancia y detectar discrepancias genotípicas.
- 📄 **Exportación a PDF en 1 Clic:** Generación instantánea de reportes completos listos para imprimir o guardar.
- 🌐 **100% Bilingüe:** Interfaz y narrativa disponibles en Español e Inglés.

---

### ⚠️ Descargo de Responsabilidad Médica (RUO)

> [!IMPORTANT]
> Este software tiene fines **exclusivamente informativos, genealógicos y de investigación científica (*Research Use Only - RUO*)**. No es un dispositivo médico certificado (FDA / CE-IVD) y **no constituye asesoramiento médico, diagnóstico ni tratamiento**. Los chips de genotipado de consumo tienen márgenes de error. Consulta siempre a un profesional de la salud colegiado o genetista certificado antes de tomar decisiones médicas.

---

### 🚀 Instalación y Uso Local

#### Opción A: Servidor Node.js Seguro (Recomendado para desarrollo)
```bash
# 1. Clonar el repositorio
git clone https://github.com/your-username/dna-report.git
cd dna-report

# 2. Ejecutar tests unitarios
npm test

# 3. Iniciar el servidor local
npm start
# Abre http://localhost:8080 en tu navegador
```

#### Opción B: Directo en el Navegador (Sin dependencias)
Simplemente abre `index.html` con doble clic en cualquier navegador web moderno (Chrome, Firefox, Safari, Edge).

---

### 📜 Licencias y Fuentes de Datos
- Código de la aplicación: **Licencia MIT** ([LICENSE](LICENSE)).
- Bases de datos científicas y librerías externas: Consulta [LICENSES.md](LICENSES.md) para conocer las atribuciones completas (ISOGG, PhyloTree, ClinVar, Eurogenes K36, Leaflet, jsPDF).

---

<br>

---

## 🇬🇧 English

**DNA-Report** (or **DNA-ReportSays**) is an open-source bioinformatics web application designed to analyze and visualize raw DNA data files **100% locally in your browser**, guaranteeing absolute privacy for your genomic data.

Your genetic data is **NEVER uploaded to any server or cloud**. All processing, haplogroup classification, health scoring, and report generation execute exclusively on the client side using JavaScript and Web Workers.

---

### ✨ Key Features

- 🔒 **Absolute Privacy (Zero-Backend Architecture):** Your raw genomic data never leaves your device. You can turn off your internet connection and the application will work completely offline.
- 🌳 **Multi-Format Support:** Compatible with raw DNA text exports from **AncestryDNA (V1/V2)**, **MyHeritage (GSA UTF-16/UTF-8)**, **23andMe (V3/V4/V5)**, **FamilyTreeDNA (FTDNA)**, and generic **VCF**.
- 🧬 **Y-DNA & mtDNA Phylogenetic Engines:** Deterministic traversal over curated phylogenetic graphs (500+ clades) based on ISOGG, YFull, and PhyloTree Build 17.
- 🗺️ **Interactive Migration Map:** Dynamic Leaflet map displaying 50,000 years of paternal and maternal migration paths.
- 🏥 **Health Panel & Polygenic Risk Scores (PRS):** Analysis of biomarker alleles and polygenic risk percentiles backed by NCBI ClinVar and peer-reviewed literature.
- 🦴 **Archaic Hominin Introgression:** Quantifies Neanderthal and Denisovan DNA variants and estimated percentages.
- 🛡️ **Homozygosity & Inbreeding (ROH):** Runs of Homozygosity detection and genomic inbreeding coefficient ($F_{ROH}$) based on the human genetic recombination map (cM).
- ⚖️ **One-to-One Cross-Validation:** Compare two different kits to measure genotype concordance and highlight chip discrepancies.
- 📄 **1-Click PDF Export:** Save your full interactive genomic report instantly.
- 🌐 **Fully Bilingual:** Seamless English & Spanish UI and narrative reporting.

---

### ⚠️ Medical & Research-Use-Only (RUO) Disclaimer

> [!IMPORTANT]
> This software is intended **strictly for educational, genealogical, and research purposes (*Research Use Only - RUO*)**. It is not a certified diagnostic medical device (FDA / CE-IVD) and **does not provide clinical medical advice**. Consumer microarray chips have inherent error rates. Always consult a licensed physician or certified genetic counselor (CGC) before making health-related decisions.

---

### 🚀 Getting Started

#### Option A: Secure Local Server (Recommended for development)
```bash
# 1. Clone repository
git clone https://github.com/your-username/dna-report.git
cd dna-report

# 2. Run automated test suite
npm test

# 3. Start local development server
npm start
# Open http://localhost:8080 in your browser
```

#### Option B: Direct Browser Launch
Open `index.html` directly in any modern web browser (Chrome, Firefox, Safari, Edge).

---

### 📜 Licenses & Data Sources
- Application code: **MIT License** ([LICENSE](LICENSE)).
- Scientific databases & libraries: See [LICENSES.md](LICENSES.md) for full attributions (ISOGG, PhyloTree, ClinVar, Eurogenes K36, Leaflet, jsPDF).

---
**Developed with ❤️ for Open Science & Genetic Privacy**
