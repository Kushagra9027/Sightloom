# Sightloom Design Tokens & Contrast Verification

All visual tokens are defined in [`frontend/src/index.css`](../frontend/src/index.css) under `:root` (Light) and `.dark` (Dark).

## Scales
- **Spacing**: `4px` (`--space-1`), `8px` (`--space-2`), `12px` (`--space-3`), `16px` (`--space-4`), `24px` (`--space-5`), `32px` (`--space-6`), `48px` (`--space-7`)
- **Radii**: `4px` (`--radius-sm`), `6px` (`--radius-md`), `8px` (`--radius-lg`), `12px` (`--radius-xl`)
- **Control Heights**: `28px` (`--control-sm`), `32px` (`--control-md`), `36px` (`--control-lg`)
- **Elevation**: Level 1 `--shadow-1`, Level 2 `--shadow-2` (borders preferred over shadows)
- **Z-Index**: base `0`, sticky `20`, dropdown `30`, modal `50`, toast `60`
- **Typography**: `Inter` (UI sans), `JetBrains Mono` (tabular numbers in tables, column names, code, shortcuts)

## Light Theme Contrast Matrix (`--surface: #FFFFFF`, `--bg: #F8FAFC`)
| Token | Hex | Background | Contrast Ratio | WCAG Target | Status |
|---|---|---|---|---|---|
| `--text` | `#0F172A` | `#FFFFFF` | `17.85:1` | >= 4.5:1 (Text) | Pass |
| `--text-muted` | `#475569` | `#FFFFFF` | `7.58:1` | >= 4.5:1 (Text) | Pass |
| `--text-faint` | `#64748B` | `#FFFFFF` | `4.76:1` | >= 4.5:1 (Text) | Pass |
| `--text-muted` | `#475569` | `#F1F5F9` (`--surface-raised`) | `6.94:1` | >= 4.5:1 (Text) | Pass |
| `--accent` | `#0284C7` | `#FFFFFF` | `4.10:1` | >= 3.0:1 (UI/Graphics) | Pass |
| `--accent-hover` | `#0369A1` | `#FFFFFF` | `5.86:1` | >= 4.5:1 (Text/Button) | Pass |
| `--success` | `#047857` | `#FFFFFF` | `5.48:1` | >= 4.5:1 (Text) | Pass |
| `--warning` | `#B45309` | `#FFFFFF` | `5.02:1` | >= 4.5:1 (Text) | Pass |
| `--danger` | `#BE123C` | `#FFFFFF` | `5.97:1` | >= 4.5:1 (Text) | Pass |
| `--chart-1` | `#0284C7` | `#FFFFFF` | `4.10:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-2` | `#0F766E` | `#FFFFFF` | `5.45:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-3` | `#D97706` | `#FFFFFF` | `3.19:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-4` | `#7C3AED` | `#FFFFFF` | `5.71:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-5` | `#BE123C` | `#FFFFFF` | `5.97:1` | >= 3.0:1 (Graphics) | Pass |

## Dark Theme Contrast Matrix (`--surface: #0F131A`, `--bg: #090B10`)
| Token | Hex | Background | Contrast Ratio | WCAG Target | Status |
|---|---|---|---|---|---|
| `--text` | `#F1F5F9` | `#0F131A` | `17.12:1` | >= 4.5:1 (Text) | Pass |
| `--text-muted` | `#94A3B8` | `#0F131A` | `7.11:1` | >= 4.5:1 (Text) | Pass |
| `--text-faint` | `#7E8B9F` | `#0F131A` | `5.32:1` | >= 4.5:1 (Text) | Pass |
| `--text-muted` | `#94A3B8` | `#161C26` (`--surface-raised`) | `6.34:1` | >= 4.5:1 (Text) | Pass |
| `--accent` | `#38BDF8` | `#0F131A` | `9.21:1` | >= 4.5:1 (Text/UI) | Pass |
| `--success` | `#34D399` | `#0F131A` | `9.96:1` | >= 4.5:1 (Text) | Pass |
| `--warning` | `#FBBF24` | `#0F131A` | `11.54:1` | >= 4.5:1 (Text) | Pass |
| `--danger` | `#FB7185` | `#0F131A` | `6.83:1` | >= 4.5:1 (Text) | Pass |
| `--chart-1` | `#38BDF8` | `#0F131A` | `9.21:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-2` | `#2DD4BF` | `#0F131A` | `10.12:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-3` | `#FBBF24` | `#0F131A` | `11.54:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-4` | `#A78BFA` | `#0F131A` | `6.74:1` | >= 3.0:1 (Graphics) | Pass |
| `--chart-5` | `#FB7185` | `#0F131A` | `6.83:1` | >= 3.0:1 (Graphics) | Pass |

## Fixes Applied for Reported Failures
1. **Light-mode muted stats text & axis labels**: Upgraded `--text-muted` from low-contrast `#94A3B8` to `#475569` (`7.58:1`) and `--text-faint` to `#64748B` (`4.76:1`).
2. **Light-mode "Horizontal" chip**: Replaced dark-only `bg-neutral-900` chip styling with `var(--surface-raised)` + `var(--text)` + `var(--border)` tokens.
3. **Dark-mode overly saturated neon-teal mono labels**: Replaced `#00F59B` / `#00F0FF` with restrained `--accent` (`#38BDF8`) and `--success` (`#34D399`).


## V5 Hyper Redesign Additions (Geist Fonts, Ink Surfaces & Palettes)

- **Typography**: Self-hosted `Geist Sans` (`--font-sans`) for UI/headings and `Geist Mono` (`--font-mono`, `tabular-nums slashed-zero`) for numbers, column names, and tooltips. All text is enforced `font-style: normal`.
- **Surfaces**:
  - Light: `--bg: #F6F8FB`, `--surface-ink: #FFFFFF`, `--text-faint: #526277` (contrast `>= 5.5:1` on `#FFFFFF`).
  - Dark: `--bg: #07090D`, `--surface-ink: #0B0E14`, `--border: rgba(255, 255, 255, 0.08)`.
  - `Chart surface: Always dark` (`.chart-always-dark .hyper-card`) pins dark ink surfaces (`#0B0E14`) on light pages.
- **Palettes**: 8 built-in palettes (`Spectrum`, `Electric Cyan`, `Neon Mint`, `Amber`, `Ruby`, `Violet`, `Mono`, `Colorblind-Safe`) plus OKLCH-spaced custom palettes applied live via CSS variables (`--chart-1..8`, `--seq-1..5`, `--div-*`, `--positive`, `--negative`, `--neutral`, `--glow-alpha`, `--glow-blur`).
