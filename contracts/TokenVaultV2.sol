// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import {TokenVaultV1} from "./TokenVaultV1.sol";
import {SafeERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/utils/SafeERC20Upgradeable.sol";
import {IERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/IERC20Upgradeable.sol";

/// @title TokenVault V2 - adds yield accrual and pausing.
contract TokenVaultV2 is TokenVaultV1 {
    using SafeERC20Upgradeable for IERC20Upgradeable;
    uint256 private yieldRate; // basis points annualized
    mapping(address => uint256) private lastClaimTime;
    bool private depositsPaused;

    event YieldClaimed(address indexed user, uint256 yieldAmount);
    event YieldRateUpdated(uint256 newRate);
    event DepositsPaused(address indexed caller);
    event DepositsUnpaused(address indexed caller);

    /// @notice Reinitializer for V2 features.
    /// @param _yieldRate initial yield rate in basis points.
    /// @custom:oz-upgrades-validate-as-initializer
    function initializeV2(uint256 _yieldRate) external reinitializer(2) {
        __ReentrancyGuard_init();
        require(_yieldRate <= 10000, "TokenVault: yield too high");
        yieldRate = _yieldRate;
        depositsPaused = false;
        emit YieldRateUpdated(_yieldRate);
    }

    /// @notice Set the annualized yield rate (bps).
    function setYieldRate(uint256 _yieldRate) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(_yieldRate <= 10000, "TokenVault: yield too high");
        yieldRate = _yieldRate;
        emit YieldRateUpdated(_yieldRate);
    }

    /// @notice Current yield rate in basis points.
    function getYieldRate() external view returns (uint256) {
        return yieldRate;
    }

    /// @notice Computes claimable yield for a user without state changes.
    function getUserYield(address user) public view returns (uint256) {
        uint256 last = lastClaimTime[user];
        if (last == 0 || yieldRate == 0) {
            return 0;
        }
        uint256 elapsed = block.timestamp - last;
        uint256 principal = balances[user];
        if (principal == 0) {
            return 0;
        }
        return (principal * yieldRate * elapsed) / (365 days * 10000);
    }

    /// @notice Claims accrued yield, transferring tokens to caller.
    function claimYield() external nonReentrant returns (uint256) {
        if (lastClaimTime[msg.sender] == 0) {
            lastClaimTime[msg.sender] = block.timestamp;
            return 0;
        }
        uint256 amount = getUserYield(msg.sender);
        lastClaimTime[msg.sender] = block.timestamp;
        if (amount > 0) {
            token.safeTransfer(msg.sender, amount);
        }
        emit YieldClaimed(msg.sender, amount);
        return amount;
    }

    /// @notice Pause deposits.
    function pauseDeposits() external onlyRole(PAUSER_ROLE) {
        depositsPaused = true;
        emit DepositsPaused(msg.sender);
    }

    /// @notice Unpause deposits.
    function unpauseDeposits() external onlyRole(PAUSER_ROLE) {
        depositsPaused = false;
        emit DepositsUnpaused(msg.sender);
    }

    /// @notice Returns whether deposits are paused.
    function isDepositsPaused() external view returns (bool) {
        return depositsPaused;
    }

    function deposit(uint256 amount) public virtual override nonReentrant {
        require(!depositsPaused, "TokenVault: deposits paused");
        if (lastClaimTime[msg.sender] == 0) {
            lastClaimTime[msg.sender] = block.timestamp;
        }
        _depositInternal(amount);
    }

    function withdraw(uint256 amount) public virtual override nonReentrant {
        if (lastClaimTime[msg.sender] == 0) {
            lastClaimTime[msg.sender] = block.timestamp;
        }
        _withdrawInternal(msg.sender, amount);
    }

    /// @notice Implementation version label.
    function getImplementationVersion() external pure virtual override returns (string memory) {
        return "V2";
    }

    uint256[42] private __gap;
}
