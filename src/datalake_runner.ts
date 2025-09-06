// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { exec } from "child_process";
import { get } from "https";
import { get as httpGet } from "http";
import { URL } from "url";
import { SQLParser } from './sql_parser';
import { CatalogManager } from './catalog_manager';
import { TableLoader } from './table_loader';
import { DataLakeConfig, DataLakeQueryResult, TableMetadata, ParsedQuery } from './datalake_types';

export class DataLakeRunner {
  private sqlParser: SQLParser;
  private catalogManager: CatalogManager;
  private tableLoader: TableLoader;
  private config: DataLakeConfig;

  constructor(config: DataLakeConfig) {
    this.config = config;
    this.sqlParser = new SQLParser();
    this.catalogManager = new CatalogManager(config);
    this.tableLoader = new TableLoader(this.catalogManager);
  }

  /**
   * Initialize the data lake runner by loading the persistent catalog
   */
  public async initialize(): Promise<void> {
    console.log('🚀 Initializing DataLakeRunner with persistent catalog...');
    await this.catalogManager.loadCatalog();
    console.log('✅ DataLakeRunner initialized with persistent catalog');
  }

  /**
   * Execute SQL query against the data lake
   */
  public async executeQuery(sql: string): Promise<DataLakeQueryResult> {
    const startTime = Date.now();
    let catalogUpdated = false;

    try {
      // Parse SQL to extract table references
      const parsedQuery = this.sqlParser.parseQuery(sql);
      console.log(`Parsed query:`, parsedQuery);

      // Load required tables
      const loadedTables = await this.tableLoader.loadTablesForQuery(parsedQuery.tableReferences);
      console.log(`Loaded tables:`, loadedTables.map(t => `${t.database}.${t.schema}.${t.table}`));

      // Generate ClickHouse setup script
      const setupScript = this.tableLoader.generateSetupScript(loadedTables);
      
      // Route DDL/mutations to persistence paths instead of executing in clickhouse-local
      const normalized = parsedQuery.originalQuery.trim().replace(/\s+/g, ' ').toUpperCase();

      if (normalized.startsWith('CREATE TABLE') && normalized.includes(' AS SELECT ')) {
        const target = this.extractCreateTableTarget(parsedQuery.originalQuery);
        const selectSql = this.extractSelectAfterAs(parsedQuery.originalQuery);
        if (target && selectSql) {
          await this.exportQueryAsTable(selectSql, target, 'CSV');
          catalogUpdated = true;
          const executionTime = Date.now() - startTime;
          return { result: '', tablesLoaded: [], executionTime, catalogUpdated };
        }
      }

      if (normalized.startsWith('CREATE MATERIALIZED VIEW')) {
        const target = this.extractCreateMaterializedViewTarget(parsedQuery.originalQuery);
        const selectSql = this.extractSelectAfterAs(parsedQuery.originalQuery);
        if (target && selectSql) {
          await this.exportQueryAsTable(selectSql, target, 'CSV');
          const sources = this.sqlParser.parseQuery(selectSql).tableReferences;
          await this.catalogManager.setMaterializedView(target, selectSql, sources);
          catalogUpdated = true;
          const executionTime = Date.now() - startTime;
          return { result: '', tablesLoaded: [], executionTime, catalogUpdated };
        }
      }

      if (normalized.startsWith('DROP MATERIALIZED VIEW')) {
        const ref = this.extractDropMaterializedViewTarget(parsedQuery.originalQuery);
        if (ref) {
          await this.catalogManager.deleteTable(ref, { deleteObject: true });
          await this.catalogManager.deleteMaterializedView(ref);
          catalogUpdated = true;
          const executionTime = Date.now() - startTime;
          return { result: '', tablesLoaded: [], executionTime, catalogUpdated };
        }
      }

      if (normalized.startsWith('DROP TABLE')) {
        const ref = this.extractDropTableTarget(parsedQuery.originalQuery);
        if (ref) {
          await this.catalogManager.deleteTable(ref, { deleteObject: true });
          catalogUpdated = true;
          const executionTime = Date.now() - startTime;
          return { result: '', tablesLoaded: [], executionTime, catalogUpdated };
        }
      }

      if (normalized.startsWith('UPDATE ')) {
        await this.handleUpdateAndPersist(parsedQuery.originalQuery);
        catalogUpdated = true;
        const executionTime = Date.now() - startTime;
        return { result: '', tablesLoaded: [], executionTime, catalogUpdated };
      }

      // Build final query with table setup and rewrite for ClickHouse-local
      const result = await this.executeWithRewrite(setupScript, parsedQuery.originalQuery, parsedQuery.tableReferences);
      
      // Update catalog if new tables were discovered
      if (loadedTables.some(table => !this.catalogManager.getTableMetadata(table))) {
        catalogUpdated = true;
      }

      const executionTime = Date.now() - startTime;

      return {
        result,
        tablesLoaded: loadedTables,
        executionTime,
        catalogUpdated
      };

    } catch (error) {
      console.error(`Data lake query execution failed: ${error}`);
      throw error;
    }
  }

  /**
   * Add new table to the data lake
   */
  public async addTable(
    database: string,
    schema: string,
    table: string,
    s3Path: string,
    format: 'CSV' | 'TSV' | 'JSON' | 'Parquet' = 'CSV',
    data?: string
  ): Promise<void> {
    let finalS3Path = s3Path;
    let tableData = data;

    // Handle HTTPS URLs - extract filename and create proper S3 path
    if (s3Path.startsWith('http://') || s3Path.startsWith('https://')) {
      const fileName = this.extractFileNameFromUrl(s3Path);
      finalS3Path = `data/${database}/${schema}/${fileName}`;
      
      // Download data from URL if not provided
      if (!data) {
        tableData = await this.downloadDataFromUrl(s3Path);
      }
    } else {
      // Generate sample data if not provided and not a URL
      tableData = data || this.catalogManager.generateSampleData(format, table);
    }
    
    // Upload data file to S3
    await this.catalogManager.uploadDataFile(finalS3Path, tableData!);
    
    // Add table metadata to catalog
    const tableMetadata: TableMetadata = {
      database,
      schema,
      table,
      s3Path: finalS3Path,
      format,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    await this.catalogManager.addTableMetadata(tableMetadata);
    console.log(`Added table ${database}.${schema}.${table} to catalog with data uploaded to S3`);
  }

  /**
   * List all tables in the data lake
   */
  public async listTables(database?: string, schema?: string): Promise<TableMetadata[]> {
    return await this.catalogManager.listTables(database, schema);
  }

  /**
   * Discover and catalog all tables from S3
   */
  public async discoverAndCatalogTables(): Promise<TableMetadata[]> {
    const discoveredTables = await this.catalogManager.discoverTablesFromS3();
    
    // Add all discovered tables to catalog
    for (const table of discoveredTables) {
      await this.catalogManager.addTableMetadata(table);
    }

    console.log(`Discovered and cataloged ${discoveredTables.length} tables`);
    return discoveredTables;
  }

  /**
   * Get table metadata
   */
  public async getTableMetadata(ref: { database?: string; schema?: string; table: string }): Promise<TableMetadata | null> {
    return await this.catalogManager.getTableMetadata(ref);
  }

  /**
   * Build final ClickHouse query with table setup
   */
  private buildFinalQuery(setupScript: string, originalQuery: string): string {
    return `${setupScript}\n${originalQuery}`;
  }

  /**
   * Map logical ref to ClickHouse-local identifier: db.(schema__)?table
   */
  private toClickHouseIdent(ref: { database?: string; schema?: string; table: string }): string {
    const db = ref.database || 'default';
    const schemaPart = ref.schema ? `${ref.schema}__` : '';
    return `${db}.${schemaPart}${ref.table}`;
  }

  /**
   * Rewrite setup and query to ClickHouse-local friendly form and ensure databases exist
   */
  private rewriteForClickHouse(setupScript: string, query: string, refs: Array<{ database?: string; schema?: string; table: string }>): { prelude: string; setup: string; query: string } {
    let rewrittenSetup = setupScript;
    let rewrittenQuery = query;
    const createDb: Record<string, true> = {};

    for (const r of refs) {
      const db = r.database || 'default';
      createDb[db] = true;

      const patterns: string[] = [];
      if (r.database && r.schema) patterns.push(`${r.database}.${r.schema}.${r.table}`);
      if (r.schema) patterns.push(`${r.schema}.${r.table}`);
      patterns.push(r.table);

      const target = this.toClickHouseIdent(r);
      for (const p of patterns) {
        const re = new RegExp(`(?<![A-Za-z0-9_])${p.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(?![A-Za-z0-9_])`, 'g');
        // Replace only outside of single-quoted string literals to avoid breaking S3 URLs
        rewrittenSetup = this.replaceOutsideSingleQuotes(rewrittenSetup, re, target);
        rewrittenQuery = this.replaceOutsideSingleQuotes(rewrittenQuery, re, target);
      }
    }

    const prelude = Object.keys(createDb).map(db => `CREATE DATABASE IF NOT EXISTS ${db};`).join('\n');
    return { prelude, setup: rewrittenSetup, query: rewrittenQuery };
  }

  private replaceOutsideSingleQuotes(input: string, pattern: RegExp, replacement: string): string {
    let result = '';
    let i = 0;
    const n = input.length;
    while (i < n) {
      const ch = input[i];
      if (ch === '\\' && i + 1 < n) {
        result += input.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '\'') {
        // copy quoted literal as-is
        const start = i;
        i++;
        while (i < n) {
          if (input[i] === '\\' && i + 1 < n) { i += 2; continue; }
          if (input[i] === '\'') { i++; break; }
          i++;
        }
        result += input.slice(start, i);
        continue;
      }
      // take chunk until next quote and apply regex replacement
      let j = i;
      while (j < n && input[j] !== '\'' ) j++;
      const chunk = input.slice(i, j);
      result += chunk.replace(pattern, replacement);
      i = j;
    }
    return result;
  }

  private async executeWithRewrite(setupScript: string, originalQuery: string, refs: Array<{ database?: string; schema?: string; table: string }>): Promise<string> {
    const { prelude, setup, query } = this.rewriteForClickHouse(setupScript, originalQuery, refs);
    const finalQuery = `${prelude}\n${setup}\n${query}`;
    return this.executeClickHouseCommand(finalQuery);
  }

  /**
   * Execute ClickHouse command
   */
  private async executeClickHouseCommand(query: string): Promise<string> {
    const command = this.buildClickHouseCommand(query);
    
    return new Promise((resolve, reject) => {
      exec(command, (error, stdout, stderr) => {
        if (error) {
          console.error(`ClickHouse execution error: ${error}`);
          reject(error);
        }
        
        if (stderr) {
          console.log(`ClickHouse stderr: ${stderr}`);
        }
        
        console.log(`ClickHouse stdout: ${stdout}`);
        resolve(stdout);
      });
    });
  }

  /**
   * Build ClickHouse command
   */
  private buildClickHouseCommand(query: string): string {
    const escapedQuery = query.replace(/"/g, '\\"');
    return `${this.config.binaryPath} local --query="${escapedQuery}" --logger.level="${this.config.logLevel}" --logger.console`;
  }

  /**
   * Validate data lake configuration
   */
  public validateConfig(): boolean {
    return !!(
      this.config.bucketName &&
      this.config.bucketRegion &&
      this.config.catalogPath &&
      this.config.dataPath &&
      this.config.binaryPath
    );
  }

  /**
   * Get data lake statistics
   */
  public async getDataLakeStats(): Promise<{
    totalTables: number;
    totalDatabases: number;
    totalSchemas: number;
    catalogVersion: string;
    lastUpdated: Date;
  }> {
    const catalog = await this.catalogManager.loadCatalog();
    
    const totalTables = catalog.databases.reduce(
      (sum, db) => sum + db.schemas.reduce((schemaSum, schema) => schemaSum + schema.tables.length, 0),
      0
    );
    
    const totalSchemas = catalog.databases.reduce((sum, db) => sum + db.schemas.length, 0);
    const totalDatabases = catalog.databases.length;

    return {
      totalTables,
      totalDatabases,
      totalSchemas,
      catalogVersion: catalog.version,
      lastUpdated: catalog.lastUpdated
    };
  }

  /**
   * Export catalog to JSON
   */
  public async exportCatalog(): Promise<string> {
    const catalog = await this.catalogManager.loadCatalog();
    return JSON.stringify(catalog, null, 2);
  }

  /**
   * Import catalog from JSON
   */
  public async importCatalog(catalogJson: string): Promise<void> {
    const catalog = JSON.parse(catalogJson);
    // Validate catalog structure
    if (!catalog.databases || !Array.isArray(catalog.databases)) {
      throw new Error('Invalid catalog format');
    }
    
    // Save imported catalog
    this.catalogManager['catalog'] = catalog;
    await this.catalogManager.saveCatalog();
  }

  /**
   * Export a query result as a new table persisted to S3 and catalog
   */
  public async exportQueryAsTable(
    sql: string,
    target: { database: string; schema: string; table: string },
    format: 'CSV' | 'TSV' | 'JSON' | 'Parquet' = 'CSV'
  ): Promise<TableMetadata> {
    // Parse and load required source tables
    const parsed: ParsedQuery = this.sqlParser.parseQuery(sql);
    const loadedTables = await this.tableLoader.loadTablesForQuery(parsed.tableReferences);
    const setupScript = this.tableLoader.generateSetupScript(loadedTables);

    // Build export query to stdout in the chosen format
    const clickhouseFormat = this.mapFormatToClickHouse(format);
    const exportQuery = `${setupScript}\nSELECT * FROM (${parsed.originalQuery}) FORMAT ${clickhouseFormat}`;
    const data = await this.executeWithRewrite(setupScript, `SELECT * FROM (${parsed.originalQuery}) FORMAT ${clickhouseFormat}`, parsed.tableReferences);

    // Persist to S3 under data/{db}/{schema}/{table}.{ext}
    const fileExt = this.mapFormatToExtension(format);
    const s3Path = `${this.config.dataPath}/${target.database}/${target.schema}/${target.table}.${fileExt}`;
    await this.catalogManager.uploadDataFile(s3Path, data);

    // Register in catalog
    const metadata: TableMetadata = {
      database: target.database,
      schema: target.schema,
      table: target.table,
      s3Path,
      format,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    await this.catalogManager.addTableMetadata(metadata);
    return metadata;
  }

  /**
   * Export a single existing table (from a SQL reference) to S3 by selecting all rows
   * Example: sourceRef = { database: 'demo', schema: 'sales', table: 'orders' }
   */
  public async exportTable(
    sourceRef: { database?: string; schema?: string; table: string },
    target: { database: string; schema: string; table: string },
    format: 'CSV' | 'TSV' | 'JSON' | 'Parquet' = 'CSV'
  ): Promise<TableMetadata> {
    // Load the source table into clickhouse-local
    const parsed: ParsedQuery = {
      originalQuery: `SELECT * FROM ${[sourceRef.database, sourceRef.schema, sourceRef.table].filter(Boolean).join('.')}`,
      tableReferences: [sourceRef],
      queryType: 'SELECT'
    } as unknown as ParsedQuery;

    const loadedTables = await this.tableLoader.loadTablesForQuery(parsed.tableReferences);
    const setupScript = this.tableLoader.generateSetupScript(loadedTables);

    const clickhouseFormat = this.mapFormatToClickHouse(format);
    const qualified = `${[sourceRef.database, sourceRef.schema, sourceRef.table].filter(Boolean).join('.')}`;
    const exportQuery = `${setupScript}\nSELECT * FROM ${qualified} FORMAT ${clickhouseFormat}`;
    const data = await this.executeWithRewrite(setupScript, `SELECT * FROM ${qualified} FORMAT ${clickhouseFormat}`, parsed.tableReferences);

    const fileExt = this.mapFormatToExtension(format);
    const s3Path = `${this.config.dataPath}/${target.database}/${target.schema}/${target.table}.${fileExt}`;
    await this.catalogManager.uploadDataFile(s3Path, data);

    const metadata: TableMetadata = {
      database: target.database,
      schema: target.schema,
      table: target.table,
      s3Path,
      format,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    await this.catalogManager.addTableMetadata(metadata);
    return metadata;
  }

  /**
   * Export all catalog tables to a dump prefix in S3 (logical snapshot)
   * dumpPrefix defaults to dumps/{timestamp}
   */
  public async exportAllTables(dumpPrefix?: string): Promise<Array<TableMetadata & { dumpPath: string }>> {
    const catalog = await this.catalogManager.loadCatalog();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const root = dumpPrefix || `dumps/${timestamp}`;
    const results: Array<TableMetadata & { dumpPath: string }> = [];

    for (const db of catalog.databases) {
      for (const sch of db.schemas) {
        for (const tbl of sch.tables) {
          const ext = this.mapFormatToExtension(tbl.format);
          const dumpPath = `${root}/${tbl.database}/${tbl.schema}/${tbl.table}.${ext}`;
          // Read from existing S3 object and write to dump path
          const dataUrl = this.catalogManager.getTableS3Url(tbl);
          // Reuse URL download helper for simplicity
          const isHttp = dataUrl.startsWith('http://') || dataUrl.startsWith('https://');
          let content: string;
          if (isHttp) {
            content = await this.downloadDataFromUrl(dataUrl);
          } else {
            // Fallback: just skip if cannot fetch via HTTP URL
            content = '';
          }
          await this.catalogManager.uploadDataFile(dumpPath, content);
          results.push({ ...tbl, dumpPath });
        }
      }
    }

    return results;
  }

  private mapFormatToClickHouse(format: 'CSV' | 'TSV' | 'JSON' | 'Parquet'): string {
    switch (format) {
      case 'CSV':
        return 'CSV';
      case 'TSV':
        return 'TSV';
      case 'JSON':
        return 'JSONEachRow';
      case 'Parquet':
        return 'Parquet';
      default:
        return 'CSV';
    }
  }

  private mapFormatToExtension(format: 'CSV' | 'TSV' | 'JSON' | 'Parquet'): string {
    switch (format) {
      case 'CSV':
        return 'csv';
      case 'TSV':
        return 'tsv';
      case 'JSON':
        return 'json';
      case 'Parquet':
        return 'parquet';
      default:
        return 'csv';
    }
  }

  /**
   * Handle UPDATE ... SET ... [WHERE ...] by rewriting to SELECT with CASE expressions
   * and persisting the updated dataset back to the same S3 location.
   * Notes: Supports single-table UPDATE of cataloged tables in CSV/TSV/JSON.
   */
  private async handleUpdateAndPersist(sql: string): Promise<void> {
    // Best-effort parse: UPDATE db.schema.table SET col1=expr1, col2=expr2 WHERE predicate
    // We will map this to: SELECT CASE WHEN predicate THEN expr1 ELSE col1 END AS col1, ... FROM table
    const updateMatch = sql.match(/UPDATE\s+([A-Za-z0-9_\.]+)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i);
    if (!updateMatch) return;
    const qualified = updateMatch[1];
    const setClause = updateMatch[2].trim();
    const whereClause = (updateMatch[3] || '').trim();

    const [db, sch, tbl] = this.parseQualified(qualified);
    const tableRef = { database: db || 'default', schema: sch || 'default', table: tbl };
    const meta = await this.catalogManager.getTableMetadata(tableRef);
    if (!meta) return;

    // Load table
    const parsed: ParsedQuery = {
      originalQuery: `SELECT * FROM ${[db, sch, tbl].filter(Boolean).join('.')}`,
      tableReferences: [tableRef],
      queryType: 'SELECT'
    } as unknown as ParsedQuery;
    const loadedTables = await this.tableLoader.loadTablesForQuery(parsed.tableReferences);
    const setupScript = this.tableLoader.generateSetupScript(loadedTables);

    // Build projection: we don't have schema here, so we apply SET via REPLACE for mentioned columns
    // Form: col = expr pairs separated by commas
    const assignments = setClause.split(',').map(s => s.trim());
    const setCols = assignments.map(a => a.split('=')[0].trim().replace(/`|"/g, ''));
    // Build SELECT list: for set columns: CASE WHEN <where> THEN <expr> ELSE col END AS col
    // For others: use * then override assigned columns using WITH to avoid needing full column list.
    // Strategy: WITH exprs as new_col, SELECT *, new_col as col REPLACE
    const withParts: string[] = [];
    assignments.forEach(a => {
      const [lhs, rhs] = a.split('=');
      const col = lhs.trim();
      const expr = rhs.trim();
      const condExpr = whereClause ? `CASE WHEN ${whereClause} THEN ${expr} ELSE ${col} END` : expr;
      const alias = `__upd_${col.replace(/[^A-Za-z0-9_]/g, '_')}`;
      withParts.push(`${condExpr} AS ${alias}`);
    });

    const replacePairs = setCols
      .map(c => `__upd_${c.replace(/[^A-Za-z0-9_]/g, '_')} AS ${c}`)
      .join(', ');
    const selectQuery = `${setupScript}\nWITH ${withParts.join(', ')} SELECT * REPLACE(${replacePairs}) FROM ${[db, sch, tbl].filter(Boolean).join('.')}`;

    const clickhouseFormat = this.mapFormatToClickHouse(meta.format);
    const exportQuery = `${selectQuery} FORMAT ${clickhouseFormat}`;
    const data = await this.executeWithRewrite(setupScript, `${selectQuery} FORMAT ${clickhouseFormat}`, parsed.tableReferences);

    // Persist back to the same S3 path
    await this.catalogManager.uploadDataFile(meta.s3Path, data);
    await this.catalogManager.addTableMetadata({ ...meta, updatedAt: new Date() });

    // Refresh any dependent materialized views
    const dependents = await this.catalogManager.getViewsDependingOn(tableRef);
    for (const d of dependents) {
      const mvDef = await this.catalogManager.getMaterializedView(d.target);
      if (mvDef) {
        await this.exportQueryAsTable(mvDef.selectSql, d.target, meta.format);
      }
    }
  }

  private parseQualified(q: string): [string | undefined, string | undefined, string] {
    const parts = q.split('.');
    if (parts.length === 3) return [parts[0], parts[1], parts[2]];
    if (parts.length === 2) return [undefined, parts[0], parts[1]];
    return [undefined, undefined, parts[0]];
  }

  /**
   * Extract CTAS target table from CREATE TABLE ... AS SELECT ...
   */
  private extractCreateTableTarget(sql: string): { database: string; schema: string; table: string } | null {
    try {
      const cleaned = sql.replace(/\s+/g, ' ');
      const m = cleaned.match(/CREATE\s+TABLE\s+([A-Za-z0-9_\.]+)/i);
      if (!m) return null;
      const parts = m[1].split('.');
      if (parts.length === 3) {
        return { database: parts[0], schema: parts[1], table: parts[2] };
      }
      if (parts.length === 2) {
        return { database: 'default', schema: parts[0], table: parts[1] };
      }
      return { database: 'default', schema: 'default', table: parts[0] };
    } catch {
      return null;
    }
  }

  private extractCreateMaterializedViewTarget(sql: string): { database: string; schema: string; table: string } | null {
    try {
      const cleaned = sql.replace(/\s+/g, ' ');
      const m = cleaned.match(/CREATE\s+MATERIALIZED\s+VIEW\s+([A-Za-z0-9_\.]+)/i);
      if (!m) return null;
      const parts = m[1].split('.');
      if (parts.length === 3) {
        return { database: parts[0], schema: parts[1], table: parts[2] };
      }
      if (parts.length === 2) {
        return { database: 'default', schema: parts[0], table: parts[1] };
      }
      return { database: 'default', schema: 'default', table: parts[0] };
    } catch {
      return null;
    }
  }

  private extractDropMaterializedViewTarget(sql: string): { database?: string; schema?: string; table: string } | null {
    try {
      const cleaned = sql.replace(/\s+/g, ' ');
      const m = cleaned.match(/DROP\s+MATERIALIZED\s+VIEW\s+([A-Za-z0-9_\.]+)/i);
      if (!m) return null;
      const parts = m[1].split('.');
      if (parts.length === 3) {
        return { database: parts[0], schema: parts[1], table: parts[2] };
      }
      if (parts.length === 2) {
        return { schema: parts[0], table: parts[1] };
      }
      return { table: parts[0] };
    } catch {
      return null;
    }
  }

  private extractSelectAfterAs(sql: string): string | null {
    const idx = sql.toUpperCase().indexOf(' AS ');
    if (idx === -1) return null;
    return sql.slice(idx + 4).trim();
  }

  /**
   * Extract target from DROP TABLE ...
   */
  private extractDropTableTarget(sql: string): { database?: string; schema?: string; table: string } | null {
    try {
      const cleaned = sql.replace(/\s+/g, ' ');
      const m = cleaned.match(/DROP\s+TABLE\s+([A-Za-z0-9_\.]+)/i);
      if (!m) return null;
      const parts = m[1].split('.');
      if (parts.length === 3) {
        return { database: parts[0], schema: parts[1], table: parts[2] };
      }
      if (parts.length === 2) {
        return { schema: parts[0], table: parts[1] };
      }
      return { table: parts[0] };
    } catch {
      return null;
    }
  }

  /**
   * Extract filename from URL
   */
  private extractFileNameFromUrl(url: string): string {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const fileName = pathname.split('/').pop() || 'data';
      
      // If no extension, add one based on common patterns
      if (!fileName.includes('.')) {
        return `${fileName}.csv`;
      }
      
      return fileName;
    } catch (error) {
      console.warn(`Failed to parse URL ${url}: ${error}`);
      return 'data.csv';
    }
  }

  /**
   * Download data from URL
   */
  private async downloadDataFromUrl(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
      try {
        const urlObj = new URL(url);
        const isHttps = urlObj.protocol === 'https:';
        const request = isHttps ? get(url) : httpGet(url);
        
        request.on('response', (response) => {
          if (response.statusCode !== 200) {
            reject(new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`));
            return;
          }
          
          let data = '';
          response.on('data', (chunk) => {
            data += chunk;
          });
          
          response.on('end', () => {
            console.log(`📥 Downloaded data from URL: ${url} (${data.length} characters)`);
            resolve(data);
          });
        });
        
        request.on('error', (error) => {
          console.error(`Failed to download data from ${url}: ${error}`);
          // Fallback to sample data
          resolve(this.catalogManager.generateSampleData('CSV', 'downloaded_data'));
        });
        
        request.setTimeout(10000, () => {
          request.destroy();
          reject(new Error('Request timeout'));
        });
        
      } catch (error) {
        console.error(`Failed to parse URL ${url}: ${error}`);
        // Fallback to sample data
        resolve(this.catalogManager.generateSampleData('CSV', 'downloaded_data'));
      }
    });
  }
}
