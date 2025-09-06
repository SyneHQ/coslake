// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

// Colake - ClickHouse Data Lake
// Main entry point for the data lake module

export { DataLakeRunner } from './datalake_runner';
export { SQLParser } from './sql_parser';
export { CatalogManager } from './catalog_manager';
export { TableLoader } from './table_loader';
export { handler as datalakeHandler } from './datalake_app';

// Export types
export type {
  DataLakeConfig,
  DataLakeCatalog,
  DataLakeQueryResult,
  TableMetadata,
  DatabaseMetadata,
  SchemaMetadata,
  TableReference,
  ParsedQuery,
  ColumnMetadata
} from './datalake_types';

// Export LogLevel as a value, not a type
export { LogLevel } from './datalake_types';

// Export the main handler for Lambda
export { handler } from './datalake_app';
