const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Upgrade V1 to V2", function () {
  let deployer, user, other;
  let token;
  let vault;
  const depositFee = 300; // 3%

  beforeEach(async function () {
    [deployer, user, other] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    token = await MockERC20.deploy();
    await token.deployed();

    const VaultV1 = await ethers.getContractFactory("TokenVaultV1");
    vault = await upgrades.deployProxy(VaultV1, [token.address, deployer.address, depositFee], {
      initializer: "initialize",
      kind: "uups"
    });
    await vault.deployed();

    // fund user and approve
    await token.connect(user).mint(user.address, ethers.utils.parseEther("1000"));
    await token.connect(user).approve(vault.address, ethers.utils.parseEther("1000"));

    // initial deposit to test preservation
    await vault.connect(user).deposit(ethers.utils.parseEther("100"));
  });

  async function upgradeToV2(yieldRate = 500) {
    const VaultV2 = await ethers.getContractFactory("TokenVaultV2");
    const upgraded = await upgrades.upgradeProxy(vault.address, VaultV2, { kind: "uups" });
    await upgraded.initializeV2(yieldRate);
    vault = upgraded;
    return upgraded;
  }

  it("should preserve user balances after upgrade", async function () {
    const balanceBefore = await vault.balanceOf(user.address);
    await upgradeToV2();
    expect(await vault.balanceOf(user.address)).to.equal(balanceBefore);
  });

  it("should preserve total deposits after upgrade", async function () {
    const totalBefore = await vault.totalDeposits();
    await upgradeToV2();
    expect(await vault.totalDeposits()).to.equal(totalBefore);
  });

  it("should maintain admin access control after upgrade", async function () {
    await upgradeToV2();
    const adminRole = await vault.DEFAULT_ADMIN_ROLE();
    expect(await vault.hasRole(adminRole, deployer.address)).to.equal(true);
    expect(await vault.hasRole(adminRole, other.address)).to.equal(false);
  });

  it("should allow setting yield rate in V2", async function () {
    await upgradeToV2();
    await vault.setYieldRate(700);
    expect(await vault.getYieldRate()).to.equal(700);
  });

  it("should calculate yield correctly", async function () {
    await upgradeToV2(500); // 5% apr
    // make a fresh deposit in V2 to start yield accrual
    const depositAmount = ethers.utils.parseEther("20");
    await vault.connect(user).deposit(depositAmount);
    await token.connect(deployer).mint(vault.address, ethers.utils.parseEther("10"));

    await ethers.provider.send("evm_increaseTime", [365 * 24 * 60 * 60]);
    await ethers.provider.send("evm_mine", []);

    const balanceAfterDeposit = await vault.balanceOf(user.address);
    const expectedYield = balanceAfterDeposit.mul(500).div(10000);
    const claimed = await vault.connect(user).callStatic.claimYield();
    expect(claimed).to.be.closeTo(expectedYield, ethers.utils.parseEther("0.001"));
    await vault.connect(user).claimYield();
  });

  it("should prevent non-admin from setting yield rate", async function () {
    await upgradeToV2();
    await expect(vault.connect(other).setYieldRate(100)).to.be.revertedWith(
      `AccessControl: account ${other.address.toLowerCase()} is missing role ${await vault.DEFAULT_ADMIN_ROLE()}`
    );
  });

  it("should allow pausing deposits in V2", async function () {
    await upgradeToV2();
    await vault.pauseDeposits();
    await expect(vault.connect(user).deposit(ethers.utils.parseEther("1"))).to.be.revertedWith("TokenVault: deposits paused");
    await vault.unpauseDeposits();
    await vault.connect(user).deposit(ethers.utils.parseEther("1"));
  });

  it("should return zero on first claim and seed timestamp", async function () {
    await upgradeToV2(500);
    const claimed = await vault.connect(user).callStatic.claimYield();
    expect(claimed).to.equal(0);
    await vault.connect(user).claimYield();
  });
});
