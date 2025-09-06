// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner, SQLParser } from '../src';
import { DataLakeConfig } from '../src/datalake_types';

describe('Real S3 Integration Tests', () => {
  let config: DataLakeConfig;
  let runner: DataLakeRunner;
  let parser: SQLParser;

  beforeEach(() => {
    config = {
      bucketName: 'colake-integration-test',
      bucketRegion: 'us-east-1',
      catalogPath: 'catalog/metadata.json',
      dataPath: 'data',
      binaryPath: 'clickhouse',
      logLevel: 'INFO'
    };
    runner = new DataLakeRunner(config);
    parser = new SQLParser();
  });

  describe('Real S3 Bucket Operations', () => {
    it('should connect to real S3 bucket and manage catalog', async () => {
      console.log('🔗 Connecting to real S3 bucket: colake-integration-test');
      
      // Test adding a table to the real catalog
      await runner.addTable(
        'test',
        'integration',
        'sample_table',
        'data/test/integration/sample_table.csv',
        'CSV'
      );

      console.log('✅ Successfully added table to real S3 catalog');

      // Test retrieving table metadata
      const metadata = await runner.getTableMetadata({
        database: 'test',
        schema: 'integration',
        table: 'sample_table'
      });

      expect(metadata).toBeDefined();
      expect(metadata?.database).toBe('test');
      expect(metadata?.schema).toBe('integration');
      expect(metadata?.table).toBe('sample_table');
      expect(metadata?.format).toBe('CSV');

      console.log('✅ Successfully retrieved table metadata from real S3');
    }, 30000);

    it('should handle multiple tables in real S3', async () => {
      console.log('📊 Testing multiple tables in real S3...');

      // Add multiple tables
      const tables = [
        { db: 'sales', schema: 'ecommerce', table: 'orders', format: 'CSV' },
        { db: 'sales', schema: 'ecommerce', table: 'customers', format: 'CSV' },
        { db: 'analytics', schema: 'web', table: 'page_views', format: 'JSON' },
        { db: 'finance', schema: 'transactions', table: 'payments', format: 'TSV' }
      ];

      for (const table of tables) {
        await runner.addTable(
          table.db,
          table.schema,
          table.table,
          `data/${table.db}/${table.schema}/${table.table}.${table.format.toLowerCase()}`,
          table.format as 'CSV' | 'TSV' | 'JSON' | 'Parquet'
        );
        console.log(`✅ Added ${table.db}.${table.schema}.${table.table}`);
      }

      // List tables by database
      const salesTables = await runner.listTables('sales');
      const analyticsTables = await runner.listTables('analytics');
      const financeTables = await runner.listTables('finance');

      expect(salesTables.length).toBeGreaterThanOrEqual(2);
      expect(analyticsTables.length).toBeGreaterThanOrEqual(1);
      expect(financeTables.length).toBeGreaterThanOrEqual(1);

      console.log(`📈 Sales tables: ${salesTables.length}`);
      console.log(`📈 Analytics tables: ${analyticsTables.length}`);
      console.log(`📈 Finance tables: ${financeTables.length}`);
    }, 45000);

    it('should export and import catalog from real S3', async () => {
      console.log('📤 Testing catalog export/import from real S3...');

      // Add a test table
      await runner.addTable(
        'test',
        'catalog',
        'export_test',
        'data/test/catalog/export_test.csv',
        'CSV'
      );

      // Export catalog
      const catalogJson = await runner.exportCatalog();
      expect(catalogJson).toBeDefined();

      const catalog = JSON.parse(catalogJson);
      expect(catalog.databases).toBeDefined();
      expect(catalog.version).toBeDefined();
      expect(catalog.lastUpdated).toBeDefined();

      console.log('✅ Successfully exported catalog from real S3');
      console.log(`📊 Catalog version: ${catalog.version}`);
      console.log(`📊 Total databases: ${Object.keys(catalog.databases).length}`);

      // Import catalog (this would be a new runner instance in real scenario)
      await runner.importCatalog(catalogJson);

      // Verify the table still exists
      const tableMetadata = await runner.getTableMetadata({
        database: 'test',
        schema: 'catalog',
        table: 'export_test'
      });

      expect(tableMetadata).toBeDefined();
      expect(tableMetadata?.table).toBe('export_test');

      console.log('✅ Successfully imported catalog to real S3');
    }, 30000);

    it('should get data lake statistics from real S3', async () => {
      console.log('📊 Getting data lake statistics from real S3...');

      const stats = await runner.getDataLakeStats();

      expect(stats.totalTables).toBeGreaterThanOrEqual(0);
      expect(stats.totalDatabases).toBeGreaterThanOrEqual(0);
      expect(stats.totalSchemas).toBeGreaterThanOrEqual(0);
      expect(stats.catalogVersion).toBeDefined();
      expect(stats.lastUpdated).toBeDefined();

      console.log('✅ Data lake statistics:');
      console.log(`   📊 Total tables: ${stats.totalTables}`);
      console.log(`   📊 Total databases: ${stats.totalDatabases}`);
      console.log(`   📊 Total schemas: ${stats.totalSchemas}`);
      console.log(`   📊 Catalog version: ${stats.catalogVersion}`);
      console.log(`   📊 Last updated: ${stats.lastUpdated}`);
    }, 20000);

    it('should discover tables from real S3 structure', async () => {
      console.log('🔍 Testing table discovery from real S3...');

      const discoveredTables = await runner.discoverAndCatalogTables();

      expect(Array.isArray(discoveredTables)).toBe(true);

      console.log(`✅ Discovered ${discoveredTables.length} tables from S3 structure`);
      
      if (discoveredTables.length > 0) {
        console.log('📋 Discovered tables:');
        discoveredTables.forEach((table, index) => {
          console.log(`   ${index + 1}. ${table.database}.${table.schema}.${table.table} (${table.format})`);
        });
      }
    }, 30000);
  });

  describe('Real Dataset Integration with S3', () => {
    it('should add real datasets to S3 catalog', async () => {
      console.log('🌐 Adding real datasets to S3 catalog...');

      const realDatasets = [
        {
          name: 'Sample CSV Data',
          url: 'https://raw.githubusercontent.com/datasets/sample-data/master/csv/sample.csv',
          database: 'samples',
          schema: 'github',
          table: 'sample_data',
          format: 'CSV' as const
        },
        {
          name: 'GitHub Users (JSON)',
          url: 'https://jsonplaceholder.typicode.com/users',
          database: 'users',
          schema: 'jsonplaceholder',
          table: 'user_data',
          format: 'JSON' as const
        }
      ];

      for (const dataset of realDatasets) {
        console.log(`📥 Adding ${dataset.name}...`);
        
        await runner.addTable(
          dataset.database,
          dataset.schema,
          dataset.table,
          dataset.url,
          dataset.format
        );

        console.log(`✅ Added ${dataset.name} to S3 catalog`);
      }

      // Verify tables were added
      const sampleTables = await runner.listTables('samples');
      const userTables = await runner.listTables('users');

      expect(sampleTables.length).toBeGreaterThanOrEqual(1);
      expect(userTables.length).toBeGreaterThanOrEqual(1);

      console.log('✅ Real datasets successfully added to S3 catalog');
    }, 60000);

    it('should test SQL parsing with real S3 catalog', async () => {
      console.log('🔍 Testing SQL parsing with real S3 catalog...');

      // Add some test tables first
      await runner.addTable('test', 'sql', 'table1', 'data/test/sql/table1.csv', 'CSV');
      await runner.addTable('test', 'sql', 'table2', 'data/test/sql/table2.csv', 'CSV');

      const testQueries = [
        'SELECT * FROM test.sql.table1 WHERE id > 100',
        'SELECT t1.id, t2.name FROM test.sql.table1 t1 JOIN test.sql.table2 t2 ON t1.id = t2.id',
        'SELECT COUNT(*) as total FROM test.sql.table1 GROUP BY category'
      ];

      testQueries.forEach((query, index) => {
        const result = parser.parseQuery(query);
        
        expect(result.queryType).toBe('SELECT');
        expect(result.tableReferences.length).toBeGreaterThan(0);
        expect(result.originalQuery).toBe(query);

        console.log(`✅ Query ${index + 1} parsed successfully:`);
        console.log(`   Tables: ${result.tableReferences.map(t => `${t.database || 'default'}.${t.schema || 'default'}.${t.table}`).join(', ')}`);
      });

      console.log('✅ SQL parsing with real S3 catalog working perfectly');
    }, 30000);
  });

  describe('Performance Tests with Real S3', () => {
    it('should handle concurrent operations with real S3', async () => {
      console.log('⚡ Testing concurrent operations with real S3...');

      const startTime = Date.now();

      // Add multiple tables concurrently
      const addTablePromises = Array.from({ length: 5 }, (_, i) => 
        runner.addTable(
          'performance',
          'concurrent',
          `table_${i + 1}`,
          `data/performance/concurrent/table_${i + 1}.csv`,
          'CSV'
        )
      );

      await Promise.all(addTablePromises);

      const addTime = Date.now() - startTime;
      console.log(`✅ Added 5 tables concurrently in ${addTime}ms`);

      // Perform concurrent operations
      const operations = [
        runner.listTables('performance', 'concurrent'),
        runner.getDataLakeStats(),
        runner.exportCatalog()
      ];

      const operationStart = Date.now();
      const results = await Promise.all(operations);
      const operationTime = Date.now() - operationStart;

      expect(results[0]).toHaveLength(5); // 5 tables
      expect((results[1] as any).totalTables).toBeGreaterThanOrEqual(5);
      expect(results[2]).toBeDefined(); // Catalog JSON

      console.log(`✅ Concurrent operations completed in ${operationTime}ms`);
      console.log(`📊 Total time: ${addTime + operationTime}ms`);
    }, 45000);

    it('should handle large catalog operations with real S3', async () => {
      console.log('📈 Testing large catalog operations with real S3...');

      const startTime = Date.now();

      // Add many tables
      for (let db = 0; db < 2; db++) {
        for (let schema = 0; schema < 2; schema++) {
          for (let table = 0; table < 3; table++) {
            await runner.addTable(
              `perf_db_${db}`,
              `perf_schema_${schema}`,
              `perf_table_${table}`,
              `data/perf_db_${db}/perf_schema_${schema}/perf_table_${table}.csv`,
              'CSV'
            );
          }
        }
      }

      const addTime = Date.now() - startTime;
      console.log(`✅ Added 12 tables in ${addTime}ms`);

      // Test catalog operations
      const stats = await runner.getDataLakeStats();
      expect(stats.totalTables).toBeGreaterThanOrEqual(12);

      // Test export performance
      const exportStart = Date.now();
      const catalog = await runner.exportCatalog();
      const exportTime = Date.now() - exportStart;

      expect(catalog).toBeDefined();

      console.log(`✅ Exported catalog in ${exportTime}ms`);
      console.log(`📊 Total tables in catalog: ${stats.totalTables}`);
      console.log(`📊 Total databases: ${stats.totalDatabases}`);
      console.log(`📊 Total schemas: ${stats.totalSchemas}`);
    }, 60000);
  });

  describe('Error Handling with Real S3', () => {
    it('should handle S3 errors gracefully', async () => {
      console.log('🛡️ Testing error handling with real S3...');

      // Test with invalid bucket (should fail gracefully)
      const invalidConfig: DataLakeConfig = {
        ...config,
        bucketName: 'non-existent-bucket-12345'
      };

      const invalidRunner = new DataLakeRunner(invalidConfig);

      // This should fail gracefully
      await expect(invalidRunner.addTable('test', 'error', 'table', 'data/test/error/table.csv', 'CSV'))
        .rejects.toThrow();

      console.log('✅ Invalid bucket handled gracefully');

      // Test with valid bucket but invalid table
      const nonExistent = await runner.getTableMetadata({
        database: 'non',
        schema: 'existent',
        table: 'table'
      });

      expect(nonExistent).toBeNull();
      console.log('✅ Non-existent table handled gracefully');
    }, 30000);
  });
});
