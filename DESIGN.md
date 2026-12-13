# VC-INGRESO — Design system (Spartan)

## Stack

- Angular 21, `bootstrapApplication` (`src/main.ts` + `src/app/app.config.ts`)
- Tailwind CSS v4 (utilidades estándar; evitar clases legacy `vc-*` en pantallas nuevas)
- Spartan/ui: Brain (`@spartan-ng/brain`) + Helm (`src/app/spartan/ui`, alias `@spartan-ng/helm/*`)
- Tablas: `@tanstack/angular-table` v9 vía `src/app/ui/table/app-table.ts` + `<app-data-table>`
- Product wrappers: `page-shell`, `data-table`, `toast`, `confirm-dialog`, `spartan-shared`
- PWA: `site.webmanifest` + iconos; service worker Angular (`ngsw-config.json`) en builds `production`/`stage`; `SwUpdateService` recarga al detectar versión nueva

## Brand tokens

Primary (Villa Club): amber `#d97706` → CSS `--primary` / `--ring` / `--sidebar-primary` in `src/styles.css`.

Dark mode: class `.dark` on `:root` (`html.dark`).

## Mobile-first

- Áreas táctiles mínimas `h-11` (44px) en botones, inputs y toggles
- Filtros de listado: visibles en `sm+`; en móvil abren con `hlm-sheet` (bottom) desde `app-data-table`
- Modales de formulario: sheet inferior a pantalla completa en móvil (`items-end`), centrados en desktop
- Respetar `safe-area-inset` en footers fijos / sheets
- Preferir `min-h-dvh` sobre `min-h-screen`

## Page chrome

Use `<app-page-shell title="…" subtitle="…">` for authenticated CRUD/list screens.

Actions: `hlmBtn` (default = primary). Secondary: `variant="outline"` / `ghost`.

Forms: `hlmInput`, `hlmLabel`, `hlmTextarea`, `hlmCheckbox`, `hlmSwitch`, `hlmSelect`.

Tables:

```html
<app-data-table [table]="table" [globalFilter]="search()" (globalFilterChange)="onSearch($event)">
  <ng-template tableFilters><!-- selects / filtros --></ng-template>
  <ng-template tableActions><!-- meta / CTAs --></ng-template>
</app-data-table>
```

Construir tabla con `injectAppTable` + `createAppColumnHelper` (features: column filter, sort, pagination).

Feedback: `ToastService` → Sonner (`<app-toaster />` in root).

## Angular conventions

- Standalone components, `ChangeDetectionStrategy.OnPush`
- State: `signal` / `computed` / `model`
- Control flow: `@if` / `@for` / `@empty`
- Celdas interactivas: `flexRenderComponent` + `injectTableCellContext`

## Icons

`ng-icons` Lucide via `SpartanSharedModule` / `provideIcons`.
