const { ethers, upgrades } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with:", deployer.address);

  const tokenAddress = process.env.TOKEN_ADDRESS;
  if (!tokenAddress) {
    throw new Error("TOKEN_ADDRESS env var required");
  }
  const depositFeeBps = parseInt(process.env.DEPOSIT_FEE_BPS || "50", 10); // default 0.5%

  const Vault = await ethers.getContractFactory("TokenVaultV1");
  const proxy = await upgrades.deployProxy(Vault, [tokenAddress, deployer.address, depositFeeBps], {
    initializer: "initialize",
    kind: "uups"
  });
  await proxy.deployed();

  console.log("TokenVaultV1 proxy deployed at:", proxy.address);
  console.log("Implementation deployed at:", await upgrades.erc1967.getImplementationAddress(proxy.address));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
