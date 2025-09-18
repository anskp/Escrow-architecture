# Tokenization Escrow Smart Contract

A comprehensive escrow solution for your tokenization platform with DID/VC integration, Fireblocks compatibility, and full dispute resolution.

## Features

- ✅ **Multi-asset support** (ERC20, ERC721, ETH)
- ✅ **DID/VC integration** for identity verification
- ✅ **Automatic escrow completion** when both parties deposit
- ✅ **Dispute resolution** with arbiter system
- ✅ **Fee management** with configurable percentages
- ✅ **Fireblocks wallet compatibility**
- ✅ **Express.js API** for easy integration
- ✅ **Comprehensive testing** suite

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Compile Contracts

```bash
npx hardhat compile
```

### 3. Run the Test Script

```bash
# Start local Hardhat node in one terminal
npx hardhat node

# In another terminal, run the test script
node scripts/test-escrow.js
```

This will run a complete test suite demonstrating:
- Contract deployment
- Escrow creation with DID/VC data
- Asset and fund deposits
- Automatic completion
- Dispute scenarios
- Fee distribution

### 4. Deploy to Network

```bash
# Deploy to local network
npx hardhat run scripts/deploy.js --network localhost

# Deploy to testnet (configure network in hardhat.config.js)
npx hardhat run scripts/deploy.js --network goerli
```

### 5. Start API Server

```bash
# Set up test environment and start API
node scripts/setup-environment.js
node scripts/express-api.js
```

## Project Structure

```
tokenization-escrow/
├── contracts/
│   ├── TokenizationEscrow.sol      # Main escrow contract
│   └── MockERC20.sol               # Test token contract
├── scripts/
│   ├── test-escrow.js              # Console test script
│   ├── deploy.js                   # Deployment script
│   ├── setup-environment.js       # Test environment setup
│   ├── express-api.js              # REST API server
│   └── integration-test.js         # Full integration test
├── test/                           # Hardhat test files
├── config/                         # Configuration files
├── deployments/                    # Deployment records
├── hardhat.config.js
└── package.json
```

## Smart Contract API

### Core Functions

#### `createEscrow()`
Creates a new escrow agreement between issuer and investor.

```solidity
function createEscrow(
    address _investor,
    address _arbiter,
    AssetType _assetType,      // 0: ERC20, 1: ERC721, 2: ETH
    address _assetContract,
    uint256 _assetAmount,
    uint256 _tokenId,
    uint256 _price,
    string memory _issuerDID,
    string memory _investorDID,
    string memory _tokenVC,    // Token Verification Credential
    uint256 _deadline
) external returns (uint256 escrowId)
```

#### `depositFunds()`
Investor deposits payment into escrow.

```solidity
function depositFunds(uint256 _escrowId) external payable
```

#### `depositAsset()`
Issuer deposits tokenized asset into escrow.

```solidity
function depositAsset(uint256 _escrowId) external
```

#### `cancelEscrow()`
Cancel escrow before both parties have deposited.

```solidity
function cancelEscrow(uint256 _escrowId) external
```

#### `raiseDispute()`
Any party can raise a dispute for arbiter resolution.

```solidity
function raiseDispute(uint256 _escrowId) external
```

#### `resolveDispute()`
Arbiter resolves disputes (release funds or refund).

```solidity
function resolveDispute(uint256 _escrowId, bool _releaseFunds) external
```

## REST API Endpoints

### Base URL: `http://localhost:3000`

#### Health Check
```
GET /health
```

#### Create Escrow
```
POST /api/escrow/create
Content-Type: application/json

{
    "issuerAddress": "0x...",
    "investorAddress": "0x...",
    "arbiterAddress": "0x...",
    "assetType": 0,
    "assetContract": "0x...",
    "assetAmount": "100",
    "tokenId": 0,
    "price": "1.5",
    "issuerDID": "did:key:z6Mk...",
    "investorDID": "did:key:z6Mk...",
    "tokenVC": "vc:token:abc123",
    "deadlineHours": 24
}
```

#### Get Escrow Details
```
GET /api/escrow/{escrowId}
```

#### Deposit Funds
```
POST /api/escrow/{escrowId}/deposit-funds
Content-Type: application/json

{
    "investorPrivateKey": "0x..." // Optional for testing
}
```

#### Deposit Asset
```
POST /api/escrow/{escrowId}/deposit-asset
Content-Type: application/json

{
    "issuerPrivateKey": "0x..." // Optional for testing
}
```

#### Cancel Escrow
```
POST /api/escrow/{escrowId}/cancel
Content-Type: application/json

{
    "userType": "issuer|investor",
    "userPrivateKey": "0x..." // Optional for testing
}
```

#### Raise Dispute
```
POST /api/escrow/{escrowId}/dispute
Content-Type: application/json

{
    "userType": "issuer|investor",
    "userPrivateKey": "0x..." // Optional for testing
}
```

#### Resolve Dispute
```
POST /api/escrow/{escrowId}/resolve
Content-Type: application/json

{
    "releaseFunds": true,
    "arbiterPrivateKey": "0x..." // Optional for testing
}
```

#### Get User Escrows
```
GET /api/user/{address}/escrows
```

## Integration with Your Platform

### 1. Fireblocks Integration

Your existing Fireblocks setup works perfectly with this escrow contract:

```javascript
// Example: Creating escrow with Fireblocks wallet
const fireblocksWallet = new FireblocksWallet(config);
const issuerAddress = await fireblocksWallet.getAddress();

const escrowData = {
    issuerAddress: issuerAddress,
    investorAddress: investorWalletAddress,
    arbiterAddress: arbiterAddress,
    assetType: 0, // ERC20 token
    assetContract: tokenContractAddress,
    assetAmount: ethers.parseEther("100"),
    tokenId: 0,
    price: ethers.parseEther("1.5"),
    issuerDID: issuerDID,
    investorDID: investorDID,
    tokenVC: signedTokenVC,
    deadline: Math.floor(Date.now() / 1000) + 86400 // 24 hours
};

// Use Fireblocks to sign and send transaction
const txData = escrowContract.interface.encodeFunctionData("createEscrow", [...]);
await fireblocksWallet.sendTransaction({
    to: escrowContractAddress,
    data: txData
});
```

### 2. DID/VC Integration

The contract stores and validates DIDs and VCs:

```javascript
// Example: Creating VC-signed token escrow
const tokenVC = await issuerDIDKit.signCredential({
    "@context": ["https://www.w3.org/2018/credentials/v1"],
    "type": ["VerifiableCredential", "TokenCredential"],
    "issuer": issuerDID,
    "credentialSubject": {
        "id": investorDID,
        "tokenContract": tokenContractAddress,
        "tokenAmount": "100",
        "purchasePrice": "1.5"
    }
});

// Use VC in escrow creation
await escrowContract.createEscrow(
    // ... other parameters
    issuerDID,
    investorDID,
    tokenVC.proof.signatureValue, // Or full VC as string
    deadline
);
```

### 3. Dashboard Integration

#### Issuer Dashboard
```javascript
// Get issuer's escrows
const issuerEscrows = await fetch(`/api/user/${issuerAddress}/escrows`);

// Create new escrow
const newEscrow = await fetch('/api/escrow/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(escrowData)
});

// Deposit asset
await fetch(`/api/escrow/${escrowId}/deposit-asset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ issuerPrivateKey: privateKey })
});
```

#### Investor Marketplace
```javascript
// Browse available escrows
const availableEscrows = await fetch('/api/escrows/available');

// Purchase/deposit funds
await fetch(`/api/escrow/${escrowId}/deposit-funds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ investorPrivateKey: privateKey })
});

// Check escrow status
const escrowStatus = await fetch(`/api/escrow/${escrowId}`);
```

## Testing

### Unit Tests
```bash
npx hardhat test
```

### Integration Tests
```bash
node scripts/integration-test.js
```

### Manual Testing
```bash
# Run the comprehensive test script
node scripts/test-escrow.js
```

## Security Features

- **Reentrancy Protection**: Using OpenZeppelin's ReentrancyGuard
- **Access Control**: Role-based permissions for all functions
- **Input Validation**: Comprehensive parameter validation
- **Deadline Enforcement**: Time-based escrow expiration
- **VC Uniqueness**: Prevents reuse of verification credentials
- **Fee Protection**: Maximum fee limits to prevent abuse

## Gas Optimization

- **Efficient Storage**: Optimized struct packing
- **Batch Operations**: Combined deposit checks for auto-completion
- **Event Logging**: Comprehensive event emission for off-chain tracking
- **View Functions**: Gas-free data retrieval

## Deployment Networks

### Local Development
```bash
npx hardhat node
npx hardhat run scripts/deploy.js --network localhost
```

### Testnet (Goerli)
```bash
npx hardhat run scripts/deploy.js --network goerli
```

### Mainnet
```bash
npx hardhat run scripts/deploy.js --network mainnet
```

## Environment Variables

Create a `.env` file:

```env
# Blockchain Configuration
RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=your_private_key_here

# Contract Configuration
CONTRACT_ADDRESS=deployed_contract_address

# API Configuration
PORT=3000

# Verification (optional)
ETHERSCAN_API_KEY=your_etherscan_api_key
```

## Next Steps

1. **Deploy to Testnet**: Test on Goerli or Sepolia
2. **Frontend Integration**: Connect your existing dashboards
3. **Fireblocks Testing**: Test with actual Fireblocks wallets
4. **Security Audit**: Consider professional smart contract audit
5. **Monitoring**: Set up contract event monitoring
6. **Documentation**: Add API documentation for your team

## Support

For questions or issues:
1. Check the test scripts for implementation examples
2. Review the contract comments for function details
3. Test locally before deploying to production
4. Consider gas costs for mainnet deployment

## License

MIT License - see LICENSE file for details.

---

## Integration Guide

### Key Features
- Token VC generation after payment
- DID/VC integration support
- Fireblocks integration ready
- Enterprise security features

### Files to Run

#### Core Contracts
- `contracts/EnterpriseRWAEscrow.sol` - Main escrow contract
- `contracts/MockERC20.sol` - ERC20 token contract
- `contracts/MockERC1155.sol` - ERC1155 NFT contract

#### Scripts
- `scripts/deploy-sepolia.js` - Sepolia deployment
- `scripts/deploy.js` - Main deployment
- `scripts/enterprise-test.js` - Testing
- `scripts/express-api.js` - API service
- `scripts/test-sepolia-live.js` - Live testing

#### Configuration
- `hardhat.config.js` - Hardhat setup
- `.env` - Environment variables
- `package.json` - Dependencies and scripts