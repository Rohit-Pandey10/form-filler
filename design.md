# Design Specification: FormAuto — Autonomous AI Evaluation & Form Synth Suite

> **Skill Directives Applied**: `design-director` + `aceternity-ui`
> **Target**: Complete visual and architectural overhaul of the FormAuto platform.

---

## 1. Product Brief & Concept

- **Concept**: A high-velocity, cinematic autonomous agent command deck for synthetic audience research, form stress-testing, and automated response generation.
- **Three Personality Words**: *Cinematic, Surgical, Autonomous.*
- **Signature Move**: **The Radiant Obsidian Bento Deck** — an atmospheric dark-canvas interface layered with a subtle radial indigo spotlight, hairline iridescent glass borders, glowing status beacons, and an animated laser-shimmer progress telemetry rail.
- **Anti-Goals**:
  - Deliberately rejecting the generic "gray box" SaaS template with flat 1px zinc borders and default Inter font.
  - Deliberately rejecting cramped form steppers that look like tax filing software.
  - Deliberately rejecting static, lifeless buttons with standard flat solid fills.

---

## 2. Typography System

| Role | Font Family | Weight | Size / Line Height | Tracking | Purpose |
|---|---|---|---|---|---|
| **Display / Hero** | `Space Grotesk`, sans-serif | 700 / 600 | `clamp(1.75rem, 3vw, 2.5rem)` / 1.15 | `-0.035em` | High-impact view titles, brand masthead |
| **Section Headings** | `Space Grotesk`, sans-serif | 600 | `1.125rem` (18px) / 1.3 | `-0.02em` | Bento card headers, modal titles |
| **Subheadings / Labels**| `Plus Jakarta Sans`, sans-serif | 500 / 600 | `0.875rem` (14px) / 1.4 | `-0.01em` | Field titles, segmented buttons |
| **Body & Inputs** | `Plus Jakarta Sans`, sans-serif | 400 / 500 | `0.9375rem` (15px) / 1.55 | `0` | Form descriptions, inputs, options |
| **Telemetry & Code** | `JetBrains Mono`, monospace | 500 / 400 | `0.8125rem` (13px) / 1.5 | `-0.01em` | Terminal logs, speed metrics, badges |

---

## 3. Color Tokens & Atmosphere (Aceternity Obsidian Palette)

### Dark Mode (Primary Default)
- `--bg-canvas`: `#060709` (Deep obsidian cosmic black)
- `--bg-surface`: `rgba(13, 16, 23, 0.75)` (Glassmorphic dark slate with backdrop blur)
- `--bg-surface-elevated`: `rgba(22, 27, 38, 0.85)`
- `--border-subtle`: `rgba(255, 255, 255, 0.08)` (Hairline diamond border)
- `--border-glow`: `rgba(129, 140, 248, 0.35)` (Aceternity radiant border accent)
- `--accent-primary`: `#6366f1` (Electric Indigo)
- `--accent-gradient`: `linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #d946ef 100%)`
- `--accent-shimmer`: `linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)`
- `--text-primary`: `#f8fafc` (Slate 50)
- `--text-secondary`: `#94a3b8` (Slate 400)
- `--text-muted`: `#64748b` (Slate 500)
- `--status-green`: `#10b981` (Emerald with glowing aura)
- `--status-purple`: `#a855f7` (Electric violet)
- `--status-amber`: `#f59e0b` (Amber warning)

### Light Mode (Luminous Titanium)
- `--bg-canvas`: `#f8fafc` (Crisp clean slate)
- `--bg-surface`: `rgba(255, 255, 255, 0.85)` (Frosted glass)
- `--bg-surface-elevated`: `#ffffff`
- `--border-subtle`: `rgba(15, 23, 42, 0.08)`
- `--border-glow`: `rgba(99, 102, 241, 0.3)`
- `--accent-primary`: `#4f46e5`
- `--text-primary`: `#0f172a`
- `--text-secondary`: `#475569`
- `--text-muted`: `#94a3b8`

---

## 4. Aceternity UI Components & Structural Transformations

1. **Floating Glassmorphic Command Header**:
   - Sleek pill navigation with active tab indicator, ambient glowing status pill, and one-click quick mock triggers.
2. **Radial Spotlight & Grid Canvas**:
   - Subtle geometric dot-matrix background with top radial glow giving depth to the entire layout.
3. **Bento Grid Architecture for "New Batch"**:
   - **Card A (Primary Target & Extraction)**: URL input, quick presets, animated inspection card with accordion question pills.
   - **Card B (Simulation Size & Quota)**: Modern segmented count controls (5/10/25/50) + stepper with live remaining balance meter.
   - **Card C (Persona & Demographic Matrix)**: Interactive preset chips, country/demographic toggles, age range slider, and Hinglish dial.
   - **Card D (Engine Telemetry Rail)**: Sticky summary deck with live estimated execution duration, anti-bot delay range, and glowing "Launch Batch" shimmering CTA.
4. **Cinematic Live Run Deck**:
   - Multi-metric HUD cards with glowing accent top borders.
   - Glowing laser progress bar with smooth CSS shimmer animation.
   - Dual-view telemetry: Live Cyber Terminal with color-coded stream lines and dynamic respondent cards.
5. **Interactive Feedback & Micro-interactions**:
   - Shimmer button states (`@keyframes shimmer`).
   - Smooth focus-visible rings with multi-layer box shadows.
   - Floating toast notification system with clean slide-in animations.

---

## 5. Implementation Rules
- **Preserve 100% of functional DOM IDs, event handlers, and data attributes** (`#formUrlInput`, `#startBatchBtn`, `#parseFormBtn`, `#view-new-batch`, `#view-live-run`, `#view-history`, `#view-settings`, etc.).
- Maintain zero regressions across `test:vercel`, `test:runner`, and Playwright test suites.
