// Copyright SyneHQ 2025 @Author Harsh Vardhan. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import {
  Context,
  APIGatewayProxyResultV2,
  APIGatewayProxyEventV2,
} from "aws-lambda";
import { DataLakeRunner } from "./datalake_runner";
import { DataLakeConfig } from "./datalake_types";

const region = process.env.REGION ?? "us-east-1";
const bucketName = process.env.BUCKET_NAME ?? "clickhouse-datalake-bucket";
const binaryPath = process.env.BINARY_PATH ?? "./clickhouse";
const logLevel = (process.env.LOG_LEVEL ?? "INFO") as "ERROR" | "WARN" | "INFO" | "DEBUG";

// Data Lake Configuration
const dataLakeConfig: DataLakeConfig = {
  bucketName,
  bucketRegion: region,
  catalogPath: "catalog/metadata.json",
  dataPath: "data",
  binaryPath,
  logLevel,
};

const dataLakeRunner = new DataLakeRunner(dataLakeConfig);

export const handler = async (
  event: APIGatewayProxyEventV2,
  context: Context
): Promise<APIGatewayProxyResultV2> => {
  console.log("Data Lake Lambda Handler invoked");
  console.log("Event:", JSON.stringify(event, null, 2));

  try {
    const path = event.rawPath ?? event.requestContext.http.path ?? "/query";
    const method = event.requestContext.http.method ?? "GET";

    // Route handling
    if (path === "/query" || path === "/") {
      return await handleQuery(event, method);
    } else if (path === "/tables") {
      return await handleTables(event, method);
    } else if (path === "/discover") {
      return await handleDiscover(event, method);
    } else if (path === "/stats") {
      return await handleStats(event, method);
    } else if (path === "/catalog") {
      return await handleCatalog(event, method);
    } else {
      return {
        statusCode: 404,
        body: JSON.stringify({ error: "Endpoint not found" }),
        headers: { "Content-Type": "application/json" }
      };
    }
  } catch (error) {
    console.error("Handler error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ 
        error: "Internal server error", 
        message: error instanceof Error ? error.message : String(error) 
      }),
      headers: { "Content-Type": "application/json" }
    };
  }
};

/**
 * Handle SQL query execution
 */
async function handleQuery(event: APIGatewayProxyEventV2, method: string): Promise<APIGatewayProxyResultV2> {
  let statement = "";
  
  if (method === "GET") {
    statement = event.queryStringParameters?.statement ?? "SELECT * FROM default.default.table LIMIT 5";
  } else if (method === "POST") {
    const body = event.body ? JSON.parse(event.body) : {};
    statement = body.statement ?? body.query ?? "SELECT * FROM default.default.table LIMIT 5";
  }

  console.log(`Executing query: ${statement}`);

  const result = await dataLakeRunner.executeQuery(statement);
  
  return {
    statusCode: 200,
    body: JSON.stringify({
      result: result.result,
      tablesLoaded: result.tablesLoaded.map(t => ({
        database: t.database,
        schema: t.schema,
        table: t.table,
        format: t.format,
        s3Path: t.s3Path
      })),
      executionTime: result.executionTime,
      catalogUpdated: result.catalogUpdated
    }),
    headers: { "Content-Type": "application/json" }
  };
}

/**
 * Handle table listing and management
 */
async function handleTables(event: APIGatewayProxyEventV2, method: string): Promise<APIGatewayProxyResultV2> {
  if (method === "GET") {
    const database = event.queryStringParameters?.database;
    const schema = event.queryStringParameters?.schema;
    
    const tables = await dataLakeRunner.listTables(database, schema);
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        tables: tables.map(t => ({
          database: t.database,
          schema: t.schema,
          table: t.table,
          format: t.format,
          s3Path: t.s3Path,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt
        }))
      }),
      headers: { "Content-Type": "application/json" }
    };
  } else if (method === "POST") {
    const body = JSON.parse(event.body || "{}");
    const { database, schema, table, s3Path, format } = body;
    
    if (!database || !schema || !table || !s3Path) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Missing required fields: database, schema, table, s3Path" }),
        headers: { "Content-Type": "application/json" }
      };
    }
    
    await dataLakeRunner.addTable(database, schema, table, s3Path, format);
    
    return {
      statusCode: 201,
      body: JSON.stringify({ message: `Table ${database}.${schema}.${table} added successfully` }),
      headers: { "Content-Type": "application/json" }
    };
  }
  
  return {
    statusCode: 405,
    body: JSON.stringify({ error: "Method not allowed" }),
    headers: { "Content-Type": "application/json" }
  };
}

/**
 * Handle table discovery
 */
async function handleDiscover(event: APIGatewayProxyEventV2, method: string): Promise<APIGatewayProxyResultV2> {
  if (method === "POST") {
    const discoveredTables = await dataLakeRunner.discoverAndCatalogTables();
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        message: `Discovered ${discoveredTables.length} tables`,
        tables: discoveredTables.map(t => ({
          database: t.database,
          schema: t.schema,
          table: t.table,
          format: t.format,
          s3Path: t.s3Path
        }))
      }),
      headers: { "Content-Type": "application/json" }
    };
  }
  
  return {
    statusCode: 405,
    body: JSON.stringify({ error: "Method not allowed" }),
    headers: { "Content-Type": "application/json" }
  };
}

/**
 * Handle data lake statistics
 */
async function handleStats(event: APIGatewayProxyEventV2, method: string): Promise<APIGatewayProxyResultV2> {
  if (method === "GET") {
    const stats = await dataLakeRunner.getDataLakeStats();
    
    return {
      statusCode: 200,
      body: JSON.stringify(stats),
      headers: { "Content-Type": "application/json" }
    };
  }
  
  return {
    statusCode: 405,
    body: JSON.stringify({ error: "Method not allowed" }),
    headers: { "Content-Type": "application/json" }
  };
}

/**
 * Handle catalog operations
 */
async function handleCatalog(event: APIGatewayProxyEventV2, method: string): Promise<APIGatewayProxyResultV2> {
  if (method === "GET") {
    const catalog = await dataLakeRunner.exportCatalog();
    
    return {
      statusCode: 200,
      body: catalog,
      headers: { "Content-Type": "application/json" }
    };
  } else if (method === "POST") {
    const body = event.body;
    if (!body) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Catalog JSON required" }),
        headers: { "Content-Type": "application/json" }
      };
    }
    
    await dataLakeRunner.importCatalog(body);
    
    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Catalog imported successfully" }),
      headers: { "Content-Type": "application/json" }
    };
  }
  
  return {
    statusCode: 405,
    body: JSON.stringify({ error: "Method not allowed" }),
    headers: { "Content-Type": "application/json" }
  };
}
