const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Upgrade V2 to V3", function () {
  let deployer, user;
  let token;
  let vault;
  const depositFee = 100; // 1%

  beforeEach(async function () {
    [deployer, user] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    token = await MockERC20.deploy();
    await token.deployed();

    const VaultV1 = await ethers.getContractFactory("TokenVaultV1");
    const proxy = await upgrades.deployProxy(VaultV1, [token.address, deployer.address, depositFee], {
      initializer: "initialize",
      kind: "uups"
    });
    await proxy.deployed();

    // upgrade to V2
    const VaultV2 = await ethers.getContractFactory("TokenVaultV2");
    let upgraded = await upgrades.upgradeProxy(proxy.address, VaultV2, { kind: "uups" });
    await upgraded.initializeV2(0);

    // upgrade to V3
    const VaultV3 = await ethers.getContractFactory("TokenVaultV3");
    vault = await upgrades.upgradeProxy(upgraded.address, VaultV3, { kind: "uups" });
    await vault.initializeV3(3600);

    await token.connect(user).mint(user.address, ethers.utils.parseEther("500"));
    await token.connect(user).approve(vault.address, ethers.utils.parseEther("500"));

    await vault.connect(user).deposit(ethers.utils.parseEther("100"));
  });

  it("should preserve all V2 state after upgrade", async function () {
    const balance = await vault.balanceOf(user.address);
    const total = await vault.totalDeposits();
    expect(balance).to.be.gt(0);
    expect(total).to.equal(balance);
    expect(await vault.getImplementationVersion()).to.equal("V3");
  });

  it("should allow setting withdrawal delay", async function () {
    await vault.setWithdrawalDelay(7200);
    expect(await vault.getWithdrawalDelay()).to.equal(7200);
  });

  it("should handle withdrawal requests correctly", async function () {
    const requestAmount = ethers.utils.parseEther("10");
    await vault.connect(user).requestWithdrawal(requestAmount);
    const [amount, requestTime] = await vault.getWithdrawalRequest(user.address);
    expect(amount).to.equal(requestAmount);
    expect(requestTime).to.be.gt(0);
  });

  it("should enforce withdrawal delay", async function () {
    const requestAmount = ethers.utils.parseEther("5");
    await vault.connect(user).requestWithdrawal(requestAmount);
    await expect(vault.connect(user).executeWithdrawal()).to.be.revertedWith("TokenVault: delay not passed");
    await ethers.provider.send("evm_increaseTime", [3600]);
    await ethers.provider.send("evm_mine", []);
    await vault.connect(user).executeWithdrawal();
  });

  it("should allow emergency withdrawals", async function () {
    const userBalanceBefore = await vault.balanceOf(user.address);
    const withdrawn = await vault.connect(user).callStatic.emergencyWithdraw();
    expect(withdrawn).to.equal(userBalanceBefore);
    await vault.connect(user).emergencyWithdraw();
    expect(await vault.balanceOf(user.address)).to.equal(0);
  });

  it("should prevent premature withdrawal execution", async function () {
    const requestAmount = ethers.utils.parseEther("2");
    await vault.connect(user).requestWithdrawal(requestAmount);
    await expect(vault.connect(user).withdraw(requestAmount)).to.be.revertedWith("TokenVault: delay not passed");
  });

  it("should revert request withdrawal with zero amount", async function () {
    await expect(vault.connect(user).requestWithdrawal(0)).to.be.revertedWith("TokenVault: amount zero");
  });

  it("should revert executeWithdrawal when no request", async function () {
    await expect(vault.connect(user).executeWithdrawal()).to.be.revertedWith("TokenVault: no request");
  });

  it("should revert withdraw when no matching request", async function () {
    await expect(vault.connect(user).withdraw(ethers.utils.parseEther("1"))).to.be.revertedWith("TokenVault: missing request");
  });

  it("should revert emergency withdraw when balance zero", async function () {
    // withdraw existing balance then attempt emergency
    const bal = await vault.balanceOf(user.address);
    await vault.connect(user).requestWithdrawal(bal);
    await ethers.provider.send("evm_increaseTime", [3600]);
    await ethers.provider.send("evm_mine", []);
    await vault.connect(user).executeWithdrawal();
    await expect(vault.connect(user).emergencyWithdraw()).to.be.revertedWith("TokenVault: no balance");
  });
});
