const { ethers } = require("hardhat");

async function main() {
    console.log("🌍 TESTING LIVE ON SEPOLIA TESTNET...\n");
    
    // Your deployed contract addresses
    const ESCROW_ADDRESS = "0x9aaac7491F3Ccb02f54664438A22636b42856D8B";
    const ERC20_ADDRESS = "0x0b4AC116cd6af4bC96e03Fa1D8c3a7071526F007";
    const ERC1155_ADDRESS = "0xD5a53B8068b2ffead4bC9381D968F7E2aFb6b314";
    
    const [deployer] = await ethers.getSigners();
    console.log("🔗 Connected to Sepolia with:", deployer.address);
    console.log("💰 Balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "SepoliaETH");
    
    // Connect to deployed contracts
    const EnterpriseEscrow = await ethers.getContractFactory("EnterpriseRWAEscrow");
    const escrow = EnterpriseEscrow.attach(ESCROW_ADDRESS);
    
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const erc20 = MockERC20.attach(ERC20_ADDRESS);
    
    console.log("✅ Connected to live contracts on Sepolia!");
    
    // Check current state
    console.log("\n📊 CONTRACT STATUS:");
    const feeRecipient = await escrow.feeRecipient();
    const platformFee = await escrow.platformFeePercent();
    const nextEscrowId = await escrow.nextEscrowId();
    
    console.log("- Fee Recipient:", feeRecipient);
    console.log("- Platform Fee:", platformFee.toString(), "basis points");
    console.log("- Next Escrow ID:", nextEscrowId.toString());
    
    // Test creating a real escrow on Sepolia
    console.log("\n🔬 CREATING LIVE ESCROW ON SEPOLIA...");
    
    const chainId = ethers.keccak256(ethers.toUtf8Bytes("sepolia-testnet"));
    const testInvestor = "0x742d35cc6635c0532925a3b8c1d6cd26a1000000"; // Dummy address
    
    const tx = await escrow.createEscrow(
        testInvestor,
        deployer.address, // Arbiter
        0, // ERC20
        ERC20_ADDRESS,
        ethers.parseEther("1000"),
        0,
        ethers.parseEther("1"),
        "did:fireblocks:sepolia:issuer:live-test",
        "did:web:investor.sepolia-test.com:verified",
        "vc:rwa:sepolia-live-test:property-manhattan-live",
        chainId,
        Math.floor(Date.now() / 1000) + 86400
    );
    
    const receipt = await tx.wait();
    console.log("✅ LIVE ESCROW CREATED!");
    console.log("📝 Transaction Hash:", receipt.hash);
    console.log("🔗 View on Etherscan:", `https://sepolia.etherscan.io/tx/${receipt.hash}`);
    
    // Check escrow details
    const escrowData = await escrow.getEscrow(1);
    console.log("\n📊 LIVE ESCROW DETAILS:");
    console.log("- Escrow ID:", escrowData[0].toString());
    console.log("- Issuer DID:", escrowData[3]);
    console.log("- Investor DID:", escrowData[4]);
    console.log("- Token VC:", escrowData[9]);
    console.log("- Price:", ethers.formatEther(escrowData[10]), "ETH");
    console.log("- Status:", escrowData[11] == 0 ? "ACTIVE" : "OTHER");
    
    console.log("\n🎊 SUCCESS! YOUR RWA ESCROW IS WORKING LIVE ON SEPOLIA!");
    console.log("🌍 Real blockchain, real transactions, real smart contracts!");
    console.log("🔗 Contract Address:", ESCROW_ADDRESS);
    console.log("🔗 View Transaction:", `https://sepolia.etherscan.io/tx/${receipt.hash}`);
}

main()
    .then(() => {
        console.log("\n🚀 SEPOLIA LIVE TEST COMPLETE!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("❌ Sepolia test failed:", error);
        process.exit(1);
    });