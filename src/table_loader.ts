// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { TableMetadata, TableReference } from './datalake_types';
import { CatalogManager } from './catalog_manager';

export class TableLoader {
  private catalogManager: CatalogManager;

  constructor(catalogManager: CatalogManager) {
    this.catalogManager = catalogManager;
  }

  /**
   * Load tables referenced in SQL query
   */
  public async loadTablesForQuery(tableReferences: TableReference[]): Promise<TableMetadata[]> {
    const loadedTables: TableMetadata[] = [];

    for (const ref of tableReferences) {
      const tableMetadata = await this.loadTable(ref);
      if (tableMetadata) {
        loadedTables.push(tableMetadata);
      }
    }

    return loadedTables;
  }

  /**
   * Load a single table
   */
  public async loadTable(ref: TableReference): Promise<TableMetadata | null> {
    // Try to find table in catalog
    let tableMetadata = await this.catalogManager.getTableMetadata(ref);
    
    if (!tableMetadata) {
      // Try to discover table from S3
      console.log(`Table ${ref.table} not found in catalog, attempting discovery from S3`);
      tableMetadata = await this.discoverTableFromS3(ref);
      
      if (tableMetadata) {
        // Add discovered table to catalog
        await this.catalogManager.addTableMetadata(tableMetadata);
      }
    }

    return tableMetadata;
  }

  /**
   * Discover table from S3 folder structure
   */
  private async discoverTableFromS3(ref: TableReference): Promise<TableMetadata | null> {
    const database = ref.database || 'default';
    const schema = ref.schema || 'default';
    
    // Try different file extensions
    const extensions = ['csv', 'tsv', 'json', 'parquet'];
    
    for (const ext of extensions) {
      const s3Path = `data/${database}/${schema}/${ref.table}.${ext}`;
      const s3Url = `https://${this.catalogManager['config'].bucketName}.s3.${this.catalogManager['config'].bucketRegion}.amazonaws.com/${s3Path}`;
      
      // Check if file exists by trying to access it
      if (await this.checkS3FileExists(s3Path)) {
        return {
          database,
          schema,
          table: ref.table,
          s3Path,
          format: this.mapExtensionToFormat(ext),
          createdAt: new Date(),
          updatedAt: new Date()
        };
      }
    }

    return null;
  }

  /**
   * Check if S3 file exists
   */
  private async checkS3FileExists(s3Path: string): Promise<boolean> {
    try {
      const { S3Client, HeadObjectCommand } = await import('@aws-sdk/client-s3');
      const s3Client = new S3Client({ region: this.catalogManager['config'].bucketRegion });
      
      const command = new HeadObjectCommand({
        Bucket: this.catalogManager['config'].bucketName,
        Key: s3Path
      });

      await s3Client.send(command);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Map file extension to format
   */
  private mapExtensionToFormat(ext: string): TableMetadata['format'] {
    switch (ext.toLowerCase()) {
      case 'csv':
        return 'CSV';
      case 'tsv':
        return 'TSV';
      case 'json':
        return 'JSON';
      case 'parquet':
        return 'Parquet';
      default:
        return 'CSV';
    }
  }

  /**
   * Generate ClickHouse CREATE TABLE statements for loaded tables
   */
  public generateCreateTableStatements(tables: TableMetadata[]): string[] {
    return tables.map(table => this.generateCreateTableStatement(table));
  }

  /**
   * Generate ClickHouse CREATE TABLE statement for a single table
   */
  private generateCreateTableStatement(table: TableMetadata): string {
    const s3Url = this.catalogManager.getTableS3Url(table);
    const tableFunction = this.getTableFunction(s3Url, table.format);
    const tableName = this.getFullTableName(table);
    
    return `CREATE TABLE IF NOT EXISTS ${tableName} AS ${tableFunction};`;
  }

  /**
   * Get ClickHouse table function based on format
   */
  private getTableFunction(s3Url: string, format: TableMetadata['format']): string {
    switch (format) {
      case 'CSV':
        return `s3('${s3Url}', 'CSVWithNames')`;
      case 'TSV':
        return `s3('${s3Url}', 'TSVWithNames')`;
      case 'JSON':
        return `s3('${s3Url}', 'JSONEachRow')`;
      case 'Parquet':
        return `s3('${s3Url}', 'Parquet')`;
      default:
        return `s3('${s3Url}', 'CSVWithNames')`;
    }
  }

  /**
   * Get full table name with database and schema
   */
  private getFullTableName(table: TableMetadata): string {
    return `${table.database}.${table.schema}.${table.table}`;
  }

  /**
   * Generate ClickHouse USE statements for databases
   */
  public generateUseStatements(tables: TableMetadata[]): string[] {
    const databases = new Set(tables.map(t => t.database));
    return Array.from(databases).map(db => `USE ${db};`);
  }

  /**
   * Create a complete ClickHouse setup script
   */
  public generateSetupScript(tables: TableMetadata[]): string {
    const useStatements = this.generateUseStatements(tables);
    const createStatements = this.generateCreateTableStatements(tables);
    
    return [
      ...useStatements,
      ...createStatements
    ].join('\n');
  }

  /**
   * Validate table metadata
   */
  public validateTableMetadata(table: TableMetadata): boolean {
    return !!(
      table.database &&
      table.schema &&
      table.table &&
      table.s3Path &&
      table.format
    );
  }

  /**
   * Get table statistics
   */
  public async getTableStats(table: TableMetadata): Promise<{ rowCount?: number; size?: number }> {
    try {
      const { S3Client, HeadObjectCommand } = await import('@aws-sdk/client-s3');
      const s3Client = new S3Client({ region: this.catalogManager['config'].bucketRegion });
      
      const command = new HeadObjectCommand({
        Bucket: this.catalogManager['config'].bucketName,
        Key: table.s3Path
      });

      const response = await s3Client.send(command);
      
      return {
        size: response.ContentLength
      };
    } catch (error) {
      console.warn(`Failed to get stats for table ${table.table}: ${error}`);
      return {};
    }
  }
}
