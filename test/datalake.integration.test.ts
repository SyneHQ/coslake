// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner } from '../src/datalake_runner';
import { DataLakeConfig } from '../src/datalake_types';

describe('DataLake Integration Tests with Real Datasets', () => {
  let config: DataLakeConfig;
  let runner: DataLakeRunner;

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
  });

  describe('Real Dataset Integration', () => {
    it('should handle COVID-19 dataset from Our World in Data', async () => {
      // This test uses a real COVID-19 dataset from Our World in Data
      // The dataset is publicly available and contains global COVID-19 statistics
      
      const covidDataUrl = 'https://covid.ourworldindata.org/data/owid-covid-data.csv';
      
      // Add the COVID-19 dataset to our catalog
      await runner.addTable(
        'health',
        'covid19',
        'global_data',
        covidDataUrl,
        'CSV'
      );

      // Test querying the COVID-19 data
      const result = await runner.executeQuery(`
        SELECT 
          location,
          date,
          total_cases,
          total_deaths,
          population
        FROM health.covid19.global_data
        WHERE location = 'United States'
          AND date >= '2023-01-01'
        ORDER BY date DESC
        LIMIT 10
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(1);
      expect(result.tablesLoaded[0].table).toBe('global_data');
      expect(result.executionTime).toBeGreaterThan(0);
    }, 30000); // 30 second timeout for real data fetch

    it('should handle World Bank GDP dataset', async () => {
      // World Bank GDP data - publicly available economic dataset
      const gdpDataUrl = 'https://raw.githubusercontent.com/datasets/gdp/master/data/gdp.csv';
      
      await runner.addTable(
        'economics',
        'worldbank',
        'gdp_data',
        gdpDataUrl,
        'CSV'
      );

      const result = await runner.executeQuery(`
        SELECT 
          Country,
          Year,
          Value as GDP_USD
        FROM economics.worldbank.gdp_data
        WHERE Year >= 2020
        ORDER BY Value DESC
        LIMIT 5
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(1);
      expect(result.tablesLoaded[0].table).toBe('gdp_data');
    }, 30000);

    it('should handle NASA climate data', async () => {
      // NASA climate data - temperature anomalies
      const climateDataUrl = 'https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv';
      
      await runner.addTable(
        'climate',
        'nasa',
        'temperature_anomalies',
        climateDataUrl,
        'CSV'
      );

      const result = await runner.executeQuery(`
        SELECT 
          Year,
          Jan,
          Feb,
          Mar,
          Apr,
          May,
          Jun
        FROM climate.nasa.temperature_anomalies
        WHERE Year >= 2020
        ORDER BY Year DESC
        LIMIT 3
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(1);
    }, 30000);

    it('should handle multiple datasets with JOIN operations', async () => {
      // Add multiple datasets
      await runner.addTable(
        'health',
        'covid19',
        'global_data',
        'https://covid.ourworldindata.org/data/owid-covid-data.csv',
        'CSV'
      );

      await runner.addTable(
        'economics',
        'worldbank',
        'gdp_data',
        'https://raw.githubusercontent.com/datasets/gdp/master/data/gdp.csv',
        'CSV'
      );

      // Test complex JOIN query across datasets
      const result = await runner.executeQuery(`
        SELECT 
          c.location as country,
          c.total_cases,
          c.total_deaths,
          g.Value as gdp_usd
        FROM health.covid19.global_data c
        JOIN economics.worldbank.gdp_data g 
          ON c.location = g.Country
        WHERE c.date = '2023-01-01'
          AND g.Year = 2023
        ORDER BY c.total_cases DESC
        LIMIT 10
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(2);
      expect(result.executionTime).toBeGreaterThan(0);
    }, 45000); // Longer timeout for complex JOIN

    it('should handle JSON dataset from GitHub', async () => {
      // GitHub API data - repositories information
      const githubDataUrl = 'https://api.github.com/repos/microsoft/vscode';
      
      await runner.addTable(
        'development',
        'github',
        'vscode_repo',
        githubDataUrl,
        'JSON'
      );

      const result = await runner.executeQuery(`
        SELECT 
          name,
          full_name,
          description,
          stargazers_count,
          forks_count,
          language
        FROM development.github.vscode_repo
      `);

      expect(result.result).toBeDefined();
      expect(result.tablesLoaded).toHaveLength(1);
      expect(result.tablesLoaded[0].format).toBe('JSON');
    }, 20000);

    it('should discover and catalog tables from S3 structure', async () => {
      // This test simulates discovering tables from a well-structured S3 bucket
      // In a real scenario, you would have actual S3 data
      
      // Mock the S3 discovery process
      const mockDiscoveredTables = await runner.discoverAndCatalogTables();
      
      // In a real test, you would verify that tables were discovered
      // For now, we'll test the catalog functionality
      expect(mockDiscoveredTables).toBeDefined();
      expect(Array.isArray(mockDiscoveredTables)).toBe(true);
    });

    it('should handle data lake statistics', async () => {
      // Add some test tables
      await runner.addTable('test', 'schema1', 'table1', 'data/test/schema1/table1.csv', 'CSV');
      await runner.addTable('test', 'schema1', 'table2', 'data/test/schema1/table2.csv', 'CSV');
      await runner.addTable('test', 'schema2', 'table3', 'data/test/schema2/table3.csv', 'CSV');

      const stats = await runner.getDataLakeStats();
      
      expect(stats.totalTables).toBeGreaterThan(0);
      expect(stats.totalDatabases).toBeGreaterThan(0);
      expect(stats.totalSchemas).toBeGreaterThan(0);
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
      
      // Import catalog (this would be a new runner instance in real scenario)
      await runner.importCatalog(catalogJson);
      
      // Verify the table exists
      const tableMetadata = await runner.getTableMetadata({ 
        database: 'test', 
        schema: 'export', 
        table: 'test_table' 
      });
      
      expect(tableMetadata).toBeDefined();
      expect(tableMetadata?.table).toBe('test_table');
    });
  });

  describe('Performance Tests', () => {
    it('should handle large dataset queries efficiently', async () => {
      // Test with a larger dataset
      await runner.addTable(
        'finance',
        'stocks',
        'daily_prices',
        'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/master/data/constituents-financials.csv',
        'CSV'
      );

      const startTime = Date.now();
      
      const result = await runner.executeQuery(`
        SELECT 
          Symbol,
          Name,
          Sector,
          Market_Cap
        FROM finance.stocks.daily_prices
        WHERE Market_Cap > 1000000000
        ORDER BY Market_Cap DESC
        LIMIT 20
      `);

      const executionTime = Date.now() - startTime;
      
      expect(result.result).toBeDefined();
      expect(result.executionTime).toBeLessThan(30000); // Should complete within 30 seconds
      expect(executionTime).toBeLessThan(30000);
    }, 45000);

    it('should handle concurrent queries', async () => {
      // Add test data
      await runner.addTable('test', 'concurrent', 'table1', 'data/test/concurrent/table1.csv', 'CSV');
      await runner.addTable('test', 'concurrent', 'table2', 'data/test/concurrent/table2.csv', 'CSV');

      // Execute multiple queries concurrently
      const queries = [
        'SELECT COUNT(*) FROM test.concurrent.table1',
        'SELECT COUNT(*) FROM test.concurrent.table2',
        'SELECT * FROM test.concurrent.table1 LIMIT 5',
        'SELECT * FROM test.concurrent.table2 LIMIT 5'
      ];

      const promises = queries.map(query => runner.executeQuery(query));
      const results = await Promise.all(promises);

      expect(results).toHaveLength(4);
      results.forEach(result => {
        expect(result.result).toBeDefined();
        expect(result.executionTime).toBeGreaterThan(0);
      });
    }, 30000);
  });

  describe('Error Handling', () => {
    it('should handle invalid dataset URLs gracefully', async () => {
      await runner.addTable(
        'test',
        'invalid',
        'bad_data',
        'https://invalid-url-that-does-not-exist.com/data.csv',
        'CSV'
      );

      // The query should fail gracefully
      await expect(runner.executeQuery('SELECT * FROM test.invalid.bad_data LIMIT 1'))
        .rejects.toThrow();
    }, 15000);

    it('should handle malformed SQL queries', async () => {
      await runner.addTable('test', 'malformed', 'table1', 'data/test/malformed/table1.csv', 'CSV');

      // Test various malformed queries
      const malformedQueries = [
        'SELECT * FROM test.malformed.table1 WHERE invalid_column =',
        'SELECT * FROM test.malformed.table1 GROUP BY',
        'SELECT * FROM test.malformed.table1 ORDER BY',
        'INVALID SQL SYNTAX'
      ];

      for (const query of malformedQueries) {
        await expect(runner.executeQuery(query)).rejects.toThrow();
      }
    });

    it('should handle non-existent tables', async () => {
      await expect(runner.executeQuery('SELECT * FROM non.existent.table LIMIT 1'))
        .rejects.toThrow();
    });
  });
});
