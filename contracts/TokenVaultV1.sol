// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {IERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/IERC20Upgradeable.sol";
import {SafeERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/utils/SafeERC20Upgradeable.sol";

/// @title TokenVault V1 - basic deposit and withdrawal vault using UUPS.
/// @notice Implements deposit fee accounting with role-based upgrades.
contract TokenVaultV1 is Initializable, UUPSUpgradeable, AccessControlUpgradeable, ReentrancyGuardUpgradeable {
    using SafeERC20Upgradeable for IERC20Upgradeable;

    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    IERC20Upgradeable internal token;
    mapping(address => uint256) internal balances;
    uint256 internal _totalDeposits;
    uint256 private depositFee; // basis points, 10000 = 100%

    event Deposited(address indexed user, uint256 amount, uint256 fee);
    event Withdrawn(address indexed user, uint256 amount);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @notice Initializer instead of constructor for upgradeable pattern.
    /// @param _token ERC20 token address to custody.
    /// @param _admin address receiving admin and upgrader roles.
    /// @param _depositFee deposit fee in basis points (100 = 1%).
    function initialize(address _token, address _admin, uint256 _depositFee) external initializer {
        require(_token != address(0), "TokenVault: token required");
        require(_admin != address(0), "TokenVault: admin required");
        require(_depositFee <= 10000, "TokenVault: fee too high");

        __AccessControl_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();

        token = IERC20Upgradeable(_token);
        depositFee = _depositFee;

        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(UPGRADER_ROLE, _admin);
        _grantRole(PAUSER_ROLE, _admin);
    }

    /// @notice Deposit tokens into the vault, applying fee.
    /// @param amount amount of tokens to deposit.
    function deposit(uint256 amount) public virtual nonReentrant {
        _depositInternal(amount);
    }

    /// @notice Withdraw tokens from the vault.
    /// @param amount amount to withdraw.
    function withdraw(uint256 amount) public virtual nonReentrant {
        _withdrawInternal(msg.sender, amount);
    }

    /// @notice Returns user balance.
    function balanceOf(address user) public view returns (uint256) {
        return balances[user];
    }

    /// @notice Returns total deposits tracked by the vault.
    function totalDeposits() public view returns (uint256) {
        return _totalDeposits;
    }

    /// @notice Current deposit fee in basis points.
    function getDepositFee() external view returns (uint256) {
        return depositFee;
    }

    /// @notice Human-readable implementation version label.
    function getImplementationVersion() external pure virtual returns (string memory) {
        return "V1";
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyRole(UPGRADER_ROLE) {}

    function _depositInternal(uint256 amount) internal {
        require(amount > 0, "TokenVault: amount zero");
        uint256 fee = (amount * depositFee) / 10000;
        uint256 credit = amount - fee;
        require(credit > 0, "TokenVault: fee too large");

        token.safeTransferFrom(_msgSender(), address(this), amount);

        balances[_msgSender()] += credit;
        _totalDeposits += credit;

        emit Deposited(_msgSender(), credit, fee);
    }

    function _withdrawInternal(address user, uint256 amount) internal {
        require(amount > 0, "TokenVault: amount zero");
        uint256 userBalance = balances[user];
        require(userBalance >= amount, "TokenVault: insufficient balance");

        balances[user] = userBalance - amount;
        _totalDeposits -= amount;

        token.safeTransfer(user, amount);
        emit Withdrawn(user, amount);
    }

    uint256[45] private __gap;
}
