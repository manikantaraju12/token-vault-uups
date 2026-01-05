// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import {TokenVaultV2} from "./TokenVaultV2.sol";

/// @title TokenVault V3 - adds withdrawal delays and emergency exit.
contract TokenVaultV3 is TokenVaultV2 {
    struct WithdrawalRequest {
        uint256 amount;
        uint256 requestTime;
    }

    uint256 private withdrawalDelay;
    mapping(address => WithdrawalRequest) private withdrawalRequests;

    event WithdrawalRequested(address indexed user, uint256 amount, uint256 availableAt);
    event WithdrawalExecuted(address indexed user, uint256 amount);
    event EmergencyWithdraw(address indexed user, uint256 amount);
    event WithdrawalDelayUpdated(uint256 newDelay);

    /// @notice Reinitializer for V3 to configure withdrawal delay.
    /// @custom:oz-upgrades-validate-as-initializer
    function initializeV3(uint256 _delaySeconds) external reinitializer(3) {
        __ReentrancyGuard_init();
        withdrawalDelay = _delaySeconds;
        emit WithdrawalDelayUpdated(_delaySeconds);
    }

    /// @notice Set withdrawal delay in seconds.
    function setWithdrawalDelay(uint256 _delaySeconds) external onlyRole(DEFAULT_ADMIN_ROLE) {
        withdrawalDelay = _delaySeconds;
        emit WithdrawalDelayUpdated(_delaySeconds);
    }

    /// @notice Returns configured withdrawal delay.
    function getWithdrawalDelay() external view returns (uint256) {
        return withdrawalDelay;
    }

    /// @notice Submit a withdrawal request that starts the delay countdown.
    function requestWithdrawal(uint256 amount) external nonReentrant {
        require(amount > 0, "TokenVault: amount zero");
        require(balances[msg.sender] >= amount, "TokenVault: insufficient balance");

        withdrawalRequests[msg.sender] = WithdrawalRequest({
            amount: amount,
            requestTime: block.timestamp
        });

        emit WithdrawalRequested(msg.sender, amount, block.timestamp + withdrawalDelay);
    }

    /// @notice Execute a matured withdrawal request.
    function executeWithdrawal() public nonReentrant returns (uint256) {
        WithdrawalRequest memory req = withdrawalRequests[msg.sender];
        require(req.amount > 0, "TokenVault: no request");
        require(block.timestamp >= req.requestTime + withdrawalDelay, "TokenVault: delay not passed");

        _withdrawInternal(msg.sender, req.amount);
        delete withdrawalRequests[msg.sender];

        emit WithdrawalExecuted(msg.sender, req.amount);
        return req.amount;
    }

    /// @notice Emergency immediate withdrawal of full balance, bypassing delay.
    function emergencyWithdraw() external nonReentrant returns (uint256) {
        uint256 userBalance = balances[msg.sender];
        require(userBalance > 0, "TokenVault: no balance");

        _withdrawInternal(msg.sender, userBalance);
        delete withdrawalRequests[msg.sender];

        emit EmergencyWithdraw(msg.sender, userBalance);
        return userBalance;
    }

    function withdraw(uint256 amount) public virtual override nonReentrant {
        WithdrawalRequest memory req = withdrawalRequests[msg.sender];
        require(req.amount == amount && amount > 0, "TokenVault: missing request");
        require(block.timestamp >= req.requestTime + withdrawalDelay, "TokenVault: delay not passed");

        _withdrawInternal(msg.sender, amount);
        delete withdrawalRequests[msg.sender];

        emit WithdrawalExecuted(msg.sender, amount);
    }

    /// @notice Returns pending withdrawal request for a user.
    function getWithdrawalRequest(address user) external view returns (uint256 amount, uint256 requestTime) {
        WithdrawalRequest memory req = withdrawalRequests[user];
        return (req.amount, req.requestTime);
    }

    /// @notice Implementation version label.
    function getImplementationVersion() external pure virtual override returns (string memory) {
        return "V3";
    }

    uint256[40] private __gap;
}
