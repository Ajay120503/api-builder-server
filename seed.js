const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const User = require('./models/User');
const Api = require('./models/Api');
const Endpoint = require('./models/Endpoint');
const ApiKey = require('./models/ApiKey');
const { generateApiKey, hashKey } = require('./utils/generateKey');

const seed = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ Connected to MongoDB');

    // Clean up
    console.log('🧹 Cleaning existing data...');
    await Promise.all([
      User.deleteMany({}),
      Api.deleteMany({}),
      Endpoint.deleteMany({}),
      ApiKey.deleteMany({}),
    ]);

    // Create users
    console.log('👤 Creating users...');
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@apicreator.com',
      password: 'admin123',
      role: 'admin',
      plan: 'enterprise',
      isActive: true,
    });

    const user = await User.create({
      name: 'Ajay Kandhare',
      email: 'ajaykandhare12@gmail.com',
      password: 'ajay@#1205',
      role: 'user',
      plan: 'pro',
      isActive: true,
    });

    console.log(`   - Admin: ${admin.email} / admin123456`);
    console.log(`   - User:  ${user.email} / ajay@#1205`);

    // Create sample APIs
    console.log('🔌 Creating sample APIs...');

    // API 1: Products API
    const productsApi = await Api.create({
      name: 'Products API',
      slug: 'products-api',
      description: 'A sample products API with CRUD operations',
      owner: user._id,
      status: 'active',
      version: '1.0.0',
      isPublic: true,
      requiresAuth: false,
      rateLimit: 100,
      tags: ['products', 'demo', 'sample'],
    });

    await Endpoint.insertMany([
      {
        api: productsApi._id,
        method: 'GET',
        path: '/products',
        description: 'List all products',
        mockResponse: {
          success: true,
          data: [
            { id: 1, name: 'Laptop', price: 999 },
            { id: 2, name: 'Mouse', price: 29 },
            { id: 3, name: 'Keyboard', price: 79 },
          ],
        },
        responseStatus: 200,
        isActive: true,
      },
      {
        api: productsApi._id,
        method: 'GET',
        path: '/products/1',
        description: 'Get product by ID',
        mockResponse: {
          success: true,
          data: { id: 1, name: 'Laptop', price: 999, stock: 42 },
        },
        responseStatus: 200,
        isActive: true,
      },
      {
        api: productsApi._id,
        method: 'POST',
        path: '/products',
        description: 'Create a new product',
        mockResponse: {
          success: true,
          message: 'Product created',
          data: { id: 4, name: 'New Product', price: 0 },
        },
        responseStatus: 201,
        isActive: true,
      },
    ]);

    // API 2: Users API
    const usersApi = await Api.create({
      name: 'Users API',
      slug: 'users-api',
      description: 'A sample users API',
      owner: user._id,
      status: 'active',
      version: '1.0.0',
      isPublic: true,
      requiresAuth: true,
      rateLimit: 60,
      tags: ['users', 'auth'],
    });

    await Endpoint.insertMany([
      {
        api: usersApi._id,
        method: 'GET',
        path: '/users',
        description: 'List all users',
        requiresAuth: true,
        mockResponse: {
          success: true,
          data: [
            { id: 1, name: 'Alice', email: 'alice@example.com' },
            { id: 2, name: 'Bob', email: 'bob@example.com' },
          ],
        },
        responseStatus: 200,
        isActive: true,
      },
      {
        api: usersApi._id,
        method: 'GET',
        path: '/users/me',
        description: 'Get current user',
        requiresAuth: true,
        mockResponse: {
          success: true,
          data: { id: 1, name: 'Current User' },
        },
        responseStatus: 200,
        isActive: true,
      },
      {
        api: usersApi._id,
        method: 'POST',
        path: '/users/login',
        description: 'User login (mock)',
        mockResponse: {
          success: true,
          token: 'mock-jwt-token',
          user: { id: 1, name: 'Demo User' },
        },
        responseStatus: 200,
        isActive: true,
      },
    ]);

    // Create API keys
    console.log('🔑 Creating sample API keys...');
    const productsKey = generateApiKey();
    const usersKey = generateApiKey();

    await ApiKey.create({
      key: productsKey,
      keyHash: hashKey(productsKey),
      name: 'Products API - Public',
      owner: user._id,
      api: productsApi._id,
      permissions: ['read'],
      isActive: true,
    });

    await ApiKey.create({
      key: usersKey,
      keyHash: hashKey(usersKey),
      name: 'Users API - Full Access',
      owner: user._id,
      api: usersApi._id,
      permissions: ['read', 'write'],
      isActive: true,
    });

    console.log(`   - Products Key: ${productsKey}`);
    console.log(`   - Users Key:    ${usersKey}`);

    console.log('\n🎉 Seed completed successfully!\n');
    console.log('Test your APIs:');
    console.log(`   curl http://localhost:5000/execute/products-api/products`);
    console.log(`   curl -H "X-API-Key: ${usersKey}" http://localhost:5000/execute/users-api/users\n`);

    process.exit(0);
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  }
};

seed();
