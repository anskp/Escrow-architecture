const { ethers } = require("hardhat");

async function main() {
    console.log("🚀 DEPLOYING TO SEPOLIA TESTNET...\n");
    
    const [deployer] = await ethers.getSigners();
    console.log("📋 Deploying with account:", deployer.address);
    
    // Add simple retry logic for network operations
    const withRetry = async (operation, maxRetries = 3, delay = 2000) => {
        for (let i = 0; i < maxRetries; i++) {
            try {
                return await operation();
            } catch (error) {
                if (i === maxRetries - 1) throw error;
                console.log(`⚠️  Attempt ${i + 1} failed, retrying in ${delay}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
    };
    
    const balance = await ethers.provider.getBalance(deployer.address);
    console.log("💰 Account balance:", ethers.formatEther(balance), "SepoliaETH");
    
    if (balance < ethers.parseEther("0.1")) {
        console.log("⚠️  Low balance! Get Sepolia ETH from: https://sepoliafaucet.com/");
        console.log("⚠️  Your address:", deployer.address);
    }
    
    console.log("\n📦 Deploying contracts...");
    
    // Deploy MockERC20
    console.log("1️⃣ Deploying MockERC20...");
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const erc20 = await MockERC20.deploy("Sepolia RWA Token", "SRWA", ethers.parseEther("1000000"));
    await erc20.waitForDeployment();
    const erc20Address = await erc20.getAddress();
    console.log("✅ MockERC20 deployed at:", erc20Address);
    
    // Deploy MockERC1155
    console.log("2️⃣ Deploying MockERC1155...");
    const MockERC1155 = await ethers.getContractFactory("MockERC1155");
    const erc1155 = await MockERC1155.deploy();
    await erc1155.waitForDeployment();
    const erc1155Address = await erc1155.getAddress();
    console.log("✅ MockERC1155 deployed at:", erc1155Address);
    
    // Deploy EnterpriseRWAEscrow
    console.log("3️⃣ Deploying EnterpriseRWAEscrow...");
    const EnterpriseEscrow = await ethers.getContractFactory("EnterpriseRWAEscrow");
    const escrow = await EnterpriseEscrow.deploy(deployer.address); // Fee recipient
    await escrow.waitForDeployment();
    const escrowAddress = await escrow.getAddress();
    console.log("✅ EnterpriseRWAEscrow deployed at:", escrowAddress);
    
    // Save deployment addresses
    const deployment = {
        network: "sepolia",
        deployer: deployer.address,
        contracts: {
            MockERC20: erc20Address,
            MockERC1155: erc1155Address,
            EnterpriseRWAEscrow: escrowAddress
        },
        blockNumber: await ethers.provider.getBlockNumber(),
        timestamp: new Date().toISOString(),
        gasUsed: {
            // You can add gas usage tracking here
        }
    };
    
    const fs = require('fs');
    const path = require('path');
    
    if (!fs.existsSync('./deployments')) {
        fs.mkdirSync('./deployments');
    }
    
    fs.writeFileSync(
        './deployments/sepolia-deployment.json',
        JSON.stringify(deployment, null, 2)
    );
    
    console.log("\n🎉 DEPLOYMENT COMPLETE!");
    console.log("📄 Deployment details saved to: ./deployments/sepolia-deployment.json");
    
    console.log("\n📋 CONTRACT ADDRESSES:");
    console.log("🏦 EnterpriseRWAEscrow:", escrowAddress);
    console.log("🪙 MockERC20:", erc20Address);
    console.log("🎨 MockERC1155:", erc1155Address);
    
    console.log("\n🔗 VIEW ON ETHERSCAN:");
    console.log("🏦 Escrow:", `https://sepolia.etherscan.io/address/${escrowAddress}`);
    console.log("🪙 ERC20:", `https://sepolia.etherscan.io/address/${erc20Address}`);
    console.log("🎨 ERC1155:", `https://sepolia.etherscan.io/address/${erc1155Address}`);
    
    console.log("\n🚀 YOUR ENTERPRISE RWA ESCROW IS LIVE ON SEPOLIA!");
    
    return {
        escrow: escrowAddress,
        erc20: erc20Address,
        erc1155: erc1155Address
    };
}

if (require.main === module) {
    main()
        .then((addresses) => {
            console.log("\n✅ Success! Contracts deployed to Sepolia:");
            console.log(addresses);
            process.exit(0);
        })
        .catch((error) => {
            console.error("❌ Deployment failed:", error);
            process.exit(1);
        });
}

module.exports = { main };