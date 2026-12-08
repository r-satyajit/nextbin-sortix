---
name: "EcoSort Ops"
description: "Industrial, flat dark-slate design system for a Smart Waste Segregation Bin Company operations platform."
---

## Overview

EcoSort Ops is a desktop-first industrial operations platform for monitoring and controlling smart waste segregation bins, AI classification pipelines, and field maintenance teams. The aesthetic is **Flat Industrial Slate**: high-contrast, zero-ornamentation, crisp 1px structural borders, and tabular monospace telemetry. It prioritizes immediate scannability of alerts, bin fill levels, and audit logs over decorative flourish.

- **Audience:** Operations directors, field technicians, and AI audit supervisors.
- **Do's:** Use crisp 1px `#26303D` borders, flat `#161C24` surface cards on a `#0F1419` canvas, `IBM Plex Mono` with `tabular-nums` for all IDs, percentages, timestamps, and INR (`₹`) values, and `#10B981` exclusively for primary actions and live/active status.
- **Don'ts:** Zero drop shadows, zero glassmorphism or `backdrop-blur`, zero purple gradients, zero `border-l-4` accent stripes on cards or alert rows, and zero emojis anywhere in the UI.

## Colors

The palette is strictly dark-mode industrial slate/graphite, anchored by `#0F1419` background, `#161C24` surface cards, and `#26303D` 1px borders. Muted emerald `#10B981` is reserved for primary actions and active/live system indicators; amber and red are reserved strictly for warning and critical operational states.

```yaml
colors:
  primary: "#10B981"
  on-primary: "#002113"
  primary-container: "#0A2E23"
  on-primary-container: "#6FFBBE"
  surface: "#0F1419"
  on-surface: "#EDF1F8"
  surface-card: "#161C24"
  on-surface-card: "#EDF1F8"
  surface-elevated: "#1C242E"
  on-surface-elevated: "#DEE3EA"
  on-surface-muted: "#8C9198"
  on-surface-subtle: "#A7ABB2"
  border-crisp: "#26303D"
  success: "#10B981"
  on-success: "#002113"
  success-container: "#0A2E23"
  on-success-container: "#6FFBBE"
  warning: "#F59E0B"
  on-warning: "#231600"
  warning-container: "#2E2009"
  on-warning-container: "#FCD34D"
  error: "#EF4444"
  on-error: "#1C1C1C"
  error-container: "#331416"
  on-error-container: "#FCA5A5"
```

## Typography

A dual-typeface system pairing **IBM Plex Sans** for all UI labels, headings, and navigation with **IBM Plex Mono** for machine IDs (`BIN-01`, `EMP-0001`), percentages, timestamps, KPI numerals, and INR (`₹`) currency figures.

```yaml
typography:
  headline-lg:
    fontFamily: "IBM Plex Sans"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "IBM Plex Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "IBM Plex Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "IBM Plex Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  mono-xl:
    fontFamily: "IBM Plex Mono"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  mono-md:
    fontFamily: "IBM Plex Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Desktop-first fluid workspace with a persistent 56px top bar and a 260px slide-out left navigation drawer. Main content sits on a 4px/8px grid with 24px outer padding and 16px–20px inter-card gutters.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 24px
  page-margin: 24px
```

## Elevation & Depth

Strictly flat. Zero drop shadows, zero elevation blurs, and zero translucent glass surfaces. Hierarchy is achieved exclusively through tonal stepping (`#0F1419` canvas → `#161C24` card → `#1C242E` active/hover state) and crisp 1px `#26303D` structural borders.

## Shapes

Sharp, utilitarian corners (`4px` to `6px`) across all cards, buttons, badges, and inputs. Circular `9999px` radius is restricted to live status dots, notification count badges, and user initials avatars.

```yaml
rounded:
  sm: 4px
  DEFAULT: 4px
  md: 6px
  full: 9999px
```

## Motion & Micro-interaction

Instant, mechanical state transitions (`100ms` ease-out) on hover and focus for buttons, navigation rows, and table rows. No decorative loops or layout-shifting animations.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  drawer-slide:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Terse, factual, operational. No marketing fluff, no exclamation marks, no emojis.
- **Capitalisation:** Sentence case for section headings and action buttons (`Needs Attention`, `Inspect bin`, `Review claim`); uppercase monospace for system IDs, status badges, and role tags (`BIN-01 ACTIVE`, `SUPER_ADMIN`, `EMP-0001`).
- **Numbers & Currency:** Always use `tabular-nums` in `IBM Plex Mono`. Format INR values with `₹` and two decimal places (`₹142.50`). Format timestamps in 24-hour `HH:MM:SS` or `YYYY-MM-DD HH:MM` UTC/IST industrial log style.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
