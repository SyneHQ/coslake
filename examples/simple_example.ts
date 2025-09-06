#!/usr/bin/env ts-node

// Simple example demonstrating Colake functionality
import { DataLakeRunner, SQLParser, DataLakeConfig } from '../src';

async function simpleExample() {
  console.log('🚀 Colake - ClickHouse Data Lake Example\n');

  // 1. Test SQL Parser
  console.log('1. Testing SQL Parser:');
  const parser = new SQLParser();
  
  const queries = [
    'SELECT * FROM sales.orders',
    'SELECT * FROM sales.ecommerce.orders',
    'SELECT * FROM sales.orders o JOIN sales.customers c ON o.customer_id = c.id'
  ];

  queries.forEach((sql, index) => {
    const result = parser.parseQuery(sql);
    console.log(`   Query ${index + 1}: ${sql}`);
    console.log(`   Tables: ${result.tableReferences.map(t => `${t.database || 'default'}.${t.schema || 'default'}.${t.table}`).join(', ')}`);
    console.log(`   Type: ${result.queryType}\n`);
  });

  // 2. Test Data Lake Configuration
  console.log('2. Testing Data Lake Configuration:');
  const config: DataLakeConfig = {
    bucketName: 'my-datalake-bucket',
    bucketRegion: 'us-east-1',
    catalogPath: 'catalog/metadata.json',
    dataPath: 'data',
    binaryPath: './clickhouse',
    logLevel: 'INFO'
  };

  const runner = new DataLakeRunner(config);
  console.log(`   Configuration valid: ${runner.validateConfig()}`);
  console.log(`   Bucket: ${config.bucketName}`);
  console.log(`   Region: ${config.bucketRegion}`);
  console.log(`   Catalog Path: ${config.catalogPath}`);
  console.log(`   Data Path: ${config.dataPath}\n`);

  // 3. Test Table Reference Normalization
  console.log('3. Testing Table Reference Normalization:');
  const testRefs = [
    { database: 'SALES', schema: 'ECOMMERCE', table: 'ORDERS' },
    { database: 'marketing', schema: 'campaigns', table: 'metrics' },
    { table: 'users' }
  ];

  testRefs.forEach((ref, index) => {
    const normalized = parser.normalizeTableReference(ref);
    console.log(`   Ref ${index + 1}: ${JSON.stringify(ref)} -> ${JSON.stringify(normalized)}`);
  });

  console.log('\n✅ Colake example completed successfully!');
  console.log('\n📚 Next steps:');
  console.log('   - Set up your S3 bucket with the data structure');
  console.log('   - Deploy the Lambda function');
  console.log('   - Start querying your data lake!');
}

// Run the example
if (require.main === module) {
  simpleExample().catch(console.error);
}

export { simpleExample };
