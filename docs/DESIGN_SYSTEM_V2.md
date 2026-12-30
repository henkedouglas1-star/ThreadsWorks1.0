# ThreadsWorks Premium Brand System V2 — Developer Reference

This document defines the canonical visual language, tokens, textures, typography, and reusable components for ThreadsWorks and the ContentPaysUs ecosystem.

## 1. Signature Color System (`src/index.css`)
- **Primary Brand Accents (10%):**
  - Electric Indigo: `#635BFF` (`--color-electric-indigo`)
  - Deep Indigo: `#4F46E5` (`--color-deep-indigo`)
  - Creative Violet: `#8B5CF6` (`--color-creative-violet`)
  - Luminous Blue: `#3B82F6` (`--color-luminous-blue`)
  - Digital Cyan: `#22D3EE` (`--color-digital-cyan`)
- **Dark Mode (70% Neutral Surfaces):**
  - Base `--bg-app`: `#080A10` · Secondary/Card `--bg-card`: `#10131C` · Elevated `--bg-elevated`: `#171B27` · Border `--border-secondary`: `#293143`
  - Text: Primary `#F8FAFC`, Secondary `#A7B0C0`, Muted `#8994A8`
- **Light Mode (70% Neutral Surfaces):**
  - Base `--bg-app`: `#F8F9FC` · Surface `--bg-card`: `#FFFFFF` · Secondary `--bg-sidebar`: `#F1F4FA` · Border `--border-secondary`: `#E2E8F0`
  - Text: Primary `#111827`, Secondary `#475569`, Muted `#526071` (WCAG AA >= 5.8:1 on `#F1F4FA`)

## 2. Typography (`index.html` + `src/index.css`)
- **Display & Headings:** `Plus Jakarta Sans` (`--font-display`, `.font-display`, tight `-0.02em` tracking)
- **Body & Interface:** `Inter` (`--font-sans`)
- **Technical & Analytics:** `JetBrains Mono` / `Geist Mono` (`--font-mono`, `.tabular-nums`)
- **Mobile Form Safeguard:** Inputs/textareas/selects automatically enforce `font-size: 16px` below `640px` to prevent iOS Safari auto-zoom.

## 3. Signature Gradients (WCAG AA >= 4.5:1 with `#FFFFFF` text)
- `.tw-gradient-signature`: `#635BFF → #7C3AED → #2563EB`
- `.tw-gradient-ai`: `#6D28D9 → #4F46E5 → #0E7490`
- `.tw-gradient-pro`: `#4338CA → #4F46E5 → #7C3AED`
- `.tw-gradient-creative`: `#2563EB → #635BFF → #9333EA`
- `.tw-text-gradient-signature`: Clipped gradient headline accent

## 4. Ten Reusable Textures & Materials
| # | Class | Intended Use |
| --- | --- | --- |
| 01 | `.tw-surface-matte` | Clean tinted base sections |
| 02 | `.tw-texture-grain` | Subtle 1.5–2% inline SVG grain |
| 03 | `.tw-texture-grid` | Faint technical grid for heroes & empty states |
| 04 | `.tw-texture-dots` | Dotted pattern for App Hub & AI headers |
| 05 | `.tw-surface-glass` | Frosted glass for TopNav, MobileBottomNav, floating menus |
| 06 | `.tw-surface-mesh` | Soft radial ambient lighting for Hero & Upgrade headers |
| 07 | `.tw-surface-elevated` | Layered shadows + subtle top edge highlight |
| 08 | `.tw-surface-satin` | Signature satin gradient primary CTA buttons |
| 09 | `.tw-surface-ai` | Distinct subtle tint indicating AI creation surfaces |
| 10 | `.tw-surface-editorial` | Calm, distraction-free writing & editing canvas |

## 5. Shared Component Primitives (`src/components/ui/`)
Import from `src/components/ui`:
- `Button` (`primary`, `secondary`, `tertiary`, `ghost`, `destructive`, `premium`, `ai`, sizes `sm`/`md`/`lg`/`icon`, `loading`)
- `Card` (`default`, `elevated`, `interactive`, `ai`, `editorial`, `empty`)
- `Badge` (`default`, `brand`, `pro`, `ai`, `success`, `warning`, `danger`, `info`)
- `Input`, `Textarea`, `FieldLabel`, `FieldError`
- `Skeleton`, `EmptyStateCard`

## 6. Motion & Accessibility
- Tokens: `--motion-instant: 100ms`, `--motion-standard: 180ms`, `--motion-modal: 240ms`, `--motion-large: 300ms`.
- `@media (prefers-reduced-motion: reduce)` automatically disables animations and transitions.
- Anti-flash inline theme script in `index.html` + `"light" | "dark" | "system"` support in `ThemeContext.tsx`.
- Accessible `2px solid #635BFF` `:focus-visible` outlines across all interactive controls.
