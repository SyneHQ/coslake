# Data Lake Deployment Guide

This guide walks you through deploying the ClickHouse Data Lake solution.

## Prerequisites

1. **AWS Account** with appropriate permissions
2. **Node.js** (v18 or later)
3. **AWS CLI** configured
4. **CDK** installed (`npm install -g aws-cdk`)

## Step 1: Install Dependencies

```bash
# Install new dependencies
npm install @aws-sdk/client-s3 node-sql-parser

# Install all dependencies
npm install
```

## Step 2: Update Lambda Handler

Update your CDK stack to use the new data lake handler:

```typescript
// In your CDK stack file
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';

const datalakeFunction = new NodejsFunction(this, 'DataLakeFunction', {
  runtime: Runtime.NODEJS_18_X,
  entry: 'src/datalake_app.ts',
  handler: 'handler',
  environment: {
    BUCKET_NAME: datalakeBucket.bucketName,
    REGION: this.region,
    BINARY_PATH: './clickhouse',
    LOG_LEVEL: 'INFO'
  },
  timeout: Duration.minutes(15),
  memorySize: 3008
});
```

## Step 3: S3 Bucket Setup

Create your S3 bucket with the following structure:

```bash
# Create bucket
aws s3 mb s3://your-datalake-bucket

# Create folder structure
aws s3api put-object --bucket your-datalake-bucket --key catalog/
aws s3api put-object --bucket your-datalake-bucket --key data/
```

## Step 4: IAM Permissions

Ensure your Lambda execution role has the following permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:ListBucket",
        "s3:HeadObject"
      ],
      "Resource": [
        "arn:aws:s3:::your-datalake-bucket",
        "arn:aws:s3:::your-datalake-bucket/*"
      ]
    }
  ]
}
```

## Step 5: Deploy

```bash
# Build the project
npm run build

# Deploy with CDK
cdk deploy
```

## Step 6: Test the Data Lake

### Upload Sample Data

```bash
# Create sample data structure
mkdir -p data/sales/ecommerce
echo "order_id,customer_id,order_date,total_amount
1,101,2023-01-01,99.99
2,102,2023-01-02,149.50
3,103,2023-01-03,79.99" > data/sales/ecommerce/orders.csv

# Upload to S3
aws s3 cp data/ s3://your-datalake-bucket/data/ --recursive
```

### Test API Endpoints

```bash
# Get Lambda URL
LAMBDA_URL=$(aws lambda get-function-url-config --function-name YourFunctionName --query FunctionUrl --output text)

# Discover tables
curl -X POST "$LAMBDA_URL/discover"

# List tables
curl "$LAMBDA_URL/tables"

# Execute query
curl "$LAMBDA_URL/query?statement=SELECT * FROM sales.ecommerce.orders LIMIT 5"

# Get statistics
curl "$LAMBDA_URL/stats"
```

## Step 7: Configure Environment Variables

Set the following environment variables in your Lambda function:

- `BUCKET_NAME`: Your S3 bucket name
- `REGION`: AWS region
- `BINARY_PATH`: Path to ClickHouse binary (usually `./clickhouse`)
- `LOG_LEVEL`: Logging level (`ERROR`, `WARN`, `INFO`, `DEBUG`)

## Step 8: Monitor and Debug

### CloudWatch Logs

Monitor your Lambda function logs in CloudWatch:

```bash
# View logs
aws logs describe-log-groups --log-group-name-prefix /aws/lambda/YourFunctionName
```

### Common Issues

1. **S3 Access Denied**: Check IAM permissions
2. **ClickHouse Binary Missing**: Ensure binary is included in deployment package
3. **SQL Parsing Errors**: Check SQL syntax and table references
4. **Timeout Issues**: Increase Lambda timeout for large queries

## Step 9: Production Considerations

### Performance Optimization

1. **Memory**: Increase Lambda memory for large datasets
2. **Timeout**: Set appropriate timeout values
3. **Concurrency**: Configure Lambda concurrency limits
4. **Caching**: Consider adding Redis for query result caching

### Security

1. **VPC**: Deploy Lambda in VPC for enhanced security
2. **Encryption**: Enable S3 server-side encryption
3. **Access Control**: Use IAM roles and policies
4. **API Gateway**: Add authentication and rate limiting

### Monitoring

1. **CloudWatch**: Set up alarms for errors and performance
2. **X-Ray**: Enable distributed tracing
3. **Custom Metrics**: Track query performance and usage
4. **Logging**: Implement structured logging

## Step 10: Scaling

### Horizontal Scaling

- Use API Gateway for request routing
- Configure Lambda concurrency limits
- Consider using Step Functions for complex workflows

### Vertical Scaling

- Increase Lambda memory and timeout
- Use provisioned concurrency for consistent performance
- Consider using Fargate for long-running queries

## Troubleshooting

### Common Error Messages

1. **"Table not found in catalog"**: Run discovery endpoint or add table manually
2. **"S3 access denied"**: Check IAM permissions
3. **"ClickHouse execution error"**: Check SQL syntax and data format
4. **"Timeout"**: Increase Lambda timeout or optimize query

### Debug Mode

Enable debug logging:

```bash
# Set log level to DEBUG
aws lambda update-function-configuration \
  --function-name YourFunctionName \
  --environment Variables='{LOG_LEVEL=DEBUG}'
```

### Health Check

Create a health check endpoint:

```bash
curl "$LAMBDA_URL/stats"
```

Should return data lake statistics if everything is working correctly.

## Next Steps

1. **Add More Data**: Upload additional datasets to S3
2. **Create Dashboards**: Build analytics dashboards
3. **Set Up Alerts**: Configure monitoring and alerting
4. **Optimize Queries**: Analyze and optimize query performance
5. **Scale**: Plan for scaling as data grows
