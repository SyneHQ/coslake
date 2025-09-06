// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

// Data Lake Types and Interfaces

// Log Levels for ClickHouseRunner
export type LogLevel = "ERROR" | "WARN" | "INFO" | "DEBUG";

export interface TableReference {
  database?: string;
  schema?: string;
  table: string;
  alias?: string;
}

export interface TableMetadata {
  database: string;
  schema: string;
  table: string;
  s3Path: string;
  format: 'CSV' | 'TSV' | 'JSON' | 'Parquet';
  columns?: ColumnMetadata[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ColumnMetadata {
  name: string;
  type: string;
  nullable: boolean;
  description?: string;
}

export interface DatabaseMetadata {
  name: string;
  schemas: SchemaMetadata[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SchemaMetadata {
  name: string;
  tables: TableMetadata[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DataLakeCatalog {
  databases: DatabaseMetadata[];
  version: string;
  lastUpdated: Date;
}

export interface DataLakeConfig {
  bucketName: string;
  bucketRegion: string;
  catalogPath: string; // e.g., "catalog/metadata.json"
  dataPath: string; // e.g., "data"
  binaryPath: string;
  logLevel: 'ERROR' | 'WARN' | 'INFO' | 'DEBUG';
}

export interface ParsedQuery {
  tableReferences: TableReference[];
  queryType: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'CREATE' | 'DROP' | 'UNKNOWN';
  originalQuery: string;
}

export interface DataLakeQueryResult {
  result: string;
  tablesLoaded: TableMetadata[];
  executionTime: number;
  catalogUpdated: boolean;
}
