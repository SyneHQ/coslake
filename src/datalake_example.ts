// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner } from './datalake_runner';
import { DataLakeConfig } from './datalake_types';

/**
 * Example usage of the Data Lake Runner
 */
async function dataLakeExample() {
  // Configuration
  const config: DataLakeConfig = {
    bucketName: 'my-datalake-bucket',
    bucketRegion: 'us-east-1',
    catalogPath: 'catalog/metadata.json',
    dataPath: 'data',
    binaryPath: './clickhouse',
    logLevel: 'INFO'
  };

  const runner = new DataLakeRunner(config);

  try {
    // 1. Discover and catalog existing tables from S3
    console.log('Discovering tables from S3...');
    const discoveredTables = await runner.discoverAndCatalogTables();
    console.log(`Discovered ${discoveredTables.length} tables`);

    // 2. Add a new table manually
    console.log('Adding new table...');
    await runner.addTable(
      'sales',
      'ecommerce',
      'orders',
      'data/sales/ecommerce/orders.csv',
      'CSV'
    );

    // 3. Execute queries
    console.log('Executing queries...');
    
    // Simple query
    const result1 = await runner.executeQuery('SELECT COUNT(*) FROM sales.ecommerce.orders');
    console.log('Query 1 result:', result1.result);

    // Complex query with joins
    const result2 = await runner.executeQuery(`
      SELECT 
        o.order_id,
        o.customer_id,
        o.order_date,
        o.total_amount
      FROM sales.ecommerce.orders o
      WHERE o.order_date >= '2023-01-01'
      ORDER BY o.total_amount DESC
      LIMIT 10
    `);
    console.log('Query 2 result:', result2.result);

    // 4. List tables
    console.log('Listing all tables...');
    const allTables = await runner.listTables();
    console.log('All tables:', allTables.map((t: any) => `${t.database}.${t.schema}.${t.table}`));

    // 5. Get data lake statistics
    console.log('Getting data lake statistics...');
    const stats = await runner.getDataLakeStats();
    console.log('Data lake stats:', stats);

  } catch (error) {
    console.error('Data lake example failed:', error);
  }
}

/**
 * Example of S3 folder structure for the data lake
 */
function showS3Structure() {
  console.log(`
S3 Bucket Structure:
my-datalake-bucket/
├── catalog/
│   └── metadata.json                    # Catalog metadata
└── data/
    ├── sales/
    │   ├── ecommerce/
    │   │   ├── orders.csv
    │   │   ├── customers.csv
    │   │   └── products.csv
    │   └── retail/
    │       ├── transactions.csv
    │       └── inventory.csv
    ├── marketing/
    │   └── campaigns/
    │       ├── campaigns.csv
    │       └── metrics.csv
    └── finance/
        └── accounting/
            ├── transactions.csv
            └── budgets.csv
  `);
}

/**
 * Example SQL queries that work with the data lake
 */
function showExampleQueries() {
  console.log(`
Example SQL Queries:

1. Simple SELECT:
   SELECT * FROM sales.ecommerce.orders LIMIT 10

2. Aggregation:
   SELECT 
     customer_id,
     COUNT(*) as order_count,
     SUM(total_amount) as total_spent
   FROM sales.ecommerce.orders
   GROUP BY customer_id
   ORDER BY total_spent DESC

3. Join tables:
   SELECT 
     o.order_id,
     c.customer_name,
     o.total_amount
   FROM sales.ecommerce.orders o
   JOIN sales.ecommerce.customers c ON o.customer_id = c.customer_id

4. Filter by date:
   SELECT *
   FROM sales.ecommerce.orders
   WHERE order_date >= '2023-01-01'
     AND order_date < '2023-02-01'

5. Complex analytics:
   SELECT 
     DATE_TRUNC('month', order_date) as month,
     COUNT(*) as orders,
     SUM(total_amount) as revenue,
     AVG(total_amount) as avg_order_value
   FROM sales.ecommerce.orders
   WHERE order_date >= '2023-01-01'
   GROUP BY month
   ORDER BY month
  `);
}

// Run example if this file is executed directly
if (require.main === module) {
  showS3Structure();
  showExampleQueries();
  dataLakeExample().catch(console.error);
}

export { dataLakeExample, showS3Structure, showExampleQueries };
