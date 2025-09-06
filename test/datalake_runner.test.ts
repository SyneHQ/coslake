// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { DataLakeRunner } from '../../src/datalake_runner';
import { SQLParser } from '../../src/sql_parser';
import { DataLakeConfig } from '../../src/datalake_types';

describe('DataLakeRunner', () => {
  let config: DataLakeConfig;
  let runner: DataLakeRunner;

  beforeEach(() => {
    config = {
      bucketName: 'colake',
      bucketRegion: 'us-east-1',
      catalogPath: 'catalog/metadata.json',
      dataPath: 'data',
      binaryPath: 'clickhouse',
      logLevel: 'INFO'
    };
    runner = new DataLakeRunner(config);
  });

  describe('SQLParser', () => {
    let parser: SQLParser;

    beforeEach(() => {
      parser = new SQLParser();
    });

    it('should parse simple SELECT query', () => {
      const sql = 'SELECT * FROM sales.orders';
      const result = parser.parseQuery(sql);
      
      expect(result.tableReferences).toHaveLength(1);
      expect(result.tableReferences[0].table).toBe('orders');
      expect(result.queryType).toBe('SELECT');
    });

    it('should parse query with database and schema', () => {
      const sql = 'SELECT * FROM sales.ecommerce.orders';
      const result = parser.parseQuery(sql);
      
      expect(result.tableReferences).toHaveLength(1);
      expect(result.tableReferences[0].database).toBe('sales');
      expect(result.tableReferences[0].schema).toBe('ecommerce');
      expect(result.tableReferences[0].table).toBe('orders');
    });

    it('should parse JOIN query', () => {
      const sql = 'SELECT * FROM sales.orders o JOIN sales.customers c ON o.customer_id = c.id';
      const result = parser.parseQuery(sql);
      
      expect(result.tableReferences).toHaveLength(2);
      expect(result.tableReferences[0].table).toBe('orders');
      expect(result.tableReferences[1].table).toBe('customers');
    });

    it('should handle fallback parsing', () => {
      const sql = 'INVALID SQL SYNTAX FROM table1 JOIN table2';
      const result = parser.parseQuery(sql);
      
      expect(result.tableReferences).toHaveLength(2);
      expect(result.tableReferences[0].table).toBe('table1');
      expect(result.tableReferences[1].table).toBe('table2');
    });

    it('should normalize table references', () => {
      const ref = { database: 'SALES', schema: 'ECOMMERCE', table: 'ORDERS' };
      const normalized = parser.normalizeTableReference(ref);
      
      expect(normalized.database).toBe('sales');
      expect(normalized.schema).toBe('ecommerce');
      expect(normalized.table).toBe('orders');
    });
  });

  describe('DataLakeRunner', () => {
    it('should validate configuration', () => {
      expect(runner.validateConfig()).toBe(true);
    });

    it('should handle invalid configuration', () => {
      const invalidConfig = { ...config, bucketName: '' };
      const invalidRunner = new DataLakeRunner(invalidConfig);
      expect(invalidRunner.validateConfig()).toBe(false);
    });
  });
});
