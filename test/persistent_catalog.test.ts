// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner } from '../src/datalake_runner';
import { DataLakeConfig } from '../src/datalake_types';

describe('Persistent Catalog Tests', () => {
  let config: DataLakeConfig;

  beforeEach(() => {
    config = {
      bucketName: 'colake-integration-test',
      bucketRegion: 'us-east-1',
      catalogPath: 'catalog/metadata.json',
      dataPath: 'data',
      binaryPath: 'clickhouse',
      logLevel: 'INFO'
    };
  });

  describe('Catalog Persistence', () => {
    it('should maintain catalog state across multiple runner instances', async () => {
      console.log('🔄 Testing catalog persistence across multiple instances...');

      // Create first runner instance
      const runner1 = new DataLakeRunner(config);
      await runner1.initialize();

      // Add some tables
      await runner1.addTable('persistence', 'test', 'table1', 'data/persistence/test/table1.csv', 'CSV');
      await runner1.addTable('persistence', 'test', 'table2', 'data/persistence/test/table2.csv', 'CSV');
      await runner1.addTable('persistence', 'demo', 'table3', 'data/persistence/demo/table3.csv', 'CSV');

      console.log('✅ Added 3 tables with first runner instance');

      // Get stats from first instance
      const stats1 = await runner1.getDataLakeStats();
      console.log(`📊 First instance stats: ${stats1.totalTables} tables, ${stats1.totalDatabases} databases`);

      // Create second runner instance (should load the same catalog)
      const runner2 = new DataLakeRunner(config);
      await runner2.initialize();

      // Get stats from second instance
      const stats2 = await runner2.getDataLakeStats();
      console.log(`📊 Second instance stats: ${stats2.totalTables} tables, ${stats2.totalDatabases} databases`);

      // Verify persistence
      expect(stats2.totalTables).toBeGreaterThanOrEqual(stats1.totalTables);
      expect(stats2.totalDatabases).toBeGreaterThanOrEqual(stats1.totalDatabases);

      // Add more tables with second instance
      await runner2.addTable('persistence', 'test', 'table4', 'data/persistence/test/table4.csv', 'CSV');
      await runner2.addTable('persistence', 'demo', 'table5', 'data/persistence/demo/table5.csv', 'CSV');

      console.log('✅ Added 2 more tables with second runner instance');

      // Create third runner instance (should see all tables)
      const runner3 = new DataLakeRunner(config);
      await runner3.initialize();

      const stats3 = await runner3.getDataLakeStats();
      console.log(`📊 Third instance stats: ${stats3.totalTables} tables, ${stats3.totalDatabases} databases`);

      // Verify all tables are persistent
      expect(stats3.totalTables).toBeGreaterThanOrEqual(5);
      expect(stats3.totalDatabases).toBeGreaterThanOrEqual(1);

      // List tables to verify they exist
      const tables = await runner3.listTables('persistence');
      expect(tables.length).toBeGreaterThanOrEqual(5);

      console.log('✅ Catalog persistence verified across multiple instances');
    }, 30000);

    it('should maintain catalog state after restart simulation', async () => {
      console.log('🔄 Testing catalog persistence after restart simulation...');

      // Simulate first session
      const session1 = new DataLakeRunner(config);
      await session1.initialize();

      // Add tables in first session
      await session1.addTable('restart', 'session1', 'data1', 'data/restart/session1/data1.csv', 'CSV');
      await session1.addTable('restart', 'session1', 'data2', 'data/restart/session1/data2.csv', 'CSV');

      const session1Stats = await session1.getDataLakeStats();
      console.log(`📊 Session 1 stats: ${session1Stats.totalTables} tables`);

      // Simulate restart - create new runner instance
      const session2 = new DataLakeRunner(config);
      await session2.initialize();

      // Verify tables from session 1 are still there
      const session2Stats = await session2.getDataLakeStats();
      console.log(`📊 Session 2 stats: ${session2Stats.totalTables} tables`);

      expect(session2Stats.totalTables).toBeGreaterThanOrEqual(session1Stats.totalTables);

      // Add more tables in session 2
      await session2.addTable('restart', 'session2', 'data3', 'data/restart/session2/data3.csv', 'CSV');
      await session2.addTable('restart', 'session2', 'data4', 'data/restart/session2/data4.csv', 'CSV');

      // Simulate another restart
      const session3 = new DataLakeRunner(config);
      await session3.initialize();

      const session3Stats = await session3.getDataLakeStats();
      console.log(`📊 Session 3 stats: ${session3Stats.totalTables} tables`);

      // Verify all tables from both sessions are persistent
      expect(session3Stats.totalTables).toBeGreaterThanOrEqual(4);

      console.log('✅ Catalog persistence verified after restart simulation');
    }, 30000);

    it('should handle concurrent catalog updates', async () => {
      console.log('🔄 Testing concurrent catalog updates...');

      // Create multiple runners
      const runners = Array.from({ length: 3 }, () => new DataLakeRunner(config));
      
      // Initialize all runners
      await Promise.all(runners.map(runner => runner.initialize()));

      // Add tables concurrently
      const addPromises = runners.map((runner, index) => 
        runner.addTable(
          'concurrent',
          'test',
          `concurrent_table_${index + 1}`,
          `data/concurrent/test/concurrent_table_${index + 1}.csv`,
          'CSV'
        )
      );

      await Promise.all(addPromises);
      console.log('✅ Added tables concurrently');

      // Verify all tables are in the catalog
      const finalRunner = new DataLakeRunner(config);
      await finalRunner.initialize();

      const finalStats = await finalRunner.getDataLakeStats();
      console.log(`📊 Final stats: ${finalStats.totalTables} tables`);

      expect(finalStats.totalTables).toBeGreaterThanOrEqual(3);

      // List concurrent tables
      const concurrentTables = await finalRunner.listTables('concurrent');
      expect(concurrentTables.length).toBeGreaterThanOrEqual(3);

      console.log('✅ Concurrent catalog updates handled successfully');
    }, 30000);

    it('should export and import catalog maintaining persistence', async () => {
      console.log('🔄 Testing catalog export/import persistence...');

      const runner1 = new DataLakeRunner(config);
      await runner1.initialize();

      // Add some tables
      await runner1.addTable('export', 'test', 'export_table1', 'data/export/test/export_table1.csv', 'CSV');
      await runner1.addTable('export', 'test', 'export_table2', 'data/export/test/export_table2.csv', 'CSV');

      // Export catalog
      const catalogJson = await runner1.exportCatalog();
      const catalog = JSON.parse(catalogJson);
      
      console.log(`📤 Exported catalog: ${catalog.totalTables} tables, version ${catalog.version}`);

      // Create new runner and import catalog
      const runner2 = new DataLakeRunner(config);
      await runner2.initialize();
      
      await runner2.importCatalog(catalogJson);
      console.log('📥 Imported catalog');

      // Verify imported catalog
      const stats = await runner2.getDataLakeStats();
      expect(stats.totalTables).toBeGreaterThanOrEqual(2);

      // Verify tables exist
      const tables = await runner2.listTables('export');
      expect(tables.length).toBeGreaterThanOrEqual(2);

      console.log('✅ Catalog export/import persistence verified');
    }, 30000);
  });

  describe('Catalog Versioning', () => {
    it('should increment version with each update', async () => {
      console.log('🔄 Testing catalog versioning...');

      const runner = new DataLakeRunner(config);
      await runner.initialize();

      // Get initial version
      const initialStats = await runner.getDataLakeStats();
      const initialVersion = initialStats.catalogVersion;
      console.log(`📊 Initial catalog version: ${initialVersion}`);

      // Add a table (should increment version)
      await runner.addTable('versioning', 'test', 'version_table', 'data/versioning/test/version_table.csv', 'CSV');

      const updatedStats = await runner.getDataLakeStats();
      const updatedVersion = updatedStats.catalogVersion;
      console.log(`📊 Updated catalog version: ${updatedVersion}`);

      // Version should be incremented
      expect(updatedVersion).not.toBe(initialVersion);

      // Add another table
      await runner.addTable('versioning', 'test', 'version_table2', 'data/versioning/test/version_table2.csv', 'CSV');

      const finalStats = await runner.getDataLakeStats();
      const finalVersion = finalStats.catalogVersion;
      console.log(`📊 Final catalog version: ${finalVersion}`);

      expect(finalVersion).not.toBe(updatedVersion);

      console.log('✅ Catalog versioning working correctly');
    }, 20000);
  });
});
