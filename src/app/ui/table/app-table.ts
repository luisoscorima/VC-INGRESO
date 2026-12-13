import {
  columnFilteringFeature,
  createTableHook,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  type AngularTable,
} from '@tanstack/angular-table';

/** Features compartidas: filtros de columna, orden y paginación. */
export const appTableFeatures = tableFeatures({
  columnFilteringFeature,
  rowSortingFeature,
  rowPaginationFeature,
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
