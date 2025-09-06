// Test setup file for Colake
import 'source-map-support/register';

// Mock AWS SDK for testing
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({
    send: jest.fn(),
  })),
  GetObjectCommand: jest.fn(),
  PutObjectCommand: jest.fn(),
  ListObjectsV2Command: jest.fn(),
  HeadObjectCommand: jest.fn(),
}));

// Mock child_process for testing
jest.mock('child_process', () => ({
  exec: jest.fn(),
}));
