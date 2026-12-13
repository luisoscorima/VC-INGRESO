import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  createTableHook,
  filterFns,
  sortFns,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  type AngularTable,
} from '@tanstack/angular-table';

/**
 * Features compartidas: filtros de columna, orden y paginación.
 * En TanStack v9 los modelos de filas se registran aquí: sin `paginatedRowModel`
 * `getRowModel()` devuelve todas las filas y el paginador solo cambia el contador.
 */
export const appTableFeatures = tableFeatures({
  columnFilteringFeature,
  rowSortingFeature,
  rowPaginationFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  filterFns,
  sortFns,
});

export type AppTableFeatures = typeof appTableFeatures;
export type AppTable<TData> = AngularTable<AppTableFeatures, TData>;

/**
 * Hook de app: `injectAppTable` + `createAppColumnHelper` tipados
 * con el mismo set de features en todas las pantallas.
 */
export const {
  injectAppTable,
  createAppColumnHelper,
  injectTableContext,
  injectTableCellContext,
  injectTableHeaderContext,
} = createTableHook({
  features: appTableFeatures,
  tableComponents: {},
  cellComponents: {},
  headerComponents: {},
});
