# SIGHTLOOM — Frontend Intelligence Workspace

The user interface for **SIGHTLOOM**, an AI-powered Business Intelligence and Predictive Analytics SaaS platform.

## 🎨 Design & Experience

- **Brand Aesthetic**: High-contrast, minimal SaaS dark and light themes inspired by modern intelligence workspaces.
- **Wordmark & Identity**: Sightloom wordmark with custom geometry, restrained violet branding glows, and high-legibility typography.
- **Responsive Layout**: Full responsive split layout authentication with password toggles, Google/GitHub OAuth modal guidance, and theme toggling.
- **Interactive Analytics Workspace**:
  - **Dynamic EDA Panel**: Metric summaries, distribution histograms, Tukey IQR outlier cards, and correlation heatmaps.
  - **Interactive Filter Bar**: Multi-category selection with immediate cross-filtered metric updates and CSV exports.
  - **Ask Sightloom Interface**: Multi-session conversational analytical chat with streaming explanations, drill-down suggestions, and visual evidence cards.
  - **Predictive Model Management**: Feasibility checks, training progress, model score comparisons, and inference execution.

---

## 🛠️ Tech Stack

- **Framework**: React 19 / Vite
- **Routing**: React Router v7
- **Styling**: Tailwind CSS
- **Visualizations**: Recharts
- **Icons**: Lucide React
- **Linter**: Oxlint

---

## 🚀 Running the Frontend

### 1. Install Dependencies

```bash
cd frontend
npm install
```

### 2. Run Dev Server

```bash
npm run dev
```

Server runs at `http://localhost:5173`.

### 3. Run Automated Tests

```bash
npm test
```

### 4. Build for Production

```bash
npm run build
```
