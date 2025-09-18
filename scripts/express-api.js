// scripts/express-api.js
const express = require('express');
const { ethers } = require('ethers');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());

// Configuration
const PORT = process.env.PORT || 3000;
const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:8545';
const PRIVATE_KEY = process.env.PRIVATE_KEY; // For production, use environment variables
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;

// Initialize provider and contract
let provider, contract, wallet;

async function initializeContract() {
    try {
        // Connect to blockchain
        provider = new ethers.JsonRpcProvider(RPC_URL);
        
        // For testing, we'll use the first account from hardhat
        const signers = await ethers.getSigners();
        wallet = signers[0];
        
        // Load contract ABI
        const artifactPath = path.join(__dirname, '../artifacts/contracts/TokenizationEscrow.sol/TokenizationEscrow.json');
        const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
        
        // Connect to deployed contract
        if (CONTRACT_ADDRESS) {
            contract = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, wallet);
        } else {
            console.log('⚠️  CONTRACT_ADDRESS not provided, deploy contract first');
        }
        
        console.log('✅ Contract initialized successfully');
        console.log('📋 Provider:', RPC_URL);
        console.log('📋 Wallet:', wallet.address);
        if (CONTRACT_ADDRESS) {
            console.log('📋 Contract:', CONTRACT_ADDRESS);
        }
        
    } catch (error) {
        console.error('❌ Failed to initialize contract:', error.message);
    }
}

// Middleware to check contract initialization
const requireContract = (req, res, next) => {
    if (!contract) {
        return res.status(500).json({
            success: false,
            error: 'Contract not initialized'
        });
    }
    next();
};

// Routes

// Health check
app.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'Escrow API is running',
        timestamp: new Date().toISOString(),
        contract: !!contract,
        contractAddress: CONTRACT_ADDRESS
    });
});

// Create escrow
app.post('/api/escrow/create', requireContract, async (req, res) => {
    try {
        const {
            issuerAddress,
            investorAddress,
            arbiterAddress,
            assetType, // 0: ERC20, 1: ERC721, 2: ETH
            assetContract,
            assetAmount,
            tokenId,
            price,
            issuerDID,
            investorDID,
            tokenVC,
            deadlineHours = 24
        } = req.body;

        // Validation
        if (!issuerAddress || !investorAddress || !arbiterAddress) {
            return res.status(400).json({
                success: false,
                error: 'Missing required addresses'
            });
        }

        if (!issuerDID || !investorDID || !tokenVC) {
            return res.status(400).json({
                success: false,
                error: 'Missing DID or VC information'
            });
        }

        if (!price || price <= 0) {
            return res.status(400).json({
                success: false,
                error: 'Invalid price'
            });
        }

        // Calculate deadline
        const deadline = Math.floor(Date.now() / 1000) + (deadlineHours * 3600);

        // Create escrow transaction
        const issuerWallet = wallet; // In production, get issuer's wallet
        const escrowContract = contract.connect(issuerWallet);

        const tx = await escrowContract.createEscrow(
            investorAddress,
            arbiterAddress,
            assetType,
            assetContract || ethers.ZeroAddress,
            ethers.parseEther(assetAmount?.toString() || '0'),
            tokenId || 0,
            ethers.parseEther(price.toString()),
            issuerDID,
            investorDID,
            tokenVC,
            deadline
        );

        const receipt = await tx.wait();
        
        // Extract escrow ID from events
        const escrowCreatedEvent = receipt.logs.find(log => {
            try {
                const parsed = contract.interface.parseLog(log);
                return parsed.name === 'EscrowCreated';
            } catch {
                return false;
            }
        });

        let escrowId = null;
        if (escrowCreatedEvent) {
            const parsed = contract.interface.parseLog(escrowCreatedEvent);
            escrowId = parsed.args[0].toString();
        }

        res.json({
            success: true,
            data: {
                escrowId,
                transactionHash: tx.hash,
                gasUsed: receipt.gasUsed.toString(),
                deadline: new Date(deadline * 1000).toISOString()
            }
        });

    } catch (error) {
        console.error('Create escrow error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Get escrow details
app.get('/api/escrow/:id', requireContract, async (req, res) => {
    try {
        const escrowId = req.params.id;
        
        const escrowData = await contract.getEscrow(escrowId);
        
        const formatted = {
            escrowId: escrowData.escrowId.toString(),
            issuer: escrowData.issuer,
            investor: escrowData.investor,
            arbiter: escrowData.arbiter,
            assetType: escrowData.assetType,
            assetContract: escrowData.assetContract,
            assetAmount: ethers.formatEther(escrowData.assetAmount),
            tokenId: escrowData.tokenId.toString(),
            price: ethers.formatEther(escrowData.price),
            issuerDID: escrowData.issuerDID,
            investorDID: escrowData.investorDID,
            tokenVC: escrowData.tokenVC,
            status: getStatusName(escrowData.status),
            statusCode: escrowData.status,
            createdAt: new Date(Number(escrowData.createdAt) * 1000).toISOString(),
            deadline: new Date(Number(escrowData.deadline) * 1000).toISOString(),
            fundsDeposited: escrowData.fundsDeposited,
            assetDeposited: escrowData.assetDeposited
        };

        res.json({
            success: true,
            data: formatted
        });

    } catch (error) {
        console.error('Get escrow error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Deposit funds (investor)
app.post('/api/escrow/:id/deposit-funds', requireContract, async (req, res) => {
    try {
        const escrowId = req.params.id;
        const { investorPrivateKey } = req.body; // In production, use proper authentication
        
        // Get escrow details first
        const escrowData = await contract.getEscrow(escrowId);
        const price = escrowData.price;
        
        // Connect with investor wallet
        let investorWallet;
        if (investorPrivateKey) {
            investorWallet = new ethers.Wallet(investorPrivateKey, provider);
        } else {
            // For testing, use second signer
            const signers = await ethers.getSigners();
            investorWallet = signers[1];
        }
        
        const escrowContract = contract.connect(investorWallet);
        
        const tx = await escrowContract.depositFunds(escrowId, {
            value: price
        });
        
        const receipt = await tx.wait();
        
        res.json({
            success: true,
            data: {
                transactionHash: tx.hash,
                gasUsed: receipt.gasUsed.toString(),
                amountDeposited: ethers.formatEther(price)
            }
        });

    } catch (error) {
        console.error('Deposit funds error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Deposit asset (issuer)
app.post('/api/escrow/:id/deposit-asset', requireContract, async (req, res) => {
    try {
        const escrowId = req.params.id;
        const { issuerPrivateKey } = req.body; // In production, use proper authentication
        
        // Connect with issuer wallet
        let issuerWallet;
        if (issuerPrivateKey) {
            issuerWallet = new ethers.Wallet(issuerPrivateKey, provider);
        } else {
            // For testing, use first signer
            issuerWallet = wallet;
        }
        
        const escrowContract = contract.connect(issuerWallet);
        
        const tx = await escrowContract.depositAsset(escrowId);
        const receipt = await tx.wait();
        
        res.json({
            success: true,
            data: {
                transactionHash: tx.hash,
                gasUsed: receipt.gasUsed.toString()
            }
        });

    } catch (error) {
        console.error('Deposit asset error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Cancel escrow
app.post('/api/escrow/:id/cancel', requireContract, async (req, res) => {
    try {
        const escrowId = req.params.id;
        const { userPrivateKey, userType } = req.body; // 'issuer' or 'investor'
        
        let userWallet;
        if (userPrivateKey) {
            userWallet = new ethers.Wallet(userPrivateKey, provider);
        } else {
            // For testing
            const signers = await ethers.getSigners();
            userWallet = userType === 'investor' ? signers[1] : signers[0];
        }
        
        const escrowContract = contract.connect(userWallet);
        
        const tx = await escrowContract.cancelEscrow(escrowId);
        const receipt = await tx.wait();
        
        res.json({
            success: true,
            data: {
                transactionHash: tx.hash,
                gasUsed: receipt.gasUsed.toString()
            }
        });

    } catch (error) {
        console.error('Cancel escrow error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Raise dispute
app.post('/api/escrow/:id/dispute', requireContract, async (req, res) => {
    try {
        const escrowId = req.params.id;
        const { userPrivateKey, userType } = req.body;
        
        let userWallet;
        if (userPrivateKey) {
            userWallet = new ethers.Wallet(userPrivateKey, provider);
        } else {
            const signers = await ethers.getSigners();
            userWallet = userType === 'investor' ? signers[1] : signers[0];
        }
        
        const escrowContract = contract.connect(userWallet);
        
        const tx = await escrowContract.raiseDispute(escrowId);
        const receipt = await tx.wait();
        
        res.json({
            success: true,
            data: {
                transactionHash: tx.hash,
                gasUsed: receipt.gasUsed.toString()
            }
        });

    } catch (error) {
        console.error('Raise dispute error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Resolve dispute (arbiter only)
app.post('/api/escrow/:id/resolve', requireContract, async (req, res) => {
    try {
        const escrowId = req.params.id;
        const { arbiterPrivateKey, releaseFunds } = req.body;
        
        let arbiterWallet;
        if (arbiterPrivateKey) {
            arbiterWallet = new ethers.Wallet(arbiterPrivateKey, provider);
        } else {
            const signers = await ethers.getSigners();
            arbiterWallet = signers[2]; // Third signer as arbiter
        }
        
        const escrowContract = contract.connect(arbiterWallet);
        
        const tx = await escrowContract.resolveDispute(escrowId, releaseFunds);
        const receipt = await tx.wait();
        
        res.json({
            success: true,
            data: {
                transactionHash: tx.hash,
                gasUsed: receipt.gasUsed.toString(),
                resolution: releaseFunds ? 'Funds released to issuer' : 'Funds refunded to investor'
            }
        });

    } catch (error) {
        console.error('Resolve dispute error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Get user escrows
app.get('/api/user/:address/escrows', requireContract, async (req, res) => {
    try {
        const userAddress = req.params.address;
        
        const escrowIds = await contract.getUserEscrows(userAddress);
        
        // Get details for each escrow
        const escrows = await Promise.all(
            escrowIds.map(async (id) => {
                const escrowData = await contract.getEscrow(id);
                return {
                    escrowId: escrowData.escrowId.toString(),
                    issuer: escrowData.issuer,
                    investor: escrowData.investor,
                    price: ethers.formatEther(escrowData.price),
                    status: getStatusName(escrowData.status),
                    statusCode: escrowData.status,
                    createdAt: new Date(Number(escrowData.createdAt) * 1000).toISOString(),
                    deadline: new Date(Number(escrowData.deadline) * 1000).toISOString(),
                    fundsDeposited: escrowData.fundsDeposited,
                    assetDeposited: escrowData.assetDeposited
                };
            })
        );
        
        res.json({
            success: true,
            data: {
                userAddress,
                escrows,
                count: escrows.length
            }
        });

    } catch (error) {
        console.error('Get user escrows error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Utility function
function getStatusName(status) {
    const statuses = ['Active', 'Completed', 'Cancelled', 'Disputed'];
    return statuses[status] || 'Unknown';
}

// Error handling middleware
app.use((error, req, res, next) => {
    console.error('API Error:', error);
    res.status(500).json({
        success: false,
        error: 'Internal server error'
    });
});

// 404 handler
app.use('*', (req, res) => {
    res.status(404).json({
        success: false,
        error: 'Endpoint not found'
    });
});

// Start server
async function startServer() {
    await initializeContract();
    
    app.listen(PORT, () => {
        console.log(`🚀 Escrow API server running on port ${PORT}`);
        console.log(`📋 Health check: http://localhost:${PORT}/health`);
        console.log('\n📚 API Endpoints:');
        console.log('POST /api/escrow/create - Create new escrow');
        console.log('GET  /api/escrow/:id - Get escrow details');
        console.log('POST /api/escrow/:id/deposit-funds - Deposit funds');
        console.log('POST /api/escrow/:id/deposit-asset - Deposit asset');
        console.log('POST /api/escrow/:id/cancel - Cancel escrow');
        console.log('POST /api/escrow/:id/dispute - Raise dispute');
        console.log('POST /api/escrow/:id/resolve - Resolve dispute');
        console.log('GET  /api/user/:address/escrows - Get user escrows');
    });
}

if (require.main === module) {
    startServer().catch(console.error);
}

module.exports = { app, startServer };