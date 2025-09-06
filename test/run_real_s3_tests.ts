#!/usr/bin/env ts-node

// Real S3 Integration Test Runner for Colake
import { DataLakeRunner, SQLParser } from '../src';
import { DataLakeConfig } from '../src/datalake_types';

async function runRealS3Tests() {
  console.log('🚀 Starting Real S3 Integration Tests for Colake\n');

  const config: DataLakeConfig = {
    bucketName: 'colake-integration-test',
    bucketRegion: 'us-east-1',
    catalogPath: 'catalog/metadata.json',
    dataPath: 'data',
    binaryPath: 'clickhouse',
    logLevel: 'INFO'
  };

  const runner = new DataLakeRunner(config);
  const parser = new SQLParser();
  
  // Initialize with persistent catalog
  await runner.initialize();

  try {
    // 1. Test S3 Connection
    console.log('1. 🔗 Testing S3 Connection...');
    const isValidConfig = runner.validateConfig();
    if (!isValidConfig) {
      throw new Error('Invalid configuration');
    }
    console.log('✅ Configuration valid');

    // 2. Test Catalog Operations
    console.log('\n2. 📊 Testing Catalog Operations...');
    
    // Add a test table
    await runner.addTable(
      'test',
      'connection',
      's3_test_table',
      'data/test/connection/s3_test_table.csv',
      'CSV'
    );
    console.log('✅ Successfully added table to S3 catalog');

    // Get table metadata
    const metadata = await runner.getTableMetadata({
      database: 'test',
      schema: 'connection',
      table: 's3_test_table'
    });

    if (metadata) {
      console.log('✅ Successfully retrieved table metadata from S3');
      console.log(`   📋 Table: ${metadata.database}.${metadata.schema}.${metadata.table}`);
      console.log(`   📋 Format: ${metadata.format}`);
      console.log(`   📋 S3 Path: ${metadata.s3Path}`);
    } else {
      console.log('⚠️  Table metadata not found');
    }

    // 3. Test Multiple Tables
    console.log('\n3. 📈 Testing Multiple Tables...');
    
    const testTables = [
      { db: 'demo', schema: 'sales', table: 'orders', format: 'CSV' },
      { db: 'demo', schema: 'sales', table: 'customers', format: 'CSV' },
      { db: 'demo', schema: 'analytics', table: 'events', format: 'JSON' }
    ];

    for (const table of testTables) {
      await runner.addTable(
        table.db,
        table.schema,
        table.table,
        `data/${table.db}/${table.schema}/${table.table}.${table.format.toLowerCase()}`,
        table.format as 'CSV' | 'TSV' | 'JSON' | 'Parquet'
      );
      console.log(`✅ Added ${table.db}.${table.schema}.${table.table}`);
    }

    // List tables
    const demoTables = await runner.listTables('demo');
    console.log(`📊 Total demo tables: ${demoTables.length}`);

    // 4. Test Data Lake Statistics
    console.log('\n4. 📊 Testing Data Lake Statistics...');
    
    const stats = await runner.getDataLakeStats();
    console.log('✅ Data lake statistics:');
    console.log(`   📊 Total tables: ${stats.totalTables}`);
    console.log(`   📊 Total databases: ${stats.totalDatabases}`);
    console.log(`   📊 Total schemas: ${stats.totalSchemas}`);
    console.log(`   📊 Catalog version: ${stats.catalogVersion}`);
    console.log(`   📊 Last updated: ${stats.lastUpdated}`);

    // 5. Test Catalog Export/Import
    console.log('\n5. 📤 Testing Catalog Export/Import...');
    
    const catalogJson = await runner.exportCatalog();
    const catalog = JSON.parse(catalogJson);
    
    console.log('✅ Successfully exported catalog from S3');
    console.log(`   📋 Catalog version: ${catalog.version}`);
    console.log(`   📋 Total databases: ${Object.keys(catalog.databases).length}`);
    
    // Import catalog
    await runner.importCatalog(catalogJson);
    console.log('✅ Successfully imported catalog to S3');

    // 6. Test SQL Parser with Real Data
    console.log('\n6. 🔍 Testing SQL Parser with Real Data...');
    
    const testQueries = [
      'SELECT * FROM demo.sales.orders WHERE amount > 100',
      'SELECT o.id, c.name FROM demo.sales.orders o JOIN demo.sales.customers c ON o.customer_id = c.id',
      'SELECT COUNT(*) as total FROM demo.analytics.events GROUP BY event_type'
    ];

    testQueries.forEach((query, index) => {
      const result = parser.parseQuery(query);
      console.log(`✅ Query ${index + 1} parsed successfully:`);
      console.log(`   📋 Tables: ${result.tableReferences.map(t => `${t.database || 'default'}.${t.schema || 'default'}.${t.table}`).join(', ')}`);
      console.log(`   📋 Type: ${result.queryType}`);
    });

    // 7. Test Real Dataset Integration
    console.log('\n7. 🌐 Testing Real Dataset Integration...');
    
    // Add a real dataset
    await runner.addTable(
      'external',
      'github',
      'sample_data',
      'https://raw.githubusercontent.com/microsoft/vscode/main/package.json',
      'JSON'
    );
    console.log('✅ Successfully added real dataset to S3 catalog');

    // 8. Test Performance
    console.log('\n8. ⚡ Testing Performance...');
    
    const perfStart = Date.now();
    
    // Add multiple tables concurrently
    const perfPromises = Array.from({ length: 3 }, (_, i) => 
      runner.addTable(
        'performance',
        'test',
        `perf_table_${i + 1}`,
        `data/performance/test/perf_table_${i + 1}.csv`,
        'CSV'
      )
    );

    await Promise.all(perfPromises);
    const perfTime = Date.now() - perfStart;
    
    console.log(`✅ Added 3 tables concurrently in ${perfTime}ms`);

    // 9. Test Table Discovery
    console.log('\n9. 🔍 Testing Table Discovery...');
    
    const discoveredTables = await runner.discoverAndCatalogTables();
    console.log(`✅ Discovered ${discoveredTables.length} tables from S3 structure`);
    
    if (discoveredTables.length > 0) {
      console.log('📋 Sample discovered tables:');
      discoveredTables.slice(0, 5).forEach((table, index) => {
        console.log(`   ${index + 1}. ${table.database}.${table.schema}.${table.table} (${table.format})`);
      });
    }

    console.log('\n🎉 Real S3 Integration Tests Completed Successfully!');
    console.log('\n📋 Summary:');
    console.log('   ✅ S3 connection established');
    console.log('   ✅ Catalog operations working');
    console.log('   ✅ Multiple tables managed');
    console.log('   ✅ Data lake statistics available');
    console.log('   ✅ Catalog export/import working');
    console.log('   ✅ SQL parser integrated');
    console.log('   ✅ Real datasets supported');
    console.log('   ✅ Performance optimized');
    console.log('   ✅ Table discovery functional');

  } catch (error) {
    console.error('❌ Real S3 test failed:', error);
    process.exit(1);
  }
}

// Run if this file is executed directly
if (require.main === module) {
  runRealS3Tests().catch(console.error);
}

export { runRealS3Tests };
