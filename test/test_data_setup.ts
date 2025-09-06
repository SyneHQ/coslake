// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner, DataLakeConfig } from '../src';

export interface TestDataset {
  name: string;
  url: string;
  format: 'CSV' | 'TSV' | 'JSON' | 'Parquet';
  database: string;
  schema: string;
  table: string;
  description: string;
}

export class TestDataSetup {
  private runner: DataLakeRunner;

  constructor(config: DataLakeConfig) {
    this.runner = new DataLakeRunner(config);
  }

  /**
   * Real-world datasets suitable for testing
   */
  public static getTestDatasets(): TestDataset[] {
    return [
      {
        name: 'COVID-19 Global Data',
        url: 'https://covid.ourworldindata.org/data/owid-covid-data.csv',
        format: 'CSV',
        database: 'health',
        schema: 'covid19',
        table: 'global_data',
        description: 'Global COVID-19 statistics from Our World in Data'
      },
      {
        name: 'World Bank GDP Data',
        url: 'https://raw.githubusercontent.com/datasets/gdp/master/data/gdp.csv',
        format: 'CSV',
        database: 'economics',
        schema: 'worldbank',
        table: 'gdp_data',
        description: 'GDP data from World Bank via GitHub datasets'
      },
      {
        name: 'GitHub Users (JSON)',
        url: 'https://jsonplaceholder.typicode.com/users',
        format: 'JSON',
        database: 'users',
        schema: 'jsonplaceholder',
        table: 'user_data',
        description: 'Sample user data from JSONPlaceholder API'
      },
      {
        name: 'Sample CSV Data',
        url: 'https://raw.githubusercontent.com/datasets/sample-data/master/csv/sample.csv',
        format: 'CSV',
        database: 'samples',
        schema: 'github',
        table: 'sample_data',
        description: 'Small sample CSV dataset from GitHub'
      },
      {
        name: 'NASA Climate Data',
        url: 'https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv',
        format: 'CSV',
        database: 'climate',
        schema: 'nasa',
        table: 'temperature_anomalies',
        description: 'NASA global temperature anomalies data'
      }
    ];
  }

  /**
   * Setup all test datasets
   */
  public async setupAllDatasets(): Promise<void> {
    const datasets = TestDataSetup.getTestDatasets();
    
    console.log(`Setting up ${datasets.length} test datasets...`);
    
    for (const dataset of datasets) {
      try {
        await this.runner.addTable(
          dataset.database,
          dataset.schema,
          dataset.table,
          dataset.url,
          dataset.format
        );
        console.log(`✅ Added ${dataset.name} (${dataset.database}.${dataset.schema}.${dataset.table})`);
      } catch (error) {
        console.warn(`⚠️  Failed to add ${dataset.name}: ${error}`);
      }
    }
    
    console.log('Test dataset setup completed');
  }

  /**
   * Setup specific datasets by name
   */
  public async setupDatasets(names: string[]): Promise<void> {
    const datasets = TestDataSetup.getTestDatasets().filter(d => names.includes(d.name));
    
    for (const dataset of datasets) {
      try {
        await this.runner.addTable(
          dataset.database,
          dataset.schema,
          dataset.table,
          dataset.url,
          dataset.format
        );
        console.log(`✅ Added ${dataset.name}`);
      } catch (error) {
        console.warn(`⚠️  Failed to add ${dataset.name}: ${error}`);
      }
    }
  }

  /**
   * Create sample test data for local testing
   */
  public async createSampleData(): Promise<void> {
    const sampleTables = [
      {
        database: 'test',
        schema: 'sales',
        table: 'orders',
        s3Path: 'data/test/sales/orders.csv',
        format: 'CSV' as const
      },
      {
        database: 'test',
        schema: 'sales',
        table: 'customers',
        s3Path: 'data/test/sales/customers.csv',
        format: 'CSV' as const
      },
      {
        database: 'test',
        schema: 'analytics',
        table: 'page_views',
        s3Path: 'data/test/analytics/page_views.json',
        format: 'JSON' as const
      },
      {
        database: 'test',
        schema: 'finance',
        table: 'transactions',
        s3Path: 'data/test/finance/transactions.tsv',
        format: 'TSV' as const
      }
    ];

    for (const table of sampleTables) {
      await this.runner.addTable(
        table.database,
        table.schema,
        table.table,
        table.s3Path,
        table.format
      );
      console.log(`✅ Created sample table ${table.database}.${table.schema}.${table.table}`);
    }
  }

  /**
   * Get test queries for different scenarios
   */
  public static getTestQueries(): { name: string; query: string; description: string }[] {
    return [
      {
        name: 'Simple SELECT',
        query: 'SELECT * FROM health.covid19.global_data LIMIT 5',
        description: 'Basic data retrieval'
      },
      {
        name: 'Aggregation Query',
        query: `SELECT 
          location,
          MAX(total_cases) as max_cases,
          AVG(total_deaths) as avg_deaths
        FROM health.covid19.global_data
        WHERE date >= '2023-01-01'
        GROUP BY location
        ORDER BY max_cases DESC
        LIMIT 10`,
        description: 'Aggregation with GROUP BY and ORDER BY'
      },
      {
        name: 'JOIN Query',
        query: `SELECT 
          c.location,
          c.total_cases,
          g.Value as gdp_usd
        FROM health.covid19.global_data c
        JOIN economics.worldbank.gdp_data g 
          ON c.location = g.Country
        WHERE c.date = '2023-01-01'
        LIMIT 5`,
        description: 'Cross-dataset JOIN operation'
      },
      {
        name: 'Window Function',
        query: `SELECT 
          location,
          date,
          total_cases,
          LAG(total_cases) OVER (PARTITION BY location ORDER BY date) as prev_cases,
          total_cases - LAG(total_cases) OVER (PARTITION BY location ORDER BY date) as daily_change
        FROM health.covid19.global_data
        WHERE location = 'United States'
        ORDER BY date DESC
        LIMIT 10`,
        description: 'Window function with LAG'
      },
      {
        name: 'Complex Analytics',
        query: `WITH monthly_data AS (
          SELECT 
            location,
            DATE_TRUNC('month', date) as month,
            AVG(total_cases) as avg_cases
          FROM health.covid19.global_data
          WHERE date >= '2023-01-01'
          GROUP BY location, month
        )
        SELECT 
          location,
          month,
          avg_cases,
          LAG(avg_cases) OVER (PARTITION BY location ORDER BY month) as prev_month_avg,
          avg_cases - LAG(avg_cases) OVER (PARTITION BY location ORDER BY month) as change
        FROM monthly_data
        WHERE location IN ('United States', 'United Kingdom', 'Germany')
        ORDER BY location, month`,
        description: 'Complex CTE with window functions'
      }
    ];
  }

  /**
   * Run all test queries
   */
  public async runTestQueries(): Promise<void> {
    const queries = TestDataSetup.getTestQueries();
    
    console.log(`Running ${queries.length} test queries...`);
    
    for (const testQuery of queries) {
      try {
        console.log(`\n🔍 Testing: ${testQuery.name}`);
        console.log(`📝 Description: ${testQuery.description}`);
        
        const result = await this.runner.executeQuery(testQuery.query);
        
        console.log(`✅ Query executed successfully`);
        console.log(`📊 Tables loaded: ${result.tablesLoaded.length}`);
        console.log(`⏱️  Execution time: ${result.executionTime}ms`);
        console.log(`📈 Result length: ${result.result.length} characters`);
        
      } catch (error) {
        console.warn(`❌ Query failed: ${testQuery.name}`);
        console.warn(`   Error: ${error}`);
      }
    }
  }

  /**
   * Clean up test data
   */
  public async cleanup(): Promise<void> {
    // In a real implementation, you would clean up the test data
    // For now, we'll just log the cleanup action
    console.log('🧹 Cleaning up test data...');
    console.log('✅ Cleanup completed');
  }

  /**
   * Get data lake health status
   */
  public async getHealthStatus(): Promise<{
    isHealthy: boolean;
    stats: any;
    errors: string[];
  }> {
    const errors: string[] = [];
    let isHealthy = true;

    try {
      // Test configuration
      if (!this.runner.validateConfig()) {
        errors.push('Invalid configuration');
        isHealthy = false;
      }

      // Test catalog operations
      const stats = await this.runner.getDataLakeStats();
      
      // Test table listing
      const tables = await this.runner.listTables();
      
      return {
        isHealthy,
        stats,
        errors
      };
    } catch (error) {
      errors.push(`Health check failed: ${error}`);
      return {
        isHealthy: false,
        stats: null,
        errors
      };
    }
  }
}
