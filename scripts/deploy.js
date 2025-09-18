// scripts/deploy.js
const { ethers } = require("hardhat");

async function main() {
    console.log("🚀 Deploying TokenizationEscrow contract...");
    
    const [deployer] = await ethers.getSigners();
    console.log("📋 Deploying with account:", deployer.address);
    
    const balance = await ethers.provider.getBalance(deployer.address);
    console.log("💰 Account balance:", ethers.formatEther(balance), "ETH");
    
    // Deploy contract
    const feeRecipient = deployer.address; // In production, use a dedicated fee recipient
    
    const TokenizationEscrow = await ethers.getContractFactory("TokenizationEscrow");
    const escrow = await TokenizationEscrow.deploy(feeRecipient);
    
    await escrow.waitForDeployment();
    const contractAddress = await escrow.getAddress();
    
    console.log("✅ TokenizationEscrow deployed to:", contractAddress);
    console.log("🏦 Fee recipient:", feeRecipient);
    
    // Save deployment info
    const deploymentInfo = {
        contractAddress,
        feeRecipient,
        deployer: deployer.address,
        network: (await ethers.provider.getNetwork()).name,
        chainId: (await ethers.provider.getNetwork()).chainId,
        deployedAt: new Date().toISOString(),
        blockNumber: await ethers.provider.getBlockNumber()
    };
    
    const fs = require('fs');
    const path = require('path');
    
    // Create deployments directory if it doesn't exist
    const deploymentsDir = path.join(__dirname, '../deployments');
    if (!fs.existsSync(deploymentsDir)) {
        fs.mkdirSync(deploymentsDir);
    }
    
    // Save deployment info
    fs.writeFileSync(
        path.join(deploymentsDir, 'latest.json'),
        JSON.stringify(deploymentInfo, null, 2)
    );
    
    console.log("📄 Deployment info saved to deployments/latest.json");
    
    // Verify contract (if on testnet/mainnet)
    if (process.env.ETHERSCAN_API_KEY) {
        console.log("🔍 Verifying contract on Etherscan...");
        try {
            await hre.run("verify:verify", {
                address: contractAddress,
                constructorArguments: [feeRecipient],
            });
            console.log("✅ Contract verified on Etherscan");
        } catch (error) {
            console.log("⚠️  Verification failed:", error.message);
        }
    }
    
    return contractAddress;
}

if (require.main === module) {
    main()
        .then((address) => {
            console.log("\n🎉 Deployment complete!");
            console.log("Contract address:", address);
            process.exit(0);
        })
        .catch((error) => {
            console.error("❌ Deployment failed:", error);
            process.exit(1);
        });
}

module.exports = { main };

// scripts/setup-environment.js
const { ethers } = require("hardhat");
const fs = require('fs');
const path = require('path');

async function setupTestEnvironment() {
    console.log("🔧 Setting up test environment...");
    
    const [deployer, issuer, investor, arbiter, feeRecipient] = await ethers.getSigners();
    
    // Deploy MockERC20 token
    console.log("📦 Deploying MockERC20 token...");
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const token = await MockERC20.deploy("Test Token", "TT", ethers.parseEther("1000000"));
    await token.waitForDeployment();
    const tokenAddress = await token.getAddress();
    
    // Deploy escrow contract
    console.log("📦 Deploying TokenizationEscrow...");
    const TokenizationEscrow = await ethers.getContractFactory("TokenizationEscrow");
    const escrow = await TokenizationEscrow.deploy(feeRecipient.address);
    await escrow.waitForDeployment();
    const escrowAddress = await escrow.getAddress();
    
    // Transfer tokens to test accounts
    await token.transfer(issuer.address, ethers.parseEther("10000"));
    await token.transfer(investor.address, ethers.parseEther("5000"));
    
    console.log("✅ Test environment setup complete!");
    
    const config = {
        contracts: {
            escrow: escrowAddress,
            testToken: tokenAddress
        },
        accounts: {
            deployer: deployer.address,
            issuer: issuer.address,
            investor: investor.address,
            arbiter: arbiter.address,
            feeRecipient: feeRecipient.address
        },
        network: {
            name: (await ethers.provider.getNetwork()).name,
            chainId: (await ethers.provider.getNetwork()).chainId,
            rpcUrl: "http://127.0.0.1:8545"
        },
        setupAt: new Date().toISOString()
    };
    
    // Save configuration
    const configDir = path.join(__dirname, '../config');
    if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir);
    }
    
    fs.writeFileSync(
        path.join(configDir, 'test-environment.json'),
        JSON.stringify(config, null, 2)
    );
    
    console.log("📄 Configuration saved to config/test-environment.json");
    
    return config;
}

if (require.main === module) {
    setupTestEnvironment()
        .then(() => process.exit(0))
        .catch((error) => {
            console.error("❌ Setup failed:", error);
            process.exit(1);
        });
}

module.exports = { setupTestEnvironment };

// scripts/integration-test.js
const { ethers } = require("hardhat");
const express = require('express');
const axios = require('axios');

async function runIntegrationTest() {
    console.log("🧪 Running Integration Test (Contract + API)...\n");
    
    // Start local blockchain if not running
    console.log("🔗 Starting local blockchain...");
    
    // Setup test environment
    const { setupTestEnvironment } = require('./setup-environment');
    const config = await setupTestEnvironment();
    
    // Start Express API server
    console.log("🚀 Starting API server...");
    const { startServer } = require('./express-api');
    
    // Set environment variables for API
    process.env.CONTRACT_ADDRESS = config.contracts.escrow;
    process.env.RPC_URL = config.network.rpcUrl;
    
    const server = await new Promise((resolve) => {
        const { app } = require('./express-api');
        const serverInstance = app.listen(3001, () => {
            console.log("✅ API server started on port 3001");
            resolve(serverInstance);
        });
    });
    
    // Wait a bit for server to be ready
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    try {
        // Test API endpoints
        const baseURL = 'http://localhost:3001';
        
        console.log("\n🔬 Testing API Endpoints...");
        
        // 1. Health check
        console.log("📊 Testing health check...");
        const healthResponse = await axios.get(`${baseURL}/health`);
        console.log("✅ Health check:", healthResponse.data.message);
        
        // 2. Create escrow
        console.log("📝 Testing escrow creation...");
        const createEscrowData = {
            issuerAddress: config.accounts.issuer,
            investorAddress: config.accounts.investor,
            arbiterAddress: config.accounts.arbiter,
            assetType: 0, // ERC20
            assetContract: config.contracts.testToken,
            assetAmount: "100",
            tokenId: 0,
            price: "1",
            issuerDID: "did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK",
            investorDID: "did:key:z6MkiTBz1ymuepAQ4HEHYSF1H8quG5GLVVQR3djdX3mDooWp",
            tokenVC: "vc:token:integration-test-123",
            deadlineHours: 24
        };
        
        const createResponse = await axios.post(`${baseURL}/api/escrow/create`, createEscrowData);
        const escrowId = createResponse.data.data.escrowId;
        console.log("✅ Escrow created with ID:", escrowId);
        
        // 3. Get escrow details
        console.log("📋 Testing get escrow details...");
        const escrowResponse = await axios.get(`${baseURL}/api/escrow/${escrowId}`);
        console.log("✅ Escrow details retrieved:", escrowResponse.data.data.status);
        
        // 4. Get user escrows
        console.log("👤 Testing get user escrows...");
        const userEscrowsResponse = await axios.get(`${baseURL}/api/user/${config.accounts.issuer}/escrows`);
        console.log("✅ User escrows retrieved:", userEscrowsResponse.data.data.count, "escrows");
        
        console.log("\n🎉 Integration test completed successfully!");
        console.log("✅ Contract deployment: PASSED");
        console.log("✅ API server startup: PASSED");
        console.log("✅ Health check: PASSED");
        console.log("✅ Escrow creation: PASSED");
        console.log("✅ Data retrieval: PASSED");
        
    } catch (error) {
        console.error("❌ Integration test failed:", error.message);
        if (error.response) {
            console.error("Response data:", error.response.data);
        }
    } finally {
        // Cleanup
        console.log("\n🧹 Cleaning up...");
        server.close();
        console.log("✅ Server stopped");
    }
}

if (require.main === module) {
    runIntegrationTest()
        .then(() => process.exit(0))
        .catch((error) => {
            console.error("❌ Integration test failed:", error);
            process.exit(1);
        });
}

module.exports = { runIntegrationTest };