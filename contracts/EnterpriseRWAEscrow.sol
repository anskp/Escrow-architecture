// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";

/**
 * @title EnterpriseRWAEscrow
 * @dev Multi-chain, multi-asset escrow for RWA tokenization platform
 * Supports ERC20, ERC721, ERC1155 with DID identity and Token VC verification
 */
contract EnterpriseRWAEscrow is ReentrancyGuard, Ownable {
    
    enum AssetType { 
        ERC20,      // Fungible tokens
        ERC721,     // NFTs 
        ERC1155,    // Multi-tokens
        NATIVE      // ETH/native token
    }
    
    enum EscrowStatus { 
        Active, 
        Completed, 
        Cancelled, 
        Disputed,
        CrossChainPending
    }
    
    struct AssetData {
        AssetType assetType;
        address contractAddress;
        uint256 amount;        // For ERC20/ERC1155/Native
        uint256 tokenId;       // For ERC721/ERC1155
        bytes32 chainId;       // For cross-chain assets
        string tokenVC;        // Token-specific Verifiable Credential
    }
    
    struct EscrowParty {
        address walletAddress;  // Fireblocks or other wallet
        string userDID;        // User's decentralized identity
        bool hasDeposited;
    }
    
    struct EscrowData {
        uint256 escrowId;
        EscrowParty issuer;
        EscrowParty investor;
        address arbiter;
        AssetData asset;
        uint256 priceWei;
        uint256 deadline;
        EscrowStatus status;
        uint256 createdAt;
        mapping(string => bool) usedTokenVCs; // Prevent VC reuse
    }
    
    mapping(uint256 => EscrowData) private escrows;
    mapping(address => uint256[]) public userEscrows;
    mapping(bytes32 => mapping(string => bool)) public chainTokenVCs; // chainId => tokenVC => used
    
    uint256 public nextEscrowId = 1;
    uint256 public platformFeePercent = 250; // 2.5% in basis points
    address public feeRecipient;
    
    // Cross-chain bridge addresses (would be set for each chain)
    mapping(bytes32 => address) public chainBridges;
    
    event EscrowCreated(
        uint256 indexed escrowId,
        address indexed issuer,
        address indexed investor,
        string issuerDID,
        string investorDID,
        bytes32 chainId
    );
    
    event AssetDeposited(
        uint256 indexed escrowId,
        AssetType assetType,
        address contractAddress,
        uint256 amount,
        string tokenVC
    );
    
    event FundsDeposited(uint256 indexed escrowId, uint256 amount);
    event EscrowCompleted(uint256 indexed escrowId);
    event EscrowCancelled(uint256 indexed escrowId);
    event DisputeRaised(uint256 indexed escrowId, address raisedBy);
    event DisputeResolved(uint256 indexed escrowId, bool fundsReleased);
    event CrossChainEscrowInitiated(uint256 indexed escrowId, bytes32 targetChain);
    
    modifier onlyParties(uint256 _escrowId) {
        require(
            msg.sender == escrows[_escrowId].issuer.walletAddress || 
            msg.sender == escrows[_escrowId].investor.walletAddress ||
            msg.sender == escrows[_escrowId].arbiter,
            "Not authorized party"
        );
        _;
    }
    
    modifier escrowExists(uint256 _escrowId) {
        require(_escrowId > 0 && _escrowId < nextEscrowId, "Escrow does not exist");
        _;
    }
    
    modifier escrowActive(uint256 _escrowId) {
        require(escrows[_escrowId].status == EscrowStatus.Active, "Escrow not active");
        _;
    }
    
    constructor(address _feeRecipient) {
        feeRecipient = _feeRecipient;
    }
    
    /**
     * @dev Create multi-asset escrow with DID and Token VC
     */
    function createEscrow(
        address _investorWallet,
        address _arbiter,
        AssetType _assetType,
        address _assetContract,
        uint256 _amount,
        uint256 _tokenId,
        uint256 _priceWei,
        string memory _issuerDID,
        string memory _investorDID,
        string memory _tokenVC,
        bytes32 _chainId,
        uint256 _deadline
    ) external returns (uint256) {
        require(_investorWallet != address(0), "Invalid investor wallet");
        require(bytes(_issuerDID).length > 0, "Invalid issuer DID");
        require(bytes(_investorDID).length > 0, "Invalid investor DID");
        require(bytes(_tokenVC).length > 0, "Invalid token VC");
        require(!chainTokenVCs[_chainId][_tokenVC], "Token VC already used on this chain");
        require(_priceWei > 0, "Price must be greater than 0");
        require(_deadline > block.timestamp, "Invalid deadline");
        
        uint256 escrowId = nextEscrowId++;
        
        EscrowData storage newEscrow = escrows[escrowId];
        newEscrow.escrowId = escrowId;
        
        // Set issuer data
        newEscrow.issuer.walletAddress = msg.sender;
        newEscrow.issuer.userDID = _issuerDID;
        newEscrow.issuer.hasDeposited = false;
        
        // Set investor data  
        newEscrow.investor.walletAddress = _investorWallet;
        newEscrow.investor.userDID = _investorDID;
        newEscrow.investor.hasDeposited = false;
        
        newEscrow.arbiter = _arbiter;
        newEscrow.priceWei = _priceWei;
        newEscrow.deadline = _deadline;
        newEscrow.status = EscrowStatus.Active;
        newEscrow.createdAt = block.timestamp;
        
        // Set asset data
        newEscrow.asset.assetType = _assetType;
        newEscrow.asset.contractAddress = _assetContract;
        newEscrow.asset.amount = _amount;
        newEscrow.asset.tokenId = _tokenId;
        newEscrow.asset.chainId = _chainId;
        newEscrow.asset.tokenVC = _tokenVC;
        
        // Mark token VC as used
        chainTokenVCs[_chainId][_tokenVC] = true;
        newEscrow.usedTokenVCs[_tokenVC] = true;
        
        // Add to user escrows
        userEscrows[msg.sender].push(escrowId);
        userEscrows[_investorWallet].push(escrowId);
        
        emit EscrowCreated(escrowId, msg.sender, _investorWallet, _issuerDID, _investorDID, _chainId);
        
        return escrowId;
    }
    
    /**
     * @dev Deposit asset (issuer) - handles all asset types
     */
    function depositAsset(uint256 _escrowId) 
        external 
        escrowExists(_escrowId) 
        escrowActive(_escrowId) 
        nonReentrant 
    {
        EscrowData storage escrow = escrows[_escrowId];
        require(msg.sender == escrow.issuer.walletAddress, "Only issuer can deposit asset");
        require(!escrow.issuer.hasDeposited, "Asset already deposited");
        require(block.timestamp <= escrow.deadline, "Escrow expired");
        
        AssetData memory asset = escrow.asset;
        
        if (asset.assetType == AssetType.ERC20) {
            IERC20(asset.contractAddress).transferFrom(
                msg.sender, 
                address(this), 
                asset.amount
            );
        } else if (asset.assetType == AssetType.ERC721) {
            IERC721(asset.contractAddress).transferFrom(
                msg.sender, 
                address(this), 
                asset.tokenId
            );
        } else if (asset.assetType == AssetType.ERC1155) {
            IERC1155(asset.contractAddress).safeTransferFrom(
                msg.sender, 
                address(this), 
                asset.tokenId, 
                asset.amount, 
                ""
            );
        }
        // NATIVE type doesn't require deposit (payment is the asset)
        
        escrow.issuer.hasDeposited = true;
        
        emit AssetDeposited(_escrowId, asset.assetType, asset.contractAddress, asset.amount, asset.tokenVC);
        
        // Auto-complete if both parties deposited
        if (escrow.investor.hasDeposited) {
            _completeEscrow(_escrowId);
        }
    }
    
    /**
     * @dev Deposit funds (investor)
     */
    function depositFunds(uint256 _escrowId) 
        external 
        payable 
        escrowExists(_escrowId) 
        escrowActive(_escrowId) 
        nonReentrant 
    {
        EscrowData storage escrow = escrows[_escrowId];
        require(msg.sender == escrow.investor.walletAddress, "Only investor can deposit funds");
        require(!escrow.investor.hasDeposited, "Funds already deposited");
        require(msg.value == escrow.priceWei, "Incorrect payment amount");
        require(block.timestamp <= escrow.deadline, "Escrow expired");
        
        escrow.investor.hasDeposited = true;
        
        emit FundsDeposited(_escrowId, msg.value);
        
        // Auto-complete if both parties deposited
        if (escrow.issuer.hasDeposited || escrow.asset.assetType == AssetType.NATIVE) {
            _completeEscrow(_escrowId);
        }
    }
    
    /**
     * @dev Complete escrow and transfer assets
     */
    function _completeEscrow(uint256 _escrowId) internal {
        EscrowData storage escrow = escrows[_escrowId];
        escrow.status = EscrowStatus.Completed;
        
        // Calculate platform fee
        uint256 platformFee = (escrow.priceWei * platformFeePercent) / 10000;
        uint256 issuerPayment = escrow.priceWei - platformFee;
        
        // Transfer payment to issuer
        payable(escrow.issuer.walletAddress).transfer(issuerPayment);
        
        // Transfer platform fee
        if (platformFee > 0) {
            payable(feeRecipient).transfer(platformFee);
        }
        
        // Transfer asset to investor based on type
        AssetData memory asset = escrow.asset;
        
        if (asset.assetType == AssetType.ERC20) {
            IERC20(asset.contractAddress).transfer(escrow.investor.walletAddress, asset.amount);
        } else if (asset.assetType == AssetType.ERC721) {
            IERC721(asset.contractAddress).transferFrom(
                address(this), 
                escrow.investor.walletAddress, 
                asset.tokenId
            );
        } else if (asset.assetType == AssetType.ERC1155) {
            IERC1155(asset.contractAddress).safeTransferFrom(
                address(this), 
                escrow.investor.walletAddress, 
                asset.tokenId, 
                asset.amount, 
                ""
            );
        }
        // For NATIVE type, the payment itself was the asset
        
        emit EscrowCompleted(_escrowId);
    }
    
    /**
     * @dev Raise dispute
     */
    function raiseDispute(uint256 _escrowId) 
        external 
        escrowExists(_escrowId)
        onlyParties(_escrowId)
    {
        EscrowData storage escrow = escrows[_escrowId];
        require(escrow.status == EscrowStatus.Active, "Escrow not active");
        
        escrow.status = EscrowStatus.Disputed;
        
        emit DisputeRaised(_escrowId, msg.sender);
    }
    
    /**
     * @dev Resolve dispute (arbiter only)
     */
    function resolveDispute(uint256 _escrowId, bool _releaseFunds) 
        external 
        escrowExists(_escrowId)
        nonReentrant
    {
        EscrowData storage escrow = escrows[_escrowId];
        require(msg.sender == escrow.arbiter, "Only arbiter can resolve");
        require(escrow.status == EscrowStatus.Disputed, "Not disputed");
        
        if (_releaseFunds) {
            escrow.status = EscrowStatus.Active;
            _completeEscrow(_escrowId);
        } else {
            escrow.status = EscrowStatus.Cancelled;
            _refundEscrow(_escrowId);
        }
        
        emit DisputeResolved(_escrowId, _releaseFunds);
    }
    
    /**
     * @dev Refund escrow assets and funds
     */
    function _refundEscrow(uint256 _escrowId) internal {
        EscrowData storage escrow = escrows[_escrowId];
        
        // Refund funds to investor
        if (escrow.investor.hasDeposited) {
            payable(escrow.investor.walletAddress).transfer(escrow.priceWei);
        }
        
        // Return asset to issuer
        if (escrow.issuer.hasDeposited) {
            AssetData memory asset = escrow.asset;
            
            if (asset.assetType == AssetType.ERC20) {
                IERC20(asset.contractAddress).transfer(escrow.issuer.walletAddress, asset.amount);
            } else if (asset.assetType == AssetType.ERC721) {
                IERC721(asset.contractAddress).transferFrom(
                    address(this), 
                    escrow.issuer.walletAddress, 
                    asset.tokenId
                );
            } else if (asset.assetType == AssetType.ERC1155) {
                IERC1155(asset.contractAddress).safeTransferFrom(
                    address(this), 
                    escrow.issuer.walletAddress, 
                    asset.tokenId, 
                    asset.amount, 
                    ""
                );
            }
        }
    }
    
    /**
     * @dev Cancel escrow before completion
     */
    function cancelEscrow(uint256 _escrowId) 
        external 
        escrowExists(_escrowId)
        nonReentrant
    {
        EscrowData storage escrow = escrows[_escrowId];
        require(
            msg.sender == escrow.issuer.walletAddress || 
            msg.sender == escrow.investor.walletAddress,
            "Only parties can cancel"
        );
        require(escrow.status == EscrowStatus.Active, "Escrow not active");
        require(
            !(escrow.issuer.hasDeposited && escrow.investor.hasDeposited),
            "Cannot cancel after both deposits"
        );
        
        escrow.status = EscrowStatus.Cancelled;
        _refundEscrow(_escrowId);
        
        emit EscrowCancelled(_escrowId);
    }
    
    /**
     * @dev Get escrow details (view function)
     */
    function getEscrow(uint256 _escrowId) 
        external 
        view 
        escrowExists(_escrowId) 
        returns (
            uint256 escrowId,
            address issuerWallet,
            address investorWallet,
            string memory issuerDID,
            string memory investorDID,
            AssetType assetType,
            address assetContract,
            uint256 assetAmount,
            uint256 tokenId,
            string memory tokenVC,
            uint256 price,
            EscrowStatus status,
            bool issuerDeposited,
            bool investorDeposited,
            bytes32 chainId
        ) 
    {
        EscrowData storage escrow = escrows[_escrowId];
        
        return (
            escrow.escrowId,
            escrow.issuer.walletAddress,
            escrow.investor.walletAddress,
            escrow.issuer.userDID,
            escrow.investor.userDID,
            escrow.asset.assetType,
            escrow.asset.contractAddress,
            escrow.asset.amount,
            escrow.asset.tokenId,
            escrow.asset.tokenVC,
            escrow.priceWei,
            escrow.status,
            escrow.issuer.hasDeposited,
            escrow.investor.hasDeposited,
            escrow.asset.chainId
        );
    }
    
    /**
     * @dev Get user's escrows
     */
    function getUserEscrows(address _user) 
        external 
        view 
        returns (uint256[] memory) 
    {
        return userEscrows[_user];
    }
    
    /**
     * @dev Admin functions
     */
    function updateFeePercent(uint256 _newFeePercent) external onlyOwner {
        require(_newFeePercent <= 1000, "Fee too high"); // Max 10%
        platformFeePercent = _newFeePercent;
    }
    
    function updateFeeRecipient(address _newFeeRecipient) external onlyOwner {
        require(_newFeeRecipient != address(0), "Invalid address");
        feeRecipient = _newFeeRecipient;
    }
    
    function setCrossChainBridge(bytes32 _chainId, address _bridgeAddress) external onlyOwner {
        chainBridges[_chainId] = _bridgeAddress;
    }
    
    /**
     * @dev Support for ERC1155 token receiving
     */
    function onERC1155Received(
        address,
        address,
        uint256,
        uint256,
        bytes memory
    ) public pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }
    
    function onERC1155BatchReceived(
        address,
        address,
        uint256[] memory,
        uint256[] memory,
        bytes memory
    ) public pure returns (bytes4) {
        return this.onERC1155BatchReceived.selector;
    }
}