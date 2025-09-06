# ClickHouse Data Lake

A comprehensive data lake solution built on top of ClickHouse and AWS S3, featuring automatic table discovery, catalog management, and dynamic query execution.

## Overview

This data lake implementation extends the existing ClickHouse Lambda setup to provide:

- **S3-based Catalog**: Maintains metadata about databases, schemas, and tables
- **AST-based SQL Parsing**: Automatically extracts table references from SQL queries
- **Dynamic Table Loading**: Loads tables from S3 based on catalog metadata
- **Automatic Discovery**: Discovers tables from S3 folder structure
- **RESTful API**: Provides endpoints for query execution and catalog management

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

## Features

### 1. SQL AST Parsing
- Automatically extracts table references from SQL queries
- Supports complex queries with JOINs, subqueries, and CTEs
- Handles various SQL dialects and formats

### 2. Dynamic Table Loading
- Loads tables from S3 based on catalog metadata
- Supports multiple file formats (CSV, TSV, JSON, Parquet)
- Automatic table discovery from S3 folder structure

### 3. Catalog Management
- Maintains metadata about databases, schemas, and tables
- Tracks table formats, locations, and timestamps
- Supports catalog import/export

### 4. RESTful API
- `/query` - Execute SQL queries
- `/tables` - List and manage tables
- `/discover` - Discover tables from S3
- `/stats` - Get data lake statistics
- `/catalog` - Export/import catalog

## Usage

### Environment Variables

```bash
export BUCKET_NAME="my-datalake-bucket"
export REGION="us-east-1"
export BINARY_PATH="./clickhouse"
export LOG_LEVEL="INFO"
```

### API Endpoints

#### Execute Query
```bash
# GET request
curl "https://your-lambda-url/query?statement=SELECT * FROM sales.ecommerce.orders LIMIT 10"

# POST request
curl -X POST "https://your-lambda-url/query" \
  -H "Content-Type: application/json" \
  -d '{"statement": "SELECT COUNT(*) FROM sales.ecommerce.orders"}'
```

#### List Tables
```bash
# List all tables
curl "https://your-lambda-url/tables"

# List tables in specific database/schema
curl "https://your-lambda-url/tables?database=sales&schema=ecommerce"
```

#### Add Table
```bash
curl -X POST "https://your-lambda-url/tables" \
  -H "Content-Type: application/json" \
  -d '{
    "database": "sales",
    "schema": "ecommerce", 
    "table": "orders",
    "s3Path": "data/sales/ecommerce/orders.csv",
    "format": "CSV"
  }'
```

#### Discover Tables
```bash
curl -X POST "https://your-lambda-url/discover"
```

#### Get Statistics
```bash
curl "https://your-lambda-url/stats"
```

#### Export Catalog
```bash
curl "https://your-lambda-url/catalog"
```

## Example Queries

### Simple Queries
```sql
-- Select from a table
SELECT * FROM sales.ecommerce.orders LIMIT 10;

-- Count records
SELECT COUNT(*) FROM sales.ecommerce.orders;
```

### Complex Queries
```sql
-- Aggregation with grouping
SELECT 
  customer_id,
  COUNT(*) as order_count,
  SUM(total_amount) as total_spent
FROM sales.ecommerce.orders
GROUP BY customer_id
ORDER BY total_spent DESC;

-- Join tables
SELECT 
  o.order_id,
  c.customer_name,
  o.total_amount
FROM sales.ecommerce.orders o
JOIN sales.ecommerce.customers c ON o.customer_id = c.customer_id;

-- Date filtering
SELECT *
FROM sales.ecommerce.orders
WHERE order_date >= '2023-01-01'
  AND order_date < '2023-02-01';
```

## File Format Support

The data lake supports multiple file formats:

- **CSV**: `s3('url', 'CSVWithNames')`
- **TSV**: `s3('url', 'TSVWithNames')`
- **JSON**: `s3('url', 'JSONEachRow')`
- **Parquet**: `s3('url', 'Parquet')`

## Catalog Schema

The catalog metadata follows this structure:

```json
{
  "databases": [
    {
      "name": "sales",
      "schemas": [
        {
          "name": "ecommerce",
          "tables": [
            {
              "database": "sales",
              "schema": "ecommerce",
              "table": "orders",
              "s3Path": "data/sales/ecommerce/orders.csv",
              "format": "CSV",
              "createdAt": "2023-01-01T00:00:00Z",
              "updatedAt": "2023-01-01T00:00:00Z"
            }
          ],
          "createdAt": "2023-01-01T00:00:00Z",
          "updatedAt": "2023-01-01T00:00:00Z"
        }
      ],
      "createdAt": "2023-01-01T00:00:00Z",
      "updatedAt": "2023-01-01T00:00:00Z"
    }
  ],
  "version": "1.0.0",
  "lastUpdated": "2023-01-01T00:00:00Z"
}
```

## Error Handling

The data lake includes comprehensive error handling:

- **SQL Parsing Errors**: Falls back to regex-based parsing
- **Missing Tables**: Attempts automatic discovery from S3
- **S3 Access Errors**: Graceful degradation with error messages
- **ClickHouse Errors**: Detailed error reporting

## Performance Considerations

- **Table Caching**: Tables are loaded once per query execution
- **Parallel Loading**: Multiple tables can be loaded concurrently
- **S3 Optimization**: Uses efficient S3 operations for metadata
- **ClickHouse Optimization**: Generates optimized CREATE TABLE statements

## Security

- **IAM Permissions**: Requires S3 read/write permissions
- **VPC Support**: Can be deployed in VPC for enhanced security
- **Encryption**: Supports S3 server-side encryption
- **Access Control**: Lambda execution role controls S3 access

## Monitoring

The data lake provides comprehensive logging:

- **Query Execution**: Tracks execution time and table loading
- **Catalog Operations**: Logs catalog updates and discoveries
- **Error Tracking**: Detailed error logging for debugging
- **Performance Metrics**: Execution time and resource usage

## Deployment

1. **Update Dependencies**: Install required packages
2. **Configure Environment**: Set environment variables
3. **Deploy Lambda**: Update Lambda function with new code
4. **Set Permissions**: Ensure S3 access permissions
5. **Test Endpoints**: Verify API functionality

## Future Enhancements

- **Schema Evolution**: Support for table schema changes
- **Data Versioning**: Track data versions and history
- **Query Optimization**: Intelligent query planning
- **Caching Layer**: Redis-based query result caching
- **Streaming Support**: Real-time data ingestion
- **Multi-format Support**: Additional file formats
- **Partitioning**: Automatic table partitioning
- **Compression**: Data compression optimization
