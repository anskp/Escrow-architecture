// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";

/**
 * @title MockERC1155
 * @dev Mock ERC1155 token for testing multi-token escrows
 */
contract MockERC1155 is ERC1155 {
    constructor() ERC1155("https://api.example.com/token/{id}.json") {
        // Mint different token types for testing
        _mint(msg.sender, 1, 1000, ""); // Token ID 1: 1000 units
        _mint(msg.sender, 2, 500, "");  // Token ID 2: 500 units  
        _mint(msg.sender, 3, 100, "");  // Token ID 3: 100 units
    }
    
    function mint(address to, uint256 id, uint256 amount, bytes memory data) external {
        _mint(to, id, amount, data);
    }
}