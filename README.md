# Token Vault UUPS

Upgradeable TokenVault demonstrating production-ready patterns across three versions (V1-V3) using the UUPS proxy standard.

## Requirements
- Node.js 18+
- npm

## Install
```bash
npm install
```

## Compile
```bash
npx hardhat compile
```

## Test
```bash
npx hardhat test
# coverage
npx hardhat coverage
```

## Deploy & Upgrade
- Deploy V1:
```bash
TOKEN_ADDRESS=<erc20> DEPOSIT_FEE_BPS=50 npx hardhat run scripts/deploy-v1.js --network <network>
```
- Upgrade to V2:
```bash
PROXY_ADDRESS=<proxy> YIELD_RATE_BPS=500 npx hardhat run scripts/upgrade-to-v2.js --network <network>
```
- Upgrade to V3:
```bash
PROXY_ADDRESS=<proxy> WITHDRAWAL_DELAY=3600 npx hardhat run scripts/upgrade-to-v3.js --network <network>
```

## Storage Layout Strategy
- V1 defines core state: token address, balances mapping, total deposits, depositFee.
- New variables are only appended in later versions; none are reordered or removed.
- Gaps shrink per version (45 → 42 → 40) to reserve slots for future upgrades and avoid collisions.

## Access Control
- `DEFAULT_ADMIN_ROLE`: grants/revokes roles, manages configuration.
- `UPGRADER_ROLE`: authorizes UUPS upgrades.
- `PAUSER_ROLE`: controls deposit pausing (V2+).

## Features by Version
- **V1**: deposit/withdraw with basis-point fee, balances tracking, upgrade gating.
- **V2**: yield accrual with per-user timestamps, pause/unpause deposits.
- **V3**: withdrawal delay with request/execute flow, emergency withdraw bypass, configurable delay.

## Initialization & Security
- Constructors disable initializers to block direct logic initialization.
- `initialize` / `initializeV2` / `initializeV3` use initializer/reinitializer guards.
- `_authorizeUpgrade` enforces `UPGRADER_ROLE` for new implementations.
- Reentrancy protection on state-changing functions; SafeERC20 used for token transfers.

## Known Notes
- Yield payouts require the vault to hold sufficient tokens for distribution.
- First `claimYield` after upgrade seeds `lastClaimTime`, accruing from that moment forward.
