// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner, SQLParser } from '../src';
import { DataLakeConfig } from '../src/datalake_types';

describe('Real Datasets Integration Tests', () => {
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

  describe('Small Reliable Datasets', () => {
    it('should work with sample CSV data from GitHub', async () => {
      // Using a small, reliable CSV dataset from GitHub
      const sampleDataUrl = 'https://raw.githubusercontent.com/datasets/sample-data/master/csv/sample.csv';
      
      await runner.addTable(
        'samples',
        'github',
        'sample_data',
        sampleDataUrl,
        'CSV'
      );

      const result = await runner.executeQuery(`
        SELECT * FROM samples.github.sample_data LIMIT 5
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(1);
      expect(result.tablesLoaded[0].table).toBe('sample_data');
      expect(result.executionTime).toBeGreaterThan(0);
    }, 20000);

    it('should work with JSON data from JSONPlaceholder', async () => {
      // Using JSONPlaceholder - a free fake API for testing
      const jsonDataUrl = 'https://jsonplaceholder.typicode.com/users';
      
      await runner.addTable(
        'users',
        'jsonplaceholder',
        'user_data',
        jsonDataUrl,
        'JSON'
      );

      const result = await runner.executeQuery(`
        SELECT 
          id,
          name,
          email,
          phone
        FROM users.jsonplaceholder.user_data
        WHERE id <= 3
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(1);
      expect(result.tablesLoaded[0].format).toBe('JSON');
    }, 20000);

    it('should work with TSV data', async () => {
      // Create a simple TSV dataset
      const tsvData = `name\tage\tcity
John\t25\tNew York
Jane\t30\tLondon
Bob\t35\tParis`;

      // For this test, we'll simulate adding TSV data
      // In a real scenario, this would be uploaded to S3
      await runner.addTable(
        'people',
        'demo',
        'person_data',
        'data/people/demo/person_data.tsv',
        'TSV'
      );

      // Test the table was added to catalog
      const tableMetadata = await runner.getTableMetadata({
        database: 'people',
        schema: 'demo',
        table: 'person_data'
      });

      expect(tableMetadata).toBeDefined();
      expect(tableMetadata?.format).toBe('TSV');
      expect(tableMetadata?.table).toBe('person_data');
    });

    it('should handle multiple file formats', async () => {
      // Add tables with different formats
      await runner.addTable('format', 'test', 'csv_table', 'data/format/test/csv_table.csv', 'CSV');
      await runner.addTable('format', 'test', 'tsv_table', 'data/format/test/tsv_table.tsv', 'TSV');
      await runner.addTable('format', 'test', 'json_table', 'data/format/test/json_table.json', 'JSON');
      await runner.addTable('format', 'test', 'parquet_table', 'data/format/test/parquet_table.parquet', 'Parquet');

      const tables = await runner.listTables('format', 'test');
      
      expect(tables).toHaveLength(4);
      expect(tables.some(t => t.format === 'CSV')).toBe(true);
      expect(tables.some(t => t.format === 'TSV')).toBe(true);
      expect(tables.some(t => t.format === 'JSON')).toBe(true);
      expect(tables.some(t => t.format === 'Parquet')).toBe(true);
    });
  });

  describe('SQL Parser with Real Queries', () => {
    it('should parse complex analytical queries', async () => {
      const complexQueries = [
        `SELECT 
          location,
          date,
          AVG(total_cases) as avg_cases,
          MAX(total_deaths) as max_deaths
        FROM health.covid19.global_data
        WHERE date >= '2023-01-01'
        GROUP BY location
        HAVING avg_cases > 1000
        ORDER BY max_deaths DESC
        LIMIT 10`,

        `WITH monthly_sales AS (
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
        ORDER BY month`,

        `SELECT 
          c.customer_id,
          c.customer_name,
          COUNT(o.order_id) as order_count,
          SUM(o.total_amount) as total_spent,
          AVG(o.total_amount) as avg_order_value
        FROM sales.customers c
        LEFT JOIN sales.orders o ON c.customer_id = o.customer_id
        WHERE o.order_date >= '2023-01-01'
        GROUP BY c.customer_id, c.customer_name
        ORDER BY total_spent DESC
        LIMIT 20`
      ];

      complexQueries.forEach((query, index) => {
        const result = parser.parseQuery(query);
        
        expect(result.queryType).toBe('SELECT');
        expect(result.tableReferences.length).toBeGreaterThan(0);
        expect(result.originalQuery).toBe(query);
        
        console.log(`Query ${index + 1} parsed successfully:`, {
          tables: result.tableReferences.map(t => `${t.database || 'default'}.${t.schema || 'default'}.${t.table}`),
          type: result.queryType
        });
      });
    });

    it('should parse DDL statements', async () => {
      const ddlQueries = [
        'CREATE TABLE sales.customers (id INT, name STRING, email STRING)',
        'DROP TABLE sales.old_orders',
        'ALTER TABLE sales.customers ADD COLUMN phone STRING',
        'CREATE INDEX idx_customer_email ON sales.customers(email)'
      ];

      ddlQueries.forEach((query, index) => {
        const result = parser.parseQuery(query);
        
        expect(result.queryType).toBeDefined();
        expect(result.originalQuery).toBe(query);
        
        console.log(`DDL Query ${index + 1} parsed:`, {
          type: result.queryType,
          tables: result.tableReferences.map(t => t.table)
        });
      });
    });
  });

  describe('Data Lake Operations', () => {
    it('should perform end-to-end data lake operations', async () => {
      // Step 1: Add multiple datasets
      await runner.addTable('analytics', 'web', 'page_views', 'data/analytics/web/page_views.csv', 'CSV');
      await runner.addTable('analytics', 'web', 'user_sessions', 'data/analytics/web/user_sessions.csv', 'CSV');
      await runner.addTable('analytics', 'mobile', 'app_events', 'data/analytics/mobile/app_events.json', 'JSON');

      // Step 2: Discover tables
      const discoveredTables = await runner.discoverAndCatalogTables();
      expect(Array.isArray(discoveredTables)).toBe(true);

      // Step 3: List tables by database
      const webTables = await runner.listTables('analytics', 'web');
      const mobileTables = await runner.listTables('analytics', 'mobile');
      
      expect(webTables.length).toBeGreaterThanOrEqual(2);
      expect(mobileTables.length).toBeGreaterThanOrEqual(1);

      // Step 4: Get data lake statistics
      const stats = await runner.getDataLakeStats();
      expect(stats.totalTables).toBeGreaterThan(0);
      expect(stats.totalDatabases).toBeGreaterThan(0);
      expect(stats.totalSchemas).toBeGreaterThan(0);

      // Step 5: Export catalog
      const catalogJson = await runner.exportCatalog();
      const catalog = JSON.parse(catalogJson);
      expect(catalog.databases).toBeDefined();
      expect(catalog.version).toBeDefined();

      console.log('Data lake statistics:', stats);
      console.log('Catalog version:', catalog.version);
    });

    it('should handle table metadata operations', async () => {
      // Add a table with full metadata
      await runner.addTable(
        'finance',
        'stocks',
        'daily_prices',
        'data/finance/stocks/daily_prices.csv',
        'CSV'
      );

      // Get table metadata
      const metadata = await runner.getTableMetadata({
        database: 'finance',
        schema: 'stocks',
        table: 'daily_prices'
      });

      expect(metadata).toBeDefined();
      expect(metadata?.database).toBe('finance');
      expect(metadata?.schema).toBe('stocks');
      expect(metadata?.table).toBe('daily_prices');
      expect(metadata?.format).toBe('CSV');
      expect(metadata?.s3Path).toBe('data/finance/stocks/daily_prices.csv');

      // Test getting non-existent table
      const nonExistent = await runner.getTableMetadata({
        database: 'non',
        schema: 'existent',
        table: 'table'
      });

      expect(nonExistent).toBeNull();
    });

    it('should validate configuration', async () => {
      // Test valid configuration
      expect(runner.validateConfig()).toBe(true);

      // Test invalid configurations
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
  });

  describe('Performance and Scalability', () => {
    it('should handle multiple concurrent operations', async () => {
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

      // List tables concurrently
      const listPromises = [
        runner.listTables('concurrent', 'test'),
        runner.getDataLakeStats(),
        runner.exportCatalog()
      ];

      const results = await Promise.all(listPromises);
      
      expect(results[0]).toHaveLength(5); // 5 tables
      expect((results[1] as any).totalTables).toBeGreaterThanOrEqual(5);
      expect(results[2]).toBeDefined(); // Catalog JSON
    });

    it('should handle large catalog operations', async () => {
      // Simulate a large catalog with many tables
      const startTime = Date.now();
      
      for (let db = 0; db < 3; db++) {
        for (let schema = 0; schema < 2; schema++) {
          for (let table = 0; table < 5; table++) {
            await runner.addTable(
              `db_${db}`,
              `schema_${schema}`,
              `table_${table}`,
              `data/db_${db}/schema_${schema}/table_${table}.csv`,
              'CSV'
            );
          }
        }
      }

      const addTime = Date.now() - startTime;
      console.log(`Added 30 tables in ${addTime}ms`);

      // Test catalog operations
      const stats = await runner.getDataLakeStats();
      expect(stats.totalTables).toBeGreaterThanOrEqual(30);
      expect(stats.totalDatabases).toBeGreaterThanOrEqual(3);
      expect(stats.totalSchemas).toBeGreaterThanOrEqual(6);

      // Test export performance
      const exportStart = Date.now();
      const catalog = await runner.exportCatalog();
      const exportTime = Date.now() - exportStart;
      
      expect(catalog).toBeDefined();
      console.log(`Exported catalog in ${exportTime}ms`);
    }, 30000);
  });
});
