const { ethers, upgrades } = require("hardhat");

async function main() {
  const proxyAddress = process.env.PROXY_ADDRESS;
  if (!proxyAddress) {
    throw new Error("PROXY_ADDRESS env var required");
  }
  const yieldRate = parseInt(process.env.YIELD_RATE_BPS || "0", 10);

  const VaultV2 = await ethers.getContractFactory("TokenVaultV2");
  console.log("Upgrading proxy", proxyAddress, "to V2...");
  const proxy = await upgrades.upgradeProxy(proxyAddress, VaultV2, { kind: "uups" });
  await proxy.deployed();
  console.log("Proxy upgraded. Impl:", await upgrades.erc1967.getImplementationAddress(proxy.address));

  const tx = await proxy.initializeV2(yieldRate);
  await tx.wait();
  console.log("initializeV2 executed with yieldRate", yieldRate);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
