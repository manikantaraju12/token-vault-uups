const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("TokenVaultV1", function () {
  let deployer, user, other;
  let token;
  let vault;
  const depositFee = 500; // 5%

  beforeEach(async function () {
    [deployer, user, other] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    token = await MockERC20.deploy();
    await token.deployed();

    const Vault = await ethers.getContractFactory("TokenVaultV1");
    vault = await upgrades.deployProxy(Vault, [token.address, deployer.address, depositFee], {
      initializer: "initialize",
      kind: "uups"
    });
    await vault.deployed();

    await token.connect(user).mint(user.address, ethers.utils.parseEther("1000"));
    await token.connect(user).approve(vault.address, ethers.utils.parseEther("1000"));
  });

  it("should initialize with correct parameters", async function () {
    expect(await vault.getDepositFee()).to.equal(depositFee);
    expect(await vault.totalDeposits()).to.equal(0);
    expect(await vault.getImplementationVersion()).to.equal("V1");
    expect(await vault.hasRole(await vault.DEFAULT_ADMIN_ROLE(), deployer.address)).to.equal(true);
  });

  it("should allow deposits and update balances", async function () {
    const amount = ethers.utils.parseEther("10");
    await vault.connect(user).deposit(amount);
    const expectedCredit = amount.sub(amount.mul(depositFee).div(10000));
    expect(await vault.balanceOf(user.address)).to.equal(expectedCredit);
    expect(await vault.totalDeposits()).to.equal(expectedCredit);
  });

  it("should deduct deposit fee correctly", async function () {
    const amount = ethers.utils.parseEther("20");
    await vault.connect(user).deposit(amount);
    const fee = amount.mul(depositFee).div(10000);
    const credit = amount.sub(fee);
    expect(await vault.balanceOf(user.address)).to.equal(credit);
  });

  it("should allow withdrawals and update balances", async function () {
    const amount = ethers.utils.parseEther("5");
    await vault.connect(user).deposit(amount);
    const credit = amount.sub(amount.mul(depositFee).div(10000));
    await vault.connect(user).withdraw(credit);
    expect(await vault.balanceOf(user.address)).to.equal(0);
    expect(await vault.totalDeposits()).to.equal(0);
  });

  it("should prevent withdrawal of more than balance", async function () {
    const amount = ethers.utils.parseEther("1");
    await vault.connect(user).deposit(amount);
    await expect(vault.connect(user).withdraw(ethers.utils.parseEther("2"))).to.be.revertedWith("TokenVault: insufficient balance");
  });

  it("should prevent reinitialization", async function () {
    await expect(vault.initialize(token.address, deployer.address, depositFee)).to.be.reverted;
  });
});
