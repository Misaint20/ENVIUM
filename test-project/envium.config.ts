export const schema = {
  APP_NAME: { type: 'string', required: true, description: 'Application name' },
  SERVER: {
    PORT: { type: 'number', required: true, default: 8080, description: 'Server port' },
    DEBUG: { type: 'boolean', default: false, description: 'Enable debug mode' },
    HOST: { type: 'string', default: '0.0.0.0', description: 'Bind address' },
  },
  DATABASE: {
    USER: { type: 'string', required: true, description: 'Database user' },
    PASSWORD: { type: 'string', required: true, description: 'Database password' },
  },
  AWS: {
    ACCESS_KEY_ID: { type: 'string', required: true, description: 'AWS access key ID' },
    ACCESS_KEY_SECRET: { type: 'string', required: true, description: 'AWS secret key' },
    REGION: { type: 'string', default: 'us-east-1', description: 'AWS region' },
    ENDPOINT: { type: 'string', description: 'AWS endpoint URL' },
  },
  LOG_LEVEL: { type: 'string', default: 'info', description: 'Logging level' },
  MAX_CONNECTIONS: { type: 'number', default: 10, description: 'Max connections' },
} as const;
