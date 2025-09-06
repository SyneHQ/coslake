// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { Parser } from 'node-sql-parser';
import { TableReference, ParsedQuery } from './datalake_types';

export class SQLParser {
  private parser: Parser;

  constructor() {
    this.parser = new Parser();
  }

  /**
   * Parse SQL query and extract table references
   */
  public parseQuery(sql: string): ParsedQuery {
    try {
      // Clean up the SQL query for better parsing
      const cleanedSql = this.cleanSql(sql);
      const ast = this.parser.astify(cleanedSql);
      const tableReferences = this.extractTableReferences(ast);
      const queryType = this.determineQueryType(ast);

      return {
        tableReferences,
        queryType,
        originalQuery: sql
      };
    } catch (error) {
      console.warn(`Failed to parse SQL query: ${error}`);
      // Fallback: try to extract table names using regex
      return this.fallbackParse(sql);
    }
  }

  /**
   * Clean SQL query for better parsing
   */
  private cleanSql(sql: string): string {
    // Remove trailing semicolons
    let cleaned = sql.trim().replace(/;+$/, '');
    
    // Ensure proper spacing around keywords
    cleaned = cleaned.replace(/\bFROM\b/gi, ' FROM ');
    cleaned = cleaned.replace(/\bJOIN\b/gi, ' JOIN ');
    cleaned = cleaned.replace(/\bINTO\b/gi, ' INTO ');
    cleaned = cleaned.replace(/\bUPDATE\b/gi, ' UPDATE ');
    
    // Clean up multiple spaces
    cleaned = cleaned.replace(/\s+/g, ' ');
    
    return cleaned.trim();
  }

  /**
   * Extract table references from AST
   */
  private extractTableReferences(ast: any): TableReference[] {
    const tables: TableReference[] = [];
    
    if (!ast) return tables;

    // Handle different AST structures
    this.traverseAST(ast, (node: any) => {
      if (this.isTableNode(node)) {
        const tableRef = this.extractTableFromNode(node);
        if (tableRef) {
          tables.push(tableRef);
        }
      }
    });

    return tables;
  }

  /**
   * Traverse AST recursively
   */
  private traverseAST(node: any, callback: (node: any) => void): void {
    if (!node || typeof node !== 'object') return;

    callback(node);

    for (const key in node) {
      if (node.hasOwnProperty(key)) {
        const value = node[key];
        if (Array.isArray(value)) {
          value.forEach(item => this.traverseAST(item, callback));
        } else if (typeof value === 'object') {
          this.traverseAST(value, callback);
        }
      }
    }
  }

  /**
   * Check if node represents a table reference
   */
  private isTableNode(node: any): boolean {
    return (
      node.type === 'table' ||
      node.type === 'table_ref' ||
      // Check for table objects in FROM clause (not column references)
      (node.table && (node.db || node.schema) && node.type !== 'column_ref')
    );
  }

  /**
   * Extract table information from node
   */
  private extractTableFromNode(node: any): TableReference | null {
    if (node.type === 'table' || node.type === 'table_ref') {
      return {
        database: node.db,
        schema: node.schema,
        table: node.table,
        alias: node.as
      };
    }

    // Handle table objects from FROM clause
    if (node.table && (node.db || node.schema)) {
      return {
        database: node.db,
        schema: node.schema,
        table: node.table,
        alias: node.as
      };
    }

    if (node.table) {
      return {
        table: node.table,
        alias: node.as
      };
    }

    return null;
  }

  /**
   * Determine query type from AST
   */
  private determineQueryType(ast: any): ParsedQuery['queryType'] {
    if (!ast || !ast.type) return 'UNKNOWN';

    const type = ast.type.toUpperCase();
    
    switch (type) {
      case 'SELECT':
        return 'SELECT';
      case 'INSERT':
        return 'INSERT';
      case 'UPDATE':
        return 'UPDATE';
      case 'DELETE':
        return 'DELETE';
      case 'CREATE':
        return 'CREATE';
      case 'DROP':
        return 'DROP';
      default:
        return 'UNKNOWN';
    }
  }

  /**
   * Fallback parsing using regex when AST parsing fails
   */
  private fallbackParse(sql: string): ParsedQuery {
    const tableReferences: TableReference[] = [];
    
    // Enhanced regex patterns to extract table names with database.schema.table support
    const patterns = [
      // FROM database.schema.table or FROM schema.table or FROM table
      /FROM\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)/gi,
      // JOIN database.schema.table or JOIN schema.table or JOIN table
      /JOIN\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)/gi,
      // INTO database.schema.table or INTO schema.table or INTO table
      /INTO\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)/gi,
      // UPDATE database.schema.table or UPDATE schema.table or UPDATE table
      /UPDATE\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)/gi
    ];

    patterns.forEach((pattern, index) => {
      let match;
      while ((match = pattern.exec(sql)) !== null) {
        const fullTableName = match[1];
        if (fullTableName) {
          // Remove any alias (e.g., "table AS alias" or "table alias")
          const cleanTableName = fullTableName.split(/\s+(?:AS\s+)?[a-zA-Z_][a-zA-Z0-9_]*$/i)[0];
          
          if (!tableReferences.some(ref => ref.table === cleanTableName.split('.').pop())) {
            const parts = cleanTableName.split('.');
            if (parts.length === 3) {
              // database.schema.table
              tableReferences.push({ 
                database: parts[0], 
                schema: parts[1], 
                table: parts[2] 
              });
            } else if (parts.length === 2) {
              // schema.table
              tableReferences.push({ 
                schema: parts[0], 
                table: parts[1] 
              });
            } else {
              // table
              tableReferences.push({ table: parts[0] });
            }
          }
        }
      }
    });

    // Determine query type from SQL
    const queryType = this.determineQueryTypeFromString(sql);

    return {
      tableReferences,
      queryType,
      originalQuery: sql
    };
  }

  /**
   * Determine query type from SQL string
   */
  private determineQueryTypeFromString(sql: string): ParsedQuery['queryType'] {
    const upperSql = sql.toUpperCase().trim();
    
    if (upperSql.startsWith('SELECT')) return 'SELECT';
    if (upperSql.startsWith('INSERT')) return 'INSERT';
    if (upperSql.startsWith('UPDATE')) return 'UPDATE';
    if (upperSql.startsWith('DELETE')) return 'DELETE';
    if (upperSql.startsWith('CREATE')) return 'CREATE';
    if (upperSql.startsWith('DROP')) return 'DROP';
    
    return 'UNKNOWN';
  }

  /**
   * Validate if a table reference is properly formatted
   */
  public validateTableReference(ref: TableReference): boolean {
    return !!(ref.table && ref.table.length > 0);
  }

  /**
   * Normalize table reference (handle case sensitivity, etc.)
   */
  public normalizeTableReference(ref: TableReference): TableReference {
    return {
      database: ref.database?.toLowerCase(),
      schema: ref.schema?.toLowerCase(),
      table: ref.table?.toLowerCase(),
      alias: ref.alias
    };
  }
}
