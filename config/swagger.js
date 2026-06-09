const swaggerJsdoc = require('swagger-jsdoc');
const path = require('path');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'API Creator Platform API',
      version: '1.0.0',
      description:
        'REST API Creator Platform — endpoints for authentication, API management, endpoints, keys, logs, teams, and admin.',
      contact: {
        name: 'API Creator',
        email: 'support@apicreator.local',
      },
      license: { name: 'MIT' },
    },
    servers: [
      {
        url: process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5000}`,
        description: 'Development server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
        },
      },
      schemas: {
        User: {
          type: 'object',
          properties: {
            _id: { type: 'string' },
            name: { type: 'string' },
            email: { type: 'string' },
            role: { type: 'string', enum: ['user', 'admin'] },
            plan: { type: 'string', enum: ['free', 'pro', 'enterprise'] },
            isActive: { type: 'boolean' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Api: {
          type: 'object',
          properties: {
            _id: { type: 'string' },
            name: { type: 'string' },
            slug: { type: 'string' },
            description: { type: 'string' },
            status: { type: 'string', enum: ['active', 'suspended', 'deleted'] },
            version: { type: 'string' },
            baseUrl: { type: 'string' },
            isPublic: { type: 'boolean' },
            requiresAuth: { type: 'boolean' },
            tags: { type: 'array', items: { type: 'string' } },
            rateLimit: { type: 'integer' },
            totalRequests: { type: 'integer' },
          },
        },
        Endpoint: {
          type: 'object',
          properties: {
            _id: { type: 'string' },
            api: { type: 'string' },
            method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
            path: { type: 'string' },
            description: { type: 'string' },
            requiresAuth: { type: 'boolean' },
            mockResponse: { type: 'object' },
            responseStatus: { type: 'integer' },
            responseHeaders: { type: 'object', additionalProperties: { type: 'string' } },
            isActive: { type: 'boolean' },
          },
        },
        ApiKey: {
          type: 'object',
          properties: {
            _id: { type: 'string' },
            name: { type: 'string' },
            key: { type: 'string', description: 'Returned only once on creation/rotation' },
            permissions: { type: 'array', items: { type: 'string' } },
            isActive: { type: 'boolean' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        },
        Error: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string' },
            errors: { type: 'array', items: { type: 'object' } },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: [
    path.join(__dirname, '..', 'routes', '*.js'),
    path.join(__dirname, '..', 'controllers', '*.js'),
  ],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
