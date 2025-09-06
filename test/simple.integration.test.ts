// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner, SQLParser } from '../src';
import { DataLakeConfig } from '../src/datalake_types';

describe('Simple Integration Tests', () => {
  let config: DataLakeConfig;
  let runner: DataLakeRunner;
  let parser: SQLParser;

  beforeEach(() => {
    config = {
      bucketName: 'colake-test-bucket',
      bucketRegion: 'us-east-1',
      catalogPath: 'catalog/metadata.json',
      dataPath: 'data',
      binaryPath: 'clickhouse',
      logLevel: 'INFO'
    };
    runner = new DataLakeRunner(config);
    parser = new SQLParser();
  });

  describe('Core Data Lake Functionality', () => {
    it('should add tables to catalog and retrieve metadata', async () => {
      // Add a table
      await runner.addTable(
        'analytics',
        'web',
        'page_views',
        'data/analytics/web/page_views.csv',
        'CSV'
      );

      // Verify table was added
      const metadata = await runner.getTableMetadata({
        database: 'analytics',
        schema: 'web',
        table: 'page_views'
      });

      expect(metadata).toBeDefined();
      expect(metadata?.database).toBe('analytics');
      expect(metadata?.schema).toBe('web');
      expect(metadata?.table).toBe('page_views');
      expect(metadata?.format).toBe('CSV');
      expect(metadata?.s3Path).toBe('data/analytics/web/page_views.csv');
    });

    it('should list tables by database and schema', async () => {
      // Add multiple tables
      await runner.addTable('sales', 'ecommerce', 'orders', 'data/sales/ecommerce/orders.csv', 'CSV');
      await runner.addTable('sales', 'ecommerce', 'customers', 'data/sales/ecommerce/customers.csv', 'CSV');
      await runner.addTable('sales', 'retail', 'transactions', 'data/sales/retail/transactions.csv', 'CSV');

      // List tables in specific schema
      const ecommerceTables = await runner.listTables('sales', 'ecommerce');
      expect(ecommerceTables).toHaveLength(2);
      expect(ecommerceTables.some(t => t.table === 'orders')).toBe(true);
      expect(ecommerceTables.some(t => t.table === 'customers')).toBe(true);

      // List all tables in database
      const allSalesTables = await runner.listTables('sales');
      expect(allSalesTables.length).toBeGreaterThanOrEqual(3);
    });

    it('should handle different file formats', async () => {
      // Add tables with different formats
      await runner.addTable('data', 'csv', 'table1', 'data/data/csv/table1.csv', 'CSV');
      await runner.addTable('data', 'tsv', 'table2', 'data/data/tsv/table2.tsv', 'TSV');
      await runner.addTable('data', 'json', 'table3', 'data/data/json/table3.json', 'JSON');
      await runner.addTable('data', 'parquet', 'table4', 'data/data/parquet/table4.parquet', 'Parquet');

      const tables = await runner.listTables('data');
      expect(tables.length).toBeGreaterThanOrEqual(4);

      const formats = tables.map(t => t.format);
      expect(formats).toContain('CSV');
      expect(formats).toContain('TSV');
      expect(formats).toContain('JSON');
      expect(formats).toContain('Parquet');
    });

    it('should get data lake statistics', async () => {
      // Add some test data
      await runner.addTable('test', 'schema1', 'table1', 'data/test/schema1/table1.csv', 'CSV');
      await runner.addTable('test', 'schema1', 'table2', 'data/test/schema1/table2.csv', 'CSV');
      await runner.addTable('test', 'schema2', 'table3', 'data/test/schema2/table3.csv', 'CSV');

      const stats = await runner.getDataLakeStats();
      
      expect(stats.totalTables).toBeGreaterThanOrEqual(3);
      expect(stats.totalDatabases).toBeGreaterThanOrEqual(1);
      expect(stats.totalSchemas).toBeGreaterThanOrEqual(2);
      expect(stats.catalogVersion).toBeDefined();
      expect(stats.lastUpdated).toBeDefined();
    });

    it('should export and import catalog', async () => {
      // Add a test table
      await runner.addTable('test', 'export', 'test_table', 'data/test/export/test_table.csv', 'CSV');
      
      // Export catalog
      const catalogJson = await runner.exportCatalog();
      expect(catalogJson).toBeDefined();
      
      const catalog = JSON.parse(catalogJson);
      expect(catalog.databases).toBeDefined();
      expect(catalog.version).toBeDefined();
      expect(catalog.lastUpdated).toBeDefined();
      
      // Import catalog
      await runner.importCatalog(catalogJson);
      
      // Verify the table still exists
      const tableMetadata = await runner.getTableMetadata({ 
        database: 'test', 
        schema: 'export', 
        table: 'test_table' 
      });
      
      expect(tableMetadata).toBeDefined();
      expect(tableMetadata?.table).toBe('test_table');
    });
  });

  describe('SQL Parser Integration', () => {
    it('should parse real-world SQL queries', async () => {
      const realQueries = [
        'SELECT * FROM sales.ecommerce.orders WHERE order_date >= "2023-01-01"',
        'SELECT customer_id, COUNT(*) as order_count FROM sales.ecommerce.orders GROUP BY customer_id',
        'SELECT o.order_id, c.customer_name FROM sales.ecommerce.orders o JOIN sales.ecommerce.customers c ON o.customer_id = c.customer_id',
        'SELECT location, AVG(total_cases) as avg_cases FROM health.covid19.global_data GROUP BY location ORDER BY avg_cases DESC'
      ];

      realQueries.forEach((query, index) => {
        const result = parser.parseQuery(query);
        
        expect(result.queryType).toBe('SELECT');
        expect(result.tableReferences.length).toBeGreaterThan(0);
        expect(result.originalQuery).toBe(query);
        
        console.log(`Query ${index + 1}: Found ${result.tableReferences.length} table references`);
        console.log(`Tables: ${result.tableReferences.map(t => `${t.database || 'default'}.${t.schema || 'default'}.${t.table}`).join(', ')}`);
      });
    });

    it('should handle complex analytical queries', async () => {
      const complexQuery = `
        WITH monthly_sales AS (
          SELECT 
            DATE_TRUNC('month', order_date) as month,
            SUM(total_amount) as monthly_revenue
          FROM sales.ecommerce.orders
          WHERE order_date >= '2023-01-01'
          GROUP BY month
        )
        SELECT 
          month,
          monthly_revenue,
          LAG(monthly_revenue) OVER (ORDER BY month) as prev_month_revenue,
          monthly_revenue - LAG(monthly_revenue) OVER (ORDER BY month) as revenue_change
        FROM monthly_sales
        ORDER BY month
      `;

      const result = parser.parseQuery(complexQuery);
      
      expect(result.queryType).toBe('SELECT');
      expect(result.tableReferences.length).toBeGreaterThan(0);
      expect(result.tableReferences.some(t => t.table === 'orders')).toBe(true);
    });

    it('should normalize table references correctly', async () => {
      const testRefs = [
        { database: 'SALES', schema: 'ECOMMERCE', table: 'ORDERS' },
        { database: 'marketing', schema: 'campaigns', table: 'metrics' },
        { table: 'users' }
      ];

      testRefs.forEach((ref, index) => {
        const normalized = parser.normalizeTableReference(ref);
        
        if (ref.database) expect(normalized.database).toBe(ref.database.toLowerCase());
        if (ref.schema) expect(normalized.schema).toBe(ref.schema.toLowerCase());
        expect(normalized.table).toBe(ref.table.toLowerCase());
        
        console.log(`Ref ${index + 1}: ${JSON.stringify(ref)} -> ${JSON.stringify(normalized)}`);
      });
    });
  });

  describe('Configuration and Validation', () => {
    it('should validate configuration correctly', async () => {
      // Valid configuration
      expect(runner.validateConfig()).toBe(true);

      // Invalid configurations
      const invalidConfigs = [
        { ...config, bucketName: '' },
        { ...config, bucketRegion: '' },
        { ...config, catalogPath: '' },
        { ...config, dataPath: '' },
        { ...config, binaryPath: '' }
      ];

      invalidConfigs.forEach((invalidConfig, index) => {
        const invalidRunner = new DataLakeRunner(invalidConfig);
        expect(invalidRunner.validateConfig()).toBe(false);
        console.log(`Invalid config ${index + 1} correctly rejected`);
      });
    });

    it('should handle concurrent operations', async () => {
      // Add multiple tables concurrently
      const addTablePromises = Array.from({ length: 5 }, (_, i) => 
        runner.addTable(
          'concurrent',
          'test',
          `table_${i + 1}`,
          `data/concurrent/test/table_${i + 1}.csv`,
          'CSV'
        )
      );

      await Promise.all(addTablePromises);

      // Perform concurrent operations
      const operations = [
        runner.listTables('concurrent', 'test'),
        runner.getDataLakeStats(),
        runner.exportCatalog()
      ];

      const results = await Promise.all(operations);
      
      expect(results[0]).toHaveLength(5); // 5 tables
      expect((results[1] as any).totalTables).toBeGreaterThanOrEqual(5);
      expect(results[2]).toBeDefined(); // Catalog JSON
    });
  });

  describe('Error Handling', () => {
    it('should handle non-existent tables gracefully', async () => {
      const nonExistent = await runner.getTableMetadata({
        database: 'non',
        schema: 'existent',
        table: 'table'
      });

      expect(nonExistent).toBeNull();
    });

    it('should handle malformed SQL queries', async () => {
      const malformedQueries = [
        'SELECT * FROM test.table WHERE invalid_column =',
        'SELECT * FROM test.table GROUP BY',
        'INVALID SQL SYNTAX'
      ];

      malformedQueries.forEach((query, index) => {
        const result = parser.parseQuery(query);
        
        // Should still return a result (fallback parsing)
        expect(result).toBeDefined();
        expect(result.originalQuery).toBe(query);
        
        console.log(`Malformed query ${index + 1} handled gracefully`);
      });
    });
  });

  describe('Performance Tests', () => {
    it('should handle large catalog operations efficiently', async () => {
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
      console.log(`Added 12 tables in ${addTime}ms`);

      // Test catalog operations
      const stats = await runner.getDataLakeStats();
      expect(stats.totalTables).toBeGreaterThanOrEqual(12);

      // Test export performance
      const exportStart = Date.now();
      const catalog = await runner.exportCatalog();
      const exportTime = Date.now() - exportStart;
      
      expect(catalog).toBeDefined();
      console.log(`Exported catalog in ${exportTime}ms`);
    });
  });
});
