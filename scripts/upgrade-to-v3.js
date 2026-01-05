const { ethers, upgrades } = require("hardhat");

async function main() {
  const proxyAddress = process.env.PROXY_ADDRESS;
  if (!proxyAddress) {
    throw new Error("PROXY_ADDRESS env var required");
  }
  const delaySeconds = parseInt(process.env.WITHDRAWAL_DELAY || "0", 10);

  const VaultV3 = await ethers.getContractFactory("TokenVaultV3");
  console.log("Upgrading proxy", proxyAddress, "to V3...");
  const proxy = await upgrades.upgradeProxy(proxyAddress, VaultV3, { kind: "uups" });
  await proxy.deployed();
  console.log("Proxy upgraded. Impl:", await upgrades.erc1967.getImplementationAddress(proxy.address));

  const tx = await proxy.initializeV3(delaySeconds);
  await tx.wait();
  console.log("initializeV3 executed with delay", delaySeconds);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
