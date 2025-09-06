# Colake - ClickHouse Data Lake

A comprehensive data lake solution built on top of ClickHouse and AWS S3, featuring automatic table discovery, persistent catalog management, and dynamic query execution with materialized views support.

## Overview

Colake extends ClickHouse Lambda functionality to provide:

- **Persistent S3-based Catalog**: Maintains metadata about databases, schemas, and tables with versioning
- **AST-based SQL Parsing**: Automatically extracts table references from SQL queries
- **Dynamic Table Loading**: Loads tables from S3 based on catalog metadata
- **Automatic Discovery**: Discovers tables from S3 folder structure and catalogs them
- **Materialized Views**: Supports CREATE MATERIALIZED VIEW with dependency tracking
- **Data Import/Export**: Import from URLs, export query results as tables
- **RESTful API**: Provides endpoints for query execution and catalog management

## Quick Start

### Installation

```bash
cd colake
npm install
```

### Build

```bash
npm run build
```

### Test

```bash
npm test
```

### Run

```bash
npm start
```

## Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Lambda API    │    │   Data Lake      │    │   S3 Storage    │
│                 │    │   Runner         │    │                 │
│  /query         │───▶│                  │───▶│  catalog/       │
│  /tables        │    │  ┌─────────────┐ │    │  ├─ metadata.json│
│  /discover      │    │  │SQL Parser   │ │    │  data/          │
│  /stats         │    │  └─────────────┘ │    │  ├─ db/schema/  │
│  /catalog       │    │  ┌─────────────┐ │    │  │  └─ table.csv │
└─────────────────┘    │  │Catalog Mgr  │ │    │  └─ ...         │
                       │  └─────────────┘ │    └─────────────────┘
                       │  ┌─────────────┐ │
                       │  │Table Loader │ │
                       │  └─────────────┘ │
                       └──────────────────┘
```

## S3 Folder Structure

The data lake expects the following S3 structure:

```
my-datalake-bucket/
├── catalog/
│   └── metadata.json                    # Catalog metadata
└── data/
    ├── database1/
    │   ├── schema1/
    │   │   ├── table1.csv
    │   │   └── table2.tsv
    │   └── schema2/
    │       └── table3.json
    └── database2/
        └── schema1/
            └── table4.parquet
```

## API Endpoints

### Execute Query
```bash
curl "https://your-lambda-url/query?statement=SELECT * FROM sales.ecommerce.orders LIMIT 10"
```

### List Tables
```bash
curl "https://your-lambda-url/tables"
```

### Discover Tables
```bash
curl -X POST "https://your-lambda-url/discover"
```

### Get Statistics
```bash
curl "https://your-lambda-url/stats"
```

## Usage Example

```typescript
import { DataLakeRunner, DataLakeConfig } from './src';

const config: DataLakeConfig = {
  bucketName: 'my-datalake-bucket',
  bucketRegion: 'us-east-1',
  catalogPath: 'catalog/metadata.json',
  dataPath: 'data',
  binaryPath: './clickhouse',
  logLevel: 'INFO'
};

const runner = new DataLakeRunner(config);

// Execute a query
const result = await runner.executeQuery('SELECT * FROM sales.ecommerce.orders LIMIT 10');

// Discover tables
const tables = await runner.discoverAndCatalogTables();

// Add a new table
await runner.addTable('sales', 'ecommerce', 'orders', 'data/sales/ecommerce/orders.csv', 'CSV');
```

## Features

- **SQL AST Parsing**: Automatically extracts table references from SQL queries
- **Dynamic Table Loading**: Loads tables from S3 based on catalog metadata
- **Multiple File Formats**: Supports CSV, TSV, JSON, and Parquet
- **Automatic Discovery**: Discovers tables from S3 folder structure
- **RESTful API**: Complete CRUD operations for tables and catalog
- **Error Handling**: Graceful fallbacks and detailed logging
- **Performance Optimized**: Parallel loading and efficient S3 operations

## Documentation

- [Deployment Guide](docs/DATALAKE_DEPLOYMENT.md)
- [API Reference](docs/DATALAKE_README.md)

## License

MIT License - see LICENSE file for details.
