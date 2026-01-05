const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Security and Upgrade Safety", function () {
  let deployer, attacker, user;
  let token;
  let vault;
  const depositFee = 200;

  beforeEach(async function () {
    [deployer, attacker, user] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    token = await MockERC20.deploy();
    await token.deployed();

    const VaultV1 = await ethers.getContractFactory("TokenVaultV1");
    vault = await upgrades.deployProxy(VaultV1, [token.address, deployer.address, depositFee], {
      initializer: "initialize",
      kind: "uups"
    });
    await vault.deployed();

    await token.connect(user).mint(user.address, ethers.utils.parseEther("200"));
    await token.connect(user).approve(vault.address, ethers.utils.parseEther("200"));
    await vault.connect(user).deposit(ethers.utils.parseEther("100"));
  });

  it("should prevent direct initialization of implementation contracts", async function () {
    const VaultV1 = await ethers.getContractFactory("TokenVaultV1");
    const impl = await VaultV1.deploy();
    await impl.deployed();
    await expect(impl.initialize(token.address, deployer.address, depositFee)).to.be.revertedWith(
      "Initializable: contract is already initialized"
    );
  });

  it("should prevent unauthorized upgrades", async function () {
    const VaultV2 = await ethers.getContractFactory("TokenVaultV2");
    const implV2 = await VaultV2.deploy();
    await implV2.deployed();

    const proxyAsV2 = await ethers.getContractAt("TokenVaultV2", vault.address, attacker);
    await expect(proxyAsV2.upgradeToAndCall(implV2.address, "0x")).to.be.revertedWith(
      `AccessControl: account ${attacker.address.toLowerCase()} is missing role ${await vault.UPGRADER_ROLE()}`
    );
  });

  it("should use storage gaps for future upgrades", async function () {
    const userBalanceBefore = await vault.balanceOf(user.address);
    const VaultV2 = await ethers.getContractFactory("TokenVaultV2");
    let upgraded = await upgrades.upgradeProxy(vault.address, VaultV2, { kind: "uups" });
    await upgraded.initializeV2(0);

    const VaultV3 = await ethers.getContractFactory("TokenVaultV3");
    upgraded = await upgrades.upgradeProxy(upgraded.address, VaultV3, { kind: "uups" });
    await upgraded.initializeV3(0);

    expect(await upgraded.balanceOf(user.address)).to.equal(userBalanceBefore);
    expect(await upgraded.totalDeposits()).to.equal(userBalanceBefore);
  });

  it("should not have storage layout collisions across versions", async function () {
    const totalBefore = await vault.totalDeposits();
    const VaultV2 = await ethers.getContractFactory("TokenVaultV2");
    let upgraded = await upgrades.upgradeProxy(vault.address, VaultV2, { kind: "uups" });
    await upgraded.initializeV2(0);

    const VaultV3 = await ethers.getContractFactory("TokenVaultV3");
    upgraded = await upgrades.upgradeProxy(upgraded.address, VaultV3, { kind: "uups" });
    await upgraded.initializeV3(1800);

    expect(await upgraded.totalDeposits()).to.equal(totalBefore);
    expect(await upgraded.getWithdrawalDelay()).to.equal(1800);
  });

  it("should prevent function selector clashing", async function () {
    const VaultV3 = await ethers.getContractFactory("TokenVaultV3");
    const selectors = VaultV3.interface.fragments
      .filter((f) => f.type === "function")
      .map((f) => VaultV3.interface.getSighash(f));
    const unique = new Set(selectors);
    expect(unique.size).to.equal(selectors.length);
  });
});
