// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { S3Client, GetObjectCommand, PutObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { DataLakeCatalog, TableMetadata, DatabaseMetadata, SchemaMetadata, DataLakeConfig } from './datalake_types';

export class CatalogManager {
  private s3Client: S3Client;
  private config: DataLakeConfig;
  private catalog: DataLakeCatalog | null = null;
  // Materialized view dependencies: persisted separately
  private mvDependencies: Record<string, { selectSql: string; sources: Array<{ database?: string; schema?: string; table: string }> }> | null = null;

  constructor(config: DataLakeConfig) {
    this.config = config;
    this.s3Client = new S3Client({ region: config.bucketRegion });
  }

  /**
   * Load catalog from S3
   */
  public async loadCatalog(): Promise<DataLakeCatalog> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.config.bucketName,
        Key: this.config.catalogPath
      });

      const response = await this.s3Client.send(command);
      const catalogData = await response.Body?.transformToString();
      
      if (catalogData) {
        this.catalog = JSON.parse(catalogData) as DataLakeCatalog;
        console.log(`✅ Loaded persistent catalog from S3: ${this.catalog.databases.reduce((acc, db) => acc + db.schemas.reduce((acc2, sch) => acc2 + sch.tables.length, 0), 0)} tables, ${this.catalog.databases.length} databases`);
        return this.catalog!;
      } else {
        throw new Error('Empty catalog data received from S3');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'NoSuchKey') {
        console.log('📝 No existing catalog found, creating new persistent catalog');
        this.catalog = this.createEmptyCatalog();
        // Save the new catalog to S3 immediately to ensure persistence
        await this.saveCatalog();
        console.log('✅ Created and saved new persistent catalog to S3');
        return this.catalog;
      } else {
        console.warn(`Failed to load catalog from S3: ${error}`);
        // Return empty catalog if loading fails
        this.catalog = this.createEmptyCatalog();
        return this.catalog;
      }
    }
  }

  /**
   * Save catalog to S3
   */
  public async saveCatalog(): Promise<void> {
    if (!this.catalog) {
      throw new Error('No catalog to save');
    }

    this.catalog.lastUpdated = new Date();
    this.catalog.version = this.incrementVersion(this.catalog.version);

    const command = new PutObjectCommand({
      Bucket: this.config.bucketName,
      Key: this.config.catalogPath,
      Body: JSON.stringify(this.catalog, null, 2),
      ContentType: 'application/json'
    });

    await this.s3Client.send(command);
    console.log(`💾 Saved persistent catalog to S3: ${this.catalog.databases.reduce((acc, db) => acc + db.schemas.reduce((acc2, sch) => acc2 + sch.tables.length, 0), 0)} tables, version ${this.catalog.version}`);
  }

  /**
   * Get table metadata by reference
   */
  public async getTableMetadata(ref: { database?: string; schema?: string; table: string }): Promise<TableMetadata | null> {
    const catalog = await this.loadCatalog();
    
    const database = ref.database || 'default';
    const schema = ref.schema || 'default';

    const db = catalog.databases.find(d => d.name === database);
    if (!db) return null;

    const sch = db.schemas.find(s => s.name === schema);
    if (!sch) return null;

    return sch.tables.find(t => t.table === ref.table) || null;
  }

  /**
   * Add or update table metadata
   */
  public async addTableMetadata(tableMetadata: TableMetadata): Promise<void> {
    const catalog = await this.loadCatalog();
    
    let database = catalog.databases.find(d => d.name === tableMetadata.database);
    if (!database) {
      database = {
        name: tableMetadata.database,
        schemas: [],
        createdAt: new Date(),
        updatedAt: new Date()
      };
      catalog.databases.push(database);
    }

    let schema = database.schemas.find(s => s.name === tableMetadata.schema);
    if (!schema) {
      schema = {
        name: tableMetadata.schema,
        tables: [],
        createdAt: new Date(),
        updatedAt: new Date()
      };
      database.schemas.push(schema);
    }

    const existingTableIndex = schema.tables.findIndex(t => t.table === tableMetadata.table);
    if (existingTableIndex >= 0) {
      schema.tables[existingTableIndex] = tableMetadata;
    } else {
      schema.tables.push(tableMetadata);
    }

    database.updatedAt = new Date();
    schema.updatedAt = new Date();

    await this.saveCatalog();
  }

  /**
   * List all tables in a database/schema
   */
  public async listTables(database?: string, schema?: string): Promise<TableMetadata[]> {
    const catalog = await this.loadCatalog();
    const tables: TableMetadata[] = [];

    const targetDatabase = database || 'default';
    const targetSchema = schema || 'default';

    const db = catalog.databases.find(d => d.name === targetDatabase);
    if (!db) return tables;

    const sch = db.schemas.find(s => s.name === targetSchema);
    if (!sch) return tables;

    return sch.tables;
  }

  /**
   * Discover tables from S3 folder structure
   */
  public async discoverTablesFromS3(): Promise<TableMetadata[]> {
    const discoveredTables: TableMetadata[] = [];

    try {
      const command = new ListObjectsV2Command({
        Bucket: this.config.bucketName,
        Prefix: this.config.dataPath,
        Delimiter: '/'
      });

      const response = await this.s3Client.send(command);
      
      if (response.CommonPrefixes) {
        for (const prefix of response.CommonPrefixes) {
          const databaseName = prefix.Prefix?.split('/').filter(Boolean)[0];
          if (databaseName) {
            const schemaTables = await this.discoverSchemaTables(databaseName);
            discoveredTables.push(...schemaTables);
          }
        }
      }
    } catch (error) {
      console.error(`Failed to discover tables from S3: ${error}`);
    }

    return discoveredTables;
  }

  /**
   * Discover tables in a specific database/schema
   */
  private async discoverSchemaTables(database: string): Promise<TableMetadata[]> {
    const tables: TableMetadata[] = [];

    try {
      const command = new ListObjectsV2Command({
        Bucket: this.config.bucketName,
        Prefix: `${this.config.dataPath}/${database}/`,
        Delimiter: '/'
      });

      const response = await this.s3Client.send(command);
      
      if (response.CommonPrefixes) {
        for (const prefix of response.CommonPrefixes) {
          const schemaName = prefix.Prefix?.split('/').filter(Boolean)[1];
          if (schemaName) {
            const schemaTables = await this.discoverTablesInSchema(database, schemaName);
            tables.push(...schemaTables);
          }
        }
      }
    } catch (error) {
      console.error(`Failed to discover schema tables for ${database}: ${error}`);
    }

    return tables;
  }

  /**
   * Discover tables in a specific schema
   */
  private async discoverTablesInSchema(database: string, schema: string): Promise<TableMetadata[]> {
    const tables: TableMetadata[] = [];

    try {
      const command = new ListObjectsV2Command({
        Bucket: this.config.bucketName,
        Prefix: `${this.config.dataPath}/${database}/${schema}/`
      });

      const response = await this.s3Client.send(command);
      
      if (response.Contents) {
        for (const object of response.Contents) {
          const key = object.Key;
          if (key && this.isTableFile(key)) {
            const tableName = this.extractTableNameFromKey(key);
            const format = this.detectFileFormat(key);
            
            const tableMetadata: TableMetadata = {
              database,
              schema,
              table: tableName,
              s3Path: key,
              format,
              createdAt: object.LastModified || new Date(),
              updatedAt: object.LastModified || new Date()
            };

            tables.push(tableMetadata);
          }
        }
      }
    } catch (error) {
      console.error(`Failed to discover tables in schema ${database}.${schema}: ${error}`);
    }

    return tables;
  }

  /**
   * Check if file is a table file
   */
  private isTableFile(key: string): boolean {
    const tableExtensions = ['.csv', '.tsv', '.json', '.parquet'];
    return tableExtensions.some(ext => key.toLowerCase().endsWith(ext));
  }

  /**
   * Extract table name from S3 key
   */
  private extractTableNameFromKey(key: string): string {
    const fileName = key.split('/').pop() || '';
    return fileName.split('.')[0];
  }

  /**
   * Detect file format from extension
   */
  private detectFileFormat(key: string): TableMetadata['format'] {
    const ext = key.toLowerCase().split('.').pop();
    switch (ext) {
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
   * Create empty catalog
   */
  private createEmptyCatalog(): DataLakeCatalog {
    return {
      databases: [],
      version: '1.0.0',
      lastUpdated: new Date()
    };
  }

  /**
   * Increment version number
   */
  private incrementVersion(version: string): string {
    const parts = version.split('.');
    const patch = parseInt(parts[2]) + 1;
    return `${parts[0]}.${parts[1]}.${patch}`;
  }

  /**
   * Upload data file to S3
   */
  public async uploadDataFile(
    s3Path: string, 
    data: string | Buffer, 
    contentType?: string
  ): Promise<void> {
    const command = new PutObjectCommand({
      Bucket: this.config.bucketName,
      Key: s3Path,
      Body: data,
      ContentType: contentType || this.getContentTypeFromPath(s3Path)
    });

    await this.s3Client.send(command);
    console.log(`📤 Uploaded data file to S3: ${s3Path}`);
  }

  /**
   * Get content type from file path
   */
  private getContentTypeFromPath(path: string): string {
    const ext = path.toLowerCase().split('.').pop();
    switch (ext) {
      case 'csv':
        return 'text/csv';
      case 'tsv':
        return 'text/tab-separated-values';
      case 'json':
        return 'application/json';
      case 'parquet':
        return 'application/octet-stream';
      default:
        return 'text/plain';
    }
  }

  /**
   * Create sample data for testing
   */
  public generateSampleData(format: TableMetadata['format'], tableName: string): string {
    switch (format) {
      case 'CSV':
        return this.generateCSVData(tableName);
      case 'TSV':
        return this.generateTSVData(tableName);
      case 'JSON':
        return this.generateJSONData(tableName);
      default:
        return this.generateCSVData(tableName);
    }
  }

  private generateCSVData(tableName: string): string {
    const samples = {
      's3_test_table': 'id,name,value\n1,Test Item,100\n2,Another Item,200\n3,Third Item,300',
      'orders': 'id,customer_id,amount,order_date\n1,101,150.50,2024-01-15\n2,102,75.25,2024-01-16\n3,103,200.00,2024-01-17',
      'customers': 'id,name,email,city\n101,John Doe,john@example.com,New York\n102,Jane Smith,jane@example.com,Los Angeles\n103,Bob Johnson,bob@example.com,Chicago',
      'events': 'id,event_type,timestamp,user_id\n1,login,2024-01-15T10:00:00Z,101\n2,purchase,2024-01-15T11:30:00Z,102\n3,logout,2024-01-15T12:00:00Z,103',
      'sample_data': 'id,name,value\n1,Sample Item 1,100\n2,Sample Item 2,200\n3,Sample Item 3,300',
      'perf_table_1': 'id,metric,value\n1,performance_1,100\n2,performance_2,200\n3,performance_3,300',
      'perf_table_2': 'id,metric,value\n1,performance_1,150\n2,performance_2,250\n3,performance_3,350',
      'perf_table_3': 'id,metric,value\n1,performance_1,200\n2,performance_2,300\n3,performance_3,400'
    };
    return samples[tableName as keyof typeof samples] || 'id,name,value\n1,Default Item,100\n2,Default Item 2,200';
  }

  private generateTSVData(tableName: string): string {
    return this.generateCSVData(tableName).replace(/,/g, '\t');
  }

  private generateJSONData(tableName: string): string {
    const csvData = this.generateCSVData(tableName);
    const lines = csvData.split('\n');
    const headers = lines[0].split(',');
    
    const jsonData = lines.slice(1).map(line => {
      const values = line.split(',');
      const obj: any = {};
      headers.forEach((header, index) => {
        obj[header] = values[index] || '';
      });
      return obj;
    });

    return JSON.stringify(jsonData, null, 2);
  }

  /**
   * Get S3 URL for table data
   */
  public getTableS3Url(tableMetadata: TableMetadata): string {
    return `https://${this.config.bucketName}.s3.${this.config.bucketRegion}.amazonaws.com/${tableMetadata.s3Path}`;
  }

  /**
   * Delete S3 object by key
   */
  public async deleteS3Object(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.config.bucketName,
      Key: key
    });
    await this.s3Client.send(command);
    console.log(`🗑️  Deleted S3 object: ${key}`);
  }

  /**
   * Remove a table from the catalog (and optionally its S3 object)
   */
  public async deleteTable(
    ref: { database?: string; schema?: string; table: string },
    options: { deleteObject?: boolean } = { deleteObject: true }
  ): Promise<boolean> {
    const catalog = await this.loadCatalog();
    const database = ref.database || 'default';
    const schema = ref.schema || 'default';

    const dbIdx = catalog.databases.findIndex(d => d.name === database);
    if (dbIdx < 0) return false;
    const schIdx = catalog.databases[dbIdx].schemas.findIndex(s => s.name === schema);
    if (schIdx < 0) return false;
    const tblIdx = catalog.databases[dbIdx].schemas[schIdx].tables.findIndex(t => t.table === ref.table);
    if (tblIdx < 0) return false;

    const table = catalog.databases[dbIdx].schemas[schIdx].tables[tblIdx];

    if (options.deleteObject && table.s3Path && !table.s3Path.startsWith('http')) {
      try {
        await this.deleteS3Object(table.s3Path);
      } catch (err) {
        console.warn(`Failed to delete S3 object for ${database}.${schema}.${ref.table}: ${err}`);
      }
    }

    catalog.databases[dbIdx].schemas[schIdx].tables.splice(tblIdx, 1);
    catalog.databases[dbIdx].schemas[schIdx].updatedAt = new Date();
    catalog.databases[dbIdx].updatedAt = new Date();
    await this.saveCatalog();
    console.log(`🗂️  Removed ${database}.${schema}.${ref.table} from catalog`);
    return true;
  }

  // ===== Materialized View Dependency Management =====

  private getDependenciesPath(): string {
    const key = this.config.catalogPath;
    const idx = key.lastIndexOf('/');
    const base = idx >= 0 ? key.substring(0, idx + 1) : '';
    return `${base}dependencies.json`;
  }

  private viewKey(ref: { database?: string; schema?: string; table: string }): string {
    const db = ref.database || 'default';
    const sch = ref.schema || 'default';
    return `${db}.${sch}.${ref.table}`;
  }

  private async ensureDependenciesLoaded(): Promise<void> {
    if (this.mvDependencies) return;
    this.mvDependencies = {};
    try {
      const cmd = new GetObjectCommand({ Bucket: this.config.bucketName, Key: this.getDependenciesPath() });
      const res = await this.s3Client.send(cmd);
      const body = await res.Body?.transformToString();
      if (body) this.mvDependencies = JSON.parse(body);
    } catch {
      // ignore missing
    }
  }

  private async persistDependencies(): Promise<void> {
    if (!this.mvDependencies) return;
    const cmd = new PutObjectCommand({
      Bucket: this.config.bucketName,
      Key: this.getDependenciesPath(),
      Body: JSON.stringify(this.mvDependencies, null, 2),
      ContentType: 'application/json'
    });
    await this.s3Client.send(cmd);
  }

  /** Save or update MV dependency definition */
  public async setMaterializedView(
    target: { database?: string; schema?: string; table: string },
    selectSql: string,
    sources: Array<{ database?: string; schema?: string; table: string }>
  ): Promise<void> {
    await this.ensureDependenciesLoaded();
    this.mvDependencies![this.viewKey(target)] = { selectSql, sources };
    await this.persistDependencies();
  }

  /** Remove MV dependency definition */
  public async deleteMaterializedView(target: { database?: string; schema?: string; table: string }): Promise<void> {
    await this.ensureDependenciesLoaded();
    delete this.mvDependencies![this.viewKey(target)];
    await this.persistDependencies();
  }

  /** Get MV definition by target */
  public async getMaterializedView(target: { database?: string; schema?: string; table: string }): Promise<{ selectSql: string; sources: Array<{ database?: string; schema?: string; table: string }> } | null> {
    await this.ensureDependenciesLoaded();
    return this.mvDependencies![this.viewKey(target)] || null;
  }

  /** Find MVs depending on a source */
  public async getViewsDependingOn(source: { database?: string; schema?: string; table: string }): Promise<Array<{ key: string; target: { database: string; schema: string; table: string } }>> {
    await this.ensureDependenciesLoaded();
    const out: Array<{ key: string; target: { database: string; schema: string; table: string } }> = [];
    const srcKey = this.viewKey(source);
    for (const [key, def] of Object.entries(this.mvDependencies || {})) {
      if (def.sources.some(s => this.viewKey(s) === srcKey)) {
        const [db, sch, tbl] = key.split('.');
        out.push({ key, target: { database: db, schema: sch, table: tbl } });
      }
    }
    return out;
  }
}
