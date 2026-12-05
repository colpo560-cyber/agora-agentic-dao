// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AgoraDynamicFeeHook — a minimal Uniswap v4 hook whose LP fee is set ON-CHAIN by the DAO's Treasurer.
/// @notice Self-contained (no v4-core imports) so it compiles with solc-js (no Foundry).
///         Only the BEFORE_SWAP permission is used → the deployed address must carry bit 7 (0x80) and no other
///         hook-permission bits (mined via CREATE2 salt). On every swap the PoolManager calls beforeSwap(), and
///         we return the current fee with the OVERRIDE flag so v4 applies exactly the fee the Treasurer chose.
type Currency is address;

contract AgoraDynamicFeeHook {
    // v4 structs, declared to match the ABI layout v4 passes in calldata.
    struct PoolKey {
        Currency currency0;
        Currency currency1;
        uint24 fee;
        int24 tickSpacing;
        address hooks;
    }
    struct SwapParams {
        bool zeroForOne;
        int256 amountSpecified;
        uint160 sqrtPriceLimitX96;
    }

    uint24 internal constant OVERRIDE_FEE_FLAG = 0x400000; // LPFeeLibrary.OVERRIDE_FEE_FLAG

    address public immutable poolManager;
    address public controller; // the Treasurer / DAO that tunes the fee
    uint24 public currentFee; // pips: 3000 = 0.30%, 10000 = 1.00% (max 100000 = 10%)

    event FeeSet(uint24 fee, address by);
    event ControllerSet(address controller);

    constructor(address _poolManager, address _controller, uint24 _fee) {
        poolManager = _poolManager;
        controller = _controller;
        currentFee = _fee;
    }

    /// The Treasurer/DAO sets the live swap fee on-chain.
    function setFee(uint24 f) external {
        require(msg.sender == controller, "not controller");
        require(f <= 100000, "max 10%");
        currentFee = f;
        emit FeeSet(f, msg.sender);
    }

    function setController(address c) external {
        require(msg.sender == controller, "not controller");
        controller = c;
        emit ControllerSet(c);
    }

    /// Called by the PoolManager before every swap. Returns (selector, zero delta, fee | override-flag).
    function beforeSwap(address, PoolKey calldata, SwapParams calldata, bytes calldata)
        external
        view
        returns (bytes4, int256, uint24)
    {
        require(msg.sender == poolManager, "only pool manager");
        return (this.beforeSwap.selector, int256(0), currentFee | OVERRIDE_FEE_FLAG);
    }
}
