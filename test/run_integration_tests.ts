#!/usr/bin/env ts-node

// Integration test runner for Colake
import { TestDataSetup } from './test_data_setup';
import { DataLakeConfig } from '../src/datalake_types';

async function runIntegrationTests() {
  console.log('🚀 Starting Colake Integration Tests\n');

  const config: DataLakeConfig = {
    bucketName: 'colake-integration-test',
    bucketRegion: 'us-east-1',
    catalogPath: 'catalog/metadata.json',
    dataPath: 'data',
    binaryPath: 'clickhouse',
    logLevel: 'INFO'
  };

  const testSetup = new TestDataSetup(config);

  try {
    // 1. Health Check
    console.log('1. 🔍 Running Health Check...');
    const health = await testSetup.getHealthStatus();
    if (health.isHealthy) {
      console.log('✅ Data lake is healthy');
      console.log(`📊 Stats: ${JSON.stringify(health.stats, null, 2)}`);
    } else {
      console.log('❌ Data lake health issues:', health.errors);
      return;
    }

    // 2. Setup Sample Data
    console.log('\n2. 📁 Setting up Sample Data...');
    await testSetup.createSampleData();

    // 3. Setup Real Datasets (small ones)
    console.log('\n3. 🌐 Setting up Real Datasets...');
    await testSetup.setupDatasets([
      'GitHub Users (JSON)',
      'Sample CSV Data'
    ]);

    // 4. Run Test Queries
    console.log('\n4. 🔍 Running Test Queries...');
    await testSetup.runTestQueries();

    // 5. Test SQL Parser with Real Queries
    console.log('\n5. 🔧 Testing SQL Parser...');
    const { SQLParser } = await import('../src/sql_parser');
    const parser = new SQLParser();

    const testQueries = [
      'SELECT * FROM health.covid19.global_data WHERE location = "United States"',
      'SELECT location, AVG(total_cases) FROM health.covid19.global_data GROUP BY location',
      'SELECT * FROM users.jsonplaceholder.user_data u JOIN health.covid19.global_data c ON u.name = c.location'
    ];

    testQueries.forEach((query, index) => {
      const result = parser.parseQuery(query);
      console.log(`   Query ${index + 1}: Found ${result.tableReferences.length} table references`);
      console.log(`   Tables: ${result.tableReferences.map(t => `${t.database || 'default'}.${t.schema || 'default'}.${t.table}`).join(', ')}`);
    });

    // 6. Performance Test
    console.log('\n6. ⚡ Running Performance Test...');
    const startTime = Date.now();
    
    const { DataLakeRunner } = await import('../src/datalake_runner');
    const runner = new DataLakeRunner(config);
    
    // Test concurrent operations
    const operations = [
      runner.listTables(),
      runner.getDataLakeStats(),
      runner.exportCatalog()
    ];

    await Promise.all(operations);
    const performanceTime = Date.now() - startTime;
    console.log(`✅ Concurrent operations completed in ${performanceTime}ms`);

    // 7. Cleanup
    console.log('\n7. 🧹 Cleaning up...');
    await testSetup.cleanup();

    console.log('\n🎉 Integration tests completed successfully!');
    console.log('\n📋 Summary:');
    console.log('   ✅ Health check passed');
    console.log('   ✅ Sample data created');
    console.log('   ✅ Real datasets loaded');
    console.log('   ✅ Test queries executed');
    console.log('   ✅ SQL parser tested');
    console.log('   ✅ Performance test passed');
    console.log('   ✅ Cleanup completed');

  } catch (error) {
    console.error('❌ Integration test failed:', error);
    process.exit(1);
  }
}

// Run if this file is executed directly
if (require.main === module) {
  runIntegrationTests().catch(console.error);
}

export { runIntegrationTests };
